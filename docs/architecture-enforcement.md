# Workspace architecture enforcement

See [architecture conventions](architecture-conventions.md) for the dependency rules.

## Commands and implementation

- `pnpm check:architecture` checks the resolved application graph and requires an empty
  per-violation baseline. It runs inside `pnpm verify`, before package builds.
- `pnpm test:architecture` runs architecture and baseline fixtures. Use `pnpm test:boundaries` for package boundary regressions and `pnpm test:tooling` for root-owned tests.
- `pnpm check:boundaries` retains the original package dependency allowlist, browser
  restrictions, gateway/MCP bypass checks and built-client canaries. It still runs
  before and after the build.

TypeScript resolves each file with its owning project's configuration, including
Next.js aliases and TSX. A workspace's public `exports` entries map emitted `.js` and
`.d.ts` paths back to source using `rootDir`/`outDir`. No library build is required to
inspect service origins. Explicit project aliases remain authoritative and are checked
against actual public entries, so aliasing a package name to an internal file fails.
Nested packages are assigned to their closest workspace root.

The symbol checker follows selected named exports through re-exports. Importing a
contract from a mixed public API does not imply importing its services. Namespace and
dynamic literal imports expose the entire API and are checked conservatively. Type-only
imports and re-exports still count for architecture and cycles. Legacy indexes containing
implementation cannot hide peer services; their declared interfaces remain contracts.

Dependency-cruiser independently checks cycles and unresolved dependencies under each
project's aliases/export conditions. The semantic graph also checks file and conceptual
module cycles: two modules can depend on one another without a cycle among individual
files. The checks reject unresolved imports, require/import-equals, nonliteral dynamic
imports, upward layers, peer services/controllers/workflows, forbidden module directions,
deep imports, source-to-tests and imports of tooling or emitted output. Diagnostics name
the file, rule, target and correction.

Client directives and browser-safe packages seed a transitive runtime graph. It follows
local aliases, public barrels, dynamic literal imports and worker references created by
`new URL(..., import.meta.url)`. Erased type-only edges do not pull server implementations
into that browser graph. Node APIs, known server packages and provider SDKs are rejected
when reachable at runtime. The existing built-bundle canary check remains necessary.

## Layer classification

Named controllers/workflows/services/utils/types folders and role suffixes supply layers.
Repository, adapter, client, renderer and worker roles are capabilities at the service
level, so a service cannot import one to bypass peer-service restrictions. Policies,
metadata, constants, schemas and enums are lower-level utility modules. `.types` and
`.port` files cannot contain runtime implementation.

React components may compose components/hooks; hooks may compose hooks and lower layers.
They are presentation adapters, not an exemption for importing server implementations.
Next.js framework entries are composition boundaries. Other explicit `.composition` or
`.factory` entries must be at the package source root; public indexes only re-export.
Runtime launchers use root `stdioServer.composition.ts`, `provisionUser.composition.ts`
and `provisionOAuthClient.composition.ts` entries. Public pnpm commands invoke their
compiled paths.
Services and controllers cannot import these or any other composition modules.

Current configuration supports explicit public export subpaths and TypeScript aliases
that are literal or end in `/*`. Unsupported patterns fail with a configuration diagnostic
rather than bypassing checks. Root tooling uses its own execution concerns and is checked
by lint, conventions and tests; application layer policies analyze package/application
`src/`. Test/fixture code is not a production graph root, and production imports of it fail.

## Contract and asset exceptions

Types and ports may use **erased type-only imports** of `.schema`, `.enum` and `.constants`
metadata to derive contracts with `z.infer`, `z.input` or `typeof`. Runtime imports still
fail, as do type-only imports of services/controllers/workflows. Cycles and module/public
API checks still include every type-only edge. This keeps runtime validation and public
TypeScript types consistent without copying their shapes.

`runtimeAssets.policy.mjs` recognizes one non-module resource: the browser-renderer
package's `import(new URL("/vendor/openscad/openscad.js", origin).href)`. Both hosts serve
that pinned path. The worker verifies JavaScript/WASM/BOSL2 hashes before importing;
the asset preparation command independently validates downloaded and cached assets.
The rule requires the literal path, URL form and owning package. Computed paths, arbitrary
module URLs and other packages still fail. This is a declared runtime resource, not a
workspace module or a wildcard allowance for dynamic imports.

The contracts package also exports runtime schemas, constants and pure validation.
Infrastructure and shared foundations may consume its lower layers through declared
public exports. This allowance is limited to `@theoryfoundry/contracts`; its services,
workflows, controllers and composition are still forbidden. Deep imports, cycles and
layer restrictions remain checked. A regression verifies both valid contract use and
rejected service imports from the same package. Application-domain implementations do
not receive this allowance.
