# Account and project erasure

On **Your projects**, confirm **Delete** to erase a project. Use **Archive** for
reversible removal from the active list. To erase the account, open **Account
settings**, enter the password and type `DELETE`. A new invitation creates a new ID.

## Active storage

Project deletion removes its revisions, source, previews, candidates, jobs, leases,
hosted exports and download tokens. Account erasure also removes archived projects,
invitations issued by or addressed to the owner, credentials, sessions, OAuth
consents, tokens and pending authorization codes. Copies already downloaded or
transferred to another service remain outside hosted storage.

The application locks the owner and affected projects. Foreign keys and the
authorization-code owner trigger serialize late writes against deletion.
Before committing, the app records owner, project, export and invitation IDs
in a separate journal. It excludes email, credentials, source and model bytes.
After commit, the app deletes files by validated storage ID. Replay, retries
and orphan cleanup recover interrupted deletion. Replay also removes projects
soft-deleted by earlier releases.

## Storage and retention

Keep the journal outside database and export backups. Preserve the local journal
and restricted manual copies. Automatic NAS journal backups are deferred, so
check for gaps after the latest snapshot. Keep a restored deployment offline
until journal completeness is established. See the
[production backup runbook](https://app.notion.com/p/40eaecc880238135a860dfada127309f).

- The [retention policy](production-backup-retention.md) targets seven days for
  local PostgreSQL and 30 days for NAS archives. Keep backups restricted and
  offline. Retain journal records until every affected backup and snapshot has
  expired or been destroyed. If the inventory is incomplete, retain the records.
- Keep only the support correspondence needed for open requests or documented
  holds. Follow the security log retention schedule. Exclude passwords, bearer
  links, journal contents and model source from logs.
- Development defaults to a journal beside the temporary export store. For
  persistent instances, set `THEORYFOUNDRY_ERASURE_DIRECTORY` to an absolute
  private path. Production deletion and operator replay require this setting
  and a `JOURNAL` marker.

## Initial Coolify setup

Initialize a dedicated external volume once for each new installation.
The example uses the default volume name and app UID/GID 1001.

```sh
docker volume create theoryfoundry-erasure-journal
docker run --rm -v theoryfoundry-erasure-journal:/journal postgres:18.6-bookworm sh -ec '
  test -z "$(ls -A /journal)"
  printf "%s\n" theoryfoundry-erasure-v1 > /journal/JOURNAL
  chown -R 1001:1001 /journal && chmod 700 /journal
'
```

For recovery, attach the existing journal. Never initialize an empty replacement.
Coolify blocks startup if replay cannot read a marker or record, write a receipt
or remove a recorded file.

## Recovery from backup

1. Disconnect HTTP, MCP, worker and operator writers. Restore the database and
   exports in isolation. Attach the latest complete journal.
2. Use the current build with the database, export directory and journal mounted.
   Run migrations and offline replay to sweep orphan files. On Coolify use the
   [migration service](coolify-database-migration.md#rehearsal-and-final-restore-order).

   ```sh
   pnpm db:migrate
   node packages/runtime/dist/replayErasures.composition.js --offline
   ```

3. Confirm deleted projects, sessions, grants, download links and invitations stay
   inaccessible. Check that an unrelated account retains access.
4. Repeat replay and confirm the same result. Record the backup generation and
   checks before changing traffic. Retire obsolete backups before pruning records.
