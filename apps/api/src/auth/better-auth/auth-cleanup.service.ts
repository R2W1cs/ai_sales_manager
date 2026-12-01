import { Injectable, type OnModuleDestroy, type OnModuleInit, Optional } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";

import { env } from "@app/shared/server";

import { logger } from "../../lib/logger";
import { prisma as defaultPrisma } from "../../lib/prisma";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Purges expired Better Auth sessions and verification tokens in bounded batches.
 */
export async function purgeExpiredAuthRecords(
  client: Pick<PrismaClient, "session" | "verification"> = defaultPrisma,
  now = new Date(),
): Promise<{ deletedSessions: number; deletedVerifications: number }> {
  const [sessionResult, verificationResult] = await Promise.all([
    client.session.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    client.verification.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
  ]);

  return {
    deletedSessions: sessionResult.count,
    deletedVerifications: verificationResult.count,
  };
}

@Injectable()
export class AuthCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly prisma: PrismaClient;
  private timer: NodeJS.Timeout | null = null;

  constructor(@Optional() prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

  onModuleInit(): void {
    if (env.NODE_ENV === "test") {
      return;
    }
    this.timer = setInterval(() => {
      void this.runCleanup();
    }, CLEANUP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runCleanup(): Promise<{ deletedSessions: number; deletedVerifications: number }> {
    try {
      const result = await purgeExpiredAuthRecords(this.prisma);
      if (result.deletedSessions > 0 || result.deletedVerifications > 0) {
        logger.info(
          {
            event: "auth.cleanup",
            deletedSessions: result.deletedSessions,
            deletedVerifications: result.deletedVerifications,
          },
          "Purged expired auth sessions and verification records",
        );
      }
      return result;
    } catch (err) {
      logger.warn({ err }, "Expired auth record cleanup failed");
      return { deletedSessions: 0, deletedVerifications: 0 };
    }
  }
}
