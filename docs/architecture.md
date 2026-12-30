# Architecture

Website chat follows this path:

```text
Next.js/React UI -> v3 NDJSON gateway -> LangChain createAgent
  -> official MCP SDK client -> narrow MCP CAD server
  -> owner-scoped PostgreSQL repository -> database-backed browser render coordinator
```

The app uses the MCP SDK's linked in-memory transport. External clients use
[hosted HTTP with OAuth or trusted local stdio](mcp-clients.md). The stdio
server writes protocol frames to stdout and diagnostics to stderr. It shares
the site's database and uses `THEORYFOUNDRY_ACTOR_USER_ID` for ownership.

Browser code uses shared contracts and `@theoryfoundry/browser-renderer`.
[Architecture checks](architecture-enforcement.md) enforce the client/server boundary.

## Revision lifecycle

`projects.current_revision_id` and its immutable revision row are authoritative. A candidate
uses separate validation attempts before becoming `VALID` and then `PROMOTED`. Promotion rechecks the
parent while holding a PostgreSQL row lock and advances current in the same transaction
that publishes source and manifest metadata. Rejected, cancelled, malformed,
oversized, or stale candidates never replace the last-known-valid revision. Restore
publishes a new child revision with `restoredFrom`; it never rewinds history.

A revision stores the exact OpenSCAD render input with optional
[parameters](project-parameters.md) and [model files](model-files.md).
The server scopes repository and MCP access to the authenticated owner.
The filesystem adapter is for trusted local workspaces.

## Rendering

The browser worker compiles the stored source with pinned OpenSCAD WASM and
BOSL2. [Live updates](project-live-updates.md) coordinate render jobs across
the app and stdio process. Viewer meshes and website downloads stay local.
[Requested MCP exports](cad-operations.md#export-storage) use private temporary
storage and expiring links.

## Chat providers

The deterministic `mock` model exercises the same agent and MCP tools as
[real AI connections](ai-connections.md). For local inference, the companion
runs the model while the hosted agent retains tool execution. The
[sidebar flags](cad-operations.md#sidebar-chat-feature-flags) control visibility
and provider selection.

## Local rendering options

The [local stdio worker](local-stdio-worker.md) renders hosted projects in
managed Chromium without a project tab. The [local edition](local-edition.md)
also runs the app and PostgreSQL on the user's machine. See
[architecture conventions](architecture-conventions.md) for dependency rules
and [security](security.md) for trust boundaries.
