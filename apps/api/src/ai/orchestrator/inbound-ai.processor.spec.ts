import { ConversationStatus } from "@prisma/client";
import type { Job } from "bullmq";

import type { RealtimeService } from "../../realtime";
import type { ReplyModeService } from "../reply-mode/reply-mode.service";
import {
  InboundAiProcessor,
  type InboundAiJobData,
  PROCESS_INBOUND_AI_JOB,
} from "./inbound-ai.processor";
import type { OrchestratorService } from "./orchestrator.service";

function makeAiJob(data: InboundAiJobData): Job<InboundAiJobData> {
  return { id: "ai-job-1", name: PROCESS_INBOUND_AI_JOB, data } as unknown as Job<InboundAiJobData>;
}

describe("InboundAiProcessor", () => {
  it("executes AI turn, dispatches reply, and transitions NEW -> AI_ACTIVE", async () => {
    const convUpdate = jest.fn().mockResolvedValue({});
    const prisma = {
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: "conv-1",
          status: ConversationStatus.NEW,
          ai_enabled: true,
        }),
        update: convUpdate,
      },
    } as never;

    const orchestrator = {
      executeTurn: jest.fn().mockResolvedValue({
        response: "Bonjour ! La robe est à 120 DT.",
        deliveryIntent: "queued",
        toolsCalled: ["catalog_search"],
        groundingPassed: true,
        usage: {
          provider: "meta",
          model: "test",
          tokensInput: 10,
          tokensOutput: 10,
          estimatedCostUsd: 0,
        },
      }),
    } as unknown as OrchestratorService;

    const replyModeService = {
      dispatchReply: jest.fn().mockResolvedValue({ message: { id: "msg-out-1" } }),
    } as unknown as ReplyModeService;

    const realtimeService = {
      emitConversationStatusChanged: jest.fn(),
    } as unknown as RealtimeService;

    const processor = new InboundAiProcessor(
      orchestrator,
      replyModeService,
      realtimeService,
      prisma,
    );

    const res = await processor.processJob(
      makeAiJob({
        businessId: "biz-1",
        conversationId: "conv-1",
        inboundMessageId: "msg-in-1",
        channelAccountId: "ch-1",
        text: "Prix robe svp ?",
      }),
    );

    expect(res).toEqual({ success: true, replied: true });
    expect(replyModeService.dispatchReply).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: "biz-1",
        conversationId: "conv-1",
        confidence: 0.9,
        channelAccountId: "ch-1",
      }),
    );
    expect(convUpdate).toHaveBeenCalledWith({
      where: { id: "conv-1" },
      data: expect.objectContaining({ status: ConversationStatus.AI_ACTIVE }),
    });
    expect(realtimeService.emitConversationStatusChanged).toHaveBeenCalledWith(
      "biz-1",
      "conv-1",
      ConversationStatus.AI_ACTIVE,
    );
  });

  it("skips AI turn when human owns the conversation", async () => {
    const prisma = {
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: "conv-1",
          status: ConversationStatus.HUMAN_HANDLING,
          ai_enabled: true,
        }),
      },
    } as never;

    const orchestrator = { executeTurn: jest.fn() } as unknown as OrchestratorService;
    const replyModeService = { dispatchReply: jest.fn() } as unknown as ReplyModeService;

    const processor = new InboundAiProcessor(orchestrator, replyModeService, undefined, prisma);

    const res = await processor.processJob(
      makeAiJob({
        businessId: "biz-1",
        conversationId: "conv-1",
        inboundMessageId: "msg-in-1",
        channelAccountId: "ch-1",
        text: "Hello",
      }),
    );

    expect(res).toEqual({
      success: true,
      replied: false,
      skipped: true,
      reason: "human_owns_thread",
    });
    expect(orchestrator.executeTurn).not.toHaveBeenCalled();
  });
});
