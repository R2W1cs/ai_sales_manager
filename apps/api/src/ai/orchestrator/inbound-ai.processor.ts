import { Injectable, type OnModuleDestroy, type OnModuleInit, Optional } from "@nestjs/common";
import { ConversationStatus, type PrismaClient } from "@prisma/client";
import { type Job, UnrecoverableError, Worker } from "bullmq";

import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { areWorkersEnabled, connection } from "../../lib/queue";
import { RealtimeService } from "../../realtime";
import { ReplyModeService } from "../reply-mode/reply-mode.service";
import { OrchestratorService, type TurnResult } from "./orchestrator.service";

export const AI_INBOUND_QUEUE = "ai_inbound";
export const PROCESS_INBOUND_AI_JOB = "process_inbound_ai";

export interface InboundAiJobData {
  businessId: string;
  conversationId: string;
  inboundMessageId: string;
  channelAccountId: string;
  text: string;
}

export interface InboundAiResult {
  success: boolean;
  replied: boolean;
  skipped?: boolean;
  reason?: string;
}

const VALID_AI_TARGET_STATUSES = new Set<ConversationStatus>([
  ConversationStatus.NEW,
  ConversationStatus.AI_ACTIVE,
  ConversationStatus.ORDER_INTENT_DETECTED,
  ConversationStatus.HUMAN_REQUIRED,
  ConversationStatus.HUMAN_HANDLING,
  ConversationStatus.ORDER_CONFIRMED,
  ConversationStatus.RESOLVED,
]);

function resolveTurnConfidence(turn: TurnResult): number {
  return turn.groundingPassed && turn.deliveryIntent === "queued" ? 0.9 : 0.4;
}

function resolveNextStatus(
  currentStatus: ConversationStatus,
  turn: TurnResult,
): ConversationStatus {
  const requested = turn.intendedTransition?.toStatus as ConversationStatus | undefined;
  if (requested && VALID_AI_TARGET_STATUSES.has(requested)) {
    return requested;
  }
  return currentStatus === ConversationStatus.NEW ? ConversationStatus.AI_ACTIVE : currentStatus;
}

/**
 * BullMQ worker in AiModule that executes AI turns for inbound channel messages
 * decoupled from IntegrationsModule via the `ai_inbound` queue.
 */
@Injectable()
export class InboundAiProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly prisma: PrismaClient;
  private worker: Worker<InboundAiJobData> | null = null;

  constructor(
    private readonly orchestrator: OrchestratorService,
    private readonly replyModeService: ReplyModeService,
    @Optional() private readonly realtimeService?: RealtimeService,
    @Optional() prismaClient?: PrismaClient,
  ) {
    this.prisma = prismaClient ?? prisma;
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === "test" || !areWorkersEnabled()) {
      return;
    }

    try {
      this.worker = new Worker<InboundAiJobData>(
        AI_INBOUND_QUEUE,
        async (job: Job<InboundAiJobData>) => this.processJob(job),
        { connection, concurrency: 5 },
      );

      this.worker.on("failed", (job, err) => {
        logger.error(
          {
            jobId: job?.id,
            conversationId: job?.data.conversationId,
            inboundMessageId: job?.data.inboundMessageId,
            err,
          },
          "Inbound AI turn job failed",
        );
      });
    } catch (err) {
      logger.warn({ err }, "Could not initialize BullMQ worker for ai_inbound queue");
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      try {
        await this.worker.close();
        this.worker = null;
      } catch (err) {
        logger.warn({ err }, "Error closing ai_inbound BullMQ worker");
      }
    }
  }

  async processJob(job: Job<InboundAiJobData>): Promise<InboundAiResult> {
    if (job.name !== PROCESS_INBOUND_AI_JOB) {
      return { success: true, replied: false, skipped: true, reason: "unknown_job" };
    }

    const { businessId, conversationId, inboundMessageId, channelAccountId, text } = job.data;
    if (!businessId || !conversationId || !inboundMessageId || !text.trim()) {
      throw new UnrecoverableError("Missing required fields in ai_inbound job data");
    }

    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, business_id: businessId },
      select: { id: true, status: true, ai_enabled: true },
    });

    if (!conversation) {
      return { success: true, replied: false, skipped: true, reason: "conversation_not_found" };
    }

    const humanOwnsThread =
      !conversation.ai_enabled ||
      conversation.status === ConversationStatus.HUMAN_HANDLING ||
      conversation.status === ConversationStatus.HUMAN_REQUIRED;

    if (humanOwnsThread) {
      return { success: true, replied: false, skipped: true, reason: "human_owns_thread" };
    }

    const turn = await this.orchestrator.executeTurn(
      conversation.id,
      { id: inboundMessageId, content: text },
      { businessId, inboundMessageId, mode: "inbound" },
    );

    const replyText = turn.response?.trim();
    let replied = false;

    if (replyText) {
      await this.replyModeService.dispatchReply({
        businessId,
        conversationId: conversation.id,
        content: replyText,
        confidence: resolveTurnConfidence(turn),
        channelAccountId,
        aiMetadata: {
          toolsCalled: turn.toolsCalled,
          groundingPassed: turn.groundingPassed,
          decisionTraceId: turn.decisionTraceId,
        },
      });
      replied = true;
    }

    const nextStatus = resolveNextStatus(conversation.status, turn);
    if (nextStatus !== conversation.status || replyText) {
      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          status: nextStatus,
          ...(replyText
            ? {
                last_message_at: new Date(),
                last_message_preview: replyText.slice(0, 200),
              }
            : {}),
        },
      });

      if (nextStatus !== conversation.status && this.realtimeService) {
        this.realtimeService.emitConversationStatusChanged(businessId, conversation.id, nextStatus);
      }
    }

    return { success: true, replied };
  }
}
