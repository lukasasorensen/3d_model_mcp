import { FakeToolCallingModel } from "langchain";
import assert from "node:assert/strict";
import test from "node:test";
import { streamCadChat } from "../../../../../dist/index.js";
import {
  collect,
  exactClient,
  request,
} from "../../../../fixtures/chat.fixture.mjs";
test("emits causal observability from the real agent and public MCP results", async () => {
  const records = [];
  const metrics = [];
  const client = exactClient(async (name) =>
    name === "validate_and_render"
      ? {
          isError: false,
          structuredContent: {
            candidate: { candidateId: "candidate-1", state: "VALID" },
          },
        }
      : {
          isError: false,
          structuredContent: {
            state: {
              projectId: "project-1",
              currentRevision: null,
              source: null,
              artifacts: [],
              diagnostics: [],
            },
          },
        },
  );
  await collect(
    streamCadChat(request, {
      client,
      createId: () => "request-observed",
      createObservabilitySink: () => ({
        record: (event) => records.push(event),
        metric: (sample) => metrics.push(sample),
      }),
    }),
  );
  assert.equal(
    records.filter((record) => record.event === "agent.turn").length,
    1,
  );
  assert.ok(
    records.some(
      (record) =>
        record.event === "chat.tool_start" &&
        record.toolCallId === "request-observed-t1",
    ),
  );
  assert.ok(
    records.some(
      (record) => record.event === "chat.done" && record.outcome === "success",
    ),
  );
  assert.ok(
    records.every(
      (record) =>
        record.requestId === "request-observed" &&
        record.conversationId === request.sessionId,
    ),
  );
  assert.doesNotMatch(JSON.stringify(records), new RegExp(request.message));
  assert.ok(
    metrics.some(
      (sample) =>
        sample.name === "request_count" && sample.labels.outcome === "success",
    ),
  );
  assert.ok(
    metrics.some(
      (sample) => sample.name === "tool_rounds" && sample.value === 1,
    ),
  );
  assert.ok(
    metrics.every((sample) =>
      Object.keys(sample.labels).every((key) =>
        ["service", "operation", "outcome", "diagnosticCode"].includes(key),
      ),
    ),
  );
});

test("emits invalid-candidate, promotion-conflict, render, and recovery metrics from MCP outcomes", async () => {
  const provider = {
    id: "observability-outcomes",
    createModel() {
      return new FakeToolCallingModel({
        toolCalls: [
          [
            {
              id: "validate-call",
              name: "validate_and_render",
              args: {
                projectId: "project-1",
                candidateId: "candidate-bad",
                previewProfile: "standard",
              },
            },
          ],
          [
            {
              id: "promote-call",
              name: "promote_candidate",
              args: {
                projectId: "project-1",
                candidateId: "candidate-stale",
                expectedParentRevision: null,
              },
            },
          ],
          [
            {
              id: "restore-call",
              name: "restore_revision",
              args: { projectId: "project-1", revision: "revision-old" },
            },
          ],
          [],
        ],
      });
    },
  };
  const client = exactClient(async (name) => {
    if (name === "validate_and_render")
      return {
        isError: false,
        structuredContent: {
          candidate: {
            candidateId: "candidate-bad",
            state: "REJECTED",
            artifacts: [],
          },
        },
      };
    if (name === "promote_candidate")
      return {
        isError: true,
        error: { code: "STALE_REVISION", message: "stale" },
      };
    return {
      isError: false,
      structuredContent: {
        revision: {
          revisionId: "revision-restored",
          candidateId: "candidate-restored",
          artifacts: [],
        },
      },
    };
  });
  const metrics = [];
  await collect(
    streamCadChat(request, {
      client,
      provider,
      createId: () => "request-metrics",
      createObservabilitySink: () => ({
        record() {},
        metric: (sample) => metrics.push(sample),
      }),
    }),
  );
  assert.ok(
    metrics.some(
      (sample) =>
        sample.name === "render_duration_ms" &&
        sample.labels.outcome === "failure",
    ),
    JSON.stringify(metrics),
  );
  assert.ok(
    metrics.some((sample) => sample.name === "invalid_candidate_count"),
  );
  assert.ok(
    metrics.some((sample) => sample.name === "promotion_conflict_count"),
  );
  assert.ok(metrics.some((sample) => sample.name === "recovery_action_count"));
});

const promotion = {
  name: "promote_candidate",
  args: { candidateId: "candidate-1", expectedParentRevision: null },
};
for (const { name, args, code, conflicts } of [
  { ...promotion, code: "STALE_REVISION", conflicts: 1 },
  { ...promotion, code: "INVALID_CANDIDATE", conflicts: 0 },
  { ...promotion, code: undefined, conflicts: 0 },
  {
    name: "propose_model_source",
    args: { parentRevision: "revision-old", source: "cube(1);" },
    code: "STALE_REVISION",
    conflicts: 0,
  },
  {
    name: "export_model",
    args: { revision: "revision-old", format: "stl" },
    code: "STALE_REVISION",
    conflicts: 0,
  },
]) {
  test(`${name} ${code ?? "success"} increments promotion_conflict_count by ${conflicts}`, async () => {
    const records = [];
    const metrics = [];
    const call = {
      id: "call",
      name,
      args: { projectId: request.projectId, ...args },
    };
    const events = await collect(
      streamCadChat(request, {
        provider: {
          id: "promotion-telemetry",
          createModel: () =>
            new FakeToolCallingModel({ toolCalls: [[call], []] }),
        },
        client: exactClient(async () =>
          code
            ? { isError: true, error: { code, message: "rejected" } }
            : {
                isError: false,
                structuredContent: {
                  revision: {
                    revisionId: "revision-1",
                    candidateId: "candidate-1",
                  },
                },
              },
        ),
        createObservabilitySink: () => ({
          record: (event) => records.push(event),
          metric: (sample) => metrics.push(sample),
        }),
      }),
    );
    const results = events.filter((event) => event.type === "tool_result");
    assert.equal(results.length, 1);
    const [result] = results;
    assert.equal(result.tool, name);
    assert.equal(result.outcome, code ? "error" : "success");
    assert.equal(result.code, code);
    const record = records.find(
      (entry) =>
        entry.event === "chat.tool_result" &&
        entry.toolCallId === result.toolCallId,
    );
    assert.equal(record.outcome, code ? "failure" : "success");
    assert.equal(record.diagnosticCode, code);
    const samples = metrics.filter(
      (sample) => sample.name === "promotion_conflict_count",
    );
    assert.equal(samples.length, conflicts);
    if (conflicts) {
      assert.equal(samples[0].value, 1);
      assert.deepEqual(samples[0].labels, {
        service: "gateway",
        operation: "promote_candidate",
        outcome: "failure",
        diagnosticCode: "STALE_REVISION",
      });
    }
  });
}
