# Hosted worker API

The [stdio worker](local-stdio-worker.md) uses these endpoints for local rendering.
Enable [both worker flags](local-worker-availability.md) and use an OAuth bearer
token for `<origin>/mcp` with `cad:tools` and a current grant.
Native callers may omit `Origin`. If supplied, it must match the configured origin.
Every response uses `Cache-Control: no-store`.

Send POST requests under `/v1/worker/`. JSON requests have a 128 KiB limit
and a ten-second read deadline. Keep capabilities in request bodies. See the
[worker schemas](../packages/contracts/src/domains/worker/) for the complete version 1 contracts.

| Prefix        | Operations                                        |
| ------------- | ------------------------------------------------- |
| `validation/` | `begin`, `status`, `complete`, `cancel`           |
| `preview/`    | `source`                                          |
| `exports/`    | `begin`, `status`, multipart `complete`, `cancel` |

## Validation

`validation/begin` takes `version: "1"`, `projectId`, `candidateId` and
`previewProfile: "standard"`. It returns the immutable source and hash,
`attemptId`, `jobId`, `token`, `deadline`, `validationPolicyVersion` and
`executionOrigin: "local-worker"`.

Use `projectId`, `candidateId`, `jobId` and `token` for `status` and `cancel`.
For `complete`, add `sourceHash` and `result` with `outcome` (`VALID`, `REJECTED`
or `FAILED`), diagnostics, provenance and geometry for valid models.
The server checks the source, renderer pins and active attempt before updating
the candidate. Promotion requires a separate MCP call.

Status includes the job ID, deadline, execution origin, state and optional
candidate. The states are `PENDING`, `COMPLETED`, `CANCELLED` and `EXPIRED`.
Browser and worker claims share one candidate state. A running attempt excludes
other claims. Failure, cancellation and expiry make the candidate retryable.
Model rejection is terminal. A successful completion stores the candidate
transition and response together. An exact retry returns that snapshot even
after promotion.

## Preview source

`preview/source` takes `version: "1"` and `projectId`. Omit selectors for the
current revision, or pass one `revisionId` or `candidateId`. A candidate must be
`VALID`. Use its saved revision after promotion.

The response pins one target and includes its ID, `projectId`, `version`,
`source` (up to 256 KiB), `sourceHash` and `renderer` metadata. Check the
SHA-256 of UTF-8 source and renderer compatibility before rendering. This read
creates no job. The worker chooses the camera and returns the PNG through MCP.

## Exports

`exports/begin` takes `version: "1"`, `projectId`, the current `revisionId`,
`format` (`stl` or `3mf`) and `previewProfile: "standard"`. A new lease pins
the revision even if another promotion occurs. It returns the target, `jobId`,
`exportId`, `token`, `sourceHash`, `source`, `renderer`, `deadline`,
`state: "PENDING"` and `executionOrigin: "local-worker"`. A reusable artifact
returns `state: "COMPLETED"`, `reused: true`, `metadata` and a `receipt`.

`status` and `cancel` require this binding. Use the hash and token from the lease:

```json
{
  "version": "1",
  "projectId": "project-id",
  "revisionId": "revision-id",
  "format": "stl",
  "jobId": "job-id",
  "exportId": "export-id",
  "sourceHash": "<64 lowercase hex digits>",
  "token": "<64 lowercase hex digits>"
}
```

For `complete`, send multipart form data with one `metadata` text field containing
the binding, `provenance` and `outcome`. Include one binary `artifact` for
`COMPLETED` and omit it for `FAILED`. Metadata is limited to 128 KiB. The full
wire limit is 25 MiB plus 256 KiB, with a 30-second deadline.

The server parses and hashes the artifact. Status responses include the target,
job and export IDs, source hash, deadline, execution origin, state and
`artifactAvailable`. Terminal states are `COMPLETED`, `CANCELLED`, `FAILED`
and `EXPIRED`. Completed jobs retain metadata. Only available artifacts include
a receipt. Fetch `receipt.downloadUrl` privately.

## Leases and retry behavior

- Validation and export leases last 120 seconds. Each owner can have two pending
  jobs of each kind. Owner locks enforce capacity across replicas.
- Only token hashes are stored. Each request checks ownership and the exact binding.
  After losing a begin response, inspect project state and wait for lease expiry
  before retrying. The server cannot recover the token from its hash.
- Late completions cannot replace newer attempts. Identical completion retries
  preserve metadata and quota. Conflicting retries fail. An export retry may
  return a fresh receipt URL.
- Browser and worker exports share [storage limits](cad-operations.md#export-storage).
  Pending exports reserve the format maximum. Success replaces it with actual
  size. Failure, cancellation and expiry release capacity. Terminal export jobs
  remain for one hour after termination, independently of artifact expiry.
- File writes are atomic. A rolled-back transaction leaves a retryable reservation.
  Cleanup reconciles uncertain commits and orphan files. Client-supplied provenance
  and geometry are declarations. The server checks format, integrity and compatibility.

## HTTP errors

| Status | Meaning                                                                   |
| ------ | ------------------------------------------------------------------------- |
| 400    | Invalid request or schema                                                 |
| 401    | Missing, invalid or revoked authorization                                 |
| 403    | Insufficient scope or wrong origin                                        |
| 404    | Disabled routes or missing or inaccessible project, revision or candidate |
| 405    | Unsupported method                                                        |
| 408    | Read timeout or interruption                                              |
| 413    | Body too large                                                            |
| 409    | State, binding or integrity conflict                                      |
| 429    | Worker or export capacity exceeded                                        |
| 503    | Authentication, storage or service unavailable                            |

## Export concurrency test

Build the packages first. Use an **empty disposable database** because this test
applies every migration. It checks concurrent capacity admission, duplicate
completion and completion/cancel races. Set `DISPOSABLE_DATABASE_URL` to the
test connection string before running:

```sh
THEORYFOUNDRY_TEST_EXPORT_DATABASE_URL="$DISPOSABLE_DATABASE_URL" \
  node --test packages/runtime/tests/features/worker/exportConcurrency.integration.test.mjs
```
