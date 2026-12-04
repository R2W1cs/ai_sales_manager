import * as crypto from "node:crypto";

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";

import type { PlatformOnboardingSummaryDto, PlatformPendingInvitationDto } from "@app/shared";

import { publishAuthRevocation } from "../auth";
import { AuditService } from "../businesses";
import { prisma } from "../lib/prisma";
import { toValidationException } from "../platform/core/errors";
import { toPendingInvitationDto } from "./platform-provisioning.service";
import { fillDailySeries, toCountMap } from "./platform-series";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

const ResetMemberMfaSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Reason must be at least 5 characters")
    .max(500, "Reason must be at most 500 characters"),
});

export interface ResetMemberMfaResponse {
  reset: boolean;
  businessId: string;
  userId: string;
  sessionsRevoked: number;
}

export interface PlatformBusinessRow {
  id: string;
  name: string;
  country: string;
  industry: string;
  currency: string;
  createdAt: string;
  planCode: string | null;
  planName: string | null;
  memberCount: number;
  ownerEmail: string | null;
  pendingOwnerEmail: string | null;
  conversationCount: number;
  messageCountToday: number;
  lastActivityAt: string | null;
  channels: string[];
}

export interface PlatformDayPoint {
  date: string;
  messages: number;
  aiTurns: number;
}

export interface PlatformFeedItem {
  id: string;
  businessId: string;
  businessName: string;
  customerName: string | null;
  source: string;
  status: string;
  preview: string | null;
  lastMessageAt: string | null;
  leadTemperature: string;
}

export interface PlatformOverview {
  generatedAt: string;
  totals: {
    businesses: number;
    conversations: number;
    messagesToday: number;
    aiTurns30d: number;
    aiCostUsd30d: number;
  };
  pulse: {
    activeNow: number;
    humanRequired: number;
    hotLeads: number;
    ordersPending: number;
  };
  series: PlatformDayPoint[];
  feed: PlatformFeedItem[];
  businesses: PlatformBusinessRow[];
}

export interface PlatformBusinessDetail {
  id: string;
  name: string;
  industry: string;
  country: string;
  currency: string;
  language: string;
  timezone: string;
  createdAt: string;
  planCode: string | null;
  planName: string | null;
  subscriptionStatus: string | null;
  counts: {
    products: number;
    customers: number;
    conversations: number;
    orders: number;
  };
  onboarding: PlatformOnboardingSummaryDto | null;
  members: {
    userId: string;
    name: string;
    email: string;
    role: string;
    twoFactorEnabled: boolean;
  }[];
  pendingInvitations: PlatformPendingInvitationDto[];
  channels: { channel: string; displayName: string | null; status: string }[];
  recentConversations: {
    id: string;
    customerName: string | null;
    source: string;
    status: string;
    preview: string | null;
    lastMessageAt: string | null;
  }[];
}

@Injectable()
export class PlatformAdminService {
  private readonly prisma: PrismaClient;

  constructor(
    @Optional() private readonly auditService?: AuditService,
    @Optional() prismaClient?: PrismaClient,
  ) {
    this.prisma = prismaClient ?? prisma;
  }

  async overview(): Promise<PlatformOverview> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const now = new Date();
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const since14d = new Date(startOfDay);
    since14d.setDate(since14d.getDate() - 13);
    const activeSince = new Date(Date.now() - 15 * 60 * 1000);

