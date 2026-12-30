# Installable local worker

Follow the [package README](../packages/local-worker/README.md) for CLI setup
and [worker availability](local-worker-availability.md) for hosted flags.
See the [release checklist](worker-release.md) for publication.

## Build and artifact boundary

Run `pnpm pack:worker` to build the packages and renderer assets. The tarball
is `dist/packages/tfoundry-local-worker-0.8.1.tgz`. The worker manifest sets
the stable version. Set `WORKER_RELEASE_VERSION` to a prerelease of that version
for a candidate build.

The tarball bundles internal code, the [local edition manifest](local-edition.md#preparing-registry-backed-releases),
pinned OpenSCAD WASM and BOSL2, usage documentation and
[third-party notices](../packages/local-worker/THIRD_PARTY_NOTICES.md).
The generated manifest exposes `theoryfoundry-worker` and pins runtime dependencies
to the installed lockfile graph. Native bindings use optional dependencies.

There are no lifecycle scripts. Run `setup` to install Chromium and populate the
verified user cache. `serve` acquires credentials on the first authenticated
operation. `doctor --json` verifies the renderer and native binding. Supplying
both `--server` and `--account` also checks the login and may refresh credentials.
See [worker authentication](local-worker-authentication.md) for recovery.

## Packed acceptance

Run `pnpm acceptance:worker-package` to build and test the tarball through a
disposable registry with a fresh home, cache and store. The harness checks the
allowlist, cold and warm setup, real PNG output, cache repair, native binding,
offline MCP discovery and EOF cleanup. CI uses `--smoke` to skip browser
installation, rendering and credential access. For a specific candidate, use
the [release commands](worker-release.md#candidate-and-inventory).
