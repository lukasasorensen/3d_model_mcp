import { CAD_LIMITS, CHAT_LIMITS } from "@theoryfoundry/contracts";
import { FakeToolCallingModel } from "langchain";
import assert from "node:assert/strict";
import test from "node:test";
import { streamCadChat } from "../../../../../dist/index.js";
import {
  collect,
  exactClient,
  request,
} from "../../../../fixtures/chat.fixture.mjs";
test("allows exactly eight tool calls and blocks the ninth through LangChain middleware", async () => {
  let calls = 0;
  const provider = {
    id: "nine-call-test",
    createModel() {
      return new FakeToolCallingModel({
        toolCalls: [
          ...Array.from({ length: 9 }, (_, index) => [
            {
              id: `provider-${index}`,
              name: "get_project_state",
              args: { projectId: "provider-project" },
            },
          ]),
          [],
        ],
      });
    },
  };
  const client = exactClient(async (_name, input) => {
    calls += 1;
    assert.equal(input.projectId, "project-1");
    return {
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
    };
  });
  const events = await collect(
    streamCadChat(request, {
      client,
      provider,
      createId: () => "request-limit",
    }),
  );
  assert.equal(calls, 8);
  assert.ok(
    events.some(
      (event) => event.type === "error" && event.code === "TOOL_LIMIT_EXCEEDED",
    ),
  );
  assert.equal(events.filter((event) => event.type === "done").length, 1);
});

test("injects causal IDs and permits only two repairs in one request lineage", async () => {
  let candidate = 0;
  const inputs = [];
  const client = exactClient(async (name, input) => {
    inputs.push({ name, input });
    if (name === "get_project_state")
      return {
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
      };
    if (name === "propose_model_source") {
      candidate += 1;
      return {
        isError: false,
        structuredContent: {
          candidate: {
            candidateId: `candidate-${candidate}`,
            state: "CREATED",
          },
        },
      };
    }
    if (name === "validate_and_render")
      return {
        isError: false,
        structuredContent: {
          candidate: { candidateId: input.candidateId, state: "REJECTED" },
        },
      };
    throw new Error("unexpected tool");
  });
  const events = await collect(
    streamCadChat(
      { ...request, message: "Create a bracket" },
      { client, createId: () => "request-repair" },
    ),
  );
  assert.equal(
    inputs.filter((call) => call.name === "propose_model_source").length,
    3,
  );
  for (const [index, call] of inputs.entries()) {
    assert.equal(call.input.projectId, "project-1");
    if (call.name === "propose_model_source") {
      assert.equal(call.input.requestId, "request-repair");
      assert.equal(call.input.toolCallId, `request-repair-t${index + 1}`);
    }
  }
  assert.equal(
    events.filter(
      (event) =>
        event.type === "revision" && event.status === "candidate_rejected",
    ).length,
    3,
  );
  assert.ok(
    events.some(
      (event) =>
        event.type === "error" && event.code === "REPAIR_LIMIT_EXCEEDED",
    ),
  );
  assert.equal(events.filter((event) => event.type === "done").length, 1);
});

test("atomically blocks parallel fresh-candidate repair bypass before MCP invocation", async () => {
  const proposals = Array.from({ length: 4 }, (_, index) => ({
    id: `parallel-propose-${index}`,
    name: "propose_model_source",
    args: {
      projectId: "provider-project",
      parentRevision: null,
      source: `cube(${index + 1});`,
    },
  }));
  const validations = Array.from({ length: 4 }, (_, index) => ({
    id: `parallel-validate-${index}`,
    name: "validate_and_render",
    args: {
      projectId: "provider-project",
      candidateId: `candidate-${index + 1}`,
      previewProfile: "standard",
    },
  }));
  const provider = {
    id: "parallel-repair-bypass",
    createModel() {
      return new FakeToolCallingModel({
        toolCalls: [proposals, validations, []],
      });
    },
  };
  const invoked = [];
  const client = exactClient(async (name, input) => {
    invoked.push({ name, input });
    if (name === "propose_model_source")
      return {
        isError: false,
        structuredContent: {
          candidate: {
            candidateId: `candidate-${invoked.length}`,
            state: "CREATED",
          },
        },
      };
    return {
      isError: false,
      structuredContent: {
        candidate: { candidateId: input.candidateId, state: "REJECTED" },
      },
    };
  });
  const events = await collect(
    streamCadChat(request, {
      client,
      provider,
      createId: () => "request-parallel-repair",
    }),
  );
  assert.equal(
    invoked.filter((call) => call.name === "propose_model_source").length,
    3,
  );
  assert.equal(
    invoked.filter((call) => call.name === "validate_and_render").length,
    0,
  );
  assert.ok(
    events.some(
      (event) =>
        event.type === "error" && event.code === "REPAIR_LIMIT_EXCEEDED",
    ),
  );
  assert.equal(events.at(-1).outcome, "failed");
});

