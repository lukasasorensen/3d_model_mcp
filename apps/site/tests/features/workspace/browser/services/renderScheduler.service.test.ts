import assert from "node:assert/strict";
import test from "node:test";
import { createRenderScheduler } from "../../../../../src/features/workspace/browser/services/renderScheduler.service";
import { createRenderSources } from "../../../../../src/features/workspace/browser/services/renderJobs.service";
import type { RenderSource } from "../../../../../src/features/workspace/browser/renderJobs.types";

function fixture(
  sources: RenderSource[],
): ReturnType<typeof createRenderScheduler> & { events: string[] } {
  const events: string[] = [];
  const scheduler = createRenderScheduler({
    sources,
    visible: () => true,
    acquire: () => {
      events.push("acquire");
      return (): void => {
        events.push("release");
      };
    },
    setStatus: (status) => events.push(status),
    setIsRendering: (active) => events.push(String(active)),
  });
  return { ...scheduler, events };
}
const jobs: Parameters<typeof createRenderSources>[0] = {
  projectId: "project",
  sessionId: "session",
  remoteEnabled: true,
  localEnabled: true,
  remote: async () => undefined,
  local: async () => undefined,
  preview: async () => undefined,
  generateDownload: async () => ({
    bytes: new Uint8Array([1]),
    mimeType: "model/stl",
    extension: "stl" as const,
  }),
};
void test("only a 204 advances in priority order and a failed claim ends the pass", async () => {
  const paths: string[] = [];
  let error = false;
  const scheduler = fixture(
    createRenderSources(jobs, async (url, options) => {
      paths.push(options?.method + " " + String(url));
      return new Response(null, { status: error ? 503 : 204 });
    }),
  );
  await scheduler.wake();
  assert.deepEqual(paths, [
    "POST /v1/projects/project/mcp-render-jobs/claim",
    "GET /v1/local-mcp/browser-renders/next?projectId=project",
    "POST /v1/projects/project/export-jobs/claim",
    "POST /v1/projects/project/preview-jobs/claim",
  ]);
  error = true;
  await scheduler.wake();
  assert.equal(paths.length, 5);
  assert.ok(
    scheduler.events.some((message) => message.includes("unavailable")),
  );
  assert.equal(
    scheduler.events.filter((event) => event === "release").length,
    2,
  );
});
void test("preview invalidations coalesce into a single new pass after release", async () => {
  let calls = 0,
    invalidated = 0;
  const done = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const source: RenderSource = {
    pending: "pending",
    finished: "finished",
    async claim(): ReturnType<RenderSource["claim"]> {
      if (++calls > 1) return;
      return async (watch) => {
        watch(() => invalidated++);
        started.resolve();
        await done.promise;
      };
    },
  };
  const scheduler = fixture([
    source,
    {
      ...source,
      async claim(): ReturnType<RenderSource["claim"]> {
        calls++;
        return undefined;
      },
    },
  ]);
  const first = scheduler.wake();
  await started.promise;
  await Promise.all([scheduler.wake(), scheduler.wake()]);
  assert.equal(invalidated, 2);
  assert.equal(calls, 1);
  done.resolve();
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 3);
  assert.deepEqual(scheduler.events, [
    "acquire",
    "true",
    "pending",
    "finished",
    "release",
    "false",
    "acquire",
    "release",
    "false",
  ]);
});
function exportClaim(): Response {
  return Response.json({
    job: {
      jobId: "export",
      projectId: "project",
      revision: "revision",
      source: "cube(1);",
      sourceHash: "a".repeat(64),
      token: "b".repeat(64),
      deadline: new Date().toISOString(),
      format: "stl",
    },
  });
}

for (const kind of ["export", "preview"]) {
  void test(
    "a malformed " + kind + " claim does not strand the next export",
    async () => {
      let malformed = false;
      let delivered = false;
      const uploads: Headers[] = [];
      const scheduler = fixture(
        createRenderSources(
          { ...jobs, remoteEnabled: false, localEnabled: kind === "preview" },
          async (url, init) => {
            const path = String(url);
            if (!malformed && path.endsWith("/" + kind + "-jobs/claim")) {
              malformed = true;
              return kind === "export"
                ? new Response('{"job":')
                : Response.json({ job: {} });
            }
            if (
              malformed &&
              !delivered &&
              path.endsWith("/export-jobs/claim")
            ) {
              delivered = true;
              return exportClaim();
            }
            if (path.endsWith("/export-jobs/complete")) {
              uploads.push(new Headers(init?.headers));
              return Response.json({ accepted: true });
            }
            return new Response(null, { status: 204 });
          },
        ),
      );
      await scheduler.wake();
      await new Promise((resolve) => setImmediate(resolve));
      assert.ok(
        scheduler.events.some((message) => message.includes("unavailable")),
      );
      assert.equal(uploads.length, 1);
      assert.equal(uploads[0]?.get("x-export-id"), "export");
      assert.equal(uploads[0]?.has("x-export-failed"), false);
      assert.deepEqual(
        scheduler.events.filter(
          (event) => event === "acquire" || event === "release",
        ),
        ["acquire", "release", "acquire", "release", "acquire", "release"],
      );
    },
  );
}

for (const abort of [false, true]) {
  void test(
    "export with MCP disabled " +
      (abort
        ? "aborts without reporting failure"
        : "reports an upload failure once"),
    async () => {
      const uploads: Headers[] = [];
      const started = Promise.withResolvers<void>();
      let claimed = false;
      const sources = createRenderSources(
        { ...jobs, remoteEnabled: false, localEnabled: false },
        async (url, init) => {
          if (String(url).endsWith("/claim")) {
            if (claimed) return new Response(null, { status: 204 });
            claimed = true;
            return exportClaim();
          }
          uploads.push(new Headers(init?.headers));
          started.resolve();
          if (abort)
            return new Promise((_resolve, reject) =>
              init?.signal?.addEventListener("abort", () =>
                reject(new Error("cancelled")),
              ),
            );
          return new Response(null, { status: 500 });
        },
      );
      assert.equal(sources.length, 1);
      const scheduler = fixture(sources);
      const first = scheduler.wake();
      await started.promise;
      if (abort) scheduler.close();
      await first;
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(uploads.length, abort ? 1 : 2);
      assert.equal(uploads[0]?.get("x-export-id"), "export");
      assert.equal(
        uploads[1]?.get("x-export-failed"),
        abort ? undefined : "true",
      );
      assert.equal(scheduler.events.includes("release"), true);
      assert.equal(
        scheduler.events.some((message) => message.includes("unavailable")),
        !abort,
      );
    },
  );
}
