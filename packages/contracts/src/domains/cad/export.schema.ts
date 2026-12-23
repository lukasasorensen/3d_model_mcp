import {
  artifactFormatSchema,
  artifactMimeTypeSchema,
} from "./artifact.schema.js";
import { CAD_LIMITS } from "./cad.constants.js";
import * as z from "zod/v4";

export const exportMetadataSchema = z
  .object({
    exportId: z.string(),
    projectId: z.string(),
    revision: z.string(),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    format: artifactFormatSchema,
    mimeType: artifactMimeTypeSchema,
    filename: z.string(),
    hash: z.string().regex(/^[a-f0-9]{64}$/),
    byteSize: z.number().int().positive().max(CAD_LIMITS.exportBytes),
    expiresAt: z.string().datetime(),
  })
  .strict();

export const exportReceiptSchema = exportMetadataSchema.extend({
  downloadUrl: z.string().url(),
  downloadExpiresAt: z.string().datetime(),
});

export const exportJobSchema = z
  .object({
    jobId: z.string(),
    projectId: z.string(),
    revision: z.string(),
    source: z.string().max(256 * 1024),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    format: artifactFormatSchema,
    token: z.string().regex(/^[a-f0-9]{64}$/),
    deadline: z.string().datetime(),
  })
  .strict();
