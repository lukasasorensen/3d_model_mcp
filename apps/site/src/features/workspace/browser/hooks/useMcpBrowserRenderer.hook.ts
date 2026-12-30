"use client";
import { createRenderScheduler } from "../services/renderScheduler.service";
import { createRenderSources } from "../services/renderJobs.service";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BrowserRenderLease,
  completeLocalMcpBrowserRender,
  completeRemoteMcpBrowserRender,
  useBrowserRenderer,
} from "../../../browser-rendering/browser/index";
import {
  ActivePreview,
  completeModelPreview,
} from "../../../model-preview/browser/index";

export function useMcpBrowserRenderer(options: {
  projectId: string;
  sessionId: string;
  localEnabled: boolean;
  remoteEnabled: boolean;
  isAvailable: boolean;
  renderWake: number;
}): {
  isRendering: boolean;
  status: string;
  acquire: () => Promise<boolean>;
  release: () => void;
  tryDraftRenderer: (cancel: () => void) => (() => void) | undefined;
} {
  const { renderPreview, renderModelPng, generateDownload } =
    useBrowserRenderer();
  const {
    projectId,
    sessionId,
    localEnabled,
    remoteEnabled,
    isAvailable,
    renderWake,
  } = options;
  const lease = useRef(new BrowserRenderLease());
  const [isRendering, setIsRendering] = useState(false);
  const [status, setStatus] = useState("");
  const acquire = useCallback(() => lease.current.acquireForeground(), []);
  const tryDraftRenderer = useCallback(
    (cancel: () => void) => lease.current.tryPreview(cancel),
    [],
  );
  const tryBackground = useCallback(() => lease.current.tryBackground(), []);
  const pumpRef = useRef<() => void>(() => undefined);
  const release = useCallback(() => {
    lease.current.release();
    pumpRef.current();
  }, []);
  useEffect(() => {
    pumpRef.current();
  }, [renderWake]);

  useEffect(() => {
    if (!sessionId || !isAvailable) return;
    const sources = createRenderSources({
      projectId,
      sessionId,
      localEnabled,
      remoteEnabled,
      generateDownload,
      remote: (job, signal) =>
        completeRemoteMcpBrowserRender(renderPreview, job, sessionId, signal),
      local: (job, signal) =>
        completeLocalMcpBrowserRender(renderPreview, job, sessionId, signal),
      preview: async (job, signal, readState, watch) => {
        const active = new ActivePreview(signal, readState);
        watch(() => active.invalidate());
        // Cover deletion between the claim and installing this monitor.
        active.invalidate();
        try {
          await completeModelPreview(
            renderModelPng,
            job,
            sessionId,
            active.signal,
            () => active.close(),
          );
        } finally {
          active.close();
        }
      },
    });
    const scheduler = createRenderScheduler({
      sources,
      visible: () => document.visibilityState === "visible",
      acquire: () =>
        tryBackground() ? (): void => lease.current.release() : undefined,
      setIsRendering,
      setStatus,
    });
    const wake = (): void => {
      void scheduler.wake();
    };
    pumpRef.current = wake;
    document.addEventListener("visibilitychange", wake);
    wake();
    return (): void => {
      scheduler.close();
      pumpRef.current = (): undefined => undefined;
      document.removeEventListener("visibilitychange", wake);
    };
  }, [
    projectId,
    sessionId,
    localEnabled,
    remoteEnabled,
    isAvailable,
    tryBackground,
    renderPreview,
    renderModelPng,
    generateDownload,
  ]);
  return { isRendering, status, acquire, release, tryDraftRenderer };
}
