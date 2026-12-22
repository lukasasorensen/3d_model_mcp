import type { ArtifactFormat } from "@theoryfoundry/contracts";
export const ARTIFACT_FILES = Object.freeze({
  stl: "preview.stl",
  "3mf": "export.3mf",
} as const satisfies Record<ArtifactFormat, string>);
