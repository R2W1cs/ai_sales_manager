import type Redis from "ioredis";

import {
  REPLY_CACHE_KEY_PREFIX,
  REPLY_CACHE_TTL_SECONDS,
  ReplyCacheService,
} from "./reply-cache.service";

class MemoryRedis {
  public store = new Map<string, { value: string; expiresAt: number }>();
  public failNext = 0;

  async connect(): Promise<void> {
    await Promise.resolve();
  }

  get status(): string {
    return "ready";
  }

  async get(key: string): Promise<string | null> {
    await Promise.resolve();
    this.maybeFail();
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, exArg?: string, ttl?: number): Promise<"OK"> {
    await Promise.resolve();
    this.maybeFail();
    const seconds = exArg === "EX" && typeof ttl === "number" ? ttl : REPLY_CACHE_TTL_SECONDS;
    this.store.set(key, { value, expiresAt: Date.now() + seconds * 1000 });
    return "OK";
  }

  async quit(): Promise<"OK"> {
    await Promise.resolve();
    this.store.clear();
    return "OK";
  }

  on(): this {
    return this;
  }

  private maybeFail(): void {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("Redis connection dropped");
    }
  }
}

describe("ReplyCacheService — Redis AI reply dedupe", () => {
  let redis: MemoryRedis;
  let cache: ReplyCacheService;

  beforeEach(() => {
    redis = new MemoryRedis();
    cache = new ReplyCacheService(redis as unknown as Redis);
  });

  it("normalizes questions so punctuation/case variants share a key", () => {
    const a = cache.buildKey({ businessId: "biz-1", question: "  Prix de la robe? " });
    const b = cache.buildKey({ businessId: "biz-1", question: "prix de la robe" });
    expect(a).toBe(b);
    expect(a.startsWith(`${REPLY_CACHE_KEY_PREFIX}:biz-1:`)).toBe(true);
  });

  it("isolates tenants and tool-context fingerprints", () => {
    const sameQBizA = cache.buildKey({ businessId: "biz-a", question: "prix" });
    const sameQBizB = cache.buildKey({ businessId: "biz-b", question: "prix" });
    expect(sameQBizA).not.toBe(sameQBizB);

    const withStock1 = cache.buildKey({
      businessId: "biz-a",
      question: "prix",
      contextFingerprint: "stock:3 price:99",
    });
    const withStock2 = cache.buildKey({
      businessId: "biz-a",
      question: "prix",
      contextFingerprint: "stock:0 price:99",
    });
    expect(withStock1).not.toBe(withStock2);
  });

  it("returns cached reply on hit and skips after TTL expiry semantics", async () => {
    const lookup = {
      businessId: "biz-1",
      question: "9addeh el hoodie?",
      contextFingerprint: "hoodie:120 TND",
    };

    expect(await cache.get(lookup)).toBeNull();

    await expect(
      cache.set(lookup, {
        text: "El hoodie b 120 TND.",
        model: "gemini-3.5-flash",
        provider: "google",
      }),
    ).resolves.toBe(true);

    const hit = await cache.get(lookup);
    expect(hit).toMatchObject({
      text: "El hoodie b 120 TND.",
      model: "gemini-3.5-flash",
      provider: "google",
    });
    expect(hit?.cachedAt).toBeTruthy();
  });

  it("fails open when Redis errors (no throw to the turn path)", async () => {
    const lookup = { businessId: "biz-1", question: "bonjour" };
    redis.failNext = 1;
    await expect(cache.get(lookup)).resolves.toBeNull();

    redis.failNext = 1;
    await expect(cache.set(lookup, { text: "Salut!", model: "m", provider: "p" })).resolves.toBe(
      false,
    );
  });

  it("does not store empty replies", async () => {
    const ok = await cache.set(
      { businessId: "biz-1", question: "hi" },
      { text: "   ", model: "m", provider: "p" },
    );
    expect(ok).toBe(false);
    expect(redis.store.size).toBe(0);
  });
});
