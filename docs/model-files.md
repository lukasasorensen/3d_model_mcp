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

Version 1 supports one explicit `union`, `difference`, or `intersection` over an
ordered list of object IDs. Every object occurs exactly once. Difference subtracts
later operands from the first. Object/file collection order has no geometric effect;
only the explicit composition order does. Multiple objects can refer to the same
file, and unused files remain in the snapshot. For visibility, order and transforms, see [model file tools](model-file-tools.md) and [object editing](modeling-interactions.md).

Files are self-contained OpenSCAD bodies, each enclosed in its own `union()` block.
This keeps local declarations separate and makes each object's geometry one CSG
operand. Explicit `fileId` references supply composition; project-path imports and
`include`/`use` directives are unsupported in multi-file bodies, including BOSL2
imports. Legacy single-source library behavior is unchanged. Bodies must have balanced
delimiters and terminated strings/comments so they cannot escape the generated
scope. Existing source-reference restrictions apply to every file, including unused
files. The renderer still decides OpenSCAD syntax and geometry validity.

The frozen v1 assembly is `operation() {\n` followed by each ordered object's
`union() {\nBODY\n}` joined with LF, then `\n}`. Bodies are retained byte-for-byte;
inserted LF prevents a trailing line comment swallowing a closing brace. IDs and
names never enter generated code. Files and objects are canonicalized by ID for
retry identity; composition order is retained. Parameter JSON generates the existing
read-only header before this assembled body. Both snapshot JSON and assembled source
are bounded independently to 256 KiB, with at most 64 files and 100 objects.

## Lifecycle, reads and compatibility

Proposal resolution captures the full snapshot, body, parameters and exact source
before validation. Missing/duplicate file or object references, invalid composition,
invalid bodies and snapshot bounds fail clearly before persistence. Parameter binding
checks cover all file bodies. The named parent's parameter snapshot is inherited
when omitted, exactly as for single-body documents.

The existing candidate → validate/render → promote lifecycle accepts files and
composition atomically with source, parameters and artifacts. Failed/cancelled renders,
stale promotion and interrupted publication preserve accepted state. Retry identity
includes the full snapshot, so label-only changes cannot reuse a different candidate
even when source hashes match. Restore copies the historical snapshot and exact source;
it does not regenerate historical bytes under new proposal rules. Reads verify stored
snapshot assembly against the stored body/source. PostgreSQL ownership and transaction
boundaries, filesystem locks, durable revision publication and atomic CURRENT remain.
The filesystem adapter remains a trusted local workspace boundary, not multi-tenant
storage; filenames are never materialized from user labels.

`read_model_source` returns `modelFiles` plus parameters for multi-file revisions,
`modelBody` plus parameters for generated single-body revisions, or legacy `source`.
`sourceHash` always identifies the complete stored render input. Internal repository
reads retain assembled source/body for rendering. Mutation replies and history omit
file bodies/snapshots to keep responses bounded. Existing parameter controls remain
editable; `edit_parameters` preserves the entire snapshot and rejects a body override
on multi-file parents. File-body or binding-name changes require a complete proposal.
Chat treats file bodies as source data and includes them in its existing redaction.

Legacy records stay unchanged with no automatic file splitting. Supplying a complete
`source`/`modelBody` proposal explicitly replaces the current document mode; older
revisions retain their files. Older strict clients must upgrade before reading or
editing multi-file documents. Dedicated file-management tools are documented in [model file tools](model-file-tools.md).

## Storage and verification

Migration `0020_model-files` adds nullable JSONB `model_files` columns to candidates
and revisions. Restore carries the entire snapshot, including labels, presentation,
visibility and transforms, with the exact historical source and validated artifacts.

Run `pnpm acceptance:model-files` with Chromium to check composition, visibility,
parameter changes, restore and independently parsed STL/3MF geometry. The report
is in `dist/model-files-acceptance/report.json`.
