# Revision-bound model files

Projects can store a versioned `modelFiles` snapshot alongside their exact validated
OpenSCAD source. Each file has a stable ID, display name and editable body. Each
object has a separate stable ID, display name and `fileId`. Names are labels, never
filesystem paths. Renaming or reordering the file/object collections preserves IDs.
IDs are supplied by the caller and must be retained when editing the same entity;
the server does not infer identity from names or geometry.

## Proposal and composition

The existing proposal operation accepts exactly one of legacy `source`, generated
`modelBody`, or `modelFiles`. For example:

```json
{
  "projectId": "example",
  "parentRevision": null,
  "modelFiles": {
    "version": 1,
    "files": [
      { "id": "base-file", "name": "base.scad", "body": "cube([20,10,5]);" },
      {
        "id": "hole-file",
        "name": "hole.scad",
        "body": "translate([5,2,-1]) cube([5,6,7]);"
      }
    ],
    "objects": [
      { "id": "base", "name": "Base", "fileId": "base-file" },
      { "id": "hole", "name": "Cutout", "fileId": "hole-file" }
    ],
    "composition": {
      "operation": "difference",
      "objectIds": ["base", "hole"]
    }
  },
  "requestId": "request-1",
  "toolCallId": "tool-1"
}
```

Both versions support one explicit `union`, `difference`, or `intersection` over an
ordered list of object IDs. Every object occurs exactly once. Difference subtracts
later operands from the first. Object/file collection order has no geometric effect;
only the explicit composition order does. Multiple objects can refer to the same
file, and unused files remain in the snapshot. See [model file tools](model-file-tools.md)
for visibility and order and [object editing](modeling-interactions.md) for transforms.

Files are self-contained OpenSCAD bodies, each enclosed in its own `union()` block.
This keeps local declarations separate and makes each object's geometry one CSG
operand. Explicit `fileId` references supply composition; project-path imports and
`include`/`use` directives are unsupported in multi-file bodies, including BOSL2
imports. Legacy single-source library behavior is unchanged. Bodies must have balanced
delimiters and terminated strings/comments so they cannot escape the generated
scope. Existing source-reference restrictions apply to every file, including unused
files. The renderer still decides OpenSCAD syntax and geometry validity.

For v1 without transforms, assembly is `operation() {\n` followed by each ordered object's
`union() {\nBODY\n}` joined with LF, then `\n}`. Bodies are retained byte-for-byte;
inserted LF prevents a trailing line comment swallowing a closing brace. IDs and
names never enter generated code. Files and objects are canonicalized by ID for
retry identity; composition order is retained. Parameter JSON generates the existing
read-only header before this assembled body. Both snapshot JSON and assembled source
are bounded independently to 256 KiB, with at most 64 files and 100 objects.

## Lifecycle, reads and compatibility

A proposal captures the full snapshot, body, parameters and exact source.
The server checks references, composition, bounds and parameter bindings in
every file. Omitting `parameters` inherits the named parent's definitions and
values. The [retry rules](project-parameters.md#inheritance-retry-and-restore)
include the complete snapshot, so a label change can produce a new candidate
with the same source hash.

Use [file tools](model-file-tools.md) to change an individual body or object.
`edit_parameters` preserves the file snapshot and rejects `modelBody` overrides.
To rename a binding and update file references together, submit a complete
`modelFiles` proposal with the revised parameter definitions.

A complete `source` or `modelBody` proposal can replace the current document
mode. Existing revisions retain their files. See [source reads](project-parameters.md#reads-and-compatibility).

## Storage and verification

Migration `0020_model-files` adds nullable JSONB `model_files` columns to candidates
and revisions. Restore carries the entire snapshot, including labels, presentation,
visibility and transforms, with the exact historical source and validated artifacts.

Run `pnpm acceptance:model-files` with Chromium to check composition, visibility,
parameter changes, restore and independently parsed STL/3MF geometry. The report
is in `dist/model-files-acceptance/report.json`.
