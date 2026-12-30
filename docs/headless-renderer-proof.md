# Headless renderer proof

This standalone harness runs the [shared renderer](../packages/browser-renderer/README.md)
in sandboxed Chromium with a loopback asset server. For hosted project access,
use the [stdio worker](local-stdio-worker.md).

## Run

From the repository root with dependencies installed:

```bash
pnpm exec playwright install chromium --only-shell
pnpm proof:headless-renderer
```

The build prepares the checksum-pinned CAD assets and builds the existing
contracts/codecs. Results go to the ignored `renderer-proof-output/` directory:
PNG views, parsed STL/3MF files, and `report.json` with hashes, byte sizes,
geometry, renderer versions, and timings. The proof exits nonzero on failure.

The browser download is an explicit prerequisite, not a postinstall side effect.
Linux may also need Playwright system dependencies.

## Verify independence from the checkout

Build first, then pack the generated directory:

```bash
pnpm build:headless-renderer-proof
cd dist/headless-renderer-proof
pnpm pack --pack-destination /tmp/cad-proof-pack
```

Extract that tarball into a new directory outside the repository. In its `package/`
directory run:

```bash
pnpm install --prod --ignore-scripts
pnpm exec playwright install chromium --only-shell
node cli.mjs /tmp/cad-proof-results
```

The artifact contains its bundled harness and CAD assets. Its only declared npm
dependency is pinned Playwright. It needs no workspace symlinks, repository files,
site environment variables, database, native OpenSCAD, visible browser tab, or
hosted application. After dependency/browser installation, rendering uses only
the packaged loopback assets. `cli.mjs` resolves those assets relative to itself,
so the caller's working directory is irrelevant.
