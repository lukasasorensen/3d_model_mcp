import test from "node:test";
import assert from "node:assert/strict";
import { toolSpecs } from "../../../../dist/features/chat/chatTools.metadata.js";
import { createToolExecutor } from "../../../../dist/features/chat/services/toolExecution.service.js";
import { request } from "../../../fixtures/chat.fixture.mjs";
function fixture(callTool) {
  let rounds = 0;
  const events = [],
    metrics = [],
    subscriptions = [];
  const execute = createToolExecutor({
    request,
    requestId: "turn",
    client: { callTool },
    signal: new AbortController().signal,
    provider: {},
    sensitiveValues: new Set(),
    nextRound: () => ++rounds,
    fail: () => undefined,
    metric: (sample) => metrics.push(sample),
    emit: (event) => events.push(event),
    browserRenderer: {
      subscribe(id) {
        subscriptions.push(id);
        return () => subscriptions.push("closed");
      },
    },
  });
  return {
    events,
    metrics,
    subscriptions,
    run: (name, input) =>
      execute(
        toolSpecs.find((spec) => spec.name === name),
        input,
      ),
  };
}
for (const outcome of ["valid", "rejected", "error", "throw"]) {
  test("render unsubscribes once for " + outcome, async () => {
    const f = fixture(async () => {
      if (outcome === "throw") throw Error("transport");
      if (outcome === "error")
        return { isError: true, error: { code: "RENDER_FAILED" } };
      return {
        isError: false,
        structuredContent: {
          candidate: { candidateId: "candidate", state: outcome.toUpperCase() },
        },
      };
    });
    const run = f.run("validate_and_render", { candidateId: "candidate" });
    if (outcome === "throw")
      await assert.rejects(run, { message: "MCP_FAILURE" });
    else await run;
    assert.deepEqual(f.subscriptions, ["candidate", "closed"]);
    assert.equal(f.metrics.length, 1);
    assert.equal(f.metrics[0].name, "render_duration_ms");
    assert.equal(
      f.metrics[0].labels.outcome,
      outcome === "valid" ? "success" : "failure",
    );
    assert.deepEqual(
      f.events.slice(0, 2).map((event) => event.type),
      ["tool_start", "tool_result"],
    );
  });
}
test("restore carries causal IDs and leaves the three proposal slots intact", async () => {
  const calls = [];
  const f = fixture(async (name, input) => {
    calls.push([name, input]);
    return { isError: false, structuredContent: {} };
  });
  for (const name of [
    "restore_revision",
    "edit_parameters",
    "edit_model_files",
    "propose_model_source",
    "get_project_state",
  ])
    await f.run(name, { projectId: "wrong" });
  await assert.rejects(f.run("edit_parameters", {}), {
    message: "REPAIR_LIMIT_EXCEEDED",
  });
  assert.equal(calls.length, 5);
  for (const [i, [, input]] of calls.entries()) {
    assert.equal(input.projectId, request.projectId);
    assert.equal(input.requestId, i === 4 ? undefined : "turn");
    assert.equal(input.toolCallId, i === 4 ? undefined : "turn-t" + (i + 1));
  }
  assert.equal(f.metrics[0].name, "recovery_action_count");
});
