# Project live updates

Project viewers subscribe to `GET /v1/projects/:projectId/events` using
authenticated SSE. Hidden tabs still receive updates. Only visible,
available tabs claim MCP render jobs.

## Commit to viewer

1. Migration-managed triggers on `projects.current_revision_id` and `browser_render_jobs` call `pg_notify('theoryfoundry_changes', ...)`. Payloads contain only owner, project, and optional job identifiers.
2. PostgreSQL delivers notifications after commit. Each application process uses a dedicated listener connection, separate from its query pool.
3. The SSE route checks the cookie session and project ownership before delivery and on heartbeats. It sends `ready`, `project-updated`, or `render-jobs-available` invalidations, never source or completion credentials.
4. Viewers read authoritative current revision and immutable history through the existing project GET. The repository holds the project lock while reading both, so promotion cannot split the snapshot. Concurrent refresh requests coalesce and trigger a trailing read.
5. Viewers following current advance automatically. Historical inspection keeps its selection. Preview rendering retains the previous valid geometry until replacement is ready.

SSE heartbeats run every 15 seconds. After 45 seconds without traffic, clients
reconnect with bounded backoff and jitter. A listener gap or slow consumer
closes the stream. On reconnect, the viewer subscribes before fetching a fresh
snapshot and checking pending jobs.

## Rendering

Local MCP and remote MCP queue browser validation in `browser_render_jobs`.
Chat uses the same table but sends the job directly to the originating session.
Local stdio requires `THEORYFOUNDRY_LOCAL_MCP_BRIDGE=1` in development.
Production disables that bridge. PostgreSQL stores token hashes.

| Job                    | Claim deadline  | Overall deadline |
| ---------------------- | --------------- | ---------------- |
| Local stdio validation | 60 s            | 60 s             |
| Remote MCP validation  | 15 s            | 90 s             |
| Chat validation        | Direct delivery | 60 s             |
| PNG preview            | 15 s            | 80 s             |

The browser worker has a 60-second execution limit. Use a 120-second client tool timeout.

The browser checks for jobs when the stream connects, notifications arrive,
visibility changes or the renderer becomes free. Foreground work takes priority.
Validation waiters subscribe before reading the database, recheck on reconnect
and use one-shot deadline timers.

## Operations

- Apply committed migrations and restart the app and stdio processes together.
  Both use the same database and actor ownership. Reload open tabs.
- Each process reserves up to one additional PostgreSQL connection for notifications. Keep it outside long transactions. Reconnect failures are logged without payloads or credentials.
- Monitor `pg_notification_queue_usage()`. A full notification queue or trigger error can fail the writing transaction; notifications are part of that transaction.
- Code rollback can retain the additive migration. Do not drop enum values or remove triggers while updated processes still use them.

## PNG preview delivery

Readiness requires the `preview_job_changed` trigger on `browser_preview_jobs`.
The `browser_presence` table tracks tab availability.

The preview service pins an authorized revision or validated candidate before
checking browser availability. Local and remote MCP use these endpoints:

- `POST /v1/projects/:projectId/preview-presence`
- `POST /v1/projects/:projectId/preview-jobs/claim`
- `POST /v1/projects/:projectId/preview-jobs/status`
- `POST /v1/projects/:projectId/preview-jobs/complete`

Preview triggers publish only owner/project/job identifiers with `kind: preview`
on `theoryfoundry_changes`. SSE maps these to `preview-jobs-available` invalidations.
Browsers check pending jobs on stream readiness, invalidations, visibility,
availability, and lease release, giving existing validation and foreground work
priority. MCP waiters subscribe before reading and recover missed notifications
through persisted outcomes. There is no job polling or durable event replay.

The SSE parser exposes fifteen-second heartbeat comments separately from job
invalidations. Browser acknowledgements refresh owner/project/tab-scoped presence,
including visibility, readiness, busy state, and supported delivery modes. Presence
uses a fresh in-memory tab ID, independently of the sessionStorage session ID, so
cloned tabs cannot overwrite each other. Presence expires after 45 seconds. A heartbeat alone does not issue project reads or job claims.

Claims are exclusive and tokens are minted only after a successful claim; the
database stores hashes. Completion verifies owner, project, tab, token, target,
source hash, camera, dimensions, deadline, and pinned provenance. Browser receipts
remain an owner-controlled rendering trust boundary, not server attestation of
what the pixels depict. PNG validation enforces canonical base64, CRCs, format,
dimensions, bounded decompression, and pixel filter framing.

One pending preview per owner/project is allowed. PNGs are limited to 2 MiB
and encoded HTTP/MCP payloads to 3 MiB.

Images travel via authenticated HTTP uploads and native MCP image blocks, never
SSE/NOTIFY. Temporary completions are deleted after delivery/failure/cancellation;
expired jobs are swept on startup and preview/presence activity. An idle stopped
application may retain expired rows until the next sweep. No permanent PNG cache
is created. Log records contain only duration, outcome, and byte count.

During rendering, SSE invalidations and reconnect readiness trigger coalesced
`POST /v1/projects/:projectId/preview-jobs/status` checks for the active job.
Checks require the owner, project, session and claim token. A removed or expired
job aborts the browser worker and releases the render lease. The browser also
checks immediately after claiming to cover cancellation before its monitor starts.
Monitoring stops when rendering finishes, before upload, so normal completion
cleanup cannot abort successful delivery. These checks do not use a polling timer.

## Deployment check

Verify that the proxy streams `ready` and preview invalidations without buffering.
Promote and restore in one signed-in tab. Check that the other tab updates
its history and current revision, then repeat after reconnecting.
Request a preview with the page absent, follow the returned URL, sign in and retry.
Check all camera presets and repeat after an SSE disconnect. Idle tabs should send
only presence acknowledgements.
