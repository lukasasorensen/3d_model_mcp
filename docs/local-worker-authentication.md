# Local worker authentication

The private `@theoryfoundry/worker-auth` package handles OAuth and OS credentials
for the [stdio worker](local-stdio-worker.md) and [AI companion](ai-connections.md#local-companion).

## Operator provisioning

Run against the intended database and public origin:

```sh
pnpm oauth:provision -- --worker
```

This transaction provisions `theoryfoundry-local-worker` as a public native client:
no client secret, authorization-code and rotating refresh grants, required S256
PKCE, explicit consent, and the exact callback
`http://127.0.0.1:43827/oauth/callback`. Repeating it restores the restricted
callback, scopes and resource without re-enabling a disabled client.
On Coolify, use the [operator shell](coolify-deployment.md#first-deployment-and-operator-commands):

```sh
cad_compose run --rm --no-deps --pull never migrate \
  pnpm --filter @theoryfoundry/runtime oauth:provision -- --worker
```

The worker deliberately requests `cad:tools offline_access` for `<origin>/mcp`.
Hosted worker APIs already authenticate that audience, and the local stdio worker
forwards ordinary project tools to hosted MCP. Tokens for unrelated resources
are rejected. The issuer remains `<origin>/api/auth`. The provider ordinarily
allows native loopback port variance; a worker-specific hook enforces the exact
registered callback, including during consent and token exchange. Keep
`skipProxyUrlNormalize` enabled in [Next.js configuration](../apps/site/next.config.mjs).
Normalizing the encoded loopback host to `localhost` breaks exact callback matching.

## Development use

Use Node 24. Build the workspace before logging in. Run logout when removing access:

```sh
pnpm build:packages
pnpm worker:auth login https://your-server.example
pnpm worker:auth logout https://your-server.example '<account-id>'
```

Login opens the system browser and prints the account ID to stderr. Substitute
that ID for `<account-id>` when logging out or calling `accessToken(account)`.
HTTP is accepted only for loopback origins with explicit `--allow-loopback-http`.
Origins must be canonical: no credentials, path, trailing slash, query or fragment.
No token may be passed as a command-line argument. These repository commands are
an authentication harness, not the installable `pnpm dlx` product.

`createWorkerAuthentication(origin)` exposes login, access-token acquisition and
logout for the local worker. It never prompts during access-token acquisition.
PKCE verifiers, state, authorization codes and access tokens remain in memory.
The callback listener binds only IPv4 loopback, validates state and issuer, rejects
duplicate parameters and replay, and closes on success, denial, cancellation or
failure. Callback pages contain no credentials or external assets. Authorization
waits are bounded to three minutes; HTTP requests to token/JWKS/revocation endpoints
have 15-second deadlines, reject redirects and bound parsed response bytes.
JWT signatures, issuer, audience, client, subject, expiry, scope and grant claims
are verified before any credential is stored.

## Credential storage and coordination

Refresh credentials use `@napi-rs/keyring` 2.1.2: macOS Keychain, Windows credential
storage, or Linux Secret Service. Linux explicitly requires Secret Service instead
of silently falling back to a session kernel keyring. A locked, absent or ambiguous
store fails with an actionable error; there is no plaintext fallback. A single OS
entry stores the refresh token with origin, account, format and generation metadata.
The entry key hashes the canonical origin and account. Rotation replaces that entry
with one store operation before releasing the lock. Native/HTTP error bodies are
not surfaced in user diagnostics.

All processes use `~/.theoryfoundry-worker-locks/<sha256-origin>.lock`. This private
local directory contains no tokens. An atomic directory claim serializes login,
refresh and logout for the origin; account-specific entries remain separate. Every
access-token acquisition re-reads the credential under the lock, so another
process's rotation or logout invalidates a stale in-memory cache. The wait for a
busy lock is bounded to 30 seconds and supports cancellation.

Locks never expire automatically: a suspended process must not race another
process using a single-use refresh token. After a crash, stop **all** workers and
login processes for the origin, remove only its empty lock directory, then log in
again. Never remove a live lock. An interrupted refresh can have succeeded remotely
without saving its replacement; reauthorization is the recovery path. Roaming or
network-mounted home directories and OS store synchronization across hosts have
not been accepted for concurrent use.

## Logout and revocation

Logout revokes the current refresh token upstream before removing its OS entry.
If the network fails, it keeps the entry so logout can be retried and reports
`REVOCATION_FAILED`. Repeated logout after successful removal is harmless.
An invalid refresh grant removes the obsolete local credential and requests login.
A failure to save a newly rotated token attempts to revoke it and never returns
that access token; unlock the store and log in again.

Already issued JWT access tokens can remain server-valid for their five-minute
lifetime after OAuth token revocation. Local clients observe the deleted credential
before their next token acquisition. To immediately invalidate the entire worker
grant, revoke **TheoryFoundry Local Worker** in Connected Apps. Hosted MCP/worker
requests check the current consent ID, so re-consent cannot revive an old grant.
Codex's separate client grant is unaffected.
