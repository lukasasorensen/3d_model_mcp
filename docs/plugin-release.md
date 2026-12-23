# Hosted MCP plugin release

THE-44 makes plugins the primary hosted installation path for Codex and Claude Code.
PR #48 retains the optional Codex npm installer and the existing public installer URL.
The hosted `/mcp` endpoint, browser renderer and account/project authorization stay
shared. Public directory publication and live client acceptance remain release gates.

Use the [manual hosted prerelease workflow](hosted-plugin-prerelease.md) to
publish the generated catalogs and both client ZIPs for THE-44. This is separate
from production promotion and either directory submission.

## Source and packages

`plugins/theoryfoundry/` owns the shared identity, publisher metadata, logo and
skills. `tooling/mcp-plugin/` builds client packages and local validation catalogs.
Publisher: Lukas Sorensen. Production origin: `https://3dai.theoryfoundry.com`.
Version: 0.22.4, matching the root release. The site is at 0.19.4, the runtime at
0.12.2, and the optional npm installer at 0.2.0.

```sh
pnpm pack:plugins
claude plugin validate --strict dist/mcp-plugins/claude
```

The output under `dist/mcp-plugins/` includes Codex and Claude plugin folders,
versioned ZIPs, local catalogs and `release-readiness.json`. Only the manifest,
MCP settings, README, SVG logo and five skill files enter each ZIP. Application source,
credentials, scripts, hooks, local renderer assets and dependency trees are excluded.

Both packages use their clients' documented compatibility manifests:
`.codex-plugin/plugin.json` or `.claude-plugin/plugin.json`, plus `.mcp.json`.
Codex pins its OAuth client and tool timeout. Claude Code discovers its OAuth
client from the server and pins the requested scopes.
The current portable MCP 1.0 schema has `additionalProperties: false` without OAuth
extensions, while OpenAI documents vendor auth extensions separately; do not claim
strict portable-schema conformance for these authenticated compatibility packages.
Validate the client-native artifacts rather than silently dropping OAuth settings.

The setup skill handles connection, project selection, and authorization or rendering
troubleshooting. The modeling skills cover creation, corrections, read-only planning,
and building from a drawing. Their packaging adds no database migration. See the
[plugin README](../plugins/theoryfoundry/README.md) for candidate installation,
client invocation, and local-edition compatibility.

## Operator OAuth provisioning

Apply migrations through `0020_model-files` before starting the
0.22.4 application or provisioning OAuth clients. See the
[account-key upgrade and duplicate check](dependencies-and-licenses.md#better-auth-database-upgrade).
Use the same public-origin environment and database as the deployed application.
The commands add exact callbacks and preserve an existing disabled client. `--replace`
replaces that profile's callback list; omit it when adding another approved callback.

```sh
pnpm oauth:provision -- --profile openai-plugin http://127.0.0.1/callback
pnpm oauth:provision -- --profile claude-code http://localhost/callback
```

Profiles use separate public client IDs: `theoryfoundry-openai-plugin` and
`theoryfoundry-claude-code`. They require PKCE, user consent, `cad:tools offline_access`,
and the exact application MCP resource. Client secrets are unused. Legacy Codex and
worker provisioning remain available and retain their identities and callback policy.

Register the exact HTTPS callback shown in the production OpenAI portal through
the `openai-plugin` profile. The browser supports OpenAI's stable
`https://chatgpt.com/connector_platform_oauth_redirect` callback when the
MCP resource and authorization metadata share the same issuer and OAuth
responses identify that issuer. Compare the URL in the portal before provisioning.
Native HTTP callbacks retain loopback port variance supported by the provider.
The local worker keeps its fixed port.
Provisioning is transactional, repairs public-client security settings, preserves
disablement, and removes unrelated resource mappings. Do not enable public DCR.

### Claude directory OAuth

For the hosted connector listing, choose Claude's published OAuth identity (CIMD) in
the developer portal. TheoryFoundry recognizes the exact Anthropic-hosted document
for Claude's hosted apps and the separate document for Claude Code. The first
authorization verifies the selected document and its pinned callbacks before
registering the public client and linking it to the CAD MCP resource. Subsequent
requests reuse the stored registration while it matches the configured callbacks.
After an approved callback change, the next authorization verifies the new
published document before replacing the stored callbacks. The same client row
and any operator disablement are preserved. Removing a client from discovery
also stops use of its stored registration.

Claude's hosted applications return to the exact HTTPS callback. Claude Code can
vary the port on its two approved loopback redirects. Both require PKCE and
user consent. Deploy the compatible server before publishing the Claude bundle.
The existing manually configured Claude Code client remains supported, and
public dynamic registration stays disabled.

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

This checks publication metadata, not approval or live acceptance. The readiness report
also lists publisher/domain verification, reviewer accounts, directory approval and
real-client acceptance. Never treat a successful build as completion of those items.

Prepare a dedicated review account with sample owned projects using the existing
operator account-provisioning process. Keep reviewer passwords outside Git, packages
and Linear. Prepare the five positive and three negative scenarios in
[plugin acceptance](plugin-acceptance.md), record them, and enter private review
credentials through the directory's own review form.

Upload the Codex ZIP through OpenAI's **With MCP** submission route, configure its
provided public client with token authentication method `none`, verify the domain,
and resolve the portal's checks before submitting. A valid setup skill is included
because the current public validation rules require one for this remote-plugin ZIP.

Publish only the generated plugin folders/catalogs into a dedicated public distribution
repository; keep the application repository's code outside that publication boundary.
For Anthropic, submit from its directory developer portal, and verify that the installed
listing syncs into Claude Code. Anthropic's official `claude-plugins-official`
marketplace is a separate route; directory submission does not automatically list there.
Record assigned plugin identities and listing URLs before advertising them.

## Onboarding activation and release ordering

Deploy compatible authentication/provisioning before publishing listings. After each
listing is published and verified, set the following server-side environment variables:

```text
THEORYFOUNDRY_PLUGIN_ORIGIN=https://3dai.theoryfoundry.com
THEORYFOUNDRY_CODEX_PLUGIN_URL=<verified-public-Codex-listing>
THEORYFOUNDRY_CLAUDE_PLUGIN_URL=<verified-public-Claude-listing>
THEORYFOUNDRY_CODEX_NPM_AVAILABLE=0
```

Listing URLs must use HTTPS. The UI only offers a catalog link when the configured
plugin origin exactly matches the current deployment. Otherwise manual setup remains
available with the correct origin. It does not advertise an unpublished npm version.
After publishing and verifying `@tfoundry/connect-codex@0.2.0`, set the npm availability
flag to 1 to expose that optional Codex path under Advanced setup.

Merge through develop, promote through master only when explicitly authorized, and
track implementation, backend deployment, directory publication and client acceptance
separately. Keep THE-44 open until both public client journeys pass.

References: [OpenAI packages](https://developers.openai.com/plugins/build/plugins),
[public submission](https://developers.openai.com/plugins/deploy/submission),
[Claude distribution](https://code.claude.com/docs/en/plugins/publish).
