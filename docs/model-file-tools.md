# Model file and object tools

The project-scoped `list_model_files` and `list_model_objects` tools return the
selected revision and compact state: stable file/object IDs, names, file references,
composition and presentation. Bodies are omitted. `read_model_file` reads one file
by `fileId`; `read_model_object` reads one object by `objectId` and its referenced
file body. Both support an optional historical revision. Labels are data, never paths.

`edit_model_files` accepts `projectId`, the exact non-null `parentRevision`,
`requestId`, `toolCallId` and 1–200 operations:

| Operation               | Fields                                         |
| ----------------------- | ---------------------------------------------- |
| `create_file`           | `file: {id, name, body}`                       |
| `update_file`           | `id`, `body`                                   |
| `rename_file`           | `id`, `name`                                   |
| `remove_file`           | `id`                                           |
| `set_file_visibility`   | `id`, `visible`                                |
| `reorder_files`         | `ids` (all file IDs exactly once)              |
| `create_object`         | `object: {id, name, fileId, transform?}`       |
| `update_object`         | `id`, `fileId`                                 |
| `rename_object`         | `id`, `name`                                   |
| `remove_object`         | `id`                                           |
| `set_object_visibility` | `id`, `visible`                                |
| `set_object_transform`  | `id`, `transform: {position, rotation, scale}` |
| `reorder_objects`       | `ids` (all object IDs exactly once)            |

The batch transforms the named parent's immutable snapshot. New IDs must be unique;
updates retain IDs. References are checked after the whole batch, allowing atomic
file creation/reassignment/removal. Removing a still-referenced file fails. Each new
object appends to the explicit composition; removing an object removes that operand.
Removing a difference base is rejected: use a complete proposal with an explicit
new composition to intentionally replace it. All models retain at least one file/object.

A transform affects only the named object. See [transform order and limits](modeling-interactions.md#transform-contract).
The reply includes candidate metadata and the resulting `state`. Follow the
[validation and promotion sequence](cad-operations.md#recoverable-validation-and-downloadable-mcp-exports).
For retries, reuse the exact parent, operations and request/tool IDs.

## Initialization and compatibility

Projects without a file snapshot list `state: null`. Initialize explicitly with a complete
`propose_model_source` `modelFiles` snapshot, then validate and promote. To adopt a
legacy model, read its source first and deliberately preserve the existing editable
body and parameters in the chosen files. No implicit split or destructive migration
occurs. Use `edit_model_files` only after a multi-file parent exists.

Version 1 remains readable with its frozen source assembly. File operations create
version 2 snapshots with presentation metadata. For the [base and hole example](model-files.md#proposal-and-composition),
this hides the cutout:

```json
{
  "presentation": {
    "fileOrder": ["base-file", "hole-file"],
    "objectOrder": ["base", "hole"],
    "hiddenFileIds": [],
    "hiddenObjectIds": ["hole"]
  }
}
```

See [Layers](object-layers.md) for workspace controls. Display order is a complete
permutation, independent of canonical ID-sorted storage
and boolean operand order. Renaming or reordering alone never changes source bytes.
Hidden-ID arrays are canonicalized for retry identity. File hiding affects every
object referring to that file; showing a file preserves individual hidden objects.
Hidden operands are omitted from rendered and exported geometry, including
intersection operands. A hidden original difference base never promotes a subtractor.

The renderer requires nonempty geometry: hiding all contributing operands or hiding
the original difference base is rejected with `INVALID_MODEL_FILES` before rendering.
Keep at least one contributing object and the difference base visible. This limit is
explicit; no placeholder geometry is introduced. Other empty or invalid boolean results
still fail normal rendering. Preview/export therefore use the exact validated accepted
source. Restore retains historical snapshots and source bytes without regeneration.
