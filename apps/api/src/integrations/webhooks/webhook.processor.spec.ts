import {
  Channel,
  ChannelAccountStatus,
  ContentType,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageDirection,
  SenderType,
} from "@prisma/client";
import type { Job, Queue } from "bullmq";
import { UnrecoverableError } from "bullmq";

import type { RealtimeService } from "../../realtime";
import { MetaInstagramAdapter } from "../adapters/meta-instagram.adapter";
import { MetaMessengerAdapter } from "../adapters/meta-messenger.adapter";
import { MetaWhatsappAdapter } from "../adapters/meta-whatsapp.adapter";
import { FETCH_INBOUND_MEDIA_JOB, type FetchInboundMediaJobData } from "../media/media.service";
import { NormalizerService } from "../normalizer/normalizer.service";
import {
  type InboundAiJobData,
  PROCESS_INBOUND_AI_JOB,
  WebhookProcessor,
} from "./webhook.processor";
import { RETRY_WEBHOOK_PROCESSING_JOB, type WebhookJobData } from "./webhooks.service";

function makeJob(
  data: WebhookJobData,
  name: string = RETRY_WEBHOOK_PROCESSING_JOB,
): Job<WebhookJobData> {
  return {
    id: "job-1",
    name,
    data,
    attemptsMade: 0,
  } as unknown as Job<WebhookJobData>;
}

function makeMessengerEvent(overrides?: {
  id?: string;
  status?: ChannelAccountStatus;
  mid?: string;
  text?: string;
  attachments?: { type: string; payload: { url: string } }[];
}) {
  return {
    id: overrides?.id ?? "evt-1",
    business_id: "biz-1",
    channel_account_id: "ch-1",
    processed_at: null,
    payload: {
      object: "page",
      entry: [
        {
          id: "1092837465",
          time: 1700000000,
          messaging: [
            {
              sender: { id: "psid_999" },
              recipient: { id: "1092837465" },
              timestamp: 1700000000000,
              message: {
                mid: overrides?.mid ?? "mid.messenger.123",
                ...(overrides?.text !== undefined ? { text: overrides.text } : {}),
                ...(overrides?.attachments ? { attachments: overrides.attachments } : {}),
              },
            },
          ],
        },
      ],
    },
    channel_account: {
      id: "ch-1",
      business_id: "biz-1",
      channel: Channel.messenger,
      status: overrides?.status ?? ChannelAccountStatus.active,
    },
  };
}

