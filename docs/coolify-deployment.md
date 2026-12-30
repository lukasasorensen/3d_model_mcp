# Coolify deployment

Use [compose.coolify.yaml](../compose.coolify.yaml) and the repository
[Dockerfile](../Dockerfile). PostgreSQL 18.6 runs privately. The one-shot
`migrate` service applies migrations and replays erasures before `app` starts.
Only `app` receives a public domain. The browser runs OpenSCAD and BOSL2.

## Before deployment

For a new installation, initialize the [independent erasure journal](data-erasure.md#initial-coolify-setup)
once. The external volume defaults to `theoryfoundry-erasure-journal`. Use
`THEORYFOUNDRY_ERASURE_VOLUME` to give each installation a distinct volume.

For an existing installation, record its application revision and PostgreSQL
major version. Preserve the database, auth secret, AI encryption keys and journal.
Use the [migration runbook](coolify-database-migration.md) to restore into a
separate fresh database. The PostgreSQL 18 volume `postgres18-data` replaces
the older PostgreSQL 17 layout. Keep the old stack and traffic route available
until cutover checks pass.

## Coolify configuration

1. Connect the target Docker server in Coolify and select a project/environment.
2. Add a Git-based application from this repository, using the Git App or deploy
   key appropriate for repository access. Select the reviewed branch/commit.
3. Choose **Docker Compose** as the build strategy. Set the base directory to `/`
   and the Compose location to `/compose.coolify.yaml`.
4. Load the Compose definition and enter its environment variables below.
5. Assign a domain only to **app**, targeting internal port **3000**. For example,
   `https://cad.example.com:3000` in Coolify's domain field routes normal public
   HTTPS to port 3000 inside the container. Application origin variables below
   must be `https://cad.example.com`, without `:3000` or a trailing slash.
6. Review storage, networks, and Compose health checks before the first deploy.
   Leave automatic deployments disabled until initial acceptance is complete.

Check that the Coolify proxy reaches `app` on the `edge` network.
PostgreSQL and `migrate` use only the internal `data` network.
Use Coolify's proxy configuration and resource-specific Compose project name.

Point DNS or a Cloudflare Tunnel at the Coolify proxy. Preserve the public
hostname and verify HTTPS and SSE/MCP streaming through the chosen route.

Official references: [Docker Compose](https://coolify.io/docs/applications/builds/docker-compose)
and [environment variables](https://coolify.io/docs/applications/configuration/environment-variables).

## Environment variables

Enter these in the Coolify resource. They are runtime values passed explicitly
by Compose, not Docker build arguments. Do not upload `apps/site/.env.local` or
commit a production environment file.

| Variable                             | Value                                                                                                             |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`                      | `theoryfoundry` by default                                                                                        |
| `POSTGRES_DB`                        | `theoryfoundry` by default                                                                                        |
| `POSTGRES_PASSWORD`                  | Required; generate with `openssl rand -hex 32`                                                                    |
| `BETTER_AUTH_SECRET`                 | Required; generate with `openssl rand -hex 32` for a new installation; preserve the existing value when migrating |
| `BETTER_AUTH_URL`                    | Exact public HTTPS origin, such as `https://cad.example.com`                                                      |
| `THEORYFOUNDRY_ALLOWED_ORIGIN`       | Same exact origin as `BETTER_AUTH_URL`                                                                            |
| `THEORYFOUNDRY_REMOTE_MCP_ENABLED`   | `0` initially; enable after OAuth client provisioning                                                             |
| `THEORYFOUNDRY_LOCAL_WORKER_ENABLED` | `0` initially. See [worker availability](local-worker-availability.md)                                            |
| `THEORYFOUNDRY_DATABASE_POOL_MAX`    | `5` by default                                                                                                    |

Compose constructs `DATABASE_URL` with the internal hostname `postgres`. Use a
hexadecimal database password so it is safe in a connection URL without escaping.
Public signup is disabled. The runtime defaults to `mock` and the sidebar is hidden
without [Unleash settings](cad-operations.md#sidebar-chat-feature-flags). For
real chat see [AI connections](ai-connections.md).

The Docker build needs network access to the package registry and renderer
assets. Run [full verification](development-workflow.md) in the checkout.

## First deployment and operator commands

After approval, select **Deploy**. Check `migrate` logs and exit code first.
A failed migration or replay must block startup. Keep the migration service private.

For operator commands, SSH to the deployment server and identify the **rendered
Compose file, generated environment file, and project name** from this resource's
Coolify deployment logs/configuration. Use those exact values, not a new clone's
Compose project defaults. Run commands in the deployed checkout directory so
relative build paths resolve correctly. The generated files contain secrets;
do not print or paste them into chat or issue trackers.

Define a shell function with those actual paths/name:

```bash
cad_compose() {
  docker compose --project-name '<coolify-project-name>' \
    --env-file '<absolute-generated-env-file>' \
    -f '<absolute-rendered-compose-file>' "$@"
}
```

Verify `cad_compose ps -a` identifies this deployment before proceeding. Operator
commands reuse the already-built migration image; the minimal app image does
not contain pnpm or migration tooling.

Provision the initial account without saving its password in shell history:

```bash
read -r -s -p 'Initial password (at least 12 characters): ' THEORYFOUNDRY_INITIAL_PASSWORD
printf '\n'
export THEORYFOUNDRY_INITIAL_PASSWORD
cad_compose run --rm --no-deps --pull never \
  -e THEORYFOUNDRY_AUTH_ALLOW_SIGNUP=1 \
  -e THEORYFOUNDRY_INITIAL_PASSWORD \
  migrate pnpm auth:provision -- you@example.com 'Your Name'
unset THEORYFOUNDRY_INITIAL_PASSWORD
```

Use the resulting account ID to enable the [system admin invitation panel](system-invitations.md).

For direct Codex connections, register the exact loopback callback used by the
client. The manual configuration uses this URL:

```bash
cad_compose run --rm --no-deps --pull never migrate \
  pnpm --filter @theoryfoundry/runtime oauth:provision -- http://127.0.0.1/callback
```

For [plugin profiles](plugin-release.md#operator-oauth-provisioning), replace the
callback argument with the relevant profile and URL. For the [worker](local-worker-authentication.md#operator-provisioning),
use `--worker`. Then set `THEORYFOUNDRY_REMOTE_MCP_ENABLED=1` and redeploy.
Check [client setup](mcp-clients.md#hosted-mcp-connections) on the target origin.

## Acceptance

- Confirm the deployed commit, effective flags and image digests. Check that
  `postgres` and `app` are healthy and `migrate` exited with code 0.
- Check volume capacity, backup timers, the latest verified off-host archive
  and restore evidence. See [backup retention](production-backup-retention.md).
- Confirm `https://cad.example.com/v1/readiness` returns HTTP 200.
- Sign in, create a project, and refresh to verify persistence.
- Keep the project tab visible; validate and promote a model in the browser.
- If remote MCP is enabled, complete OAuth, inspect/edit a project, request a
  preview, and download an export. Verify live updates and streaming through
  the public proxy/tunnel, including recovery after a closed browser tab.
- Restart the app and confirm existing projects remain accessible.

Local Compose parsing or an image build alone does not prove Coolify routing,
TLS, authenticated browser behavior, or remote MCP acceptance.

## Persistence, updates, and rollback

PostgreSQL uses `postgres18-data` at `/var/lib/postgresql`. Private temporary
exports use `export-data` at `/var/lib/theoryfoundry/exports`. Keep one app replica;
multiple replicas require shared export storage and separate validation. The
runtime runs as UID/GID 1001; a newly created export volume inherits its directory
ownership. Imported export storage must be writable by that user. Exports are
temporary and are not substitutes for database backups.

Before upgrades, take a database backup and copy it off the deployment server:

```bash
umask 077
cad_compose exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > theoryfoundry-before-upgrade.dump
```

Check the command's exit status and test restoration into a separate disposable
database before relying on the backup. Retain the stable auth secret and AI keys
in your password manager. Never commit backups. Keep PostgreSQL major upgrades
separate from application upgrades.

Deploy a reviewed application commit through Coolify; its migration service runs
before the new app starts. This gate is not a zero-downtime migration strategy:
old app containers may still be running while migrations execute, so migrations
must remain compatible or require a planned maintenance window.

For application rollback, select the previously verified commit/image while
retaining the database and volumes. A rollback does not undo SQL migrations;
confirm backward compatibility first. Database restore requires a separately
reviewed recovery procedure and downtime. Never use `docker compose down -v`
or delete Coolify storage as part of an application rollback.
