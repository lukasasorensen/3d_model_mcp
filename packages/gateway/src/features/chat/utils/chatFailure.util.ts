import { ToolCallLimitExceededError } from "langchain";
import { CHAT_LIMITS } from "@theoryfoundry/contracts";
import { providerFailureCode } from "./providerFailure.util.js";
import { safeAiError, type ChatEvent } from "@theoryfoundry/contracts";
type Code = Extract<ChatEvent, { type: "error" }>["code"];
export function publicChatFailureMessage(code: Code, error: unknown): string {
  const messages: Partial<Record<Code, string>> = {
    CANCELLED: "The request was cancelled.",
    REQUEST_TIMEOUT: "The request exceeded its time limit.",
    TOOL_LIMIT_EXCEEDED: "The CAD tool-call limit was reached.",
    REPAIR_LIMIT_EXCEEDED: "The candidate repair limit was reached.",
    TOOL_RESULT_TOO_LARGE: "The CAD tool result exceeded its safe size limit.",
    MCP_FAILURE: "The CAD service is temporarily unavailable.",
    PROVIDER_FAILURE: "The chat provider failed safely.",
  };
  return messages[code] ?? safeAiError(error).message;
}

function isToolLimit(error: unknown): boolean {
  return (
    error instanceof ToolCallLimitExceededError ||
    (error instanceof Error &&
      (error.name === "ToolCallLimitExceededError" ||
        /tool call limit/i.test(error.message)))
  );
}
export function chatFailureCode(
  error: unknown,
  turn: {
    cancelled: boolean;
    terminalFailure: Code | undefined;
    timedOut: boolean;
    toolRounds: number;
    provider: string;
  },
): Code {
  if (turn.cancelled) return "CANCELLED";
  if (turn.terminalFailure) return turn.terminalFailure;
  if (turn.timedOut) return "REQUEST_TIMEOUT";
  if (turn.toolRounds > CHAT_LIMITS.maxToolRounds || isToolLimit(error))
    return "TOOL_LIMIT_EXCEEDED";
  if (
    error instanceof Error &&
    (error.message === "REPAIR_LIMIT_EXCEEDED" ||
      error.message === "MCP_FAILURE")
  )
    return error.message;
  return providerFailureCode(error, turn.provider);
}
