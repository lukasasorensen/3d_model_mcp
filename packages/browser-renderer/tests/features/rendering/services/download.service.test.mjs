import test from "node:test";
import assert from "node:assert/strict";
import { CAD_LIMITS } from "@theoryfoundry/contracts";
import { encodeDownload } from "../../../../dist/features/rendering/services/download.service.js";
for (const [format, limit] of [
  ["stl", CAD_LIMITS.previewBytes],
  ["3mf", CAD_LIMITS.exportBytes],
]) {
  test(
    format +
      " browser downloads bind the MIME type and enforce the format limit",
    async () => {
      const bytes = new Uint8Array(limit + 1);
      const result = await encodeDownload(bytes.subarray(0, limit), format);
      assert.equal(result.mimeType, "model/" + format);
      assert.equal(result.extension, format);
      await assert.rejects(encodeDownload(bytes, format), {
        message: "Generated download exceeds the browser artifact limit.",
      });
    },
  );
}
