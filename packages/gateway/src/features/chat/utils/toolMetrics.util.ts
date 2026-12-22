import {
  CAD_LIMITS,
  CHAT_LIMITS,
  type MetricSample,
} from "@theoryfoundry/contracts";
export function renderDuration(
  elapsed: number,
  diagnosticCode?: string,
): MetricSample {
  return {
    name: "render_duration_ms",
    value: Math.min(elapsed, CHAT_LIMITS.requestTimeoutMs),
    labels: {
      service: "gateway",
      operation: "validate_and_render",
      outcome: diagnosticCode ? "failure" : "success",
      ...(diagnosticCode ? { diagnosticCode } : {}),
    },
  };
}
export function artifactMetrics(
  content: Record<string, unknown>,
): MetricSample[] {
  const samples: MetricSample[] = [];
  function collect(artifact: unknown): void {
    if (
      !artifact ||
      typeof artifact !== "object" ||
      !("triangleCount" in artifact)
    )
      return;
    const { triangleCount } = artifact;
    if (
      typeof triangleCount === "number" &&
      Number.isInteger(triangleCount) &&
      triangleCount >= 0 &&
      triangleCount <= CAD_LIMITS.previewTriangles
    )
      samples.push({
        name: "artifact_triangles",
        value: triangleCount,
        labels: {
          service: "gateway",
          operation: "artifact",
          outcome: "success",
        },
      });
  }
  for (const value of [content.candidate, content.revision, content.state]) {
    if (
      value &&
      typeof value === "object" &&
      "artifacts" in value &&
      Array.isArray(value.artifacts)
    )
      for (const artifact of value.artifacts) collect(artifact);
  }
  collect(content.artifact);
  return samples;
}
