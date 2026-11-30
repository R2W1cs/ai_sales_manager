import { createHash } from "node:crypto";

import { Injectable, Logger, Optional, type OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";

import { env } from "@app/shared/server";

/** Default TTL: 30 minutes — short enough that catalog/price drift refreshes soon. */
export const REPLY_CACHE_TTL_SECONDS = 30 * 60;
export const REPLY_CACHE_KEY_PREFIX = "ai:reply_cache:v1";

export interface CachedReply {
  text: string;
  model: string;
  provider: string;
  cachedAt: string;
}

export interface ReplyCacheLookup {
  businessId: string;
  question: string;
  /** Fingerprint of tool/catalog context so price/stock changes bust the cache. */
  contextFingerprint?: string;
}

/**
 * Redis cache for identical customer questions within a tenant.
 * Cache hit → skip LLM API cost. Fail-open if Redis is down.
 */
@Injectable()
export class ReplyCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(ReplyCacheService.name);
  private redis: Redis | null = null;
  private readonly isOwnedClient: boolean;

  constructor(@Optional() redisClient?: Redis) {
    if (redisClient) {
      this.redis = redisClient;
      this.isOwnedClient = false;
      return;
    }

    this.isOwnedClient = true;
    try {
      const redisUrl = env.REDIS_URL;
      if (typeof redisUrl === "string" && redisUrl.length > 0) {
        this.redis = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });
      } else if (env.REDIS_HOST && env.REDIS_PORT) {
        this.redis = new Redis({
          host: env.REDIS_HOST,
          port: env.REDIS_PORT,
          password: env.REDIS_PASSWORD,
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });
      }
      this.redis?.on("error", (err) => {
        this.logger.warn(`Redis reply-cache connection error: ${err.message}`);
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to initialize Redis for ReplyCacheService: ${message}`);
      this.redis = null;
    }
  }

  /** Lowercase, strip punctuation, collapse whitespace so "Prix ?" and "prix?" share a key. */
  normalizeQuestion(question: string): string {
    return question
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  buildKey(lookup: ReplyCacheLookup): string {
    const normalized = this.normalizeQuestion(lookup.question);
    const context = (lookup.contextFingerprint ?? "").trim();
    const digest = createHash("sha256")
      .update(`${normalized}\n${context}`)
      .digest("hex")
      .slice(0, 32);
    return `${REPLY_CACHE_KEY_PREFIX}:${lookup.businessId}:${digest}`;
  }

  async get(lookup: ReplyCacheLookup): Promise<CachedReply | null> {
    if (!this.redis || !this.normalizeQuestion(lookup.question)) {
      return null;
    }

    const key = this.buildKey(lookup);
    try {
      await this.ensureConnected();
      const raw = await this.redis.get(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CachedReply;
      if (!parsed?.text?.trim()) return null;
      this.logger.debug({ key, businessId: lookup.businessId }, "AI reply cache hit");
      return parsed;
    } catch (err: unknown) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err), key },
        "AI reply cache get failed; continuing without cache",
      );
      return null;
    }
  }

  async set(
    lookup: ReplyCacheLookup,
    reply: Omit<CachedReply, "cachedAt">,
    ttlSeconds = REPLY_CACHE_TTL_SECONDS,
  ): Promise<boolean> {
    if (!this.redis || !reply.text.trim() || !this.normalizeQuestion(lookup.question)) {
      return false;
    }

    const key = this.buildKey(lookup);
    const payload: CachedReply = {
      text: reply.text,
      model: reply.model,
      provider: reply.provider,
      cachedAt: new Date().toISOString(),
    };

    try {
      await this.ensureConnected();
      await this.redis.set(key, JSON.stringify(payload), "EX", Math.max(1, ttlSeconds));
      this.logger.debug(
        { key, businessId: lookup.businessId, ttlSeconds },
        "AI reply cache stored",
      );
      return true;
    } catch (err: unknown) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err), key },
        "AI reply cache set failed; continuing without cache",
      );
      return false;
    }
  }

  private async ensureConnected(): Promise<void> {
    if (!this.redis) return;
    // ioredis status: wait / connecting / connect / ready / close / end
    if (this.redis.status === "wait") {
      await this.redis.connect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.isOwnedClient || !this.redis) return;
    try {
      await this.redis.quit();
    } catch {
      // ignore teardown errors
    }
  }
}