describe("WebhookProcessor", () => {
  let normalizer: NormalizerService;
  let realtimeService: RealtimeService;

  beforeEach(() => {
    normalizer = new NormalizerService(
      new MetaInstagramAdapter(),
      new MetaMessengerAdapter(),
      new MetaWhatsappAdapter(),
    );
    realtimeService = {
      emitMessageNew: jest.fn(),
      emitConversationStatusChanged: jest.fn(),
    } as unknown as RealtimeService;
  });

  it("skips non-webhook jobs on the shared integrations queue", async () => {
    const prisma = {} as never;
    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);

    const res = await processor.processJob(
      makeJob({ integrationEventId: "evt-1" }, "fetch_inbound_media"),
    );
    expect(res).toEqual({
      success: true,
      integrationEventId: "evt-1",
      messagesCreated: 0,
      aiJobsEnqueued: 0,
      skipped: true,
      reason: "non_webhook_job",
    });
  });

  it("throws UnrecoverableError when IntegrationEvent is missing", async () => {
    const prisma = {
      integrationEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as never;
    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);

    await expect(
      processor.processJob(makeJob({ integrationEventId: "missing-evt" })),
    ).rejects.toThrow(UnrecoverableError);
  });

  it("skips ingestion when channel_account is not active but marks event processed", async () => {
    const updateMock = jest.fn().mockResolvedValue({});
    const prisma = {
      integrationEvent: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            makeMessengerEvent({ status: ChannelAccountStatus.disconnected, text: "Hello" }),
          ),
        update: updateMock,
      },
      message: { create: jest.fn() },
    } as never;

    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);
    const res = await processor.processJob(makeJob({ integrationEventId: "evt-1" }));

    expect(res.skipped).toBe(true);
    expect(res.reason).toBe("channel_not_active");
    expect((prisma as { message: { create: jest.Mock } }).message.create).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "evt-1" },
      data: { processed_at: expect.any(Date) },
    });
  });

  it("normalizes Messenger text+image payload, updates last_inbound_at, enqueues media & ai_inbound", async () => {
    const channelUpdate = jest.fn().mockResolvedValue({});
    const prisma = {
      integrationEvent: {
        findUnique: jest.fn().mockResolvedValue(
          makeMessengerEvent({
            text: "Prix de cette robe ?",
            attachments: [{ type: "image", payload: { url: "https://cdn.example.com/robe.jpg" } }],
          }),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
      channelAccount: { update: channelUpdate },
      message: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: "msg-in-1",
          business_id: "biz-1",
          conversation_id: "conv-1",
          direction: MessageDirection.inbound,
          sender_type: SenderType.customer,
          content: "Prix de cette robe ?",
          content_type: ContentType.image,
          delivery_status: MessageDeliveryStatus.delivered,
        }),
      },
      customerIdentity: { findUnique: jest.fn().mockResolvedValue(null) },
      customer: { create: jest.fn().mockResolvedValue({ id: "cust-1" }) },
      conversation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: "conv-1",
          business_id: "biz-1",
          customer_id: "cust-1",
          channel_account_id: "ch-1",
          external_thread_id: "psid_999",
          status: ConversationStatus.NEW,
          ai_enabled: true,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    } as never;

    const aiQueue = {
      add: jest.fn().mockResolvedValue({ id: "ai-1" }),
    } as unknown as Queue<InboundAiJobData>;
    const mediaQueue = {
      add: jest.fn().mockResolvedValue({ id: "m-1" }),
    } as unknown as Queue<FetchInboundMediaJobData>;

    const processor = new WebhookProcessor(
      normalizer,
      realtimeService,
      prisma,
      aiQueue,
      mediaQueue,
    );

    const res = await processor.processJob(makeJob({ integrationEventId: "evt-1" }));

    expect(res).toEqual({
      success: true,
      integrationEventId: "evt-1",
      messagesCreated: 1,
      aiJobsEnqueued: 1,
    });
    expect((prisma as { message: { create: jest.Mock } }).message.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          content_type: ContentType.image,
          content: "Prix de cette robe ?",
        }),
      }),
    );
    expect(channelUpdate).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { last_inbound_at: expect.any(Date) },
    });
    expect(mediaQueue.add).toHaveBeenCalledWith(
      FETCH_INBOUND_MEDIA_JOB,
      expect.objectContaining({
        messageId: "msg-in-1",
        providerUrl: "https://cdn.example.com/robe.jpg",
      }),
      expect.objectContaining({ jobId: "msg-in-1:media" }),
    );
    expect(aiQueue.add).toHaveBeenCalledWith(
      PROCESS_INBOUND_AI_JOB,
      expect.objectContaining({
        businessId: "biz-1",
        conversationId: "conv-1",
        inboundMessageId: "msg-in-1",
        text: "Prix de cette robe ?",
      }),
      expect.objectContaining({ jobId: "msg-in-1:ai" }),
    );
    expect(realtimeService.emitMessageNew).toHaveBeenCalled();
  });

  it("updates message delivery_status on delivery receipt events", async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      integrationEvent: {
        findUnique: jest.fn().mockResolvedValue({
          id: "evt-deliv",
          business_id: "biz-1",
          channel_account_id: "ch-1",
          processed_at: null,
          payload: {
            object: "page",
            entry: [
              {
                id: "1092837465",
                messaging: [
                  {
                    sender: { id: "psid_999" },
                    recipient: { id: "1092837465" },
                    timestamp: 1700000000000,
                    delivery: { mids: ["mid.out.1"], watermark: 1700000000000 },
                  },
                ],
              },
            ],
          },
          channel_account: {
            id: "ch-1",
            business_id: "biz-1",
            channel: Channel.messenger,
            status: ChannelAccountStatus.active,
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      message: { updateMany },
    } as never;

    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);
    const res = await processor.processJob(makeJob({ integrationEventId: "evt-deliv" }));

    expect(res.messagesCreated).toBe(0);
    expect(updateMany).toHaveBeenCalledWith({
      where: { channel_account_id: "ch-1", external_message_id: "mid.out.1" },
      data: { delivery_status: MessageDeliveryStatus.delivered },
    });
  });

  it("marks channel account as error on permissions lifecycle event", async () => {
    const channelUpdate = jest.fn().mockResolvedValue({});
    const prisma = {
      integrationEvent: {
        findUnique: jest.fn().mockResolvedValue({
          id: "evt-perm",
          business_id: "biz-1",
          channel_account_id: "ch-1",
          processed_at: null,
          payload: { object: "permissions", entry: [] },
          channel_account: {
            id: "ch-1",
            business_id: "biz-1",
            channel: Channel.messenger,
            status: ChannelAccountStatus.active,
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      channelAccount: { update: channelUpdate },
    } as never;

    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);
    const res = await processor.processJob(makeJob({ integrationEventId: "evt-perm" }));

    expect(res.skipped).toBe(true);
    expect(res.reason).toBe("lifecycle_permissions");
    expect(channelUpdate).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { status: ChannelAccountStatus.error, last_error: "Meta permissions revoked" },
    });
  });

  it("skips duplicate message creation when idempotency key already exists", async () => {
    const prisma = {
      integrationEvent: {
        findUnique: jest
          .fn()
          .mockResolvedValue(makeMessengerEvent({ id: "evt-dup", mid: "mid.dup", text: "Hello" })),
        update: jest.fn().mockResolvedValue({}),
      },
      message: {
        findFirst: jest.fn().mockResolvedValue({ id: "existing-msg" }),
        create: jest.fn(),
      },
    } as never;

    const processor = new WebhookProcessor(normalizer, realtimeService, prisma);
    const res = await processor.processJob(makeJob({ integrationEventId: "evt-dup" }));

    expect(res.messagesCreated).toBe(0);
    expect((prisma as { message: { create: jest.Mock } }).message.create).not.toHaveBeenCalled();
  });
});
