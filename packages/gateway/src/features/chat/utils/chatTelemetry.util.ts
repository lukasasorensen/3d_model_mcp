import type {
  ChatEvent,
  MetricSample,
  ObservabilityEnvelope,
} from "@theoryfoundry/contracts";
import { isPromotionTool } from "../chatTools.metadata.js";

function terminalMetrics(
  event: Extract<ChatEvent, { type: "done" }>,
  outcome: MetricSample["labels"]["outcome"],
  diagnosticCode?: string,
): MetricSample[] {
  const labels: MetricSample["labels"] = {
    service: "gateway",
    operation: "chat",
    outcome,
    ...(diagnosticCode ? { diagnosticCode } : {}),
  };
  const samples: MetricSample[] = [
    { name: "request_count", value: 1, labels },
    { name: "tool_rounds", value: event.toolRounds, labels },
  ];
  if (event.outcome === "failed")
    samples.push({ name: "request_failure", value: 1, labels });
  if (diagnosticCode === "REQUEST_TIMEOUT")
    samples.push({
      name: "timeout_count",
      value: 1,
      labels: { ...labels, outcome: "failure" },
    });
  if (diagnosticCode === "CANCELLED")
    samples.push({
      name: "cancel_count",
      value: 1,
      labels: { ...labels, outcome: "cancelled" },
    });
  return samples;
}

const terminalOutcomes = {
  completed: "success",
  failed: "failure",
  cancelled: "cancelled",
} as const;
export function projectChatTelemetry(
  event: ChatEvent,
  terminalDiagnosticCode?: string,
): {
  record: ObservabilityEnvelope;
  renderer?: ObservabilityEnvelope;
  samples: MetricSample[];
} {
  const failed =
    event.type === "error" ||
    (event.type === "tool_result" && event.outcome === "error");
  const outcome =
    event.type === "done"
      ? terminalOutcomes[event.outcome]
      : failed
        ? "failure"
        : "success";
  const record: ObservabilityEnvelope = {
    version: "1",
    timestamp: event.timestamp,
    level: outcome === "failure" ? "error" : "info",
    service: "gateway",
    event: `chat.${event.type}`,
    requestId: event.requestId,
    conversationId: event.sessionId,
    outcome,
    ...("toolCallId" in event ? { toolCallId: event.toolCallId } : {}),
    ...("candidateId" in event && event.candidateId
      ? { candidateId: event.candidateId }
      : {}),
    ...("revisionId" in event && event.revisionId
      ? { revisionId: event.revisionId }
      : {}),
    ...("artifactId" in event ? { artifactId: event.artifactId } : {}),
    ...(failed ? { diagnosticCode: event.code } : {}),
  };

  const samples: MetricSample[] = [];
  if (event.type === "revision" && event.status === "candidate_rejected")
    samples.push({
      name: "invalid_candidate_count",
      value: 1,
      labels: {
        service: "gateway",
        operation: "validate_and_render",
        outcome: "failure",
        diagnosticCode: "INVALID_CANDIDATE",
      },
    });
  if (
    event.type === "tool_result" &&
    event.outcome === "error" &&
    event.code === "STALE_REVISION" &&
    isPromotionTool(event.tool)
  )
    samples.push({
      name: "promotion_conflict_count",
      value: 1,
      labels: {
        service: "gateway",
        operation: event.tool,
        outcome: "failure",
        diagnosticCode: event.code,
      },
    });
  if (event.type === "artifact")
    samples.push({
      name: "artifact_bytes",
      value: event.byteSize,
      labels: {
        service: "gateway",
        operation: "artifact",
        outcome: "success",
      },
    });
  if (event.type === "done")
    samples.push(...terminalMetrics(event, outcome, terminalDiagnosticCode));
  if (
    event.type === "revision" &&
    (event.status === "candidate_validated" ||
      event.status === "candidate_rejected") &&
    event.candidateId
  ) {
    return {
      record,
      samples,
      renderer: {
        version: "1",
        timestamp: event.timestamp,
        level: event.status === "candidate_validated" ? "info" : "error",
        service: "renderer",
        event: "render.completed",
        requestId: event.requestId,
        conversationId: event.sessionId,
        toolCallId: event.toolCallId,
        jobId: `${event.candidateId}-render`,
        candidateId: event.candidateId,
        outcome: event.status === "candidate_validated" ? "success" : "failure",
      },
    };
  }
  return { record, samples };
}
