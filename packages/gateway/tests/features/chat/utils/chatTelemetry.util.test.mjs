import test from "node:test";
import assert from "node:assert/strict";
import {
  isPromotionTool,
  toolSpecs,
} from "../../../../dist/features/chat/chatTools.metadata.js";
import { projectChatTelemetry } from "../../../../dist/features/chat/utils/chatTelemetry.util.js";
const base = {
  version: "3",
  requestId: "turn",
  sessionId: "session",
  sequence: 1,
  timestamp: new Date().toISOString(),
};
test("stale conflicts follow each registered tool's result policy", () => {
  for (const { name, policy } of toolSpecs) {
    const promotes = policy.result === "promotion";
    assert.equal(isPromotionTool(name), promotes, name);
    const { samples } = projectChatTelemetry({
      ...base,
      type: "tool_result",
      tool: name,
      toolCallId: "turn-t1",
      outcome: "error",
      code: "STALE_REVISION",
    });
    const conflicts = samples.filter(
      (sample) => sample.name === "promotion_conflict_count",
    );
    assert.deepEqual(
      conflicts.map((sample) => sample.labels.operation),
      promotes ? [name] : [],
      name,
    );
  }
});

test("terminal metrics share outcome and bounded failure labels", () => {
  const { samples, record } = projectChatTelemetry(
    { ...base, type: "done", outcome: "failed", toolRounds: 4 },
    "REQUEST_TIMEOUT",
  );
  assert.equal(record.outcome, "failure");
  assert.deepEqual(
    samples.map((s) => [s.name, s.value]),
    [
      ["request_count", 1],
      ["tool_rounds", 4],
      ["request_failure", 1],
      ["timeout_count", 1],
    ],
  );
  assert.ok(
    samples.every((s) => s.labels.diagnosticCode === "REQUEST_TIMEOUT"),
  );
});
test("rejected revisions produce one renderer record and one invalid candidate metric", () => {
  const { samples, renderer } = projectChatTelemetry({
    ...base,
    type: "revision",
    status: "candidate_rejected",
    toolCallId: "turn-t1",
    candidateId: "part",
  });
  assert.equal(renderer.event, "render.completed");
  assert.equal(renderer.outcome, "failure");
  assert.equal(renderer.candidateId, "part");
  assert.deepEqual(
    samples.map((s) => s.name),
    ["invalid_candidate_count"],
  );
});
