# Object layers

The project workspace Layers panel lists named objects in working
presentation order, including stable object IDs and source file names/IDs. Multiple
objects may use the same file. Legacy single-source projects display an explanatory
empty state; no implicit object splitting or adoption occurs.

Layers opens on the left of the main editor. Parameters opens on the right.
Both use the shared panel disclosure. One panel overlays the full-width viewport from
780px of editor width, and both fit from 1200px. In narrower editors the panels
follow the viewport in Layers, Parameters order. Object tools stay above it.
On wide editors, closing Layers leaves the right edge of a card at the left of
the viewport. Hover or focus reveals its label. Activate the card to reopen Layers.

Selecting a row name, a visible mesh or an option in the object selector sets the
same project-scoped selection. A saved hidden object keeps its exact transform
fields available. Its mesh and gizmo stay hidden. Row actions leave selection alone.

## Drafts and accepted geometry

Drag a grip with a mouse or touch to preview a move. The list scrolls near its
edges. Drop stages the displayed order. Escape and pointer cancellation leave the
starting order intact. The row menu also supports Move up and Move down. Rename
opens an inline name field. Enter stages a trimmed object label; Escape cancels.
The object ID, source file, and references survive the rename.

Layer changes join the [working model](working-model.md) with parameter and object
edits. Names and presentation order update immediately. Visibility triggers an
automatic geometry preview. List order uses `presentation.objectOrder`; it never
changes the explicit boolean operand order. **Save new revision** validates the
complete draft against its parent. Downloads use visible geometry from the saved
revision.

A source-hidden object shows a disabled crossed-out eye. For other objects the
eye button exposes shown/hidden state through `aria-pressed`.
Show source file stages visibility for every object referencing that file, while
preserving each object's independent hidden state. The panel explains this shared
scope before the control. Individually hidden objects remain selectable.

Hiding the last visible layer clears the working preview. Hiding the first operand
of a difference also clears the preview until that operand is shown again. Saving
requires visible geometry and, for a difference, its original first operand.
When OpenSCAD rejects an edit to the visible geometry, the editor shows the last
usable preview.

## HTTP access

`/v1/projects/:projectId/layers` authenticates all reads and writes, checks origin and
session identity for mutations, bounds JSON input, and opens an owner-scoped runtime.
Reads return metadata without file bodies and bind the snapshot to revision/source
hash. Mutation events use the bounded sequence/request/session-checked NDJSON protocol.

The editor submits layer changes through the [shared draft](working-model.md#draft-api).
