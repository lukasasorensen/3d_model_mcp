import {
  CAD_LIMITS,
  CHAT_LIMITS,
  exportReceiptSchema,
  type ChatRequest,
  type MetricSample,
} from "@theoryfoundry/contracts";
import { ToolCallLimitExceededError } from "langchain";
import type { ChatToolSpec } from "../chatTools.metadata.js";
import type { ChatOrchestratorOptions, EventDraft } from "../chat.types.js";
import type { CadMcpToolResult } from "../cadClient.port.js";
import type { CadChatProvider } from "../chatProvider.port.js";
import { modelSourceTexts } from "../utils/modelSourceTexts.util.js";
import { safeCode, utf8Bytes } from "../utils/assistantText.util.js";
import { artifactMetrics, renderDuration } from "../utils/toolMetrics.util.js";
import { projectStructuredEvents } from "../utils/structuredEvents.util.js";
import { toolErrorFeedback } from "../utils/toolErrorFeedback.util.js";

interface ToolContext {
  request: ChatRequest;
  requestId: string;
  provider: CadChatProvider;
  client: ChatOrchestratorOptions["client"];
  browserRenderer: ChatOrchestratorOptions["browserRenderer"];
  signal: AbortSignal;
  emit(draft: EventDraft): void;
  metric(sample: MetricSample): void;
  sensitiveValues: Set<string>;
  nextRound(): number;
  fail(
    code: "MCP_FAILURE" | "REPAIR_LIMIT_EXCEEDED" | "TOOL_RESULT_TOO_LARGE",
    abort: boolean,
  ): void;
}
type ResultPolicy = ChatToolSpec["policy"]["result"];
type ResultHandler = (
  content: Record<string, unknown>,
  context: ToolContext,
  elapsed: number,
) => void;

const results: Record<
  Exclude<ResultPolicy, "standard" | "promotion">,
  ResultHandler
> = {
  render({ candidate }, { metric }, elapsed) {
    const rejected =
      candidate &&
      typeof candidate === "object" &&
      "state" in candidate &&
      candidate.state === "REJECTED";
    metric(renderDuration(elapsed, rejected ? "INVALID_CANDIDATE" : undefined));
  },
  restore(_content, { metric }) {
    metric({
      name: "recovery_action_count",
      value: 1,
      labels: {
        service: "gateway",
        operation: "restore_revision",
        outcome: "success",
      },
    });
  },
  export(content, { emit, sensitiveValues }) {
    const receipt = exportReceiptSchema.parse(content.export);
    sensitiveValues.add(receipt.downloadUrl);
    emit({ type: "export_ready", export: receipt });
  },
};
async function invoke(
  context: ToolContext,
  spec: ChatToolSpec,
  input: Record<string, unknown>,
  toolCallId: string,
): Promise<CadMcpToolResult> {
  const { browserRenderer, signal, emit, request, client } = context;
  let unsubscribe: (() => void) | undefined;
  try {
    if (
      spec.policy.result === "render" &&
      typeof input.candidateId === "string" &&
      browserRenderer
    ) {
      unsubscribe = browserRenderer.subscribe(
        input.candidateId,
        request.sessionId,
        (renderRequest) =>
          emit({
            type: "browser_render_request",
            toolCallId,
            ...renderRequest,
          }),
      );
    }
    return await client.callTool(spec.name, input, { signal });
  } finally {
    unsubscribe?.();
  }
}

function serialize(
  content: Record<string, unknown>,
  context: ToolContext,
  spec: ChatToolSpec,
  toolCallId: string,
): string {
  const { emit, fail } = context;
  let serialized: string;
  try {
    serialized = JSON.stringify(content);
  } catch {
    fail("MCP_FAILURE", true);
    throw new Error("MCP_FAILURE");
  }
  if (utf8Bytes(serialized) > CAD_LIMITS.toolResultBytes) {
    emit({
      type: "tool_result",
      tool: spec.name,
      toolCallId,
      outcome: "error",
      code: "ARTIFACT_LIMIT_EXCEEDED",
    });

    fail("TOOL_RESULT_TOO_LARGE", true);
    throw new Error("TOOL_RESULT_TOO_LARGE");
  }
  return serialized;
}

export function createToolExecutor(
  context: ToolContext,
): (spec: ChatToolSpec, rawInput: Record<string, unknown>) => Promise<string> {
  const {
    signal,
    provider,
    requestId,
    request,
    emit,
    metric,
    sensitiveValues,
    fail,
  } = context;
  let candidateProposals = 0;
  return async (spec, rawInput) => {
    signal.throwIfAborted();
    const serializedInput = JSON.stringify(rawInput);
    if (
      provider.redactText &&
      provider.redactText(serializedInput) !== serializedInput
    )
      throw new Error("Provider returned a credential in tool input.");

    const toolRounds = context.nextRound();
    if (toolRounds > CHAT_LIMITS.maxToolRounds)
      throw new ToolCallLimitExceededError(
        0,
        toolRounds,
        undefined,
        CHAT_LIMITS.maxToolRounds,
      );
    const toolCallId = `${requestId}-t${toolRounds}`;

    if (
      spec.policy.countsProposal &&
      ++candidateProposals > CHAT_LIMITS.maxRepairAttempts + 1
    ) {
      fail("REPAIR_LIMIT_EXCEEDED", true);
      throw new Error("REPAIR_LIMIT_EXCEEDED");
    }
    const input = {
      ...rawInput,
      projectId: request.projectId,
      ...(spec.policy.injectIds ? { requestId, toolCallId } : {}),
    };
    for (const text of modelSourceTexts(input)) sensitiveValues.add(text);
    emit({
      type: "tool_start",
      tool: spec.name,
      toolCallId,
      round: toolRounds,
    });
    let result: CadMcpToolResult;
    const toolStarted = performance.now();

    function recordFailure(code: string): void {
      if (spec.policy.result === "render")
        metric(renderDuration(performance.now() - toolStarted, code));
      emit({
        type: "tool_result",
        tool: spec.name,
        toolCallId,
        outcome: "error",
        code,
      });
    }
    try {
      result = await invoke(context, spec, input, toolCallId);
    } catch {
      recordFailure("MCP_FAILURE");
      fail("MCP_FAILURE", false);
      throw new Error("MCP_FAILURE");
    }
    if (result.isError || !result.structuredContent) {
      const code = safeCode(result.error?.code);

      recordFailure(code);
      emit({
        type: "error",
        code:
          code === "RENDER_FAILED" ? "RENDERER_FAILURE" : "CAD_TOOL_REJECTED",
        message:
          code === "RENDER_FAILED"
            ? "The renderer rejected the candidate safely."
            : "The CAD tool rejected the request safely.",
        recoverable: true,
        toolCallId,
      });
      return JSON.stringify({
        error: toolErrorFeedback(
          spec.name,
          result.error,
          sensitiveValues,
          provider.redactText,
        ),
      });
    }

    const content = result.structuredContent;
    const serialized = serialize(content, context, spec, toolCallId);
    emit({
      type: "tool_result",
      tool: spec.name,
      toolCallId,
      outcome: "success",
    });

    for (const text of modelSourceTexts(content)) sensitiveValues.add(text);
    const policy = spec.policy.result;
    if (policy !== "standard" && policy !== "promotion")
      results[policy](content, context, performance.now() - toolStarted);
    for (const sample of artifactMetrics(content)) metric(sample);
    projectStructuredEvents(
      spec.policy.result === "promotion",
      toolCallId,
      content,
      emit,
    );
    return serialized;
  };
}
