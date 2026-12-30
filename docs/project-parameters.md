# Generated parameter documents

Parameter JSON owns declarations. Each immutable candidate/revision stores the
editable model body separately from the complete generated OpenSCAD source and its
parameter snapshot. The header is generated during proposal creation, before
validation, rather than patched with regex or injected at render time. Renderers,
previews and exports use that exact stored source and its existing source hash.

## Proposal contract

Supply exactly one of `modelBody`, legacy `source` or [modelFiles](model-files.md). This example uses a generated body.

```json
{
  "projectId": "example",
  "parentRevision": null,
  "modelBody": "cube([width, 10, 5]);",
  "parameters": [
    {
      "id": "width-id",
      "binding": "width",
      "label": "Width",
      "type": "number",
      "defaultValue": 10,
      "value": 30
    }
  ],
  "requestId": "request-1",
  "toolCallId": "tool-1"
}
```

This generates and persists:

```scad
// theoryfoundry:parameters:start v1
width = 30;
// theoryfoundry:parameters:end
cube([width, 10, 5]);
```

A value-only proposal changes JSON and regenerates the whole header. It preserves
the body byte-for-byte. Defaults remain separate from accepted values. Definitions
are canonicalized by stable ID; enum option order is significant. Labels and other
metadata are not interpolated into source. Binding identifiers and scalar values
are validated before an OpenSCAD-specific encoder writes declarations. Strings
escape quotes, backslashes, newline, carriage return and tab; unsupported control
characters and unpaired surrogates are rejected. Raw expressions/code are not values.

Supported types are finite numbers, safe integers, booleans, strings and homogeneous
string/number enums. Both current/default values satisfy bounds, step, membership
and length constraints. Sliders require increasing finite bounds and a positive
explicit step. Snapshots allow at most 100 unique IDs/bindings and 128 KiB of JSON.
OpenSCAD keyword bindings, unknown fields and coercion are rejected.

The generated header plus body must satisfy the existing source byte/reference
policy. Generating a header cannot bypass the complete-source size limit.

## Body ownership and conflicts

The generated header is read-only. `modelBody` contains modeling code, derived
expressions and permitted library imports, without managed header declarations. The server
does not parse the generated header or search/replace literals. Stored generated
documents are checked by deterministic reassembly from body and JSON.

The lexical policy applies to new proposals, including inherited snapshots. It does not resolve scopes or discover arbitrary model variables:

- Reject assignments to managed names anywhere, including local scopes, `let`,
  loops, comprehensions, defaults and named call arguments. Use distinct local
  names or positional call arguments. Equality comparisons remain allowed.
- Reject managed names in module/function formal arguments, including arguments
  without defaults and anonymous functions. Other locals and derived expressions
  remain allowed.
- Reject `include` while parameters exist because included declarations can
  overwrite generated values. Use a permitted `use <BOSL2/...>` import when only
  module/function definitions are needed, or supply a self-contained body.
  Libraries that require `include` initialization are not supported in managed
  documents under this policy. Legacy source-only models remain usable.
- Reject managed header markers even with an empty snapshot or legacy `source`
  input. Adoption is explicit: supply `modelBody` without the header or conflicting
  declarations and parameter JSON; nothing is automatically stripped or registered.
- Removing or renaming a binding rejects any remaining identifier with that old
  name in the body, even local arguments or explicit unmanaged assignments. Update
  those names/references explicitly in the same proposal. Strings, comments and
  import paths do not count. No literals or references are silently preserved or
  rewritten. Renaming an ID while retaining its binding does not remove a binding.

`INVALID_PARAMETERS` includes a concise input JSON path for schema failures.
Renderer-incompatible numeric values identify `parameterId`, `binding` and `field`
(`value`, `defaultValue` or `options.N.value`), independent of canonical ID ordering.
Body conflicts include a diagnostic code, binding when applicable, and one-based
body line/column (UTF-16 code units; LF advances lines). Lexical errors identify
unterminated strings/comments. OpenSCAD compile/assertion diagnostics refer to the
exact assembled source: with N definitions, body line 1 is assembled line N + 3.
The generation policy does not claim that a successfully rendered parameter
influences geometry, nor that library internals have been analyzed.

