# Generated parameter documents

Parameter JSON owns declarations. Each immutable candidate/revision stores the
editable model body separately from the complete generated OpenSCAD source and its
parameter snapshot. The header is generated during proposal creation, before
validation, rather than patched with regex or injected at render time. Renderers,
previews and exports use that exact stored source and its existing source hash.

## Proposal contract

Supply exactly one of `modelBody`, legacy `source` or [modelFiles](model-files.md).
This example uses a generated body.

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

A value change regenerates the header and preserves the body byte-for-byte.
Defaults remain separate from accepted values. Enum option order is significant.
The server validates bindings and scalar values before generating declarations.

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
Rendering checks the assembled source. To verify a parameter affects geometry,
compare previews or measurements before and after changing its value.

## Inheritance, retry and restore

Omitting `parameters` inherits the explicitly named parent's snapshot, including
when replaying a proposal after current has advanced. Supplying `[]` removes all
generated declarations. Use `modelBody` for a single generated body or
`modelFiles` for a shared
parameter snapshot across files. Legacy `source` requires an empty snapshot.

The parent, document mode, canonical parameters, source, editable body or
file snapshot, and request/tool IDs determine retry identity. Identical retries
return the original candidate and its current state even after the project
advances. Both adapters look up exact matches before applying new proposal rules.
Changed metadata can produce a different candidate with the same source hash.
See [promotion and restore](architecture.md#revision-lifecycle).

## Reads and compatibility

`read_model_source` returns the editable document in `model`. Generated
documents include `modelBody` or `modelFiles` and parameters. Legacy records
use `source`. The `sourceHash` identifies the full render input, including
generated declarations. Mutation replies and revision lists omit body text.

Adopting a legacy or earlier header-based document requires an explicit proposal.
Use [parameter tools](ai-parameter-tools.md) to edit definitions or values, or
the [editor](working-model.md) to change values.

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
