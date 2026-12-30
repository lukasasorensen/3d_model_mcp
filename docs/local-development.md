# Local development and database workflow

## Run everything locally

Use the [local edition](local-edition.md) for a managed installation. For
development, start Docker with Compose v2 and use the Node and pnpm versions
in `.node-version` and `package.json`. Run commands from the repository root.

### 1. Install and configure

```bash
pnpm install --frozen-lockfile
cp -n .env.example apps/site/.env.local
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` in `apps/site/.env.local` to the generated value and
keep it stable. The example uses `localhost:3000` for the site and `localhost:5432`
for PostgreSQL. It enables the local MCP browser bridge.

Next.js and the root database, provisioning and `mcp:serve` scripts load this
file. Existing environment variables take precedence. Use literal values in
the CLI configuration. Direct package commands need their own environment.

### 2. Start PostgreSQL and create the tables

```bash
pnpm db:start
pnpm db:migrate
```

`db:start` waits for PostgreSQL 17 to become healthy. The database listens on
`127.0.0.1:5432` and uses the persistent `theoryfoundry-postgres-data` volume.
If the earlier standalone `theoryfoundry-postgres` container uses that volume,
stop it before starting Compose.

If the port is occupied, change both values in `apps/site/.env.local`:

```dotenv
THEORYFOUNDRY_POSTGRES_PORT=5433
DATABASE_URL=postgres://postgres:postgres@localhost:5433/theoryfoundry
```

Run `pnpm db:start` again, then restart the site and stdio server. Update any
explicit client overrides. `pnpm db:shell` connects inside the container.

### 3. Create your local account

Replace the example email and name. Run once per account in Bash or Zsh:

```bash
read -rs THEORYFOUNDRY_INITIAL_PASSWORD
printf '\n'
export THEORYFOUNDRY_INITIAL_PASSWORD
THEORYFOUNDRY_AUTH_ALLOW_SIGNUP=1 \
  pnpm auth:provision -- user@example.com "Demo User"
unset THEORYFOUNDRY_INITIAL_PASSWORD
```

Enter a password of at least 12 characters when `read` waits for input. The provisioning command
prints the account ID. For local stdio, set `THEORYFOUNDRY_ACTOR_USER_ID` in
`apps/site/.env.local` to that ID and sign in as the same user.

To let this account invite others, follow the [system admin setup](system-invitations.md).

To find an existing account, start `pnpm db:shell` and enter this SQL at the
`psql` prompt. Exit with `\q`.

```sql
SELECT id, email FROM "user";
```

### 4. Start the site

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), sign in and create a
project. Provisioning builds the packages. `pnpm dev` prepares the renderer and
starts Next.js. For model changes, [connect Codex](mcp-clients.md#test-the-mcp-tools-with-codex)
or enable [sidebar chat](cad-operations.md#sidebar-chat-feature-flags).

### Everyday commands

- Use `pnpm db:logs` for PostgreSQL logs and `pnpm db:stop` to stop the database
  while preserving its volume.
- After pulling changes, run `pnpm db:migrate` and `pnpm build:packages` before
  restarting the app. See [development checks](development-workflow.md).

## Database development workflow

Drizzle schemas live under `packages/runtime/model-project/src/infrastructure/schema/`.
Use one file per table or enum. `database.schema.ts` assembles the tables.

1. For an intentional schema change, update the schema and run
   `pnpm --filter @theoryfoundry/model-project db:generate`.
2. Review the SQL. Commit it with the snapshot and journal under
   `packages/runtime/model-project/drizzle/meta/`. Keep migration history immutable.
3. Update the repository and test ownership isolation and affected adapters.
4. Run `pnpm db:migrate` against the development database, then `pnpm verify`.
   Apply production migrations before the new app starts.

## Upgrading an existing installation

Keep the original database, volume, `BETTER_AUTH_SECRET` and AI encryption keys.
Before switching, check the [account key migration](dependencies-and-licenses.md#better-auth-database-upgrade).
For the TheoryFoundry rename, update environment prefixes to `THEORYFOUNDRY_`
and MCP registrations to the names in [MCP clients](mcp-clients.md). Rename
filesystem metadata directories to `.theoryfoundry`. The new Compose defaults
create a separate volume.

Select the original database and volume or restore a backup before switching.
Reinstall dependencies,
run `pnpm db:migrate`, rebuild packages and restart. For hosted clients, review
[OAuth provisioning](mcp-clients.md#operator-provisioning-and-manual-codex-setup).
