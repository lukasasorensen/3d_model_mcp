# Development workflow

Use the Node version in `.node-version` and pnpm version in `package.json`.
Follow [local setup](local-development.md) for the app and database. For verification
in a Git checkout, install dependencies and Chromium once:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
```

| Command                                          | Purpose                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| `pnpm dev`                                       | Prepare browser assets and start the site                              |
| `pnpm test:list`                                 | List all discovered tests grouped by owning project                    |
| `pnpm test:tooling`                              | Run root-owned tests, including tooling                                |
| `pnpm test`                                      | Build packages, then run every discovered test in its owner's cwd      |
| `pnpm --filter @theoryfoundry/runtime test`      | Run only runtime-owned tests after building dependencies               |
| `pnpm format:check`                              | Check Prettier formatting with zero legacy exceptions                  |
| `pnpm check:architecture`                        | Check workspace/layer/browser dependencies with zero legacy exceptions |
| `pnpm check:boundaries` / `pnpm test:boundaries` | Check package dependencies and run boundary regressions                |
| `pnpm test:architecture`                         | Run graph, barrel, alias and baseline regressions                      |
| `pnpm check:conventions`                         | Check naming, test placement and physical line caps                    |
| `pnpm lint` / `pnpm typecheck`                   | Typed flat ESLint and source/test TypeScript checks                    |
| `pnpm build`                                     | Build libraries and the Next.js app                                    |
| `pnpm verify`                                    | Run all checks, Node/browser tests and builds without rewriting source |

MCP server names (`mcpServerName`) and versions live in the owning package manifests.
After changing either manifest, run `pnpm generate:release-metadata` and commit the
generated constants. `pnpm check:release-metadata`, package builds and `pnpm verify`
reject stale output. Generated constants keep runtime code independent of manifest
files and preserve the contracts package boundary.

All handwritten files use Prettier where a parser is available. Format explicit files
with `pnpm exec prettier --write path/to/file`. Every handwritten text file is capped
at 500 physical lines, including tests, configuration and docs. Both legacy baselines
are empty and must stay empty; see [architecture conventions](architecture-conventions.md).

## Test discovery

`pnpm test:list` groups Node tests by their nearest workspace, including the nested
model-project package. The runner uses explicit file lists and `tsx` for TypeScript.
Keep executable test fixtures in temporary directories. Use `pnpm test:browser --list`
for Playwright coverage under `apps/site/tests/browser/`. Pass a filename filter or
`--project=chromium` to narrow a run. The `chromium-accessibility` project exercises
forced colors and reduced motion. Both use fixture services without a running app
or database. Open the report with `pnpm exec playwright show-report`.

## Optional checks

The ordinary suite uses local fixtures and PGlite without production credentials.

- The 20-run p95 budget test in `canonicalPerformance.integration.test.mjs` is disabled with `test.skip`.
- Standalone stdio requires `THEORYFOUNDRY_TEST_DATABASE_URL` and `THEORYFOUNDRY_TEST_ACTOR_USER_ID`.
- [Export concurrency](local-worker-api.md#export-concurrency-test) requires a disposable PostgreSQL database via `THEORYFOUNDRY_TEST_EXPORT_DATABASE_URL`.
- Compose configuration tests require Docker Compose.

Report skipped checks separately. PGlite exercises database behavior in-process.

Installed-client checks skip when the corresponding Codex or Claude CLI is absent.
Run the [live client checklist](plugin-acceptance.md) separately. For OpenSCAD
geometry checks, install Chromium and run the relevant harness:

| Command                                                               | Coverage                                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm proof:headless-renderer`                                        | [Headless rendering](headless-renderer-proof.md)                                     |
| `pnpm acceptance:parameters`                                          | [Parameter changes](project-parameters.md)                                           |
| `pnpm acceptance:model-files`                                         | [Composition, visibility and restore](model-files.md)                                |
| `pnpm acceptance:object-editing`                                      | [Transforms and copies](modeling-interactions.md)                                    |
| `pnpm acceptance:local-worker`                                        | [Worker rendering with hosted fixtures](local-stdio-worker.md)                       |
| `pnpm acceptance:local-edition --cli /absolute/installed/dist/cli.js` | [Installed CLI and Docker lifecycle](local-edition.md#verification-and-distribution) |
| `pnpm acceptance:worker-package`                                      | [Packed worker in an isolated registry](installable-worker.md)                       |

## CI and delivery

[CI](../.github/workflows/ci.yml) runs `pnpm verify`, backup retention tests, plugin
packaging, packed-worker smoke tests and a separate Docker build. It checks that
verification leaves tracked files clean. Run full checks in a Git checkout with
base history available. See [architecture enforcement](architecture-enforcement.md)
for diagnostics and [AGENTS.md](../AGENTS.md) for branch, tracking and release rules.

Use `develop` for integration and a separate promotion PR to `master` for production.
Record CI, deployment and live acceptance separately in the
[release changelog](https://app.notion.com/p/413aecc8802381e6bdc9c8c94ed48ea7).