    const [
      businesses,
      conversationGroups,
      messageGroups,
      channelGroups,
      usageTotal,
      activeNow,
      humanRequired,
      hotLeads,
      ordersPending,
      recentMessages,
      recentAiTurns,
      feedRows,
      pendingOwnerInvites,
    ] = await Promise.all([
      this.prisma.business.findMany({
        where: { deleted_at: null },
        orderBy: { created_at: "desc" },
        include: {
          subscription: { include: { plan: true } },
          members: {
            where: { removed_at: null },
            include: { user: true, role: true },
          },
        },
      }),
      this.prisma.conversation.groupBy({
        by: ["business_id"],
        where: { is_test: false },
        _count: { _all: true },
        _max: { last_message_at: true },
      }),
      this.prisma.message.groupBy({
        by: ["business_id"],
        where: { created_at: { gte: startOfDay } },
        _count: { _all: true },
      }),
      this.prisma.channelAccount.groupBy({
        by: ["business_id", "channel"],
        where: { status: "active" },
        _count: { _all: true },
      }),
      this.prisma.aiUsage.aggregate({
        where: { created_at: { gte: since30d } },
        _sum: { estimated_cost_usd: true },
        _count: { _all: true },
      }),
      this.prisma.conversation.count({
        where: { is_test: false, last_message_at: { gte: activeSince } },
      }),
      this.prisma.conversation.count({
        where: { is_test: false, status: "HUMAN_REQUIRED" },
      }),
      this.prisma.conversation.count({
        where: { is_test: false, lead_temperature: "hot" },
      }),
      this.prisma.order.count({
        where: { is_test: false, status: "PENDING_CONFIRMATION" },
      }),
      countByLocalDay(this.prisma, "messages", since14d),
      countByLocalDay(this.prisma, "ai_usage", since14d),
      this.prisma.conversation.findMany({
        where: { is_test: false, last_message_at: { not: null } },
        orderBy: { last_message_at: "desc" },
        take: 8,
        include: {
          customer: { select: { name: true } },
          business: { select: { id: true, name: true } },
        },
      }),
      this.prisma.invitation.findMany({
        where: {
          status: "pending",
          role: "owner",
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        select: {
          business_id: true,
          organizationId: true,
          email: true,
        },
      }),
    ]);

    const conversationsByBusiness = new Map(
      conversationGroups.map((row) => [row.business_id, row]),
    );
    const messagesByBusiness = new Map(
      messageGroups.map((row) => [row.business_id, row._count._all]),
    );
    const channelsByBusiness = new Map<string, string[]>();
    for (const row of channelGroups) {
      const list = channelsByBusiness.get(row.business_id) ?? [];
      list.push(row.channel);
      channelsByBusiness.set(row.business_id, list);
    }

    const pendingOwnerByBusiness = new Map<string, string>();
    for (const inv of pendingOwnerInvites) {
      const bizId = inv.business_id || inv.organizationId;
      if (!pendingOwnerByBusiness.has(bizId)) {
        pendingOwnerByBusiness.set(bizId, inv.email);
      }
    }

    const rows: PlatformBusinessRow[] = businesses.map((business) => {
      const conversation = conversationsByBusiness.get(business.id);
      const owner = business.members.find((member) => member.role.name === "owner");
      return {
        id: business.id,
        name: business.name,
        country: business.country,
        industry: business.industry,
        currency: business.currency,
        createdAt: business.created_at.toISOString(),
        planCode: business.subscription?.plan.code ?? null,
        planName: business.subscription?.plan.name ?? null,
        memberCount: business.members.length,
        ownerEmail: owner?.user.email ?? business.members[0]?.user.email ?? null,
        pendingOwnerEmail: pendingOwnerByBusiness.get(business.id) ?? null,
        conversationCount: conversation?._count._all ?? 0,
        messageCountToday: messagesByBusiness.get(business.id) ?? 0,
        lastActivityAt: conversation?._max.last_message_at?.toISOString() ?? null,
        channels: channelsByBusiness.get(business.id) ?? [],
      };
    });

    rows.sort((left, right) => {
      const leftTime = left.lastActivityAt ? Date.parse(left.lastActivityAt) : 0;
      const rightTime = right.lastActivityAt ? Date.parse(right.lastActivityAt) : 0;
      if (rightTime !== leftTime) {
        return rightTime - leftTime;
      }
      return Date.parse(right.createdAt) - Date.parse(left.createdAt);
    });

    return {
      generatedAt: now.toISOString(),
      totals: {
        businesses: businesses.length,
        conversations: conversationGroups.reduce((sum, row) => sum + row._count._all, 0),
        messagesToday: messageGroups.reduce((sum, row) => sum + row._count._all, 0),
        aiTurns30d: usageTotal._count._all,
        aiCostUsd30d: Number(usageTotal._sum.estimated_cost_usd ?? 0),
      },
      pulse: {
        activeNow,
        humanRequired,
        hotLeads,
        ordersPending,
      },
      series: fillDailySeries(since14d, toCountMap(recentMessages), toCountMap(recentAiTurns)),
      feed: feedRows.map((conversation) => ({
        id: conversation.id,
        businessId: conversation.business.id,
        businessName: conversation.business.name,
        customerName: conversation.customer.name,
        source: conversation.source,
        status: conversation.status,
        preview: conversation.last_message_preview,
        lastMessageAt: conversation.last_message_at?.toISOString() ?? null,
        leadTemperature: conversation.lead_temperature,
      })),
      businesses: rows,
    };
  }

