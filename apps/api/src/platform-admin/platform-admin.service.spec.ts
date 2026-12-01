import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";

import type { EmailService } from "../auth";
import type { AuditService } from "../businesses";
import { PlatformProvisioningService } from "./platform-provisioning.service";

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
