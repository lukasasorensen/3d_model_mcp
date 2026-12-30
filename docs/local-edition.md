# Fully local TheoryFoundry edition

Run the website, API and PostgreSQL locally with a native rendering worker
and a skills-only plugin. The local instance uses its own account and project store.

## Run from a checkout

Use Node 24.21.0, pnpm 11.17.0 and Docker Desktop with Compose v2. Initial
installation/build needs internet access. The application, renderer and model
libraries are packaged for runtime use; Codex reasoning still uses its own service.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm build:worker-assets
pnpm --silent worker local start --source /absolute/path/to/3d_model_mcp --json
pnpm worker local setup
pnpm --silent worker connect --server http://127.0.0.1:43100 --allow-loopback-http --json
pnpm --silent worker tools --json
```

`local setup` opens the browser with a private first-account capability in its URL
fragment, never printed by the CLI or sent in page requests. Enter credentials in
the browser. Account creation is serialized with a database advisory lock and
refused after any account exists. Ordinary self-signup stays disabled. Then
`connect` prepares the renderer and authorizes the worker against the local issuer.
Use `--account` to select a particular existing account explicitly.

The default port is 43100. Choose a free `--port` on first start; the origin stays
fixed afterward. `THEORYFOUNDRY_LOCAL_HOME` selects a separate installation.
`THEORYFOUNDRY_CONNECTION_HOME` can separately select the CLI connection profile.
The CLI refuses remote Docker contexts and pins the inspected local Unix socket.

The local app and tooling image tags use the root package version. Build them
with `--source` or load reviewed archives. The lifecycle applies migrations
before readiness, including `0020_model-files` for [file snapshots](model-files.md).
Before upgrading, [check duplicate account keys](dependencies-and-licenses.md#better-auth-database-upgrade)
for migration `0019_auth-provider-account-key`.

Published packages use digest-pinned images. `local start` checks the local
cache, pulls missing images and verifies all three before startup. For a
development manifest, use `--source` or load the offline archive. Source builds
record local overrides separately from the published references.

## Skill and artifacts

```sh
pnpm pack:worker
pnpm pack:local-plugin
pnpm pack:local-images
```

The local plugin ZIP is under `dist/local-plugin/`; the worker tarball is
under `dist/packages/`. `pack:local-images` builds both application targets, pulls
the pinned PostgreSQL image and saves an offline-loadable image archive plus the
release manifest under `dist/local-edition/`. It requires local Docker and does not
publish anything. For pre-publication testing, install the tarball into an
external directory and set `THEORYFOUNDRY_LOCAL_CLI` to its absolute `dist/cli.js`.
The plugin checks that candidate's version. Otherwise it requests the exact npm
release, never `latest`. Invoke `$theoryfoundry-local` after installing/reloading
the plugin in the client. It contains no bundled MCP registration or lifecycle hooks.

### Preparing registry-backed releases

The [manual local edition workflow](../.github/workflows/local-edition-release.yml) publishes the two
images under `ghcr.io/lukasasorensen/theoryfoundry-local-{app,tooling}`, captures
their exact digests, resolves PostgreSQL's digest, and packages the matching worker
and plugin as candidate artifacts. Its initial image platform is `linux/arm64`,
matching the Apple Silicon target. It does not publish npm packages/plugins.

Before dispatch, record [distribution clearance](worker-wasm-clearance.md) and configure the protected
`local-edition-release` GitHub environment with
`LOCAL_EDITION_DISTRIBUTION_CLEARED=true`. Public image access must be enabled by
the package owner; new GHCR packages default to private. The workflow refuses to
finish a candidate until anonymous digest pulls succeed. A first attempt may
require enabling visibility and rerunning.

`THEORYFOUNDRY_LOCAL_RELEASE_MANIFEST=/absolute/local-release.json pnpm pack:worker`
embeds the resolved manifest. Packaging rejects mismatched application/worker
versions, unexpected repositories and mutable image references. Do not publish a
development worker with build-only image tags as the public local edition.

### Startup recovery

`local start` reuses a healthy installation. If its gateway still occupies the
origin while readiness fails, the CLI checks running containers' Compose labels
and exact loopback binding, stops only its own app/gateway, reruns migrations and
starts the services. An unrelated listener remains untouched and yields `PORT_BUSY`.
The existing origin, credentials and volumes are preserved.

Startup cancellation uses an independent 30-second cleanup signal and a 10-second
container shutdown grace period. The CLI waits for the cancelled Docker subprocess
to close before attempting cleanup. It also stops owned one-off migration containers,
which Compose's regular service stop excludes. `LOCAL_CANCELLED` preserves the cancellation;
`CLEANUP_PENDING` means shutdown could not be verified, so run `local stop` before
retrying. The operation lock is released after the cleanup attempt.

The skill launcher forwards SIGINT and SIGTERM to the worker. If cleanup
times out after 45 seconds, run `local stop` before restarting.

## Calling tools from the CLI

Use a new directory for inputs and outputs. Replace the IDs with the values
returned by `list_projects` and `get_project_state` for a saved project. The
export takes the project’s `currentRevision` as `revision`.

```sh
work_dir=$(mktemp -d)
printf '{}\n' > "$work_dir/projects.json"
pnpm --silent worker call list_projects --input-file "$work_dir/projects.json" --json

