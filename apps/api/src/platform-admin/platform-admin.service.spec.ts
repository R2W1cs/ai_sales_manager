import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";

import type { EmailService } from "../auth";
import type { AuditService } from "../businesses";
import { PlatformAdminService } from "./platform-admin.service";
import { PlatformProvisioningService } from "./platform-provisioning.service";

const mockPublishAuthRevocation = jest.fn().mockResolvedValue(undefined);
jest.mock("../auth", () => {
  const actual = jest.requireActual<typeof import("../auth")>("../auth");
  return {
    ...actual,
    publishAuthRevocation: (...args: unknown[]) => mockPublishAuthRevocation(...args),
  };
});

describe("PlatformProvisioningService provisioning & owner invite reissue", () => {
  let service: PlatformProvisioningService;
  let emailServiceMock: { sendOrganizationInvitationEmail: jest.Mock };
  let auditServiceMock: { record: jest.Mock };
  let prismaMock: {
    $transaction: jest.Mock;
    $executeRaw: jest.Mock;
    idempotencyKey: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
    plan: { upsert: jest.Mock };
    role: { findFirst: jest.Mock; create: jest.Mock };
    business: { create: jest.Mock; findFirst: jest.Mock };
    organization: { upsert: jest.Mock };
    aiAgent: { create: jest.Mock };
    aiSettings: { create: jest.Mock };
    businessRule: { createMany: jest.Mock };
    businessOnboarding: { create: jest.Mock };
    subscription: { create: jest.Mock };
    invitation: {
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      deleteMany: jest.Mock;
    };
    member: { count: jest.Mock };
  };

  const operator = { id: "op-user-1", name: "Platform Operator" };
  const businessId = "11111111-1111-4111-8111-111111111111";
  const invitationId = "22222222-2222-4222-8222-222222222222";
  const planId = "33333333-3333-4333-8333-333333333333";
  const roleId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    prismaMock = {
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback(prismaMock),
      ),
      $executeRaw: jest.fn().mockResolvedValue(0),
      idempotencyKey: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      plan: {
        upsert: jest.fn().mockResolvedValue({
          id: planId,
          code: "starter",
          name: "Starter",
        }),
      },
      role: {
        findFirst: jest.fn().mockResolvedValue({ id: roleId, name: "owner" }),
        create: jest.fn().mockResolvedValue({ id: roleId, name: "owner" }),
      },
      business: {
        create: jest.fn().mockResolvedValue({
          id: businessId,
          name: "Maison Jasmin",
          industry: "fashion",
          country: "TN",
          currency: "TND",
          default_language: "fr",
          timezone: "Africa/Tunis",
          created_at: new Date("2026-12-01T10:00:00.000Z"),
        }),
        findFirst: jest.fn().mockResolvedValue({
          id: businessId,
          name: "Maison Jasmin",
        }),
      },
      organization: {
        upsert: jest.fn().mockResolvedValue({ id: businessId }),
      },
      aiAgent: {
        create: jest.fn().mockResolvedValue({ id: "agent-1" }),
      },
      aiSettings: {
        create: jest.fn().mockResolvedValue({}),
      },
      businessRule: {
        createMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      businessOnboarding: {
        create: jest.fn().mockResolvedValue({ business_id: businessId }),
      },
      subscription: {
        create: jest.fn().mockResolvedValue({
          status: "active",
          period_end: new Date("2026-12-31T10:00:00.000Z"),
        }),
      },
      invitation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: invitationId,
          email: "owner@maisonjasmin.tn",
          role: "owner",
          expiresAt: new Date("2026-12-08T10:00:00.000Z"),
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
        }),
        update: jest.fn().mockResolvedValue({
          id: invitationId,
          email: "newowner@maisonjasmin.tn",
          role: "owner",
          expiresAt: new Date("2026-12-08T10:00:00.000Z"),
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      member: {
        count: jest.fn().mockResolvedValue(0),
      },
    };

    emailServiceMock = {
      sendOrganizationInvitationEmail: jest.fn().mockResolvedValue(true),
    };
    auditServiceMock = {
      record: jest.fn().mockResolvedValue({}),
    };

    service = new PlatformProvisioningService(
      undefined,
      auditServiceMock as unknown as AuditService,
      emailServiceMock as unknown as EmailService,
      prismaMock as unknown as PrismaClient,
    );
  });

  it("provisions a complete client workspace, owner invite, audit log, and updates idempotency emailSent", async () => {
    const result = await service.provisionBusiness(
      operator,
      {
        name: "Maison Jasmin",
        ownerEmail: "Owner@MaisonJasmin.tn",
        planCode: "starter",
        defaultLanguage: "fr",
      },
      "idem-prov-1",
    );

    expect(result.business).toMatchObject({
      id: businessId,
      name: "Maison Jasmin",
      country: "TN",
      currency: "TND",
      language: "fr",
    });
    expect(result.subscription).toMatchObject({
      planCode: "starter",
      planName: "Starter",
      status: "active",
    });
    expect(result.invitation.email).toBe("owner@maisonjasmin.tn");
    expect(result.invitation.role).toBe("owner");
    expect(result.inviteUrl).toContain(`/invite?token=${invitationId}`);
    expect(result.emailSent).toBe(true);

    expect(prismaMock.idempotencyKey.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { business_id: businessId, key: "idem-prov-1" },
        data: {
          response_body: expect.objectContaining({ emailSent: true }),
        },
      }),
    );
  });

  it("returns emailSent=false and valid inviteUrl when email provider throws", async () => {
    emailServiceMock.sendOrganizationInvitationEmail.mockRejectedValueOnce(new Error("SMTP down"));

    const result = await service.provisionBusiness(
      operator,
      {
        name: "Maison Jasmin",
        ownerEmail: "owner@maisonjasmin.tn",
      },
      "idem-prov-email-fail",
    );

    expect(result.emailSent).toBe(false);
    expect(result.inviteUrl).toContain(`/invite?token=${invitationId}`);
    expect(prismaMock.idempotencyKey.updateMany).not.toHaveBeenCalled();
  });

  it("hashes normalized DTO so equivalent casing/defaults replay cleanly and rejects mismatched payload with 409", async () => {
    const rawPayload = { name: "Maison Jasmin", ownerEmail: " Owner@MaisonJasmin.tn " };
    const normalizedRetry = {
      name: "Maison Jasmin",
      ownerEmail: "owner@maisonjasmin.tn",
      planCode: "starter",
      trialDays: 30,
    };

    const first = await service.provisionBusiness(operator, rawPayload, "idem-replay");
    const requestHash = prismaMock.idempotencyKey.create.mock.calls[0][0].data.request_hash;
    prismaMock.idempotencyKey.findFirst.mockResolvedValueOnce({
      key: "idem-replay",
      request_hash: requestHash,
      response_body: first,
    });

    const replay = await service.provisionBusiness(operator, normalizedRetry, "idem-replay");
    expect(replay).toEqual(first);
    expect(prismaMock.business.create).toHaveBeenCalledTimes(1);

    prismaMock.idempotencyKey.findFirst.mockResolvedValueOnce({
      key: "idem-replay",
      request_hash: requestHash,
      response_body: first,
    });

    await expect(
      service.provisionBusiness(
        operator,
        { name: "Different Store", ownerEmail: "owner@maisonjasmin.tn" },
        "idem-replay",
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("rejects invalid provisioning input with BadRequestException", async () => {
    await expect(
      service.provisionBusiness(operator, { name: "", ownerEmail: "not-an-email" }, "idem-invalid"),
    ).rejects.toThrow(BadRequestException);
  });

  it("reissues owner invitation scoped by business_id idempotency key and updates existing pending owner row", async () => {
    prismaMock.invitation.findFirst.mockResolvedValueOnce({
      id: invitationId,
      role: "owner",
      status: "pending",
      accepted_at: null,
    });

    const result = await service.reissueOwnerInvitation(
      businessId,
      operator,
      { ownerEmail: "NewOwner@MaisonJasmin.tn" },
      "idem-reissue-1",
    );

    expect(prismaMock.idempotencyKey.findUnique).toHaveBeenCalledWith({
      where: { business_id_key: { business_id: businessId, key: "idem-reissue-1" } },
    });
    expect(result.invitation.email).toBe("newowner@maisonjasmin.tn");
    expect(result.invitation.role).toBe("owner");
    expect(result.emailSent).toBe(true);
    expect(prismaMock.invitation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: invitationId },
      }),
    );
  });

  it("rejects owner invitation reissue with 409 Conflict when target email holds an accepted or non-owner invite", async () => {
    prismaMock.invitation.findFirst.mockResolvedValueOnce({
      id: "inv-existing",
      role: "admin",
      status: "accepted",
      accepted_at: new Date(),
    });

    await expect(
      service.reissueOwnerInvitation(
        businessId,
        operator,
        { ownerEmail: "existing@maisonjasmin.tn" },
        "idem-reissue-existing",
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("rejects owner invitation reissue with 409 Conflict when an active owner already exists", async () => {
    prismaMock.member.count.mockResolvedValueOnce(1);

    await expect(
      service.reissueOwnerInvitation(
        businessId,
        operator,
        { ownerEmail: "other@maisonjasmin.tn" },
        "idem-reissue-conflict",
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("rejects owner invitation reissue with 404 NotFound when business does not exist", async () => {
    prismaMock.business.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.reissueOwnerInvitation(
        businessId,
        operator,
        { ownerEmail: "other@maisonjasmin.tn" },
        "idem-reissue-missing",
      ),
    ).rejects.toThrow(NotFoundException);
  });
});

describe("PlatformAdminService break-glass MFA reset", () => {
  const businessId = "11111111-1111-4111-8111-111111111111";
  const membershipId = "55555555-5555-4555-8555-555555555555";
  const targetUserId = "user-target-1";
  const actorUserId = "op-user-1";

  let auditMock: { record: jest.Mock };
  let txMock: {
    business: { findFirst: jest.Mock };
    member: { findFirst: jest.Mock };
    businessMember: { findFirst: jest.Mock };
    twoFactor: { deleteMany: jest.Mock };
    user: { update: jest.Mock };
    session: { deleteMany: jest.Mock };
    idempotencyKey: { create: jest.Mock };
  };
  let prismaMock: {
    $transaction: jest.Mock;
    idempotencyKey: { findUnique: jest.Mock };
  };
  let adminService: PlatformAdminService;

  beforeEach(() => {
    mockPublishAuthRevocation.mockClear();
    auditMock = { record: jest.fn().mockResolvedValue({}) };
    txMock = {
      business: { findFirst: jest.fn().mockResolvedValue({ id: businessId }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: "member-row-1" }) },
      businessMember: {
        findFirst: jest.fn().mockResolvedValue({
          id: membershipId,
          business_id: businessId,
          user_id: targetUserId,
          user: { id: targetUserId, twoFactorEnabled: true, platform_admin: false },
        }),
      },
      twoFactor: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: { update: jest.fn().mockResolvedValue({ id: targetUserId, twoFactorEnabled: false }) },
      session: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      idempotencyKey: { create: jest.fn().mockResolvedValue({}) },
    };
    prismaMock = {
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
      idempotencyKey: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    adminService = new PlatformAdminService(
      auditMock as unknown as AuditService,
      prismaMock as unknown as PrismaClient,
    );
  });

  it("clears TOTP factors, revokes sessions, records audit log using membership.id, and publishes mfa_changed", async () => {
    const res = await adminService.resetMemberMfa(
      businessId,
      targetUserId,
      actorUserId,
      { reason: "Lost hardware authenticator device" },
      "idem-mfa-1",
    );

    expect(res).toEqual({
      reset: true,
      businessId,
      userId: targetUserId,
      sessionsRevoked: 2,
    });
    expect(txMock.twoFactor.deleteMany).toHaveBeenCalledWith({
      where: { userId: targetUserId },
    });
    expect(txMock.user.update).toHaveBeenCalledWith({
      where: { id: targetUserId },
      data: { twoFactorEnabled: false },
    });
    expect(txMock.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: targetUserId },
    });
    expect(auditMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: businessId,
        actor_user_id: actorUserId,
        action: "operator.member.mfa_reset",
        entity_type: "business_member",
        entity_id: membershipId,
        payload: expect.objectContaining({
          reason: "Lost hardware authenticator device",
        }),
      }),
      txMock,
    );
    expect(mockPublishAuthRevocation).toHaveBeenCalledWith({
      type: "mfa_changed",
      userId: targetUserId,
    });
  });

  it("replays stored response on duplicate idempotency key with identical payload", async () => {
    const cached = {
      reset: true,
      businessId,
      userId: targetUserId,
      sessionsRevoked: 2,
    };
    const res1 = await adminService.resetMemberMfa(
      businessId,
      targetUserId,
      actorUserId,
      { reason: "Lost authenticator" },
      "idem-mfa-replay",
    );
    expect(res1.reset).toBe(true);

    const savedHash = txMock.idempotencyKey.create.mock.calls[0][0].data.request_hash;
    prismaMock.idempotencyKey.findUnique.mockResolvedValueOnce({
      request_hash: savedHash,
      response_body: cached,
    });

    const res2 = await adminService.resetMemberMfa(
      businessId,
      targetUserId,
      actorUserId,
      { reason: "Lost authenticator" },
      "idem-mfa-replay",
    );
    expect(res2).toEqual(cached);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("rejects short reason with 400 and missing membership with 404", async () => {
    await expect(
      adminService.resetMemberMfa(
        businessId,
        targetUserId,
        actorUserId,
        { reason: "no" },
        "idem-short",
      ),
    ).rejects.toThrow(BadRequestException);

    txMock.businessMember.findFirst.mockResolvedValueOnce(null);
    await expect(
      adminService.resetMemberMfa(
        businessId,
        targetUserId,
        actorUserId,
        { reason: "Verified identity via phone" },
        "idem-missing",
      ),
    ).rejects.toThrow(NotFoundException);

    txMock.business.findFirst.mockResolvedValueOnce(null);
    await expect(
      adminService.resetMemberMfa(
        businessId,
        targetUserId,
        actorUserId,
        { reason: "Verified identity via phone" },
        "idem-soft-deleted",
      ),
    ).rejects.toThrow(NotFoundException);

    txMock.member.findFirst.mockResolvedValueOnce(null);
    await expect(
      adminService.resetMemberMfa(
        businessId,
        targetUserId,
        actorUserId,
        { reason: "Verified identity via phone" },
        "idem-no-member",
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it("blocks self-reset and resetting another platform operator with 403 Forbidden", async () => {
    await expect(
      adminService.resetMemberMfa(
        businessId,
        actorUserId,
        actorUserId,
        { reason: "Self reset attempt should fail" },
        "idem-self-reset",
      ),
    ).rejects.toThrow(ForbiddenException);

    txMock.businessMember.findFirst.mockResolvedValueOnce({
      id: membershipId,
      business_id: businessId,
      user_id: targetUserId,
      user: { id: targetUserId, twoFactorEnabled: true, platform_admin: true },
    });
    await expect(
      adminService.resetMemberMfa(
        businessId,
        targetUserId,
        actorUserId,
        { reason: "Operator reset attempt should fail" },
        "idem-op-reset",
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
