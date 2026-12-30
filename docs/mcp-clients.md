# MCP clients and connection setup

## Test the MCP tools with Codex

Codex uses its own account for reasoning. The site handles rendering and
PostgreSQL stores history. Confirm your Codex login:

```bash
codex login status
# If needed:
codex login
```

Complete [local setup](local-development.md#run-everything-locally). The site
and stdio process share `apps/site/.env.local`. Set `THEORYFOUNDRY_ACTOR_USER_ID`
to the signed-in user's ID and keep `THEORYFOUNDRY_LOCAL_MCP_BRIDGE=1`.
Build the server with `pnpm mcp:build`.

Add this table to `.codex/config.toml` at the repository root. Replace the path
with your checkout. Keep account and database settings in the ignored local
environment file.

```toml
[mcp_servers.theoryfoundry-cad]
command = "pnpm"
args = ["--silent", "--dir", "/absolute/path/to/3d_model_mcp", "mcp:serve"]
tool_timeout_sec = 120
```

Project-scoped configuration is loaded only for trusted repositories.

From the repository root, confirm that Codex sees the server:

```bash
codex mcp get theoryfoundry-cad
```

Start the site with `pnpm dev` if needed. Restart the client and keep the signed-in project tab visible. Find **Project ID**
on **Your projects** or use `list_projects`. In a new Codex session, ask:

> Use `theoryfoundry-cad` to inspect project `<project-id>`, propose the requested model
> change, validate it, preview it and promote the valid candidate.

The [browser renderer](project-live-updates.md) processes the job and refreshes
the workspace after promotion. See [CAD operations](cad-operations.md) for
the tool sequence and recovery steps.

After changing MCP/runtime source, run `pnpm mcp:build` again and restart the
Codex client or task so it launches the rebuilt process. To remove a
project-level registration, delete the `mcp_servers.theoryfoundry-cad` table from
this repository's `.codex/config.toml`.

Official references: [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
and [Codex authentication](https://learn.chatgpt.com/docs/auth).

## Hosted MCP connections

Open **Connect CAD tools** in a project or **Connected apps** on **Your projects**.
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

Use `project` instead of `global` to install in the current Git repository.
The installer backs up changed configuration, sets a 120-second tool timeout
and starts OAuth. If authorization fails, use its printed retry command.
See [installer packaging](codex-installer-release.md).

### Operator provisioning and manual Codex setup

Apply migrations and provision the clients for the installation paths you
offer. See [plugin OAuth](plugin-release.md#operator-oauth-provisioning) and
[worker OAuth](local-worker-authentication.md). For direct Codex setup:

```bash
pnpm db:migrate
pnpm oauth:provision -- http://127.0.0.1/callback
```

Use the deployment database and public origin. Set
`THEORYFOUNDRY_REMOTE_MCP_ENABLED=1` and restart the application. See
[Coolify operator commands](coolify-deployment.md#first-deployment-and-operator-commands)
for container provisioning.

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

Open the project and follow [CAD operations](cad-operations.md). Keep the
matching tab visible for browser rendering.

The website’s **Connected apps** page revokes an authorization and its refresh
tokens. Subsequent MCP requests fail immediately, including requests using a
previously issued access token; already-running operations may finish. Access
tokens last five minutes and refresh tokens thirty days. Token verifiers are
hashed and JWT signing keys encrypted with the stable `BETTER_AUTH_SECRET`.
Keep database credentials, actor IDs and server secrets out of client configuration.

The endpoint is `POST /mcp`. OAuth discovery uses
`/.well-known/oauth-protected-resource/mcp` (also the root alias) and
`/.well-known/oauth-authorization-server/api/auth`.

To disable remote MCP, set `THEORYFOUNDRY_REMOTE_MCP_ENABLED=0` and restart.
This also disables the worker routes. Website chat has separate flags.

## Retrying a model proposal

Retry a lost `propose_model_source` response with the same project, parent,
complete payload, `requestId` and `toolCallId`. The server returns the original
candidate, including after promotion. Use a new tool-call ID for a new proposal.
