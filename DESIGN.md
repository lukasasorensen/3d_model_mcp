# TheoryFoundry CAD workspace design

The model, its current saved revision and the next available action should be easy
to find. Keep the last usable preview visible while work runs. Show which changes
are still in the draft and which revision a download will use.

## Navigation

The [home route](apps/site/src/app/page.tsx) redirects to **Your projects**.
Signed-out visitors go to **Sign in**. The project list separates active and
archived projects. **New project** requires a name and description. From the
list, open **Account settings** or **AI connections**. System administrators
also see **Invitations**. **Connected apps** appears when remote MCP is enabled.

[ModelWorkspace](apps/site/src/features/workspace/browser/components/modelWorkspace.component.tsx)
composes the project page at `/projects/:projectId`. The header shows runtime
readiness, `mm · Z up`, the project selector and **All projects**. Remote MCP
adds **Connect CAD tools**. A blank project shows **No model yet** until
a model is promoted.

## Layout

The [workspace grid](apps/site/src/app/styles/workspace.css) and
[section navigation](apps/site/src/app/styles/workspace-sections.css) respond to
viewport width. The panels respond to editor width, which changes with the chat column.

| Viewport          | Workspace                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| 1280 px and wider | With chat open, the model and conversation columns use a 1.8:1 ratio. Chat has a 360 px minimum.             |
| 1024–1279 px      | The two columns use a 1.5:1 ratio with the same chat minimum.                                                |
| Up to 1023 px     | Switch between **Model**, **Conversation** when enabled, and **Details**. The composer stays in normal flow. |

At 1024 px and above, minimizing chat leaves a 78 px strip. With chat disabled,
the model uses the full width. **Details** contains revision history and model
source. On desktop these disclosures follow the model summary and downloads.

The [editor](apps/site/src/app/styles/objectEditing.css) uses container queries.
**Layers** opens initially and **Parameters** starts collapsed. The toolbar can
toggle either panel. Closing a panel preserves edits.

| Editor width      | Panel placement                                                                       |
| ----------------- | ------------------------------------------------------------------------------------- |
| Below 780 px      | Open panels follow the viewport in Layers, Parameters order.                          |
| 780–1199 px       | A single panel overlays the viewport. Opening both places them below it.              |
| 1200 px and wider | Both panels can overlay the viewport, Layers on the left and Parameters on the right. |

The [shared PanelLayout](docs/reusable-panels.md) uses a separate 960 px container
breakpoint. Check both viewport and container boundaries when changing the layout.

## Editing and revision state

| State                 | What the user sees                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Current revision      | The saved model, dimensions in millimeters and preview status.                                                   |
| Historical inspection | The selected revision and its read-only source. The current revision stays identified separately.                |
| Working model         | A draft combining parameter values, object transforms and layer changes. Undo and Redo operate across the draft. |
| Stale draft           | A newer revision is current. The draft becomes read-only and offers **Discard draft and open latest**.           |

**Revision history** shows chronological labels such as `R1` alongside the opaque
revision IDs. Use IDs for requests and lookups. **Restore** creates a new current
revision from an earlier snapshot. Save or discard a draft before restoring.
**Model source** fetches the selected revision on demand and checks its source hash.

[WorkingEditingControls](apps/site/src/features/working-model/browser/components/workingEditingControls.component.tsx)
combines the editing tools. Drag the background to orbit. Select an object to
move, rotate or scale it with handles or exact fields. Show the individual
operands during a drag and rebuild the composition when input settles. See
[direct editing](docs/modeling-interactions.md) and [layer visibility](docs/object-layers.md).

The [working draft](docs/working-model.md) belongs to the signed-in account,
project and browser tab. The preview can change without adding history.
**Save new revision** validates the complete draft and promotes it against its
original parent. Keep unfinished or invalid edits available for correction.
If all geometry or the base of a difference is hidden, clear the preview and
explain how to recover.

