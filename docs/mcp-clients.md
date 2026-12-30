# MCP clients and connection setup

## Test the MCP tools with Codex

Codex uses its own account for reasoning. The site handles rendering and
PostgreSQL stores history. Confirm your Codex login:

```bash
codex login status
# If needed:
codex login
```

Complete [local setup](local-development.md#run-everything-locally). Check that
`apps/site/.env.local` has `THEORYFOUNDRY_LOCAL_MCP_BRIDGE=1` and the provisioned
`THEORYFOUNDRY_ACTOR_USER_ID`. The stdio process must use the same database and
account as the signed-in browser. Build the server with `pnpm mcp:build`.

Add these tables to `.codex/config.toml` in the repository root, preserving any
existing entries. Use your checkout path, database and account ID.

```toml
[mcp_servers.theoryfoundry-cad]
command = "pnpm"
args = ["--dir", "/absolute/path/to/3d_model_mcp", "mcp:serve"]
tool_timeout_sec = 120

[mcp_servers.theoryfoundry-cad.env]
DATABASE_URL = "postgres://postgres:postgres@localhost:5432/theoryfoundry"
THEORYFOUNDRY_ACTOR_USER_ID = "the-provisioned-better-auth-user-id"
```

Project-scoped configuration is loaded only for trusted repositories.

From the repository root, confirm that Codex sees the server:

```bash
codex mcp get theoryfoundry-cad
```

Browser rendering has a 60-second safety limit, so the MCP tool needs enough
time for the browser handoff and protocol overhead. Restart the ChatGPT desktop
app, Codex CLI session, or IDE extension after adding the server; an
already-running task does not gain newly configured tools.

Start the site and keep its tab visible while using the MCP tools:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), sign in, create a project, then start a new local Codex
task in this repository and ask:

> Using the `theoryfoundry-cad` MCP tools and the project ID shown in the workspace, inspect the current
> state, create or edit the requested OpenSCAD model, validate it in the open
> browser, and promote the valid candidate.

The browser claims the validation job, runs the pinned OpenSCAD/BOSL2 Web Worker,
returns a source-bound validation receipt, and refreshes the workspace on [live updates](project-live-updates.md). If the tab is closed, hidden for too long,
or the local bridge is disabled, `validate_and_render` fails safely and the
current revision does not change.

After changing MCP/runtime source, run `pnpm mcp:build` again and restart the
Codex client or task so it launches the rebuilt process. To remove a
project-level registration, delete the `mcp_servers.theoryfoundry-cad` tables from
this repository's `.codex/config.toml`.

Official references: [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
and [Codex authentication](https://learn.chatgpt.com/docs/auth).

## Hosted MCP connections

Open **Connect CAD tools** in a project or **Connected Apps** in Settings.
Select Codex or Claude Code. Install the linked plugin if a verified listing
exists for this origin. Otherwise follow **Advanced setup** for the matching
server configuration. Choose user or repository scope and trust the repository
for project scope. Scope controls where the client loads the connection.
Approve account access in the client and start a fresh session.

Keep the matching project tab visible for browser rendering. When the operator
also enables the [local worker](local-worker-availability.md), **On your Mac**
uses a separate [worker setup](../packages/local-worker/README.md) and can render
with the tab closed. See [plugin release](plugin-release.md) for listing and OAuth setup.

Use the optional Codex npm installer under Advanced setup once the operator enables the published version:

```sh
npx --yes @tfoundry/connect-codex@0.2.0 https://YOUR-CAD-DOMAIN global
```

Replace `global` with `project` for repository scope. The package bundles the existing
installer and TOML parser, with no runtime dependencies or install scripts. The
legacy `/installers/connect-codex-v1.mjs` download URL remains available for commands
copied from older deployments. The installer adds a deployment-specific
server name to `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) or the
repository's `.codex/config.toml`, preserving existing text and backing up changed
files. It sets the 120-second tool timeout and opens Codex OAuth authorization.
Conflicting entries, malformed TOML, and unsupported TOML layouts are left unchanged.
Rerunning the command is safe; failed authorization leaves the configuration
installed and prints a login retry command. Restart Codex or begin a fresh session
after setup, and keep the CAD project tab visible during rendering. The dialog
also provides a starter prompt with the current CAD project ID.

See [installer packaging and release](codex-installer-release.md) for publication.

### Operator provisioning and manual Codex setup

Remote MCP is opt-in: set `THEORYFOUNDRY_REMOTE_MCP_ENABLED=1` only after applying the
committed migrations and provisioning a public OAuth client. For the legacy manual Codex client:

```bash
pnpm db:migrate
pnpm oauth:provision -- http://127.0.0.1/callback
```

Use the same database and public-origin environment as the deployed application.
Provisioning prints the public client ID `theoryfoundry-codex`; it creates no client secret.
The callback must be an exact HTTP loopback URL. Repeating provisioning is safe;
additional exact callbacks are added without wildcard matching.

On your Codex computer:

```bash
codex mcp add theoryfoundry-cad-remote --url https://YOUR-CAD-DOMAIN/mcp --oauth-client-id theoryfoundry-codex
codex mcp login theoryfoundry-cad-remote --scopes cad:tools,offline_access
```

If Codex reports a different callback URL, provision that exact URL and retry.
Set `tool_timeout_sec = 120` in `[mcp_servers.theoryfoundry-cad-remote]` in your Codex
configuration and restart Codex. Sign in through the browser and approve access
to your own projects. Public registration and client-secret authentication are
not used. See [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

Create/open a project on the deployed website and keep its tab visible. Give
Codex the project ID shown in the workspace, then request inspection, source
changes, validation, and promotion. Jobs wait fifteen seconds for a browser;
rendering retains its sixty-second WASM limit and a ninety-second server deadline.
Retry the same candidate after an operational failure. Check revision history after a lost promotion response. `export_model` returns a
verifiable STL/3MF receipt and an expiring download link; clients retrieve the file explicitly.

The website’s **Connected Apps** page revokes an authorization and its refresh
tokens. Subsequent MCP requests fail immediately, including requests using a
previously issued access token; already-running operations may finish. Access
tokens last five minutes and refresh tokens thirty days. Token verifiers are
hashed and JWT signing keys encrypted with the stable `BETTER_AUTH_SECRET`.
Never put database credentials, an actor user ID, or this secret in Codex config.

The API is `POST /mcp`; OAuth discovery is exposed at
`/.well-known/oauth-protected-resource/mcp` (also the root alias) and
`/.well-known/oauth-authorization-server/api/auth`. Browser render claiming uses
an authenticated same-origin POST scoped to the owner and project. The existing
production completion endpoint verifies the single-use token, tab session,
source hash, deadline, and pinned renderer provenance.

Set `THEORYFOUNDRY_REMOTE_MCP_ENABLED=0` and restart the application to disable remote MCP
without disabling website chat. Retain the additive schema on rollback. See the [Coolify runbook](coolify-deployment.md) for operator commands and rollback.

## Retrying a model proposal

If a response to `propose_model_source` is lost, retry with the same project,
parent revision, source, `requestId` and `toolCallId`. The server returns the
original candidate in its current state, including after promotion. To start a
separate proposal for the same source, use a new tool-call ID.