printf '{"projectId":"project-id"}\n' > "$work_dir/project.json"
pnpm --silent worker call get_project_state --input-file "$work_dir/project.json" --json
pnpm --silent worker call get_model_preview --input-file "$work_dir/project.json" \
  --output "$work_dir/preview.png" --json

printf '{"projectId":"project-id","revision":"revision-id","format":"3mf"}\n' > "$work_dir/export.json"
pnpm --silent worker call export_model --input-file "$work_dir/export.json" \
  --output "$work_dir/model.3mf" --json
```

Use `tools` for live schemas. Inputs and output locations must be explicit. Tool
errors exit nonzero; diagnostics use stderr; PNG data is not dumped into JSON.
Exports stay on the configured origin, reject redirects, have bounded downloads,
and must match the receipt's byte count and SHA-256. Existing files are preserved.
The per-command worker closes after each invocation; the app remains available.

## State, security and networking

The installation JSON and connection profile contain only nonsecret metadata.
Stable database/authentication/setup/AI-encryption secrets are kept in the OS store,
not an `.env` file. Docker receives them in the service environment; local Docker
operators can inspect container configuration. Do not share Docker inspection output.
Back up the stable secrets with the encrypted snapshot, rather than regenerating
them after losing the OS store.

Each installation has unique Compose project and volume names. The first start
initializes the erasure journal. Later starts require the original marker.
Only the fixed-upstream gateway binds to IPv4 loopback. The application,
database and migration services use only an internal network, preventing application
egress. The gateway forwards only to the app, validates Host/Origin and preserves
streaming/cancellation; it does not receive installation secrets. Docker Desktop
requires the gateway because publishing an internal-only container is unreachable
from the host. CLI CAD works without a remote feature-flag server or AI provider.

The local-edition flag permits HTTP only on the configured loopback origin.
Authentication, OAuth consent, ownership and worker authorization still apply.

## Backup, restore and upgrades

`local stop` preserves all volumes. `local logs --json` returns a bounded diagnostic
tail with known credentials/query capabilities redacted; never publish raw logs.

```sh
pnpm worker local backup --output /absolute/local.tfbackup
THEORYFOUNDRY_LOCAL_HOME=/absolute/restored pnpm worker local restore --input /absolute/local.tfbackup --port 43101
THEORYFOUNDRY_LOCAL_HOME=/absolute/restored pnpm worker local start
```

Enter a hidden passphrase of at least 12 characters for backup and restore.
AES-256-GCM authenticates the backup before restoration; scrypt derives its key.
The encrypted payload includes a cold physical PostgreSQL 18 snapshot, exports,
erasure journal, release metadata and installation secrets. Maximum compressed
snapshot size is 256 MiB; larger stores need an operator-managed backup procedure.
Keep the passphrase independently; it cannot be recovered from the backup.
Backup leaves all services stopped. Restore requires an empty installation home
and the exact original images/worker; it creates fresh volume names and never
overwrites the source. Start explicitly and reauthorize the restored origin.

`local upgrade --release <manifest> --output <encrypted-backup>` prepares the new
images, makes a cold encrypted backup, persists the selected release as pending,
and only clears the marker after migrations/readiness pass. Release manifests pin
both images and a compatible worker, and retain PostgreSQL major 18. On failure,
services remain stopped. Restore into an empty home instead of running older code
against a possibly migrated database. Start and restore require the manifest’s
exact worker. For an upgrade that changes
the worker version, invoke the new pinned worker with `local upgrade`; it backs up
the previous release before migrating. Downgrades and PostgreSQL-major conversion
require a separately tested restore/migration procedure.

Lifecycle operations use an exclusive directory lock. Following a crash, stop all
local lifecycle processes before removing only the stale `operation.lock` directory.
Worker credential locks remain separate and retain their existing recovery rules.

## Verification and distribution

Test the installed tarball on Apple Silicon macOS using disposable Docker
projects, homes, accounts and native credentials:

```sh
pnpm acceptance:local-edition --cli /absolute/installed/dist/cli.js
node tooling/local-instance/imageAcceptance.script.mjs
```

The first command checks setup, OAuth, rendering, exports, network isolation,
restart and encrypted recovery. The second checks digest pulls and cache reuse
against a local registry. Separately verify anonymous GHCR pulls, the exact npm
package and the installed skill in a real Codex session before release.
