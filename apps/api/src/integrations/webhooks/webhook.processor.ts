import { Injectable, type OnModuleDestroy, type OnModuleInit, Optional } from "@nestjs/common";
import {
  Channel,
  ChannelAccountStatus,
  ContentType,
  ConversationSource,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageDirection,
  type PrismaClient,
  SenderType,
} from "@prisma/client";
import { type Job, Queue, UnrecoverableError, Worker } from "bullmq";

import type { CanonicalMessage } from "@app/shared";

import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { areWorkersEnabled, connection } from "../../lib/queue";
import { RealtimeService } from "../../realtime";
import {
  FETCH_INBOUND_MEDIA_JOB,
  FETCH_INBOUND_MEDIA_QUEUE,
  type FetchInboundMediaJobData,
} from "../media/media.service";
import { NormalizerService } from "../normalizer/normalizer.service";
import {
  INTEGRATIONS_QUEUE_NAME,
  RETRY_WEBHOOK_PROCESSING_JOB,
  type WebhookJobData,
} from "./webhooks.service";

export const AI_INBOUND_QUEUE = "ai_inbound";
export const PROCESS_INBOUND_AI_JOB = "process_inbound_ai";

export interface InboundAiJobData {
  businessId: string;
  conversationId: string;
  inboundMessageId: string;
  channelAccountId: string;
  text: string;
}

export interface WebhookProcessingResult {
  success: boolean;
  integrationEventId: string;
  messagesCreated: number;
  aiJobsEnqueued: number;
  skipped?: boolean;
  reason?: string;
}

const CHANNEL_TO_SOURCE: Record<Channel, ConversationSource> = {
  [Channel.instagram]: ConversationSource.instagram,
  [Channel.messenger]: ConversationSource.messenger,
  [Channel.whatsapp]: ConversationSource.whatsapp,
};

/**
 * BullMQ worker consuming `retry_webhook_processing` jobs from the `integrations` queue.
 * Implements 16_INTEGRATION_DESIGN §4.4: normalizes inbound events, updates channel/message
 * state, persists Customer/Conversation/Message, enqueues media fetch and AI inbound turns.
 */
