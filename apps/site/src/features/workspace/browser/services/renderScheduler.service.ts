import type { RenderSource } from "../renderJobs.types";
interface SchedulerOptions {
  sources: readonly RenderSource[];
  visible(): boolean;
  acquire(): (() => void) | undefined;
  setStatus(message: string): void;
  setIsRendering(active: boolean): void;
}
export function createRenderScheduler(options: SchedulerOptions): {
  wake(): Promise<void>;
  close(): void;
} {
  const controller = new AbortController();
  const { signal } = controller;
  let running = false;
  let pending = false;
  let invalidate: (() => void) | undefined;
  async function wake(): Promise<void> {
    if (signal.aborted) return;
    if (running) {
      pending = true;
      invalidate?.();
      return;
    }
    if (!options.visible()) return;
    const release = options.acquire();
    if (!release) return;
    running = true;
    pending = false;
    try {
      for (const source of options.sources) {
        const run = await source.claim(signal);
        if (signal.aborted) return;
        if (!run) continue;
        pending = true;
        options.setIsRendering(true);
        options.setStatus(source.pending);
        await run((callback) => {
          invalidate = callback;
        });
        if (!signal.aborted) options.setStatus(source.finished);
        return;
      }
    } catch {
      if (!signal.aborted)
        options.setStatus(
          "MCP rendering is unavailable. Keep this project visible and retry from Codex.",
        );
    } finally {
      invalidate = undefined;
      release();
      running = false;
      options.setIsRendering(false);
      if (pending && !signal.aborted) void wake();
    }
  }
  return { wake, close: () => controller.abort() };
}
