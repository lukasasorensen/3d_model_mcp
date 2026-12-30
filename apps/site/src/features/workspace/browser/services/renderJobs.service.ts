import {
  exportJobSchema,
  localMcpBrowserRenderJobSchema,
  previewJobSchema,
  previewStatusSchema,
  remoteMcpBrowserRenderJobSchema,
  type LocalMcpBrowserRenderJob,
  type RemoteMcpBrowserRenderJob,
  type PreviewJob,
} from "@theoryfoundry/contracts";
import type { BrowserRenderer } from "../../../browser-rendering/browser/index";
import type { RenderSource, WatchPreview } from "../renderJobs.types";

interface RenderJobs {
  projectId: string;
  sessionId: string;
  localEnabled: boolean;
  remoteEnabled: boolean;
  generateDownload: BrowserRenderer["generateDownload"];
  remote(job: RemoteMcpBrowserRenderJob, signal: AbortSignal): Promise<void>;
  local(job: LocalMcpBrowserRenderJob, signal: AbortSignal): Promise<void>;
  preview(
    job: PreviewJob,
    signal: AbortSignal,
    readState: (
      signal: AbortSignal,
    ) => Promise<"pending" | "completed" | "cancelled">,
    watch: WatchPreview,
  ): Promise<void>;
}
export function createRenderSources(
  jobs: RenderJobs,
  request: typeof fetch = fetch,
): RenderSource[] {
  const project = encodeURIComponent(jobs.projectId);
  const root = `/v1/projects/${project}`;
  const headers = { "x-theoryfoundry-session-id": jobs.sessionId };
  function source<T>(
    path: string,
    method: "POST" | "GET",
    schema: { parse(value: unknown): T },
    pending: string,
    finished: string,
    execute: (
      job: T,
      signal: AbortSignal,
      watch: WatchPreview,
    ) => Promise<void>,
  ): RenderSource {
    return {
      pending,
      finished,
      async claim(signal): ReturnType<RenderSource["claim"]> {
        const response = await request(path, {
          method,
          headers,
          signal,
          cache: "no-store",
        });
        if (response.status === 204) return;
        if (response.status !== 200) throw new Error("Render claim failed.");
        // A 200 consumes a job. Let the scheduler queue the next pass before decoding.
        return async (watch): Promise<void> => {
          const payload: unknown = await response.json();
          signal.throwIfAborted();
          if (!payload || typeof payload !== "object" || !("job" in payload))
            throw new Error("Invalid job response.");
          return execute(schema.parse(payload.job), signal, watch);
        };
      },
    };
  }
  async function uploadExport(
    job: ReturnType<typeof exportJobSchema.parse>,
    signal: AbortSignal,
  ): Promise<void> {
    const url = `${root}/export-jobs/complete`;
    const uploadHeaders = {
      ...headers,
      "content-type": "application/octet-stream",
      "x-export-id": job.jobId,
      "x-export-token": job.token,
      "x-source-hash": job.sourceHash,
    };
    try {
      const generated = await jobs.generateDownload(
        job.source,
        job.format,
        signal,
      );
      signal.throwIfAborted();
      const completed = await request(url, {
        method: "POST",
        signal,
        headers: uploadHeaders,
        body: new Uint8Array(generated.bytes),
      });
      if (!completed.ok) throw new Error("Export upload failed.");
    } catch (error) {
      if (!signal.aborted)
        await request(url, {
          method: "POST",
          signal,
          headers: { ...uploadHeaders, "x-export-failed": "true" },
        }).catch(() => undefined);
      throw error;
    }
  }
  function deliverPreview(
    job: PreviewJob,
    signal: AbortSignal,
    watch: WatchPreview,
  ): Promise<void> {
    return jobs.preview(
      job,
      signal,
      async (statusSignal) => {
        const response = await request(`${root}/preview-jobs/status`, {
          method: "POST",
          signal: statusSignal,
          cache: "no-store",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ jobId: job.jobId, token: job.token }),
        });
        if (!response.ok) throw new Error("Preview status is unavailable.");
        return previewStatusSchema.parse(await response.json()).state;
      },
      watch,
    );
  }
  const sources: RenderSource[] = [];
  if (jobs.remoteEnabled)
    sources.push(
      source(
        `${root}/mcp-render-jobs/claim`,
        "POST",
        remoteMcpBrowserRenderJobSchema,
        "Validating a model requested by Codex…",
        "Codex validation finished. Waiting for a revision update.",
        jobs.remote,
      ),
    );
  if (jobs.localEnabled)
    sources.push(
      source(
        `/v1/local-mcp/browser-renders/next?projectId=${project}`,
        "GET",
        localMcpBrowserRenderJobSchema,
        "Validating a model requested by local Codex…",
        "Local Codex validation finished.",
        jobs.local,
      ),
    );
  sources.push(
    source(
      `${root}/export-jobs/claim`,
      "POST",
      exportJobSchema,
      "Generating a downloadable export…",
      "Export ready for download.",
      uploadExport,
    ),
  );
  if (jobs.localEnabled || jobs.remoteEnabled)
    sources.push(
      source(
        `${root}/preview-jobs/claim`,
        "POST",
        previewJobSchema,
        "Rendering a PNG preview requested by Codex…",
        "PNG preview delivered to Codex.",
        deliverPreview,
      ),
    );
  return sources;
}
