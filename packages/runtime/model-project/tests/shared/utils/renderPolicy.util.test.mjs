import test from "node:test";
import assert from "node:assert/strict";
import { CAD_LIMITS } from "@theoryfoundry/contracts";
import {
  renderer,
  acceptRendererProvenance,
} from "../../fixtures/fileProject.fixture.mjs";
import {
  evaluateRenderResult,
  assertArtifactSet,
} from "../../../dist/shared/utils/renderPolicy.util.js";
const sourceHash = "a".repeat(64);
for (const [format, limit, wrongMime] of [
  ["stl", CAD_LIMITS.previewBytes, "model/3mf"],
  ["3mf", CAD_LIMITS.exportBytes, "model/stl"],
]) {
  test(
    format +
      " applies the same limits and MIME binding to renders and saved manifests",
    async () => {
      const rawResult = await renderer.validateAndRender({ sourceHash });
      const target = rawResult.artifacts.find((item) => item.format === format);
      const evaluate = () =>
        evaluateRenderResult({
          rawResult,
          sourceHash,
          acceptRendererProvenance,
          validationPolicyVersion: rawResult.validationPolicyVersion,
          hashBytes: () => "b".repeat(64),
        });
      target.bytes = new Uint8Array(limit);
      target.triangleCount =
        CAD_LIMITS.previewTriangles + Number(format === "3mf");
      const result = evaluate();
      assert.equal(result.outcome, "VALID");
      assert.deepEqual(
        result.artifacts.map((item) => item.filename),
        ["preview.stl", "export.3mf"],
      );
      const manifests = result.artifacts.map((item) => item.manifest);
      const check = () =>
        assertArtifactSet(manifests, sourceHash, result.provenance);
      check();
      const saved = manifests.find((item) => item.format === format);
      saved.byteSize++;
      target.bytes = new Uint8Array(limit + 1);
      assert.throws(check, { code: "ARTIFACT_HASH_MISMATCH" });
      assert.equal(evaluate().diagnostics[0].code, "ARTIFACT_LIMIT_EXCEEDED");
      saved.byteSize = limit;
      target.bytes = target.bytes.subarray(0, limit);
      if (format === "stl") {
        target.triangleCount++;
        assert.equal(evaluate().diagnostics[0].code, "ARTIFACT_LIMIT_EXCEEDED");
        target.triangleCount--;
      }
      target.mimeType = wrongMime;
      saved.mimeType = wrongMime;
      assert.throws(check, { code: "ARTIFACT_HASH_MISMATCH" });
      assert.equal(evaluate().diagnostics[0].code, "ARTIFACT_TYPE_MISMATCH");
    },
  );
}
