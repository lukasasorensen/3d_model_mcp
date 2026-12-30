# AI parameter tools

`list_model_parameters` discovers revision-owned definitions. `edit_parameters`
creates one immutable candidate from a batch of edits. Both use the existing
[generated document workflow](project-parameters.md). Hosted MCP, local-worker
MCP/CLI and sidebar chat expose these tools. The [editor](working-model.md)
edits values only.

## Read and edit

List with `{ "projectId": "example" }`, optionally adding `revision` for history.
The result contains `revision` and `parameters`, including current/default values,
labels, constraints and control metadata. Empty projects return a null revision and
an empty list. Use `read_model_source` for the separate editable body.

```json
{
  "projectId": "example",
  "parentRevision": "revision-returned-by-read",
  "requestId": "edit-request-1",
  "toolCallId": "edit-tool-1",
  "operations": [{ "op": "set_value", "id": "width-id", "value": 40 }]
}
```

Call `edit_parameters` with this input. It returns `{ "candidate": ... }`, without
body text. Then call `validate_and_render`, inspect the preview and diagnostics,
and `promote_candidate` against the same expected parent. Accepted state does not
change until promotion. Chat supplies the request/tool IDs and binds the project
server-side; external MCP callers supply them explicitly.

Supported batch operations:

| Operation   | Fields        | Behavior                                                         |
| ----------- | ------------- | ---------------------------------------------------------------- |
| `create`    | `parameter`   | Complete definition with a new stable ID                         |
| `update`    | `parameter`   | Complete replacement of an existing definition, retaining its ID |
| `set_value` | `id`, `value` | Change only the current value; preserve the default and metadata |
| `delete`    | `id`          | Remove an existing definition                                    |

A batch contains 1–200 operations, each targeting a different ID. This permits
replacing a full 100-parameter snapshot with new IDs. The final snapshot still has
at most 100 definitions and 128 KiB of JSON. Duplicate targets, existing create
IDs, missing update/delete IDs, unknown fields and invalid values are rejected.
`update` is a full replacement: omitted optional metadata is removed. Changing an
ID uses delete/create; changing a binding uses update with the same ID.

All operations apply before final binding uniqueness and body compatibility checks.
Binding swaps and delete/create reuse therefore work in one batch. An invalid
operation rejects the whole edit. Existing type, value, control, bounds and
OpenSCAD restrictions remain in force; values never contain raw expressions.

## Body, replay and concurrency

Omitting `modelBody` preserves the named parent's generated body byte-for-byte.
Genesis (`parentRevision: null`) and adoption of legacy source-only models require
an explicit body. Adoption never discovers variables, strips declarations or
parses headers. Binding rename/deletion must explicitly update any old references
in `modelBody`; no unmanaged declaration is silently preserved.

Edits always resolve from the immutable named parent, including retry requests
after current advances. Existing candidate identity includes the resulting body,
assembled source, canonical snapshot, parent and request/tool IDs. Semantically
equivalent batches with that same identity reuse the candidate. Changed inputs do
not reuse a different document; fresh stale proposals are rejected. Current
proposal restrictions apply after exact candidate lookup, preserving historical
replay. Historical reads and restore retain their existing behavior.

Owner checks apply before reads and proposals. The repository rechecks current
parent under its existing transaction/lock when creating or promoting a candidate.
A concurrent UI or AI edit cannot silently overwrite the accepted revision.
Rejected/cancelled renders and stale promotion retain the previous source, body,
values and artifacts. Diagnostics identify invalid operation/snapshot paths and
preserve existing binding/body/render errors.

Sidebar chat passes bounded parameter diagnostics to the model for repairs.
It redacts credentials, sensitive paths and source text from public error events.
