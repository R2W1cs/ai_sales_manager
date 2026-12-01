import * as crypto from "node:crypto";

import { ConflictException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@prisma/client";

import {
  CANONICAL_PLANS,
  ProvisionBusinessSchema,
  ReissueOwnerInvitationSchema,
  type MemberRole,
  type PlatformPendingInvitationDto,
  type ProvisionBusinessResponse,
  type ReissueOwnerInvitationResponse,
} from "@app/shared";
import { env } from "@app/shared/server";

import { EmailService, emailService as defaultEmailService } from "../auth";
import { AuditService, BusinessesService } from "../businesses";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { toValidationException } from "../platform/core/errors";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PlatformOperatorActor {
  id: string;
  name?: string | null;
}

export function buildPlatformInviteUrl(invitationId: string): string {
  const frontendUrl = (env.PUBLIC_APP_URL || env.CORS_ORIGIN || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
  return `${frontendUrl}/invite?token=${encodeURIComponent(invitationId)}`;
}

export function normalizeMemberRole(role: string | null | undefined): MemberRole {
  if (role === "owner" || role === "admin" || role === "employee") {
    return role;
  }
  return "employee";
}

export function toPendingInvitationDto(inv: {
  id: string;
  email: string;
  role: string | null;
  expiresAt: Date;
  createdAt: Date;
}): PlatformPendingInvitationDto {
  return {
    id: inv.id,
    email: inv.email,
    role: normalizeMemberRole(inv.role),
    expiresAt: inv.expiresAt.toISOString(),
    createdAt: inv.createdAt.toISOString(),
    inviteUrl: buildPlatformInviteUrl(inv.id),
  };
}

function hashPayload(payload: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload ?? null))
    .digest("hex");
}

@Injectable()
export class PlatformProvisioningService {
  private readonly prisma: PrismaClient;
  private readonly businessesService: BusinessesService;
  private readonly emailService: EmailService;

  constructor(
    @Optional() businessesService?: BusinessesService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() emailServiceOverride?: EmailService,
    @Optional() prismaClient?: PrismaClient,
  ) {
    this.prisma = prismaClient ?? prisma;
    this.businessesService = businessesService ?? new BusinessesService(this.prisma);
    this.emailService = emailServiceOverride ?? defaultEmailService;
  }

  private async checkIdempotency<T>(
    key: string,
    requestHash: string,
    businessId?: string,
  ): Promise<T | null> {
    const existing = businessId
      ? await this.prisma.idempotencyKey.findUnique({
          where: { business_id_key: { business_id: businessId, key } },
        })
      : await this.prisma.idempotencyKey.findFirst({
          where: { key },
        });

    if (!existing) {
      return null;
    }

    if (existing.request_hash !== requestHash) {
      throw new ConflictException({
        error: {
          code: "idempotency_key_conflict",
          message: "Idempotency key already used with different payload",
        },
      });
    }

    return existing.response_body ? (existing.response_body as unknown as T) : null;
  }

  private async saveIdempotency(
    tx: Prisma.TransactionClient,
    businessId: string,
    key: string,
    requestHash: string,
    status: number,
    responseBody: unknown,
  ): Promise<void> {
    await tx.idempotencyKey.create({
      data: {
        business_id: businessId,
        key,
        request_hash: requestHash,
        response_status: status,
        response_body: responseBody as Prisma.InputJsonValue,
        expires_at: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
      },
    });
  }

  private async recordAudit(
    tx: Prisma.TransactionClient,
    params: {
      businessId: string;
      actorUserId: string;
      action: string;
      entityType: string;
      entityId: string;
      after: Record<string, unknown>;
    },
  ): Promise<void> {
    if (!this.auditService) return;
    await this.auditService.record(
      {
        business_id: params.businessId,
        actor_user_id: params.actorUserId,
        action: params.action,
        entity_type: params.entityType,
        entity_id: params.entityId,
        payload: { after: params.after },
      },
      tx,
    );
  }

