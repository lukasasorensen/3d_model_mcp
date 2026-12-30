# TheoryFoundry CAD

Create and revise OpenSCAD models in the web editor, through MCP clients, or with
sidebar chat. PostgreSQL stores each owner's source and revision history. A Web
Worker runs pinned OpenSCAD WASM and BOSL2 to render previews. Website downloads
stay local. MCP exports use temporary private storage and expiring links.

## Get started

- [Develop from a checkout](docs/local-development.md) with Node 24, pnpm and Docker Compose.
- [Run a self-hosted local instance](docs/local-edition.md) with the local worker and skill.
- [Deploy with Coolify](docs/coolify-deployment.md) or [migrate an existing database](docs/coolify-database-migration.md).
- [Connect an MCP client](docs/mcp-clients.md) using local stdio or hosted OAuth.
- [Configure sidebar chat](docs/cad-operations.md#sidebar-chat-feature-flags) and [AI connections](docs/ai-connections.md).
- [Edit and save a model](docs/working-model.md) or [run the bracket demo](docs/demo-script.md).

## Workspace

| Path                             | Responsibility                                                   |
| -------------------------------- | ---------------------------------------------------------------- |
| `apps/site`                      | Next.js routes, authentication and React editor                  |
| `packages/contracts`             | Browser-safe schemas, limits and tool catalog                    |
| `packages/browser-renderer`      | OpenSCAD worker, meshes, previews and downloads                  |
| `packages/renderer`              | Bounded STL and 3MF codecs                                       |
| `packages/runtime/model-project` | Project and revision domain, repositories, schema and migrations |
| `packages/mcp`                   | CAD tools and MCP transports                                     |
| `packages/gateway`               | Chat and provider orchestration                                  |
| `packages/runtime`               | Runtime composition and operator commands                        |
| `packages/worker-auth`           | Native OAuth and OS credential storage                           |
| `packages/local-worker`          | Local rendering, stdio, CLI and self-hosted lifecycle            |

## Engineering and operations

- [Architecture](docs/architecture.md), [conventions](docs/architecture-conventions.md) and [development checks](docs/development-workflow.md)
- [CAD tools and exports](docs/cad-operations.md), [live updates](docs/project-live-updates.md) and [model files](docs/model-files.md)
- [Shared panels](docs/reusable-panels.md) and [site accessibility checks](docs/site-controls.md)
- [Security](docs/security.md), [erasure and recovery](docs/data-erasure.md) and [backup retention](docs/production-backup-retention.md)
- [Worker authentication](docs/local-worker-authentication.md), [availability](docs/local-worker-availability.md), [stdio](docs/local-stdio-worker.md) and [API](docs/local-worker-api.md)
- [Hosted plugin release](docs/plugin-release.md), [worker release](docs/worker-release.md) and [dependency and licensing review](docs/dependencies-and-licenses.md)
