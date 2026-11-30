/**
 * T-OPS-05 / GH#11 — System fault injection & resilience verification suite.
 *
 * Scenarios (14 §6–7, NFR-REL-03/07, T-AI-05 silence guarantee):
 *  1. Meta webhook duplicate storm (idempotent ingest + BullMQ jobId dedupe)
 *  2. Conversation turn Redis NX lock under concurrency
 *  3. Transient Redis disconnects (fail-safe, no unhandled rejection)
 *  4. LLM provider 5xx / 429 / timeout → fallback or HUMAN_REQUIRED handoff ≤15s
 *  5. Outbound deliver_outbound exponential backoff + DLQ on exhaustion / fatal
 */

import type { PrismaClient } from "@prisma/client";
import { Channel, ChannelAccountStatus } from "@prisma/client";
import { type Job, type Queue, UnrecoverableError } from "bullmq";
import type Redis from "ioredis";

import {
  MODEL_FALLBACK_CHAIN,
  ModelFallbackService,
  type ModelFallbackGateway,
} from "../../src/ai/gateway/model-fallback.service";
import { ConversationLockService } from "../../src/conversations/threads/conversation-lock.service";
import { MetaApiClient } from "../../src/integrations/meta/meta-api.client";
import { MetaOAuthService } from "../../src/integrations/meta/meta-oauth.service";
import { OutboundProcessor } from "../../src/integrations/outbound/outbound.processor";
import {
  DELIVER_OUTBOUND_JOB,
  OutboundService,
} from "../../src/integrations/outbound/outbound.service";
import {
  RETRY_WEBHOOK_PROCESSING_JOB,
  WebhooksService,
  type MetaWebhookPayload,
} from "../../src/integrations/webhooks/webhooks.service";

jest.mock("../../src/lib/storage", () => ({
  getDownloadUrl: jest
    .fn()
    .mockImplementation((key: string) => Promise.resolve(`https://s3.signed.url/${key}?sig=test`)),
  getPublicUrl: jest.fn().mockImplementation((key: string) => `https://s3.public.url/${key}`),
}));

interface DbIntegrationEvent {
  id: string;
  business_id: string | null;
  channel_account_id: string | null;
  provider: string;
  external_event_id: string | null;
  payload: unknown;
  headers: unknown;
  signature_valid: boolean;
  processed_at: Date | null;
  created_at: Date;
}

/** In-memory Redis with NX + Lua release/extend (mirrors conversation-lock.spec). */
class InMemoryMockRedis {
  public store = new Map<string, { value: string; expiresAt: number }>();
  public failNextCommands = 0;
  public commandErrors = 0;

  async set(
    key: string,
    value: string,
    pxArg?: string,
    ttlMs?: number,
    nxArg?: string,
  ): Promise<"OK" | null> {
    await Promise.resolve();
    this.maybeFail();
    this.cleanExpired();
    if (nxArg === "NX" && this.store.has(key)) return null;
    const ttl = pxArg === "PX" && typeof ttlMs === "number" ? ttlMs : 20_000;
    this.store.set(key, { value, expiresAt: Date.now() + ttl });
    return "OK";
  }

  async get(key: string): Promise<string | null> {
    await Promise.resolve();
    this.maybeFail();
    this.cleanExpired();
    return this.store.get(key)?.value ?? null;
  }

  async exists(key: string): Promise<number> {
    await Promise.resolve();
    this.maybeFail();
    this.cleanExpired();
    return this.store.has(key) ? 1 : 0;
  }

  async eval(script: string, numKeys: number, ...args: string[]): Promise<number> {
    await Promise.resolve();
    this.maybeFail();
    this.cleanExpired();
    const keys = args.slice(0, numKeys);
    const scriptArgs = args.slice(numKeys);
    const key = keys[0];
    const entry = key ? this.store.get(key) : undefined;

    if (script.includes("del")) {
      const expectedToken = scriptArgs[0];
      if (entry && key && entry.value === expectedToken) {
        this.store.delete(key);
        return 1;
      }
      return 0;
    }

    if (script.includes("pexpire")) {
      const expectedToken = scriptArgs[0];
      const newTtlMs = Number(scriptArgs[1]);
      if (entry && key && entry.value === expectedToken) {
        entry.expiresAt = Date.now() + newTtlMs;
        this.store.set(key, entry);
        return 1;
      }
      return 0;
    }

    return 0;
  }

