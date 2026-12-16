# Engineering guidelines

These instructions apply throughout the workspace. Preserve `apps/site`, every
package identity, and the nested `packages/runtime/model-project` boundary.
See [alignment plan](docs/alignment-plan.md) for the staged migration and
[architecture conventions](docs/architecture-conventions.md) for dependency rules.

## Tracking and delivery

- Use connected Linear tools before substantial implementation: find and read the
  relevant issue, avoid duplicates, and confirm the team/project from current context.
  Reuse existing statuses and labels; do not invent deadlines or estimates.
- Keep statuses, dependencies, PR links, and verification evidence current. Fetch
  saved updates to verify them. Keep secrets and sensitive logs out of Linear.
  If tracking is unavailable, continue authorized local work and report pending updates.
- Use `develop` for integration without deployment and `master` for production promotion.
  Before editing, fetch `origin/develop`, inspect the working tree and upstream,
  and check the branch's PR and Linear issue. Never start work on a stale branch.
  If the PR merged or closed, the issue is complete, or the branch is abandoned
  or unrelated, start fresh. Preserve unrelated edits in their original checkout.
- Start each feature on its own Linear card and short-lived branch from the latest
  `origin/develop`. Name branches `codex/<ISSUE-ID>-<slug>` with a concise kebab-case
  description of the actual change. Use `codex/<slug>` when tracking is unavailable.
  Keep features separate even when they touch the same files.
- Reuse an in-flight branch only for its active feature or bug fix. Small supporting
  changes such as agent guidance, documentation or npm updates may accompany it
  when easy to review together. Split independent work onto a fresh branch.
- Sync active branches with `origin/develop` before editing. Fetch and check again
  before pushing, opening or updating a PR, and merging. If behind, rebase unpublished work
  or merge the trunk into a shared branch, resolve conflicts, recheck versions
  and rerun verification. Preserve collaborators’ commits. Review the diff against
  trunk and confirm the branch name and PR scope still match.
- Open focused PRs. Use `Fixes` only when merging completes the issue,
  `Contributes to` for partial work and `Relates to` for context.
- Every implementation or maintenance PR must include a semantic-version bump in
  the root `package.json` and affected package/release manifests. Use patch for fixes
  and maintenance, minor for backward-compatible features, and major for breaking
  changes. Keep command pins, release examples and any affected lockfile entries in
  sync. Bump once per PR relative to its integration base, not per review commit;
  recheck after rebasing. Promotion PRs carry the tested versions from `develop`
  without another bump. State the version change in the PR description.