The pinned renderer validates the exact assembled source before promotion. Failed,
rejected or cancelled renders and stale parents retain the previous accepted source,
body and values together. Historical restore copies stored source rather than
applying newer proposal restrictions to old revisions.

## Inheritance, retry and restore

Omitting `parameters` inherits the explicitly named parent's snapshot, including
when replaying a proposal after current has advanced. Supplying `[]` removes all
generated declarations; assembled source then equals the exact body. Parameterized
proposals require `modelBody`; legacy `source` is accepted only with an empty
resolved snapshot. Multi-file proposals use the same parameter snapshot for all file bodies.

Retry identity includes named parent, exact assembled source, separate body/mode,
canonical parameter snapshot and request/tool IDs. Equal rendered source with
different metadata or legacy/generated modes cannot reuse the wrong candidate.
Identical retries return the original candidate and current state. Both adapters
resolve the immutable identity and look up an exact persisted match before applying
the current proposal policy. This preserves retries across policy upgrades, even
after current advances. Changed body, metadata, mode, parent or request/tool IDs
cannot reuse a historical candidate to bypass new-proposal validation. Ownership
checks and project locking/transactions still precede lookup.

Promotion advances source, body, parameters and artifact references together using
PostgreSQL transactions/locks or a durable filesystem revision and atomic `CURRENT`
pointer. Restore copies the historical body, source and snapshot into a new child
revision. It does not regenerate historical source using a newer generation policy.
PostgreSQL operations remain owner-scoped; filesystem storage is a trusted local
workspace boundary. No new mutable project-level parameter authority is introduced.

## Reads and compatibility

MCP `read_model_source` returns `modelBody` or `modelFiles` with parameters for
generated documents, or `source` for legacy documents.

`sourceHash` always identifies the complete stored
render source, not the body alone. Internal repository reads retain complete source
for preview/export, alongside the body for editable generated documents.

MCP mutation replies and revision lists omit body text. Use the
[parameter tools](ai-parameter-tools.md) to edit definitions or values, or the
[editor](working-model.md) to change values.

Existing source-only records have no body and an empty snapshot; their wire shape
and source stay unchanged. Existing prerelease records from the earlier editable
header design remain historical source/snapshot records without automatic splitting
or header parsing; adoption into generated documents is explicit. New generated
records verify that reassembly agrees exactly with persisted source. Older strict
clients must upgrade before using generated/parameterized documents.

## Generation version 1

The persisted header marker is `// theoryfoundry:parameters:start v1`. Definitions
are sorted by stable ID using code-unit order. Each binding uses ASCII
`[A-Za-z_][A-Za-z0-9_]{0,99}`, excluding OpenSCAD keywords; special `$` variables
cannot be managed. Declarations use one space on either side of `=`, a semicolon
and LF separators. The end marker and one LF precede the unchanged body. Empty
snapshots produce the body alone. Labels/defaults do not enter source.

Numbers use JavaScript's deterministic finite-number string representation,
including signed decimals and exponents; negative zero canonicalizes to `0`.
New proposals reject nonzero magnitudes below `2.2250738585072014e-308` in
current/default values and numeric enum options: the pinned OpenSCAD lexer rejects
subnormal literals. Historical snapshots retain their original bytes and readability.
Booleans use `true`/`false`. String literals escape quotes, backslashes, newline,
carriage return and tab; Unicode scalar values are retained without normalization.
Other C0 controls and lone surrogates are rejected. The schema and exact generated
source both remain subject to their existing bounds and source policy.

Version 1 byte generation is frozen: changes to emitted bytes require an explicit
version/migration design that preserves historical reads, hashes and restore.

OpenSCAD's [lexer](https://github.com/openscad/openscad/blob/master/src/core/lexer.l)
is supporting syntax reference; acceptance against the pinned renderer is the
compatibility check, independent of changes on upstream master.

## Storage and verification

Migrations `0017_parameter-snapshots` and `0018_generated-parameter-headers` add
`parameter_snapshot` and `model_body` to candidates and revisions. Filesystem
manifests carry `parameters` and optional `modelBody` alongside `model.scad`.

Run `pnpm acceptance:parameters` with Playwright Chromium for generation, validation,
promotion and STL/3MF geometry checks. See `dist/parameter-acceptance/report.json`.
