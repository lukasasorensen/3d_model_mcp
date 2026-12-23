import { ARTIFACT_FORMATS } from "@theoryfoundry/contracts";
import type { DownloadFormat } from "./rendering.types.js";
export const DOWNLOAD_MIME_TYPES: Readonly<Record<DownloadFormat, string>> =
  Object.freeze({
    stl: ARTIFACT_FORMATS.stl.mimeType,
    "3mf": ARTIFACT_FORMATS["3mf"].mimeType,
    glb: "model/gltf-binary",
  });
