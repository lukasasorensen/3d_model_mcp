# Direct object editing

Select a visible object in the viewport or use **Selected object**. Each object
is a named operand with a stable ID in a [model file snapshot](model-files.md).
Several objects can share one file. The editor renders operands separately for
direct manipulation and rebuilds the composition after the gesture settles.

Use **Move**, **Rotate**, **Scale**, exact axis fields or **Fit object** in the
selection toolbar. Drag a handle to edit or the background to orbit. Move uses
world axes. Rotate and Scale use local axes. If the operand preview exceeds the
geometry budget or fails, use the exact fields. The saved composition remains
available.

Legacy single-source documents are checked against the model-file scope policy
before offering object controls. Sources containing `include`/`use`, including
BOSL2 imports, cannot be nested in the current object wrapper. These models show
an explanation instead of offering edits that would fail on save. Their saved
source, preview and downloads remain available; source/AI editing remains the
compatible path. Comments and strings mentioning imports do not block adoption.

## Transform contract

Objects may carry `transform` with three finite triples: `position` in millimeters,
`rotation` in degrees and dimensionless positive `scale`. Missing transforms mean
identity. Scale is applied first about the file's local origin, followed by X, Y
and Z rotation and then world translation. Negative and zero scales are unsupported.
Limits live in `OBJECT_TRANSFORM_LIMITS` in the contracts package.

Runtime assembly wraps each object's scoped source with
`translate(position) rotate(rotation) scale(scale)`. This affects validation,
accepted preview, exports and restored revision source together. Transforming an
object never rewrites its file or changes other references to that file. Omitted
and explicit identity transforms keep the original assembled source bytes.

Three.js uses `ZYX` Euler order for the equivalent matrix `Rz * Ry * Rx`.
Using its default `XYZ` Euler order would disagree for compound rotations.
The pivot remains the local source origin rather than a moving bounds center.

## Keyboard controls

With focus in the viewport or on an editing button, use ⌘/Ctrl+C and ⌘/Ctrl+V
to copy and paste. Use ⌘/Ctrl+Z to undo and ⌘/Ctrl+Shift+Z or Ctrl+Y to redo
[working model](working-model.md) edits. Text inputs retain their normal shortcuts.
New edits after undo clear the redo branch. Dragging disables orbit until release.
Use **Save new revision** to validate and publish the complete draft.

## Copy and paste

`copyModelObject` captures source text, source and object labels, transform,
project identity and the global parameter snapshot. It creates no candidate,
revision or object. The captured payload is detached from later source edits.

`pasteModelObject` validates that payload and creates both a new source file and a
new object. Sharing the old file would make source edits affect the original.
The new IDs are checked for collisions and the whole snapshot is validated before
returning. File/object limits continue to apply. The current composition operation
and its existing operand order remain unchanged; the pasted operand is appended.
This means a pasted difference operand is another subtractor.

The clipboard is limited to the current project and application session. If global
parameter bindings or values have changed since copying, paste asks the user to
copy again rather than silently changing the captured geometry. Labels alone do not change compatibility.

## Geometry checks

Run `pnpm acceptance:object-editing` to compare STL and 3MF bounds for transforms,
independent copies, reload and history using Chromium and pinned OpenSCAD.
