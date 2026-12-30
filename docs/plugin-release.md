# Hosted MCP plugin release

Hosted Codex and Claude Code plugins use the shared `/mcp` endpoint. See
[MCP clients](mcp-clients.md) for manual and optional installer paths.

Use the [manual hosted prerelease workflow](hosted-plugin-prerelease.md) to
publish the generated catalogs and both client ZIPs for distribution. This is separate
from production promotion and either directory submission.

## Source and packages

`plugins/theoryfoundry/` owns the shared identity, publisher metadata, logo and
skills. `tooling/mcp-plugin/` builds client packages and local validation catalogs.
Publisher: Lukas Sorensen. Production origin: `https://3dai.theoryfoundry.com`.
The hosted plugin version must match the root `package.json`.

```sh
pnpm pack:plugins
claude plugin validate --strict dist/mcp-plugins/claude
```

The output under `dist/mcp-plugins/` includes Codex and Claude plugin folders,
versioned ZIPs, local catalogs and `release-readiness.json`. Only the manifest,
MCP settings, README, SVG logo and five skill files enter each ZIP. Application source,
credentials, scripts, hooks, local renderer assets and dependency trees are excluded.

Each package includes its client-specific plugin manifest and `.mcp.json`.
Codex pins its OAuth client and tool timeout. Claude Code discovers its OAuth
client from the server. Validate the native configuration with the
[plugin README](../plugins/theoryfoundry/README.md) and [acceptance checklist](plugin-acceptance.md).

## Operator OAuth provisioning

Apply committed migrations and use the deployment database and public origin.
For Coolify, use the [operator shell](coolify-deployment.md#first-deployment-and-operator-commands)
to invoke the runtime script. The commands below add callbacks. Use `--replace`
only to replace a profile's entire callback list.

```sh
pnpm oauth:provision -- --profile openai-plugin http://127.0.0.1/callback
pnpm oauth:provision -- --profile claude-code http://localhost/callback
```

The profiles register `theoryfoundry-openai-plugin` and `theoryfoundry-claude-code`.
Both require PKCE, consent, `cad:tools offline_access` and the exact MCP resource.
Provisioning preserves disabled clients. Native loopback callbacks allow port
variance. The [worker callback](local-worker-authentication.md) uses a fixed port.

For OpenAI, register the exact HTTPS callback shown in the portal with the
`openai-plugin` profile. Compare it with
`https://chatgpt.com/connector_platform_oauth_redirect` before provisioning.
The resource and authorization metadata must share an issuer. Keep public
dynamic registration disabled.

### Claude directory OAuth

Choose Claude's published OAuth identity (CIMD) in the developer portal.
The server verifies the [pinned client documents and callbacks](../packages/runtime/src/features/authentication/utils/claudeDirectoryClient.util.ts)
before creating a registration. The hosted app uses HTTPS. Claude Code uses
one of two approved loopback redirects. Subsequent requests reuse a matching
registration. An approved callback change requires fresh verification and
preserves operator disablement. Removing a client from discovery blocks its
stored registration. The manual Claude Code profile remains separate.

## Public directory submission

The support, privacy and terms pages are at `/support`, `/privacy` and `/terms`. See
[public page review](public-pages.md) for production verification. Fill
`plugins/theoryfoundry/publication.metadata.json` after verifying the deployed pages
from a signed-out browser. Use the production origin plus those paths and add a
reviewer-accessible recording. The OpenAI archive includes its URL in the review
metadata. Enter private reviewer credentials in the portal. Then run:

```sh
pnpm pack:plugins --release
```

Use the [review scenarios](plugin-acceptance.md#live-client-acceptance) with
a dedicated account and sample projects. Enter credentials only through the
directory's review form.

Upload the Codex ZIP through OpenAI's **With MCP** submission route, configure its
provided public client with token authentication method `none`, verify the domain,
and resolve the portal's checks before submitting. A valid setup skill is included
because the current public validation rules require one for this remote-plugin ZIP.

For Anthropic, submit through its directory developer portal and verify that
the listing syncs to Claude Code. The official marketplace is a separate route.
Record assigned identities and listing URLs before advertising them.

## Onboarding activation and release ordering

Deploy compatible OAuth support before publishing listings. After each
listing is published and verified, set the following server-side environment variables:

```text
THEORYFOUNDRY_PLUGIN_ORIGIN=https://3dai.theoryfoundry.com
THEORYFOUNDRY_CODEX_PLUGIN_URL=<verified-public-Codex-listing>
THEORYFOUNDRY_CLAUDE_PLUGIN_URL=<verified-public-Claude-listing>
THEORYFOUNDRY_CODEX_NPM_AVAILABLE=0
```

Listing URLs must use HTTPS. The UI only offers a catalog link when the configured
plugin origin exactly matches the current deployment. Otherwise manual setup remains
available with the correct origin.
After publishing and verifying `@tfoundry/connect-codex@0.2.0`, set the npm availability
flag to 1 to expose that optional Codex path under Advanced setup.

Record deployment, directory publication and [client acceptance](plugin-acceptance.md) separately.

References: [OpenAI packages](https://developers.openai.com/plugins/build/plugins),
[public submission](https://developers.openai.com/plugins/deploy/submission),
[Claude distribution](https://code.claude.com/docs/en/plugins/publish).
