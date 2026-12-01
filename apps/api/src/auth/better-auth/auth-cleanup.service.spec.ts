import { AuthCleanupService, purgeExpiredAuthRecords } from "./auth-cleanup.service";

describe("AuthCleanupService", () => {
  it("purges expired sessions and verification tokens older than now", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const mockPrisma = {
      session: {
        deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      verification: {
        deleteMany: jest.fn().mockResolvedValue({ count: 5 }),
      },
    };

    const result = await purgeExpiredAuthRecords(mockPrisma as never, now);
    expect(result).toEqual({ deletedSessions: 3, deletedVerifications: 5 });
    expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: now } },
    });
    expect(mockPrisma.verification.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: now } },
    });
  });

  it("handles cleanup errors gracefully without throwing", async () => {
    const mockPrisma = {
      session: {
        deleteMany: jest.fn().mockRejectedValue(new Error("DB unavailable")),
      },
      verification: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const service = new AuthCleanupService(mockPrisma as never);
    await expect(service.runCleanup()).resolves.toEqual({
      deletedSessions: 0,
      deletedVerifications: 0,
    });
  });
});
