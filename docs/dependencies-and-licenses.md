# Dependency and release inventory

Use [pnpm-lock.yaml](../pnpm-lock.yaml) for resolved versions and
[pnpm-workspace.yaml](../pnpm-workspace.yaml) for overrides and patches.
The registry package inventory comes from the exact [worker tarball](worker-release.md#candidate-and-inventory).
Review notices, pinned OpenSCAD and BOSL2 assets and the
[WASM source and licensing requirements](worker-wasm-clearance.md) before distribution.

## Dependency maintenance

- `@esbuild-kit/core-utils>esbuild` pins the legacy loader used by Drizzle Kit.
- `@typescript-eslint/typescript-estree>minimatch` pins the patched major.
- Keep the LangChain declaration patch until the upstream types support strict checks.
- When a parent resolves a compatible fix, remove its override or patch and rerun
  the audit, peer checks, `pnpm verify` and affected package acceptance.

## Better Auth database upgrade

Apply migration `0019_auth-provider-account-key` before starting the patched app
(`pnpm db:migrate` in a configured checkout). Better Auth 1.7.3+ identifies accounts
by provider ID and account ID and no longer writes the old required issuer field.
The migration retains historical issuer values and password hashes, makes issuer
nullable, and replaces issuer uniqueness with provider/account uniqueness. Invitation
creation follows the same key. See the [upstream upgrade guide](https://better-auth.com/docs/guides/1-7-upgrade-guide).

Before promotion, check for ambiguous keys with:

```sql
SELECT provider_id, account_id, count(*)
FROM account
GROUP BY provider_id, account_id
HAVING count(*) > 1;
```

The migration refuses duplicate keys; it never merges users or deletes accounts.
Resolve any duplicates against verified identities before retrying. This repository
configures email/password login, not social identity providers. Test existing login,
new invitation acceptance and OAuth authorization/refresh after deployment.