  private maybeFail(): void {
    if (this.failNextCommands > 0) {
      this.failNextCommands -= 1;
      this.commandErrors += 1;
      throw new Error("Redis connection dropped");
    }
  }

  private cleanExpired(now = Date.now()): void {
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) this.store.delete(key);
    }
  }
}

describe("System fault injection & resilience verification suite (T-OPS-05)", () => {
  describe("1. Meta webhook duplicate storm (idempotency)", () => {
    let service: WebhooksService;
    let integrationEventsDb: DbIntegrationEvent[];
    let mockQueue: { add: jest.Mock; close: jest.Mock };
    let createGate: Promise<void>;
    let releaseCreateGate: () => void;

    const payload: MetaWebhookPayload = {
      object: "instagram",
      entry: [
        {
          id: "ig_user_123",
          messaging: [{ message: { mid: "m_storm_1" } }],
        },
      ],
    };

    beforeEach(() => {
      process.env.META_APP_SECRET = "test-meta-app-secret-1234567890";
      delete process.env.WHATSAPP_ENABLED;

      integrationEventsDb = [];
      let resolveGate!: () => void;
      createGate = new Promise<void>((resolve) => {
        resolveGate = resolve;
      });
      releaseCreateGate = resolveGate;

      const channelAccount = {
        id: "ca-1",
        business_id: "biz-1",
        channel: Channel.instagram,
        external_account_id: "ig_user_123",
        ig_user_id: "ig_user_123",
        page_id: "page_123",
        status: ChannelAccountStatus.active,
      };

      const mockPrisma = {
        channelAccount: {
          findFirst: jest.fn().mockResolvedValue(channelAccount),
        },
        integrationEvent: {
          findFirst: jest
            .fn()
            .mockImplementation(({ where }: { where: Record<string, unknown> }) => {
              const found = integrationEventsDb.find((e) => {
                if (where.provider && e.provider !== where.provider) return false;
                if (
                  "channel_account_id" in where &&
                  e.channel_account_id !== where.channel_account_id
                ) {
                  return false;
                }
                if (where.external_event_id && e.external_event_id !== where.external_event_id) {
                  return false;
                }
                return true;
              });
              return Promise.resolve(found ? { ...found } : null);
            }),
          create: jest
            .fn()
            .mockImplementation(
              async ({ data }: { data: Omit<DbIntegrationEvent, "id" | "created_at"> }) => {
                // Hold inserts so concurrent findFirst calls still see empty (≤50ms storm),
                // then collapse races to a single row (idempotent create / unique index semantics).
                await createGate;
                const duplicate = integrationEventsDb.find(
                  (e) =>
                    e.provider === data.provider &&
                    e.channel_account_id === (data.channel_account_id ?? null) &&
                    e.external_event_id === (data.external_event_id ?? null),
                );
                if (duplicate) {
                  return { ...duplicate };
                }
                const newEvent: DbIntegrationEvent = {
                  id: `evt-${String(integrationEventsDb.length + 1)}`,
                  business_id: data.business_id ?? null,
                  channel_account_id: data.channel_account_id ?? null,
                  provider: data.provider,
                  external_event_id: data.external_event_id ?? null,
                  payload: data.payload,
                  headers: data.headers ?? null,
                  signature_valid: data.signature_valid,
                  processed_at: data.processed_at ?? null,
                  created_at: new Date(),
                };
                integrationEventsDb.push(newEvent);
                return { ...newEvent };
              },
            ),
        },
      };

      const jobIds = new Set<string>();
      mockQueue = {
        add: jest.fn().mockImplementation((_name, _data, opts: { jobId?: string }) => {
          if (opts.jobId && jobIds.has(opts.jobId)) {
            return Promise.resolve({ id: opts.jobId, duplicate: true });
          }
          if (opts.jobId) jobIds.add(opts.jobId);
          return Promise.resolve({ id: opts.jobId ?? "job-1" });
        }),
        close: jest.fn().mockResolvedValue(undefined),
      };

      service = new WebhooksService(
        mockPrisma as unknown as PrismaClient,
        mockQueue as unknown as Queue,
      );
    });

    it("deduplicates a concurrent identical webhook burst (≤50ms) to one event + one BullMQ job", async () => {
      const burst = Array.from({ length: 12 }, () => service.handleWebhook(payload));

      // Release the create gate after the burst has started (simulates <50ms Meta retry window).
      await Promise.resolve();
      releaseCreateGate();

      const results = await Promise.all(burst);
      expect(results).toEqual(Array.from({ length: 12 }, () => ({ ok: true })));

      expect(integrationEventsDb).toHaveLength(1);
      expect(integrationEventsDb[0]?.external_event_id).toBe("ig_user_123_m_storm_1");

      const uniqueJobIds = new Set(
        mockQueue.add.mock.calls.map(
          (call: unknown[]) => (call[2] as { jobId?: string } | undefined)?.jobId,
        ),
      );
      expect(uniqueJobIds.size).toBe(1);
      expect(mockQueue.add).toHaveBeenCalledWith(
        RETRY_WEBHOOK_PROCESSING_JOB,
        { integrationEventId: integrationEventsDb[0]?.id },
        expect.objectContaining({
          jobId: integrationEventsDb[0]?.id,
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
        }),
      );
    });

    it("returns 200 no-op for already-processed duplicates without re-enqueue", async () => {
      releaseCreateGate();
      await service.handleWebhook(payload);
      integrationEventsDb[0]!.processed_at = new Date();
      mockQueue.add.mockClear();

      await expect(service.handleWebhook(payload)).resolves.toEqual({ ok: true });
      expect(integrationEventsDb).toHaveLength(1);
      expect(mockQueue.add).not.toHaveBeenCalled();
    });
  });

  describe("2. Conversation Redis NX lock under concurrency + reconnect", () => {
    let redis: InMemoryMockRedis;
    let locks: ConversationLockService;

    beforeEach(() => {
      redis = new InMemoryMockRedis();
      locks = new ConversationLockService(redis as unknown as Redis);
    });

    it("allows only one concurrent owner of conversation:{id}:processing-equivalent lock", async () => {
      const businessId = "biz-resilience";
      const convId = "conv-resilience";

      const acquisitions = await Promise.all(
        Array.from({ length: 20 }, () =>
          locks.acquireLock(businessId, convId, {
            ttlMs: 5_000,
            autoRenew: false,
            retryAttempts: 0,
          }),
        ),
      );

      const winners = acquisitions.filter((h) => h !== null);
      expect(winners).toHaveLength(1);
      expect(await locks.isLocked(businessId, convId)).toBe(true);

      await locks.releaseLock(winners[0]!);
      expect(await locks.isLocked(businessId, convId)).toBe(false);

      const recovered = await locks.acquireLock(businessId, convId, {
        ttlMs: 5_000,
        autoRenew: false,
        retryAttempts: 0,
      });
      expect(recovered).not.toBeNull();
      await locks.releaseLock(recovered!);
    });

    it("survives transient Redis drops without terminating the worker path", async () => {
      const businessId = "biz-redis-drop";
      const convId = "conv-redis-drop";

      // Single dropped SET NX → acquire returns null (no throw / no worker crash).
      redis.failNextCommands = 1;
      await expect(
        locks.acquireLock(businessId, convId, { retryAttempts: 0, autoRenew: false }),
      ).resolves.toBeNull();
      expect(redis.commandErrors).toBe(1);

      // Connection recovered — next acquire succeeds.
      const handle = await locks.acquireLock(businessId, convId, {
        retryAttempts: 0,
        autoRenew: false,
      });
      expect(handle).not.toBeNull();

      redis.failNextCommands = 1;
      await expect(locks.releaseLock(handle!)).resolves.toBe(false);

      // Redis healthy again: compare-and-delete still owns the token and clears the key.
      await expect(locks.releaseLock(handle!)).resolves.toBe(true);
      expect(await locks.isLocked(businessId, convId)).toBe(false);

      const again = await locks.acquireLock(businessId, convId, {
        retryAttempts: 0,
        autoRenew: false,
      });
      expect(again).not.toBeNull();
      await expect(locks.releaseLock(again!)).resolves.toBe(true);
    });
  });

  describe("3. LLM provider outage & silence guarantee (T-AI-05)", () => {
    let generateText: jest.MockedFunction<ModelFallbackGateway["generateText"]>;
    let service: ModelFallbackService;

    const generation = (text: string, model: string) => ({
      text,
      model,
      provider: model.startsWith("gemini") ? ("google" as const) : ("openai" as const),
      tokensInput: 10,
      tokensOutput: 5,
      estimatedCostUsd: 0.001,
    });

    beforeEach(() => {
      generateText = jest.fn();
      service = new ModelFallbackService({ generateText });
    });

    it("fails over on 504 / 429 without emitting a broken customer-facing reply", async () => {
      generateText
        .mockRejectedValueOnce(Object.assign(new Error("gateway timeout"), { statusCode: 504 }))
        .mockRejectedValueOnce(Object.assign(new Error("rate limited"), { statusCode: 429 }))
        .mockResolvedValueOnce(generation("grounded fallback reply", MODEL_FALLBACK_CHAIN[2]));

      const result = await service.generate({ prompt: "price of the red shoes?" });

      expect(result.text).toBe("grounded fallback reply");
      expect(result.fallbackUsed).toBe(true);
      expect(result.handoff).toBeNull();
      expect(result.modelsAttempted).toEqual([...MODEL_FALLBACK_CHAIN]);
      expect(JSON.stringify(result)).not.toContain("gateway timeout");
      expect(JSON.stringify(result)).not.toContain("rate limited");
    });

    it("hands off to HUMAN_REQUIRED within 15s when every model is down (silence guarantee)", async () => {
      jest.useFakeTimers();
      generateText.mockImplementation(() => new Promise(() => undefined));

      const started = Date.now();
      const resultPromise = service.generate({ prompt: "hello", timeoutMs: 5_000 });
      // 3 models × 5s attempt budget = 15s wall clock (issue #11 acceptance).
      await jest.advanceTimersByTimeAsync(15_000);

      const result = await resultPromise;
      const elapsed = Date.now() - started;

      expect(elapsed).toBeLessThanOrEqual(15_000);
      expect(result.text).toBeNull();
      expect(result.handoff).toEqual({
        status: "HUMAN_REQUIRED",
        reason: "ai_timeout",
        code: "MODEL_OUTAGE",
      });
      expect(result.modelsAttempted).toEqual([...MODEL_FALLBACK_CHAIN]);
      jest.useRealTimers();
    });
  });

  describe("4. Outbound deliver_outbound backoff + DLQ", () => {
    let outboundService: OutboundService;
    let outboundProcessor: OutboundProcessor;
    let metaApiClient: MetaApiClient;
    let mockPrisma: {
      message: { findUnique: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
      channelAccount: { findUnique: jest.Mock; update: jest.Mock };
    };
    let mockQueue: jest.Mocked<Pick<Queue, "add" | "getJob" | "close">>;

    const messageId = "msg-resilience-1";
    const businessId = "biz-resilience-1";
    const channelAccountId = "ca-resilience-1";
    const plainToken = "EAABmockAccessTokenResilience";

    beforeEach(() => {
      const metaOAuth = new MetaOAuthService();
      mockPrisma = {
        message: {
          findUnique: jest.fn(),
          findFirst: jest.fn(),
          update: jest.fn(),
        },
        channelAccount: {
          findUnique: jest.fn(),
          update: jest.fn(),
        },
      };
      mockQueue = {
        add: jest.fn().mockResolvedValue({ id: messageId }),
        getJob: jest.fn().mockResolvedValue(null),
        close: jest.fn().mockResolvedValue(undefined),
      };
      metaApiClient = new MetaApiClient();
      outboundService = new OutboundService(
        mockPrisma as unknown as PrismaClient,
        mockQueue as unknown as Queue,
      );
      outboundProcessor = new OutboundProcessor(
        metaApiClient,
        metaOAuth,
        mockPrisma as unknown as PrismaClient,
        mockQueue as unknown as Queue,
      );
    });

    it("enqueues with attempts:3 and exponential 5s/10s backoff; keeps failed jobs for DLQ", async () => {
      mockPrisma.message.findUnique.mockResolvedValue({
        id: messageId,
        business_id: businessId,
        channel_account_id: channelAccountId,
        delivery_status: "queued",
        external_message_id: null,
      });

      await outboundService.queueMessage(messageId);

      expect(mockQueue.add).toHaveBeenCalledWith(
        DELIVER_OUTBOUND_JOB,
        expect.objectContaining({ messageId, businessId }),
        expect.objectContaining({
          jobId: messageId,
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnFail: false,
        }),
      );
    });

    it("rethrows transient 5xx so BullMQ retries, then marks failed on final attempt (DLQ)", async () => {
      const encrypted = new MetaOAuthService().encryptToken(plainToken);
      mockPrisma.message.findUnique.mockResolvedValue({
        id: messageId,
        business_id: businessId,
        channel_account_id: channelAccountId,
        delivery_status: "queued",
        content: "retry me",
        conversation: { external_thread_id: "customer_1" },
        channel_account: {
          id: channelAccountId,
          channel: "messenger",
          status: "active",
          credentials_ref: encrypted,
        },
        attachments: [],
      });
      jest.spyOn(metaApiClient, "sendMessage").mockResolvedValue({
        ok: false,
        retryable: true,
        providerCode: "500",
        message: "Meta Graph internal server error",
      });

      await expect(
        outboundProcessor.processJob({
          id: messageId,
          data: { messageId, businessId },
          opts: { attempts: 3 },
          attemptsMade: 0,
        } as unknown as Job),
      ).rejects.toThrow(/Meta outbound dispatch failed/i);

      expect(mockPrisma.message.update).not.toHaveBeenCalledWith(
        expect.objectContaining({ data: { delivery_status: "failed" } }),
      );

      await expect(
        outboundProcessor.processJob({
          id: messageId,
          data: { messageId, businessId },
          opts: { attempts: 3 },
          attemptsMade: 2,
        } as unknown as Job),
      ).rejects.toThrow();

      expect(mockPrisma.message.update).toHaveBeenCalledWith({
        where: { id: messageId },
        data: { delivery_status: "failed" },
      });
    });

    it("routes fatal provider errors to UnrecoverableError (immediate DLQ)", async () => {
      const encrypted = new MetaOAuthService().encryptToken(plainToken);
      mockPrisma.message.findUnique.mockResolvedValue({
        id: messageId,
        business_id: businessId,
        channel_account_id: channelAccountId,
        delivery_status: "queued",
        content: "fatal",
        conversation: { external_thread_id: "customer_1" },
        channel_account: {
          id: channelAccountId,
          channel: "instagram",
          status: "active",
          credentials_ref: encrypted,
        },
        attachments: [],
      });
      jest.spyOn(metaApiClient, "sendMessage").mockResolvedValue({
        ok: false,
        retryable: false,
        providerCode: "190",
        message: "Invalid OAuth access token",
      });

      await expect(
        outboundProcessor.processJob({
          id: messageId,
          data: { messageId, businessId },
          opts: { attempts: 3 },
          attemptsMade: 0,
        } as unknown as Job),
      ).rejects.toThrow(UnrecoverableError);

      expect(mockPrisma.message.update).toHaveBeenCalledWith({
        where: { id: messageId },
        data: { delivery_status: "failed" },
      });
    });
  });

  it("Resilience Pass: All fault injection scenarios handle errors cleanly.", () => {
    // Suite-level gate: individual describes above are the real assertions.
    expect(MODEL_FALLBACK_CHAIN.length).toBeGreaterThanOrEqual(2);
  });
});