for (const scenario of [
  "parallel result",
  "sequential result",
  "repair budget",
]) {
  test(
    "a transport failure cannot mask a later limit for " + scenario,
    async () => {
      const read = {
        id: "first",
        name: "get_project_state",
        args: { projectId: request.projectId },
      };
      const repair = scenario === "repair budget";
      const calls = repair
        ? Array.from({ length: CHAT_LIMITS.maxRepairAttempts + 2 }, (_, i) => ({
            id: "proposal-" + i,
            name: "propose_model_source",
            args: {
              projectId: request.projectId,
              parentRevision: null,
              source: "cube(1);",
            },
          }))
        : [{ ...read, id: "second" }];
      const rounds =
        scenario === "parallel result"
          ? [[read, ...calls]]
          : [read, ...calls].map((call) => [call]);
      let invoked = 0;
      const events = await collect(
        streamCadChat(request, {
          provider: {
            id: "mixed-failures",
            createModel: () =>
              new FakeToolCallingModel({ toolCalls: [...rounds, []] }),
          },
          client: exactClient(async () => {
            if (++invoked === 1) throw new Error("transport");
            return {
              isError: false,
              structuredContent: repair
                ? {
                    candidate: {
                      candidateId: "candidate-" + invoked,
                      state: "CREATED",
                    },
                  }
                : { value: "a".repeat(CAD_LIMITS.toolResultBytes + 1) },
            };
          }),
        }),
      );
      assert.equal(
        events.find((event) => event.type === "tool_result")?.code,
        "MCP_FAILURE",
      );
      assert.equal(invoked, repair ? CHAT_LIMITS.maxRepairAttempts + 2 : 2);
      assert.equal(events.at(-2).type, "error");
      assert.equal(
        events.at(-2).code,
        repair ? "REPAIR_LIMIT_EXCEEDED" : "TOOL_RESULT_TOO_LARGE",
      );
      assert.equal(events.at(-1).outcome, "failed");
    },
  );
}

test("rejects oversized UTF-8 MCP results before model context", async () => {
  const provider = {
    id: "oversized-result",
    createModel() {
      return new FakeToolCallingModel({
        toolCalls: [
          [
            {
              id: "large",
              name: "get_project_state",
              args: { projectId: "provider-project" },
            },
          ],
          [],
        ],
      });
    },
  };
  const canary = "秘密".repeat(600_000);
  assert.ok(
    new TextEncoder().encode(JSON.stringify({ canary })).byteLength >
      2 * 1024 * 1024,
  );
  const events = await collect(
    streamCadChat(request, {
      client: exactClient(async () => ({
        isError: false,
        structuredContent: { canary },
      })),
      provider,
      createId: () => "request-large-result",
    }),
  );
  assert.ok(
    events.some(
      (event) =>
        event.type === "error" && event.code === "TOOL_RESULT_TOO_LARGE",
    ),
  );
  assert.equal(
    events.some(
      (event) =>
        event.type === "assistant_delta" && event.delta.includes("秘密"),
    ),
    false,
  );
  assert.equal(events.at(-1).outcome, "failed");
  assert.equal(CAD_LIMITS.toolResultBytes, 512 * 1024);
});

test("bounds assistant output and deltas by UTF-8 bytes", async () => {
  const provider = {
    id: "multibyte-output",
    createModel() {
      return new FakeToolCallingModel({
        toolCalls: [
          [
            {
              id: "unicode",
              name: "get_project_state",
              args: { projectId: "provider-project" },
            },
          ],
          [],
        ],
      });
    },
  };
  const blob = "😀".repeat(20_000);
  const events = await collect(
    streamCadChat(request, {
      client: exactClient(async () => ({
        isError: false,
        structuredContent: { blob },
      })),
      provider,
      createId: () => "request-unicode",
    }),
  );
  const deltas = events
    .filter((event) => event.type === "assistant_delta")
    .map((event) => event.delta);
  assert.ok(deltas.length > 0);
  assert.ok(
    deltas.every(
      (delta) =>
        new TextEncoder().encode(delta).byteLength <=
        CHAT_LIMITS.assistantDeltaCharacters,
    ),
  );
  assert.ok(
    new TextEncoder().encode(deltas.join("")).byteLength <=
      CHAT_LIMITS.assistantOutputCharacters,
  );
});

for (const editTool of ["edit_parameters", "edit_model_files"])
  test(`${editTool} shares source proposal repair limits and receives server causal IDs`, async () => {
    const calls = [];
    const steps = [editTool, "propose_model_source", editTool, editTool];
    const provider = {
      id: "parameter-repairs",
      createModel: () =>
        new FakeToolCallingModel({
          toolCalls: steps.map((name, index) => [
            {
              id: `provider-${index}`,
              name,
              args: {
                projectId: "wrong-project",
                parentRevision: "revision-1",
                ...(name === "edit_parameters"
                  ? {
                      modelBody: "cube(width);",
                      operations: [
                        {
                          op: "create",
                          parameter: {
                            id: "width",
                            binding: "width",
                            type: "number",
                            label: "Width",
                            defaultValue: 10,
                            value: 20,
                          },
                        },
                      ],
                    }
                  : name === "edit_model_files"
                    ? {
                        operations: [{ op: "rename_file", id: "a", name: "A" }],
                      }
                    : { source: "cube(1);" }),
              },
            },
          ]),
        }),
    };
    const client = exactClient(async (name, input) => {
      if (name === "get_project_state")
        return {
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
        };
      calls.push({ name, input });
      return {
        isError: false,
        structuredContent: {
          candidate: {
            candidateId: `candidate-${calls.length}`,
            state: "CREATED",
          },
        },
      };
    });
    const events = await collect(
      streamCadChat(request, {
        client,
        provider,
        createId: () => "parameter-repair",
      }),
    );
    assert.deepEqual(
      calls.map((call) => call.name),
      steps.slice(0, 3),
    );
    calls.forEach(({ input }, index) => {
      assert.equal(input.projectId, request.projectId);
      assert.equal(input.requestId, "parameter-repair");
      assert.equal(input.toolCallId, `parameter-repair-t${index + 1}`);
    });
    assert.ok(
      events.some(
        (event) =>
          event.type === "error" && event.code === "REPAIR_LIMIT_EXCEEDED",
      ),
    );
  });