  private async finalizeOwnerInvite<T extends { inviteUrl: string; emailSent: boolean }>(params: {
    businessId: string;
    businessName: string;
    ownerEmail: string;
    inviterName: string;
    idempotencyKey: string;
    committedResponse: T;
  }): Promise<T> {
    let emailSent = false;
    try {
      emailSent = await this.emailService.sendOrganizationInvitationEmail({
        to: params.ownerEmail,
        organizationName: params.businessName,
        inviterName: params.inviterName,
        inviteLink: params.committedResponse.inviteUrl,
        role: "owner",
      });
    } catch (err) {
      logger.warn(
        { err, businessId: params.businessId },
        "Failed to send platform owner invitation email",
      );
      emailSent = false;
    }

    const finalResponse: T = { ...params.committedResponse, emailSent };

    if (emailSent) {
      try {
        await this.prisma.idempotencyKey.updateMany({
          where: {
            business_id: params.businessId,
            key: params.idempotencyKey,
          },
          data: {
            response_body: finalResponse as unknown as Prisma.InputJsonValue,
          },
        });
      } catch (err) {
        logger.warn(
          { err, businessId: params.businessId },
          "Failed to update cached idempotency response with emailSent status",
        );
      }
    }

    return finalResponse;
  }

  /**
   * Provisions a complete pilot client workspace (Business, Organization, Plan + active Subscription,
   * starter AI agent & rules, BusinessOnboarding, and a pending 7-day owner Invitation) atomically,
   * then sends the invitation email and returns the copyable inviteUrl.
   */
  async provisionBusiness(
    operator: PlatformOperatorActor,
    rawDto: unknown,
    idempotencyKey: string,
  ): Promise<ProvisionBusinessResponse> {
    const parseResult = ProvisionBusinessSchema.safeParse(rawDto);
    if (!parseResult.success) {
      throw toValidationException(parseResult.error);
    }

    const dto = parseResult.data;
    const requestHash = hashPayload(dto);
    const cached = await this.checkIdempotency<ProvisionBusinessResponse>(
      idempotencyKey,
      requestHash,
    );
    if (cached) {
      return cached;
    }

    const canonicalPlan = CANONICAL_PLANS[dto.planCode];
    const now = new Date();
    const periodEnd = new Date(now.getTime() + dto.trialDays * DAY_MS);
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);

    const committed = await this.prisma.$transaction(async (tx) => {
      const plan = await tx.plan.upsert({
        where: { code: canonicalPlan.code },
        update: {
          name: canonicalPlan.name,
          limits: canonicalPlan.limits as unknown as Prisma.InputJsonValue,
        },
        create: {
          code: canonicalPlan.code,
          name: canonicalPlan.name,
          limits: canonicalPlan.limits as unknown as Prisma.InputJsonValue,
        },
      });

      const ownerRoleId = await this.businessesService.ensureSystemOwnerRoleInTx(tx);
      const { business } = await this.businessesService.initializeWorkspaceInTx(tx, {
        name: dto.name,
        industry: dto.industry,
        country: dto.country,
        defaultLanguage: dto.defaultLanguage,
        timezone: dto.timezone,
        currency: dto.currency,
      });

      const subscription = await tx.subscription.create({
        data: {
          business_id: business.id,
          plan_id: plan.id,
          status: "active",
          period_start: now,
          period_end: periodEnd,
          provider: "manual",
          provider_ref: "pilot_provisioned",
        },
      });

      const invitation = await tx.invitation.create({
        data: {
          organizationId: business.id,
          business_id: business.id,
          email: dto.ownerEmail,
          role: "owner",
          role_id: ownerRoleId,
          inviterId: operator.id,
          invited_by_user_id: operator.id,
          expiresAt,
          status: "pending",
        },
      });

      const responseWithoutEmailStatus: ProvisionBusinessResponse = {
        business: {
          id: business.id,
          name: business.name,
          industry: business.industry,
          country: business.country,
          currency: business.currency,
          language: business.default_language,
          timezone: business.timezone,
          createdAt: business.created_at.toISOString(),
        },
        subscription: {
          planCode: plan.code,
          planName: plan.name,
          status: subscription.status,
          periodEnd: subscription.period_end.toISOString(),
        },
        invitation: toPendingInvitationDto(invitation),
        inviteUrl: buildPlatformInviteUrl(invitation.id),
        emailSent: false,
      };

      await this.recordAudit(tx, {
        businessId: business.id,
        actorUserId: operator.id,
        action: "platform.business.provision",
        entityType: "business",
        entityId: business.id,
        after: {
          planCode: plan.code,
          industry: business.industry,
          country: business.country,
          invitationId: invitation.id,
        },
      });

      await this.saveIdempotency(
        tx,
        business.id,
        idempotencyKey,
        requestHash,
        201,
        responseWithoutEmailStatus,
      );

      return responseWithoutEmailStatus;
    });