## Viewer and downloads

[ModelViewer](apps/site/src/features/model-preview/browser/components/modelViewer.component.tsx)
uses React Three Fiber and Three.js with a Z-up camera, grid and axes. The
canvas renders on demand with device pixel ratio capped at 1.5. Fit on the first
load for a project. Preserve the camera across revisions in that project.

Use draft preview bytes or a cached mesh when available. Otherwise fetch the
revision source, verify the revision ID and SHA-256, and render in the browser
worker. Check the STL byte and triangle limits before display. Abort superseded loads
and dispose of geometry after the replacement commits. Keep the previous mesh
visible on load failure. When WebGL is unavailable, keep model facts and download
controls accessible.

**Fit model**, **Reset view** and zoom buttons control the camera. With the
viewer focused, use arrow keys to orbit, `+` or `=` to zoom in, `-` to zoom
out, `0` to reset and Escape to release focus. Preserve text input shortcuts when adding
[editing shortcuts](docs/modeling-interactions.md#keyboard-controls).

The [download controls](apps/site/src/features/workspace/browser/components/workspaceModelSummary.component.tsx)
use the current saved revision and its visible layers even during historical
inspection or editing. The browser generates STL, GLB or 3MF locally.
**Download started** shows the filename. **Download verification** reveals
the SHA-256. [MCP and chat exports](docs/cad-operations.md#export-storage) use
temporary storage and expiring links for STL and 3MF.

## Conversation and feedback

The [sidebar flags](docs/cad-operations.md#sidebar-chat-feature-flags) control
whether the conversation appears and whether it uses a saved AI connection or
the mock provider. The [chat pane](apps/site/src/features/chat/browser/components/chatPane.component.tsx)
groups tool activity by turn. Show progress in plain language and keep details
available on demand. Ctrl/⌘ + Enter sends a request. Keep cancellation available
during a turn. An unsaved draft blocks new requests.

Use the [typed chat contract](packages/contracts/src/domains/chat/chat.schema.ts)
and [project updates](docs/project-live-updates.md) for state changes. A promotion
event triggers a refresh. Confirm the current revision from the project snapshot
before announcing it. After cancellation or a lost reply, reconcile with the
server before retrying. Describe what the geometry checks established and avoid
claims about fit, strength or printability.

## Visual system and controls

- [styles.css](apps/site/src/app/styles.css) loads global styles in order.
  [foundation.css](apps/site/src/app/styles/foundation.css) owns the dark palette,
  spacing, typography and resets. Use system sans-serif for the interface and
  monospace for code and technical labels.
- Use semantic tokens for surfaces, text, accents and feedback. The
  [viewport theme](apps/site/src/shared/editor-theme/utils/readCadViewportColors.util.ts)
  reads the same CSS variables for model, selection and grid colors. Pair color
  with a label or state indicator.
- Use [shared controls](apps/site/src/shared/controls/index.ts),
  [Lucide icons and `IconButton`](apps/site/src/shared/icons/index.ts) and
  [panels](apps/site/src/shared/panels/index.ts). Keep familiar icon actions
  named and primary actions visible. Preserve native keyboard behavior,
  visible focus and 44 px icon button targets.
- Restore focus when a dialog closes or a section disappears. Use a polite
  status for progress and an alert for actionable errors. Respect reduced
  motion and forced colors.

## Verify a change

Run `pnpm test:browser` for normal Chromium and forced colors with reduced
motion. See [Playwright configuration](playwright.config.mjs). For a focused
run, use `pnpm test:browser workingModel.integration editingPanels.integration`.
Exercise a blank project, a mixed draft, a failed preview, a competing revision,
historical inspection, restore and download. Check chat enabled and hidden,
keyboard navigation, touch and narrow layouts. Follow the [accessibility checklist](docs/site-controls.md)
and [development workflow](docs/development-workflow.md) for manual checks and
full verification.
