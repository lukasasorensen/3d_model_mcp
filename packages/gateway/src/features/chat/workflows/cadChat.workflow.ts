import {
  CHAT_LIMITS,
  type ChatEvent,
  type ChatRequest,
  type MetricSample,
  type ObservabilityEnvelope,
} from "@theoryfoundry/contracts";
import { createAgent, tool, toolCallLimitMiddleware } from "langchain";
import { randomUUID } from "node:crypto";
import {
  chatFailureCode,
  publicChatFailureMessage,
} from "../utils/chatFailure.util.js";

import { isLiveProvider } from "../utils/providerFailure.util.js";
import { loadChatContext } from "../services/chatContext.service.js";
import { type CadChatProvider } from "../chatProvider.port.js";

import type { ChatOrchestratorOptions, EventDraft } from "../chat.types.js";
import { CAD_TOOL_NAMES, toolSpecs } from "../chatTools.metadata.js";
import { ChatEvents } from "../services/chatEvents.service.js";
import {
  messageText,
  safeAssistantText,
  utf8Bytes,
  utf8Chunks,
} from "../utils/assistantText.util.js";
import { createToolExecutor } from "../services/toolExecution.service.js";
export async function* streamCadChat(
  request: ChatRequest,
  options: ChatOrchestratorOptions & { provider: CadChatProvider },
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const requestId = (options.createId ?? randomUUID)();
  const clock = options.clock ?? ((): Date => new Date());
  const observability = options.createObservabilitySink?.();
  const observe = (event: ObservabilityEnvelope): void | undefined =>
    observability?.record(event);
  const metric = (sample: MetricSample): void | undefined =>
    observability?.metric?.(sample);
  observe({
    version: "1",
    timestamp: clock().toISOString(),
    level: "info",
    service: "gateway",
    event: "agent.turn",
    requestId,
    conversationId: request.sessionId,
    outcome: "started",
  });
  let toolRounds = 0;
  let assistantOutputBytes = 0;
  let terminal = false;
  let terminalFailure:
    | "MCP_FAILURE"
    | "REPAIR_LIMIT_EXCEEDED"
    | "TOOL_RESULT_TOO_LARGE"
    | undefined;
  const sensitiveValues = new Set<string>([request.message]);
  const queue = new ChatEvents(
    requestId,
    request.sessionId,
    clock,
    observability,
  );
  const emit = (draft: EventDraft): void => queue.emit(draft);

  const executionAbort = new AbortController();
  const timeout = AbortSignal.timeout(
    Math.min(
      options.timeoutMs ?? CHAT_LIMITS.requestTimeoutMs,
      CHAT_LIMITS.requestTimeoutMs,
    ),
  );
  const combinedSignal = AbortSignal.any(
    signal
      ? [signal, timeout, executionAbort.signal]
      : [timeout, executionAbort.signal],
  );

  const producer = (async (): Promise<void> => {
    try {
      let discovered: string[];
      try {
        discovered = [
          ...(await options.client.listTools({ signal: combinedSignal })),
        ].sort();
      } catch {
        terminalFailure = "MCP_FAILURE";
        executionAbort.abort();
        throw new Error("MCP_FAILURE");
      }
      const expected = [...CAD_TOOL_NAMES].sort();
      if (JSON.stringify(discovered) !== JSON.stringify(expected)) {
        terminalFailure = "MCP_FAILURE";
        executionAbort.abort();
        throw new Error("MCP_FAILURE");
      }
      const execute = createToolExecutor({
        requestId,
        request,
        client: options.client,
        provider: options.provider,
        browserRenderer: options.browserRenderer,
        signal: combinedSignal,
        metric,
        emit,
        sensitiveValues,
        nextRound: () => ++toolRounds,
        fail: (code, abort) => {
          // A transport error is provisional until a tool aborts the turn.
          if (abort || !terminalFailure) terminalFailure = code;
          if (abort) executionAbort.abort();
        },
      });
      const tools = toolSpecs.map((spec) =>
        tool(async (rawInput) => execute(spec, rawInput), {
          name: spec.name,
          description: spec.description,
          schema: spec.schema,
        }),
      );

      const provider = options.provider;
      const projectContext = isLiveProvider(provider.id)
        ? await loadChatContext(
            () =>
              tools
                .find((entry) => entry.name === "get_project_state")!
                .invoke({ projectId: request.projectId }),
            (revision) =>
              tools
                .find((entry) => entry.name === "read_model_source")!
                .invoke({ projectId: request.projectId, revision }),
          )
        : "";
      const agent = createAgent({
        model: provider.createModel(request, requestId),
        tools,
        systemPrompt:
          "Operate only through the supplied project-scoped CAD tools. Never claim a revision or artifact from prose. Use the authoritative IDs returned by tools." +
          projectContext,
        middleware: [
          toolCallLimitMiddleware({
            runLimit: CHAT_LIMITS.maxToolRounds,
            exitBehavior: "error",
          }),
        ],
      });
      const run = await agent.streamEvents(
        { messages: [{ role: "user", content: request.message }] },
        {
          version: "v3",
          signal: combinedSignal,
          recursionLimit: CHAT_LIMITS.maxToolRounds * 4 + 8,
        },
      );
      const outputPromise = Promise.resolve(run.output);
      void outputPromise.catch(() => undefined);
      const protocolDrain = (async (): Promise<void> => {
        for await (const event of run) void event;
      })();
      void protocolDrain.catch(() => undefined);
      const toolDrain = (async (): Promise<void> => {
        for await (const call of run.toolCalls) {
          await Promise.allSettled([call.output, call.status, call.error]);
        }
      })();
      void toolDrain.catch(() => undefined);
      for await (const message of run.messages) {
        const output = await message.output;
        if ((output.tool_calls?.length ?? 0) === 0) {
          const remaining =
            CHAT_LIMITS.assistantOutputCharacters - assistantOutputBytes;
          const text = safeAssistantText(
            provider.redactText?.(messageText(output.content)) ??
              messageText(output.content),
            sensitiveValues,
            Math.max(0, remaining),
          );
          assistantOutputBytes += utf8Bytes(text);
          for (const delta of utf8Chunks(
            text,
            CHAT_LIMITS.assistantDeltaCharacters,
          ))
            emit({ type: "assistant_delta", delta });
        }
      }
      await Promise.all([outputPromise, protocolDrain, toolDrain]);
      emit({ type: "done", outcome: "completed", toolRounds });
      terminal = true;
    } catch (error) {
      const code = chatFailureCode(error, {
        cancelled: signal?.aborted ?? false,
        terminalFailure,
        timedOut: timeout.aborted,
        toolRounds,
        provider: options.provider.id,
      });
      const message = publicChatFailureMessage(code, error);
      emit({ type: "error", code, message, recoverable: code !== "CANCELLED" });
      emit({
        type: "done",
        outcome: code === "CANCELLED" ? "cancelled" : "failed",
        toolRounds: Math.min(toolRounds, CHAT_LIMITS.maxToolRounds),
      });
      terminal = true;
    } finally {
      if (!terminal)
        emit({
          type: "done",
          outcome: "failed",
          toolRounds: Math.min(toolRounds, CHAT_LIMITS.maxToolRounds),
        });
      queue.end();
    }
  })();

  while (true) {
    const event = await queue.next();
    if (!event) break;
    yield event;
  }
  await producer;
}
