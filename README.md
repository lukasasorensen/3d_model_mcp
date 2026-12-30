# TheoryFoundry CAD

Create OpenSCAD models with an MCP client or optional sidebar chat. Adjust
parameters, move objects and manage layers in the browser. PostgreSQL stores
each project’s source and revision history. A Web Worker runs pinned OpenSCAD
WebAssembly with BOSL2 to generate previews and downloads.

## Start here

| Goal                                              | Guide                                                                                                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Develop the site from a checkout                  | [Local setup and account provisioning](docs/local-development.md#run-everything-locally)                                                                 |
| Run the site, database and worker on your machine | [Self-hosted local edition](docs/local-edition.md)                                                                                                       |
| Connect Codex to a development checkout           | [Local stdio with browser rendering](docs/mcp-clients.md#test-the-mcp-tools-with-codex)                                                                  |
| Connect Codex or Claude Code to a hosted site     | [Hosted MCP with OAuth](docs/mcp-clients.md#hosted-mcp-connections)                                                                                      |
| Enable sidebar chat                               | [Feature flags](docs/cad-operations.md#sidebar-chat-feature-flags) · [Mock bracket demo](docs/demo-script.md) · [AI connections](docs/ai-connections.md) |

After local setup, open [localhost:3000](http://localhost:3000), sign in and select
**New project**. Give it a name and description. The development defaults enable the
local MCP bridge and hide chat. Keep the project tab visible for browser rendering.

## Work with a model

1. Use the [CAD tools](docs/cad-operations.md#recoverable-validation-and-downloadable-mcp-exports)
   to propose a model, validate it and inspect the preview. Promote the valid
   candidate to create the first saved revision.
2. In the [editor](docs/working-model.md), adjust registered parameters, transform
   [objects](docs/modeling-interactions.md) and manage [layers](docs/object-layers.md).
   **Save new revision** commits the whole draft.
3. Inspect history or restore an earlier model as a new revision. Website downloads
   generate STL, GLB and 3MF from the current saved revision in the browser.
   [MCP exports](docs/cad-operations.md#export-storage) use expiring links for STL and 3MF.

## Development

Use the Node version in [.node-version](.node-version) and pnpm version in
[package.json](package.json). With Docker Compose available, run these checks
from a checkout with Git history:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm verify
```

See the [development workflow](docs/development-workflow.md) for focused checks
and optional tests.

### Workspace packages

| Path                                                              | Responsibility                                                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| [apps/site](apps/site/)                                           | Next.js routes, authentication and React editor                  |
| [packages/contracts](packages/contracts/)                         | Shared schemas, limits and tool catalog                          |
| [packages/browser-renderer](packages/browser-renderer/)           | OpenSCAD worker, meshes, previews and downloads                  |
| [packages/renderer](packages/renderer/)                           | Bounded STL and 3MF codecs                                       |
| [packages/runtime/model-project](packages/runtime/model-project/) | Project and revision domain, repositories, schema and migrations |
| [packages/mcp](packages/mcp/)                                     | CAD tools and MCP transports                                     |
| [packages/gateway](packages/gateway/)                             | Chat and provider orchestration                                  |
| [packages/runtime](packages/runtime/)                             | Runtime composition and operator commands                        |
| [packages/worker-auth](packages/worker-auth/)                     | Native OAuth and OS credential storage                           |
| [packages/local-worker](packages/local-worker/)                   | Local rendering, stdio, CLI and self-hosted lifecycle            |

- [Architecture](docs/architecture.md) · [Dependency rules](docs/architecture-conventions.md) · [Contributor guidance](AGENTS.md)
- [Workspace design](DESIGN.md) · [Accessibility checks](docs/site-controls.md) · [Shared panels](docs/reusable-panels.md)
- [Parameter documents](docs/project-parameters.md) · [Model files](docs/model-files.md) · [Live updates](docs/project-live-updates.md) · [Security](docs/security.md)

## Operations and releases

- **Deploy** · [Coolify](docs/coolify-deployment.md) · [Database migration](docs/coolify-database-migration.md) · [Invitations](docs/system-invitations.md)
- **Data retention** · [Erasure and replay](docs/data-erasure.md) · [Backup retention](docs/production-backup-retention.md)
- **Render hosted projects locally** · [Worker availability](docs/local-worker-availability.md) · [Authentication](docs/local-worker-authentication.md) · [Stdio](docs/local-stdio-worker.md) · [Worker API](docs/local-worker-api.md)
- **Release** · [Hosted plugins](docs/plugin-release.md) · [Local worker](docs/worker-release.md) · [Dependency and licensing review](docs/dependencies-and-licenses.md)
