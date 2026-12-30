# Site controls and accessibility

Give the model the largest usable surface. Keep the project name, current and
inspected revisions, status and next action visible. Use [shared panels](reusable-panels.md)
and the icon conventions in [AGENTS.md](../AGENTS.md). Preserve native controls,
visible focus and readable labels. Check contrast against actual backgrounds in
each state. Use labels and state indicators alongside color.

## Interaction checks

- Open and dismiss a dialog with the keyboard. Return focus to its trigger.
  Preserve a project creation draft on cancellation. Keep the connection setup
  heading and close action accessible on narrow screens.
- Switch mobile sections and resize the workspace. Keep focus on a visible control.
  Restore composer focus after a request only if it is visible, enabled and no
  other control has claimed focus.
- Identify the affected project, revision or connected app in action labels.
  Announce revocation, move focus before removing the row and keep failed actions
  available for retry.
- Check [editor shortcuts](modeling-interactions.md#keyboard-controls), exact
  inputs, long labels, panel disclosure and recovery from errors without dragging.

Run `pnpm test:browser` for normal Chromium and forced colors with reduced motion.
Check reading order and announcements with a screen reader, and keyboard, touch,
zoom and reflow on real devices. Exercise authenticated creation, restore, exports
and OAuth separately from browser fixtures.
