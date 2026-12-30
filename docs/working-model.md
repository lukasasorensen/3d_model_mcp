# Working model and revision saves

The main editor holds one draft across Parameters, Layers, and object tools. The
viewport rebuilds exact geometry after the input settles. During a gizmo drag it
shows the individually transformed operands. Invalid fields or geometry keep the
last usable preview visible and disable **Save new revision**. Undo and Redo apply
to the whole draft. The saved revision and its downloads remain available while
editing.

## Parameters

Toggle **Parameters** independently of object selection. The panel edits values
for [registered definitions](project-parameters.md) without an AI connection.
Use [MCP tools](ai-parameter-tools.md) to manage definitions or change the body.
Legacy source requires explicit adoption. **Reset to defaults** stages the stored
defaults. A valid scalar can still fail an OpenSCAD assertion during rendering.

Numbers and integers accept decimal and exponent notation. Sliders pair with exact
input. Incomplete input stays in the draft without clamping or rounding. Booleans
use checkboxes, strings use multiline fields and enums preserve each option's type.
Closing the panel keeps the draft.

## Objects and saving

See [direct editing](modeling-interactions.md) for transforms and shortcuts, and
[Layers](object-layers.md) for visibility and order. The revision controls appear
at the bottom of the editor when changes are pending. Saving, discarding or
undoing back to the saved model closes the panel. The toolbar offers **Redo**
after undo.

The draft is scoped to the signed-in account and project in the current browser
tab. Returning to the project or reloading that tab restores the values and
rebuilds the preview. Browsing revisions suspends the draft until you return to
it. If another writer advances the project, the stale draft is read-only. Use
**Discard draft and open latest** to start from the new saved revision.

## Draft API

Both endpoints accept same-origin authenticated POST requests under
`/v1/projects/:projectId/draft/` with `parentRevision`, a batch of parameter
`operations` (possibly empty) and optional `modelFiles`. Omitting `modelFiles`
keeps the parent snapshot. The request limit is twice the source byte limit plus 16 KiB.

- `preview` assembles and checks the source without creating a candidate. It returns
  `parentRevision`, `sourceHash` and `source` for browser rendering.
- `save` also requires `requestId` and a `sessionId` matching the
  `x-theoryfoundry-session-id` header. It streams NDJSON progress, render handoff
  and a terminal outcome. It proposes, validates and promotes against the original
  parent. Cancellation can race promotion. Retry with the original request identity
  to reconcile the outcome against revision history.

The preview cache retains up to eight successful renders with a 20 MiB mesh
budget. Cache hits retain renderer diagnostics for browser validation. Draft
identity also includes non-geometric changes such as layer names and order.

## Parameter endpoint

`GET /v1/projects/:projectId/parameters?revision=...` returns `revision`,
`sourceHash`, `editable` and `parameters`. Omit the query to read current state.
Empty projects return null revision/hash and an empty snapshot.

The separate `POST` endpoint accepts only value edits. Its 256 KiB request
includes `parentRevision`, `requestId`, `sessionId` and 1–100 distinct
`set_value` operations. Use the matching session header. It streams the result
of `edit_parameters`, validation and promotion. The main editor uses the shared
draft API to save parameter and object changes together.