    return this.finalizeOwnerInvite({
      businessId: committed.business.id,
      businessName: committed.business.name,
      ownerEmail: committed.invitation.email,
      inviterName: operator.name || "AI Sales Platform",
      idempotencyKey,
      committedResponse: committed,
    });
  }

  /**
   * Reissues or updates the pending `owner` invitation for a store while it still has
   * zero active `owner` members. Rejects with 409 Conflict once an owner has joined or
   * if the target email already holds a non-owner or accepted invitation.
   */
  async reissueOwnerInvitation(
    businessId: string,
    operator: PlatformOperatorActor,
    rawDto: unknown,
    idempotencyKey: string,
  ): Promise<ReissueOwnerInvitationResponse> {
    const parseResult = ReissueOwnerInvitationSchema.safeParse(rawDto);
    if (!parseResult.success) {
      throw toValidationException(parseResult.error);
    }

    const dto = parseResult.data;
    const requestHash = hashPayload({ businessId, ...dto });
    const cached = await this.checkIdempotency<ReissueOwnerInvitationResponse>(
      idempotencyKey,
      requestHash,
      businessId,
    );
    if (cached) {
      return cached;
    }

    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    const committed = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId}))`;
      }

      const business = await tx.business.findFirst({
        where: { id: businessId, deleted_at: null },
        select: { id: true, name: true },
      });

      if (!business) {
        throw new NotFoundException({
          error: { code: "not_found", message: "Business not found" },
        });
      }

      const activeOwnerCount = await tx.member.count({
        where: { organizationId: businessId, role: "owner" },
      });

      if (activeOwnerCount > 0) {
        throw new ConflictException({
          error: {
            code: "conflict",
            message: "Business already has an active owner",
          },
        });
      }

      const existingForEmail = await tx.invitation.findFirst({
        where: {
          email: dto.ownerEmail,
          OR: [{ business_id: businessId }, { organizationId: businessId }],
        },
      });

      if (
        existingForEmail &&
        (existingForEmail.role !== "owner" ||
          existingForEmail.status === "accepted" ||
          existingForEmail.accepted_at !== null)
      ) {
        throw new ConflictException({
          error: {
            code: "conflict",
            message: "An existing non-owner or accepted invitation already exists for this email",
          },
        });
      }

      const ownerRoleId = await this.businessesService.ensureSystemOwnerRoleInTx(tx);

      await tx.organization.upsert({
        where: { id: businessId },
        update: { name: business.name },
        create: {
          id: businessId,
          name: business.name,
        },
      });

      await tx.invitation.deleteMany({
        where: {
          OR: [{ business_id: businessId }, { organizationId: businessId }],
          status: "pending",
          role: "owner",
          email: { not: dto.ownerEmail },
        },
      });

      const invitation = existingForEmail
        ? await tx.invitation.update({
            where: { id: existingForEmail.id },
            data: {
              organizationId: businessId,
              business_id: businessId,
              role: "owner",
              role_id: ownerRoleId,
              inviterId: operator.id,
              invited_by_user_id: operator.id,
              expiresAt,
              accepted_at: null,
              status: "pending",
            },
          })
        : await tx.invitation.create({
            data: {
              organizationId: businessId,
              business_id: businessId,
              email: dto.ownerEmail,
              role: "owner",
              role_id: ownerRoleId,
              inviterId: operator.id,
              invited_by_user_id: operator.id,
              expiresAt,
              status: "pending",
            },
          });

      const responseWithoutEmailStatus: ReissueOwnerInvitationResponse = {
        invitation: toPendingInvitationDto(invitation),
        inviteUrl: buildPlatformInviteUrl(invitation.id),
        emailSent: false,
      };

      await this.recordAudit(tx, {
        businessId,
        actorUserId: operator.id,
        action: "platform.business.owner_invite_reissue",
        entityType: "invitation",
        entityId: invitation.id,
        after: {
          role: "owner",
          invitationId: invitation.id,
        },
      });

      await this.saveIdempotency(
        tx,
        businessId,
        idempotencyKey,
        requestHash,
        200,
        responseWithoutEmailStatus,
      );

      return {
        response: responseWithoutEmailStatus,
        businessName: business.name,
      };
    });

    return this.finalizeOwnerInvite({
      businessId,
      businessName: committed.businessName,
      ownerEmail: committed.response.invitation.email,
      inviterName: operator.name || "AI Sales Platform",
      idempotencyKey,
      committedResponse: committed.response,
    });
  }
}