- Maintain the [Notion release changelog](https://app.notion.com/p/413aecc8802381e6bdc9c8c94ed48ea7)
  under the project wiki. For each release or promotion, update that existing page
  newest first with versions, user-visible changes, PR links, and migration/setup
  requirements. Record CI, deployment, and live acceptance separately as verified
  or pending; do not wait for CI to update it. Fetch saved changes to verify them.
  If Notion is unavailable, report the pending changelog update.
- For PR updates, push the changes and update the PR without waiting for hosted CI
  to finish. Report any checks still running in the handoff; wait for CI only when
  explicitly requested or when preparing an authorized merge.
- The user may review PRs in GitHub from time to time; this is not required for
  every PR. When asked to address a review, fetch every review thread, fix each
  actionable comment, verify and push the updates, then reply to each comment
  with the change and verification evidence. For discussion-only or response-only
  comments, reply with reasoning and alternatives without changing that item until
  requested. Do not wait for a user review on every PR or treat review as merge approval.
- Merge only when explicitly requested, after rechecking the PR head and required checks.
  Mark Done only when completion criteria are verified. Track implementation,
  deployment, and live acceptance separately; a passing build is not live acceptance.

## Architecture and TypeScript

- Group code by domain or feature inside each package. Within those modules use
  controllers, optional workflows, services, and narrowly named utilities. Do not
  create empty architectural scaffolding. Framework entry points stay conventional.
- Controllers validate input and call one service or workflow per operation.
  Workflows sequence services. Services never import other services, workflows, or
  controllers, even across modules, through barrels, or via type-only imports.
  Controllers never import controllers; workflows never import workflows.
- Utilities depend only on acyclic utilities and contracts. Types and ports never
  depend on implementations. Inject narrow infrastructure capabilities through
  domain-owned ports; do not disguise peer business services as ports.
- Features may use domain public APIs, subject to layering. Domains do not import
  features or concrete infrastructure. Infrastructure may use domain contracts,
  not domain services or orchestration. Shared foundations depend on none of these.
- Cross-module imports use public re-export-only `index.ts` APIs and remain acyclic.
  Internal files never import their own barrel. Explicit application composition
  constructs dependencies and owns resource lifetime; package barrels contain no logic.
- Prefer strict types, validated `unknown` input, explicit public contracts,
  discriminated unions, narrow interfaces and substitutable implementations.
  Choose cohesive functions or classes as appropriate. Use composition and explicit
  injection, avoiding speculative abstractions, global mutable state and unnecessary inheritance.
- Keep names, versions, limits and other meaningful strings/numbers in a single
  authoritative manifest or named domain constant. Derive runtime metadata from
  that source instead of copying release values into implementation code. After
  changing MCP package names or versions, run `pnpm generate:release-metadata`;
  builds and `pnpm verify` reject stale generated metadata.
- Put regular-expression matching, parsing and replacement behind named functions
  that explain their intent at call sites, including in tests; avoid inline regex
  operations in orchestration and business logic.
- Preserve operational errors and domain-specific failure modes. Close resources
  after failed startup and normal shutdown. Keep authorization at every persistence boundary.

## Site icons and action buttons

- Use Lucide React as the site’s only UI icon library. Import named icons and
  `IconButton` from `apps/site/src/shared/icons/index.ts` in features. Shared
  internals import the specific icon module. Add missing glyphs to
  `uiIcons.constants.ts` and keep direct Lucide imports inside the icon module.
  Use the shared icons instead of hand-drawn SVGs, emoji or text glyphs for
  interface actions. Branding, model geometry and native browser controls are
  outside this icon convention.
- Prefer `IconButton` for familiar, unambiguous actions such as closing,
  dismissing, zooming and moving an item up or down. Keep visible text for
  actions whose glyph alone would be unclear, including primary actions such
  as Apply or Export.
- Give each icon button a concise, action-first accessible label and include the
  affected item when several buttons do the same thing. Keep the SVG decorative.
  Preserve native button semantics, keyboard focus, disabled state and a
  touch-friendly hit area. Expose toggle state with `aria-pressed` or
  `aria-expanded` as appropriate.

## Naming, size and documentation

- Use kebab-case folders and camelCase stems with explicit roles, including inside
  layer folders: `services/readModel.service.ts`, `utils/shape.util.ts`.
  Preserve Next.js special filenames and route segments. See conventions for exemptions.
- Put new tests in each project's `tests/` tree, mirroring source paths and keeping
  the full implementation stem (`readModel.service.test.ts`). Root tooling tests
  live in `tests/tooling/`. Move existing tests with their owning migration stage.
- Keep one cohesive responsibility per file, at most 500 physical lines including
  comments, tests and documentation. Split by responsibility, not arbitrary line ranges.
  Lockfiles, generated output and immutable migration history are exempt.
- Keep comments succinct and focused on intent. Put lengthy explanations, plans,
  decisions, setup changes and verification evidence in focused files under `docs/`.
- Existing naming, placement, size and formatting debt is recorded in the shrinking
  legacy baseline. New files must comply. Never add or widen an exemption; remove
  resolved entries. Formatting is checked without rewriting source.

## Persistence and verification

- One table per `.schema.ts`, one enum per `.enum.ts`. Shared column/constraint
  factories create fresh Drizzle column instances for each table.
- Preserve SQL names, ownership isolation, transaction/lock semantics, token hashing,
  leases and idempotency during structural changes. Never persist reusable plaintext secrets.
  Commit migrations only for intentional schema changes; structural refactors produce none.
- Update imports, exports, build inputs, commands, tests and documentation together.
  Preserve public protocols, feature flags, artifact formats and renderer asset pins.
- Run focused checks while iterating, then `pnpm verify` before handoff. Use the Node 24 version pinned in `.node-version`. See [development workflow](docs/development-workflow.md).
