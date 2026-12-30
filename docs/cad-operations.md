# CAD operations and chat configuration

## Chat orchestration

`POST /v1/chat` accepts the strict browser-safe v3 request contract and returns
newline-delimited v3 events. The route requires an exact `Origin` match and a
matching `x-theoryfoundry-session-id`, caps the streamed request body at 32 KiB, and
propagates disconnect cancellation through LangChain, the official MCP client,
and the renderer.

The runtime default is `THEORYFOUNDRY_CHAT_PROVIDER=mock`. It is deterministic
and supports the canonical blank bracket, 100 mm width edit, gusset edit, and
3MF export prompts for local demos and tests. Real-AI mode resolves the signed-in
user's saved connection and optional per-turn connection/model selection. See
[user-owned AI connections](ai-connections.md) for hosted tokens and local inference.
Validation waits for the originating browser to render the exact candidate source.

## MCP model PNG previews

`get_model_preview` returns a native MCP `image/png` block through both remote HTTP
and local stdio. Provide `projectId`, optionally `revisionId` or `candidateId`
(exclusive), and `view`. Omitted targets resolve to the current revision once.
Candidates must already be `VALID`; previewing does not promote them.

Available views are `isometric` (default), `front`, `back`, `left`, `right`, `top`, `bottom`.
Each call returns one automatically fitted 768×768 image with target/source/camera
metadata. The browser uses its cached mesh or the pinned OpenSCAD worker and a
separate Three.js canvas, preserving the visible viewer and historical selection.

Keep the matching project tab visible for browser rendering. The [local worker](local-stdio-worker.md)
can render with the tab closed. See [live updates](project-live-updates.md) for
job lifecycle and deployment checks.

## Project management tools

`create_project` requires `name` (1–200 characters) and a nonempty `description`
(up to 4,000 characters), and returns `{ project: { projectId, name, description, projectUrl } }`.
`list_projects` returns active projects.

`update_project` accepts `projectId` and at least one of `name` or `description`.
Omitted fields are preserved; the description must remain nonempty. Both tools
use the authenticated owner's repository.

Owners can move a project between **Active** and **Archived** on the Projects
page. Its URL and editing tools work in either view. Confirmed **Delete** erases
the project, including its history, export links and worker leases. See
[erasure and backup recovery](data-erasure.md).

## Recoverable validation and downloadable MCP exports

Use this sequence for an owned project. Obtain fit-critical measurements or
state assumptions before modeling. Geometry checks cannot establish fit,
strength or printability.

1. Call `list_projects` or `create_project`. Use `get_project_state` to read
   `currentRevision` and renderer availability. Use `read_model_source` for
   the saved model when editing.
2. Propose changes with `propose_model_source`, [parameter edits](ai-parameter-tools.md)
   or [file operations](model-file-tools.md). Set `parentRevision` to the current
   revision, or `null` for the first model. Supply `requestId` and `toolCallId`.
3. Call `validate_and_render` with `projectId`, `candidateId` and
   `previewProfile: "standard"`. Inspect diagnostics and geometry. For a
   `VALID` candidate, call `get_model_preview` with the candidate ID.
4. Call `promote_candidate` with `projectId`, `candidateId` and
   `expectedParentRevision`. If the response is lost, check `list_revisions`
   before retrying.
5. Call `export_model` with `projectId`, the current `revision` and
   `format: "stl"` or `"3mf"`. Download the receipt URL and compare file
   size and SHA-256. The tool returns a receipt, so the client must save the file.

### Recovery

For `BROWSER_REQUIRED`, open the returned project URL and sign in. For
`BROWSER_BUSY`, wait for the current render. Retry the same candidate after
a timeout, cancellation or renderer outage. Each attempt has its own ID, so
late results cannot replace a newer attempt. For compilation or geometry
rejection, correct the source and create a new candidate. If another writer
advanced the project, inspect the new revision before proposing against it.

### Export storage

The server can reuse a ready artifact. New browser exports require a visible tab.
An accepted export stays pinned to its revision while the server checks the upload
and issues a receipt. Website downloads, including GLB, stay local.

Set `THEORYFOUNDRY_EXPORT_DIRECTORY` to an absolute private writable directory
outside `public/`. In development the default is a temporary directory shared
by the app and stdio process for the same database.

Exports remain for one hour; bearer links last at most ten minutes. Anyone holding
a link can download that file until expiry. Tokens are stored only as hashes.
Next's request logger excludes export download routes; reverse proxies must also
omit query strings or suppress access logs for `/v1/exports/`. Never log receipts
containing download URLs. Metadata listings omit tokens and download links.

STL is limited to 10 MiB and 3MF to 25 MiB. Quotas include pending reservations:
250 MiB per owner and 2 GiB globally. Cleanup runs at startup, periodically, and
before generation; expired downloads are denied even before physical cleanup.
Export files are temporary and separate from immutable revision artifact manifests.
One app instance is the v1 default; multiple replicas need a shared export volume.

See the [Coolify runbook](coolify-deployment.md) for storage and rollback.

### Browser acceptance

Use an isolated [development database and account](local-development.md).
Build with `pnpm mcp:build`, start the site and close project tabs. Run from the
repository root with `THEORYFOUNDRY_ACTOR_USER_ID` set in the local environment:

```sh
pnpm exec dotenv --no-expand -e apps/site/.env.local -- \
  node packages/runtime/tests/fixtures/workflowAcceptance.fixture.mjs create
```

The fixture checks `BROWSER_REQUIRED` and prints a project URL. Sign in as the
test account and keep that page visible. Repeat the command with `finish` in
place of `create` to validate, preview, promote and verify both downloads.
Keep the same `THEORYFOUNDRY_ACCEPTANCE_DIRECTORY` for both calls. It defaults
to `/tmp/cad-workflow-evidence`.

## Sidebar chat feature flags

The Unleash project `default` owns two independent operational flags for TheoryFoundry CAD:

| Flag                   | Off                                                        | On                                                                           |
| ---------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `sidebar-chat-enabled` | Entire conversation sidebar hidden; `/v1/chat` returns 404 | Sidebar shown; chat requests admitted                                        |
| `sidebar-chat-real-ai` | Deterministic mock provider                                | User-owned AI connection; explicit error if no usable connection is selected |

Set `UNLEASH_FRONTEND_API_URL` to the Unleash `/api/frontend` endpoint and
`UNLEASH_FRONTEND_API_TOKEN` to a **frontend** token scoped to this project and the
intended environment in `apps/site/.env.local` (or the deployment's server environment).
Keep the token server-only. In Coolify, explicitly pass both variables to the
app service because the default Compose file omits them.
The server uses the authenticated user ID for consistent targeting and evaluates
flags on every new chat request. The open workspace refreshes visibility every
15 seconds; hiding the chat also cancels its active browser request. Requests
already executing on the server are not retroactively revoked by a flag change.

With both settings absent, chat defaults to hidden/mock. Partial configuration,
Unleash failures, and invalid responses produce a 503 and hide the sidebar rather
than allowing chat. Real mode never falls back silently to mock. The real-AI
mode requires a configured user connection; it does not use server provider keys.
The existing `THEORYFOUNDRY_CHAT_PROVIDER=mock` setting remains valid for runtime
initialization; provider mode for website chat is selected per request by the flag.
MCP connections, model inspection, source, history, and exports stay available.