  async business(businessId: string): Promise<PlatformBusinessDetail> {
    const business = await this.prisma.business.findFirst({
      where: { id: businessId, deleted_at: null },
      include: {
        subscription: { include: { plan: true } },
        onboarding: true,
        members: {
          where: { removed_at: null },
          include: { user: true, role: true },
        },
        channel_accounts: {
          select: { channel: true, display_name: true, status: true },
        },
      },
    });
    if (!business) {
      throw new NotFoundException({
        error: { code: "not_found", message: "Business not found" },
      });
    }

    const now = new Date();
    const [products, customers, conversations, orders, recent, pendingInvites] = await Promise.all([
      this.prisma.product.count({ where: { business_id: businessId } }),
      this.prisma.customer.count({ where: { business_id: businessId, is_test: false } }),
      this.prisma.conversation.count({ where: { business_id: businessId, is_test: false } }),
      this.prisma.order.count({ where: { business_id: businessId, is_test: false } }),
      this.prisma.conversation.findMany({
        where: { business_id: businessId, is_test: false },
        orderBy: { last_message_at: "desc" },
        take: 8,
        include: { customer: { select: { name: true } } },
      }),
      this.prisma.invitation.findMany({
        where: {
          OR: [{ business_id: businessId }, { organizationId: businessId }],
          status: "pending",
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      id: business.id,
      name: business.name,
      industry: business.industry,
      country: business.country,
      currency: business.currency,
      language: business.default_language,
      timezone: business.timezone,
      createdAt: business.created_at.toISOString(),
      planCode: business.subscription?.plan.code ?? null,
      planName: business.subscription?.plan.name ?? null,
      subscriptionStatus: business.subscription?.status ?? null,
      counts: { products, customers, conversations, orders },
      onboarding: business.onboarding
        ? {
            businessCreated: business.onboarding.business_created,
            channelConnected: business.onboarding.channel_connected,
            productsImported: business.onboarding.products_imported,
            aiConfigured: business.onboarding.ai_configured,
            playgroundPassed: business.onboarding.playground_passed,
            approvalTrialPassed: business.onboarding.approval_trial_passed,
            handoffAcknowledged: business.onboarding.handoff_acknowledged,
            aiActivated: business.onboarding.ai_activated,
          }
        : null,
      members: business.members.map((member) => ({
        userId: member.user.id,
        name: member.user.name,
        email: member.user.email,
        role: member.role.name,
        twoFactorEnabled: Boolean(member.user.twoFactorEnabled),
      })),
      pendingInvitations: pendingInvites.map(toPendingInvitationDto),
      channels: business.channel_accounts.map((account) => ({
        channel: account.channel,
        displayName: account.display_name,
        status: account.status,
      })),
      recentConversations: recent.map((conversation) => ({
        id: conversation.id,
        customerName: conversation.customer.name,
        source: conversation.source,
        status: conversation.status,
        preview: conversation.last_message_preview,
        lastMessageAt: conversation.last_message_at?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Break-glass operator MFA reset: clears TOTP credentials/backup codes,
   * disables twoFactorEnabled, revokes all active sessions, records a mandatory
   * audit trail entry, and publishes real-time session revocation.
   */
  async resetMemberMfa(
    businessId: string,
    targetUserId: string,
    actorUserId: string,
    rawBody: unknown,
    idempotencyKey: string,
  ): Promise<ResetMemberMfaResponse> {
    const parsed = ResetMemberMfaSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw toValidationException(parsed.error);
    }

    if (targetUserId === actorUserId) {
      throw new ForbiddenException({
        error: {
          code: "forbidden",
          message: "Break-glass MFA reset is not permitted for self or platform operators",
        },
      });
    }

    const { reason } = parsed.data;
    const scopedKey = `platform:mfa-reset:${targetUserId}:${idempotencyKey}`;
    const requestHash = crypto
      .createHash("sha256")
      .update(JSON.stringify({ businessId, targetUserId, reason }))
      .digest("hex");

    const existingIdempotency = await this.prisma.idempotencyKey.findUnique({
      where: {
        business_id_key: {
          business_id: businessId,
          key: scopedKey,
        },
      },
    });

    if (existingIdempotency) {
      if (existingIdempotency.request_hash !== requestHash) {
        throw new ConflictException({
          error: {
            code: "idempotency_key_conflict",
            message: "Idempotency key already used with different payload",
          },
        });
      }
      if (existingIdempotency.response_body) {
        return existingIdempotency.response_body as unknown as ResetMemberMfaResponse;
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const activeBusiness = await tx.business.findFirst({
        where: {
          id: businessId,
          deleted_at: null,
        },
        select: { id: true },
      });

      if (!activeBusiness) {
        throw new NotFoundException({
          error: {
            code: "not_found",
            message: "Active business not found",
          },
        });
      }

      const authoritativeMember = await tx.member.findFirst({
        where: {
          organizationId: businessId,
          userId: targetUserId,
        },
        select: { id: true },
      });

      const membership = await tx.businessMember.findFirst({
        where: {
          business_id: businessId,
          user_id: targetUserId,
          removed_at: null,
        },
        include: {
          user: {
            select: {
              id: true,
              twoFactorEnabled: true,
              platform_admin: true,
            },
          },
        },
      });

      if (!authoritativeMember || !membership) {
        throw new NotFoundException({
          error: {
            code: "not_found",
            message: "Active business membership not found for user",
          },
        });
      }

      if (targetUserId === actorUserId || membership.user.platform_admin) {
        throw new ForbiddenException({
          error: {
            code: "forbidden",
            message: "Break-glass MFA reset is not permitted for self or platform operators",
          },
        });
      }

      await tx.twoFactor.deleteMany({
        where: { userId: targetUserId },
      });

      await tx.user.update({
        where: { id: targetUserId },
        data: { twoFactorEnabled: false },
      });

      const deletedSessions = await tx.session.deleteMany({
        where: { userId: targetUserId },
      });

      const response: ResetMemberMfaResponse = {
        reset: true,
        businessId,
        userId: targetUserId,
        sessionsRevoked: deletedSessions.count,
      };

      if (this.auditService) {
        await this.auditService.record(
          {
            business_id: businessId,
            actor_user_id: actorUserId,
            action: "operator.member.mfa_reset",
            entity_type: "business_member",
            entity_id: membership.id,
            payload: {
              before: {
                userId: targetUserId,
                twoFactorEnabled: Boolean(membership.user.twoFactorEnabled),
              },
              after: {
                userId: targetUserId,
                twoFactorEnabled: false,
              },
              reason,
            },
          },
          tx,
        );
      }

      await tx.idempotencyKey.create({
        data: {
          business_id: businessId,
          key: scopedKey,
          request_hash: requestHash,
          response_status: 200,
          response_body: response as unknown as Prisma.InputJsonValue,
          expires_at: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        },
      });

      return response;
    });

    await publishAuthRevocation({
      type: "mfa_changed",
      userId: targetUserId,
    });

    return result;
  }
}

const SERIES_TABLES = {
  messages: true,
  ai_usage: true,
} as const;

type DayCount = { day: string; count: number };

/**
 * Counts rows per local calendar day. Callers pass a fixed table key, and each
 * key maps to its own query so a request cannot choose the SQL identifier.
 */
function countByLocalDay(
  db: PrismaClient,
  table: keyof typeof SERIES_TABLES,
  since: Date,
): Promise<DayCount[]> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (table === "ai_usage") {
    return db.$queryRaw<DayCount[]>`
      SELECT to_char(created_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS count
      FROM ai_usage
      WHERE created_at >= ${since}
      GROUP BY 1
    `;
  }
  return db.$queryRaw<DayCount[]>`
    SELECT to_char(created_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS count
    FROM messages
    WHERE created_at >= ${since}
    GROUP BY 1
  `;
}