@Injectable()
export class WebhookProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly prisma: PrismaClient;
  private worker: Worker<WebhookJobData> | null = null;
  private aiQueue: Queue<InboundAiJobData> | null;
  private mediaQueue: Queue<FetchInboundMediaJobData> | null;

  constructor(
    private readonly normalizerService: NormalizerService,
    private readonly realtimeService: RealtimeService,
    @Optional() prismaClient?: PrismaClient,
    @Optional() aiQueue?: Queue<InboundAiJobData> | null,
    @Optional() mediaQueue?: Queue<FetchInboundMediaJobData> | null,
  ) {
    this.prisma = prismaClient ?? prisma;
    this.aiQueue = aiQueue ?? null;
    this.mediaQueue = mediaQueue ?? null;
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === "test") {
      return;
    }

    try {
      this.aiQueue ??= new Queue<InboundAiJobData>(AI_INBOUND_QUEUE, { connection });
      this.mediaQueue ??= new Queue<FetchInboundMediaJobData>(FETCH_INBOUND_MEDIA_QUEUE, {
        connection,
      });

      if (!areWorkersEnabled()) {
        return;
      }

      this.worker = new Worker<WebhookJobData>(
        INTEGRATIONS_QUEUE_NAME,
        async (job: Job<WebhookJobData>) => this.processJob(job),
        { connection, concurrency: 5 },
      );

      this.worker.on("completed", (job, result) => {
        logger.info(
          { jobId: job.id, integrationEventId: job.data.integrationEventId, result },
          "Inbound webhook processing job completed",
        );
      });

      this.worker.on("failed", (job, err) => {
        logger.error(
          {
            jobId: job?.id,
            integrationEventId: job?.data.integrationEventId,
            attemptsMade: job?.attemptsMade,
            err,
          },
          "Inbound webhook processing job failed",
        );
      });
    } catch (err) {
      logger.warn({ err }, "Could not initialize BullMQ worker for inbound webhook processing");
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      try {
        await this.worker.close();
        this.worker = null;
      } catch (err) {
        logger.warn({ err }, "Error closing inbound webhook BullMQ worker");
      }
    }
    if (this.aiQueue) {
      try {
        await this.aiQueue.close();
        this.aiQueue = null;
      } catch (err) {
        logger.warn({ err }, "Error closing ai_inbound BullMQ queue");
      }
    }
    if (this.mediaQueue) {
      try {
        await this.mediaQueue.close();
        this.mediaQueue = null;
      } catch (err) {
        logger.warn({ err }, "Error closing media BullMQ queue");
      }
    }
  }

  async processJob(job: Job<WebhookJobData>): Promise<WebhookProcessingResult> {
    if (job.name !== RETRY_WEBHOOK_PROCESSING_JOB) {
      return {
        success: true,
        integrationEventId: job.data.integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "non_webhook_job",
      };
    }

    const { integrationEventId } = job.data;
    if (!integrationEventId) {
      throw new UnrecoverableError("Missing integrationEventId in webhook job data");
    }

    const event = await this.prisma.integrationEvent.findUnique({
      where: { id: integrationEventId },
      include: { channel_account: true },
    });

    if (!event) {
      throw new UnrecoverableError(`IntegrationEvent not found: ${integrationEventId}`);
    }

    if (event.processed_at !== null) {
      return {
        success: true,
        integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "already_processed",
      };
    }

    if (!event.business_id || !event.channel_account) {
      await this.markEventProcessed(integrationEventId);
      return {
        success: true,
        integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "missing_channel_account",
      };
    }

    const channelAccount = event.channel_account;
    const businessId = event.business_id;
    const payloadObj =
      event.payload && typeof event.payload === "object"
        ? (event.payload as Record<string, unknown>)
        : null;

    if (payloadObj?.object === "permissions") {
      await this.markChannelLifecycleError(channelAccount.id, "Meta permissions revoked");
      await this.markEventProcessed(integrationEventId);
      return {
        success: true,
        integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "lifecycle_permissions",
      };
    }

    const canonicalMessages = this.normalizerService.normalize(event.payload, {
      channel: channelAccount.channel,
      channelAccountId: channelAccount.id,
    });

    const hasLifecycleEvent = canonicalMessages.some((m) => m.eventKind === "lifecycle");
    if (hasLifecycleEvent) {
      await this.markChannelLifecycleError(channelAccount.id, "Meta channel lifecycle event");
      await this.markEventProcessed(integrationEventId);
      return {
        success: true,
        integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "lifecycle_event",
      };
    }

    // 16 §4.4: Channel status != active (and not lifecycle): no identity, no message, no AI; still set processed_at.
    if (channelAccount.status !== ChannelAccountStatus.active) {
      await this.markEventProcessed(integrationEventId);
      return {
        success: true,
        integrationEventId,
        messagesCreated: 0,
        aiJobsEnqueued: 0,
        skipped: true,
        reason: "channel_not_active",
      };
    }

    let messagesCreated = 0;
    let aiJobsEnqueued = 0;

    for (const canonical of canonicalMessages) {
      if (canonical.eventKind === "delivery") {
        await this.handleDeliveryReceipt(channelAccount.id, canonical.externalMessageId);
        continue;
      }

      if (canonical.eventKind !== "message" || canonical.isEcho) {
        continue;
      }

      const result = await this.ingestInboundMessage(
        businessId,
        channelAccount.id,
        channelAccount.channel,
        canonical,
      );
      if (result.created) {
        messagesCreated += 1;
      }
      if (result.aiEnqueued) {
        aiJobsEnqueued += 1;
      }
    }

    await this.markEventProcessed(integrationEventId);

    return {
      success: true,
      integrationEventId,
      messagesCreated,
      aiJobsEnqueued,
    };
  }

  private async markEventProcessed(integrationEventId: string): Promise<void> {
    await this.prisma.integrationEvent.update({
      where: { id: integrationEventId },
      data: { processed_at: new Date() },
    });
  }

  private async markChannelLifecycleError(
    channelAccountId: string,
    lastError: string,
  ): Promise<void> {
    await this.prisma.channelAccount.update({
      where: { id: channelAccountId },
      data: {
        status: ChannelAccountStatus.error,
        last_error: lastError,
      },
    });
  }

  private async handleDeliveryReceipt(
    channelAccountId: string,
    externalMessageId: string,
  ): Promise<void> {
    if (!externalMessageId) {
      return;
    }
    await this.prisma.message.updateMany({
      where: {
        channel_account_id: channelAccountId,
        external_message_id: externalMessageId,
      },
      data: { delivery_status: MessageDeliveryStatus.delivered },
    });
  }

  private async ingestInboundMessage(
    businessId: string,
    channelAccountId: string,
    channel: Channel,
    canonical: CanonicalMessage,
  ): Promise<{ created: boolean; aiEnqueued: boolean }> {
    const text = canonical.text?.trim() ?? "";
    const imageAttachments = canonical.attachments.filter((att) => att.type === "image");
    const hasImageAttachment = imageAttachments.length > 0;

    if (text.length === 0 && !hasImageAttachment) {
      return { created: false, aiEnqueued: false };
    }

    const idempotencyKey = `meta:${channelAccountId}:${canonical.externalMessageId}`;

    const existing = await this.prisma.message.findFirst({
      where: {
        OR: [
          { idempotency_key: idempotencyKey },
          {
            channel_account_id: channelAccountId,
            external_message_id: canonical.externalMessageId,
          },
        ],
      },
      select: { id: true },
    });

    if (existing) {
      return { created: false, aiEnqueued: false };
    }

    const customerId = await this.resolveOrCreateCustomer(
      businessId,
      channel,
      canonical.platformUserId,
    );

    const threadId = canonical.externalThreadId || canonical.platformUserId;
    const source = CHANNEL_TO_SOURCE[channel];

    let conversation = await this.prisma.conversation.findFirst({
      where: {
        business_id: businessId,
        channel_account_id: channelAccountId,
        external_thread_id: threadId,
        status: { notIn: [ConversationStatus.RESOLVED] },
      },
      orderBy: { created_at: "desc" },
    });

    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: {
          business_id: businessId,
          customer_id: customerId,
          channel_account_id: channelAccountId,
          source,
          external_thread_id: threadId,
          status: ConversationStatus.NEW,
          ai_enabled: true,
          is_test: false,
        },
      });
    }

    // 16 §4.4: content_type=image whenever an image attachment is present (even alongside text).
    const contentType = hasImageAttachment ? ContentType.image : ContentType.text;

    const inboundMessage = await this.prisma.message.create({
      data: {
        business_id: businessId,
        conversation_id: conversation.id,
        channel_account_id: channelAccountId,
        direction: MessageDirection.inbound,
        sender_type: SenderType.customer,
        content: text.length > 0 ? text : null,
        content_type: contentType,
        external_message_id: canonical.externalMessageId,
        delivery_status: MessageDeliveryStatus.delivered,
        idempotency_key: idempotencyKey,
      },
    });

    await Promise.all([
      this.prisma.channelAccount.update({
        where: { id: channelAccountId },
        data: { last_inbound_at: new Date() },
      }),
      this.prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          last_message_at: new Date(),
          last_message_preview: (text || `[${contentType}]`).slice(0, 200),
        },
      }),
    ]);

    try {
      this.realtimeService.emitMessageNew(businessId, conversation.id, inboundMessage);
    } catch (err) {
      logger.warn(
        { err, conversationId: conversation.id, messageId: inboundMessage.id },
        "Failed to emit inbound message.new realtime event",
      );
    }

    await this.enqueueInboundMedia(
      businessId,
      channelAccountId,
      inboundMessage.id,
      imageAttachments,
    );

    await this.enqueueInboundMedia(
      businessId,
      channelAccountId,
      inboundMessage.id,
      imageAttachments,
    );

    const humanOwnsThread =
      !conversation.ai_enabled ||
      conversation.status === ConversationStatus.HUMAN_HANDLING ||
      conversation.status === ConversationStatus.HUMAN_REQUIRED;

    let aiEnqueued = false;
    if (!humanOwnsThread && text.length > 0 && this.aiQueue) {
      try {
        await this.aiQueue.add(
          PROCESS_INBOUND_AI_JOB,
          {
            businessId,
            conversationId: conversation.id,
            inboundMessageId: inboundMessage.id,
            channelAccountId,
            text,
          },
          {
            jobId: `${inboundMessage.id}:ai`,
            removeOnComplete: true,
          },
        );
        aiEnqueued = true;
      } catch (err) {
        logger.error(
          { err, conversationId: conversation.id, messageId: inboundMessage.id },
          "Failed to enqueue inbound AI turn job",
        );
      }
    }

    return { created: true, aiEnqueued };
  }

  private async enqueueInboundMedia(
    businessId: string,
    channelAccountId: string,
    messageId: string,
    imageAttachments: CanonicalMessage["attachments"],
  ): Promise<void> {
    if (!this.mediaQueue || imageAttachments.length === 0) {
      return;
    }

    for (let idx = 0; idx < imageAttachments.length; idx += 1) {
      const att = imageAttachments[idx];
      const providerUrl = att?.providerUrl ?? att?.url;
      if (!providerUrl) {
        continue;
      }
      const jobId = idx === 0 ? `${messageId}:media` : `${messageId}:media:${idx}`;
      try {
        await this.mediaQueue.add(
          FETCH_INBOUND_MEDIA_JOB,
          {
            messageId,
            businessId,
            channelAccountId,
            providerUrl,
            sortOrder: idx,
          },
          {
            jobId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
          },
        );
      } catch (err) {
        logger.warn({ err, messageId, jobId }, "Failed to enqueue fetch_inbound_media job");
      }
    }
  }

  private async resolveOrCreateCustomer(
    businessId: string,
    channel: Channel,
    platformUserId: string,
  ): Promise<string> {
    const existingIdentity = await this.prisma.customerIdentity.findUnique({
      where: {
        business_id_platform_platform_user_id: {
          business_id: businessId,
          platform: channel,
          platform_user_id: platformUserId,
        },
      },
      select: { customer_id: true },
    });

    if (existingIdentity) {
      return existingIdentity.customer_id;
    }

    const customer = await this.prisma.customer.create({
      data: {
        business_id: businessId,
        name: `${channel} ${platformUserId.slice(-6)}`,
        identities: {
          create: {
            platform: channel,
            platform_user_id: platformUserId,
          },
        },
      },
      select: { id: true },
    });

    return customer.id;
  }
}
