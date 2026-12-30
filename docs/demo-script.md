# Canonical demo and verification

Follow [local setup](local-development.md), then enable `sidebar-chat-enabled`
and leave `sidebar-chat-real-ai` off in [Unleash](cad-operations.md#sidebar-chat-feature-flags).
Sign in and open a new project.

The UI uses the credential-free `THEORYFOUNDRY_CHAT_PROVIDER=mock`. Enter these requests in
one project:

1. “Create an 80 × 40 mm mounting bracket with a 6 mm base and two 5 mm mounting holes.”
2. “Widen the current bracket to 100 mm and move the holes to 70 mm spacing.”
3. “Add two symmetric 6 mm gussets with 20 mm forward and upward legs.”
4. “Export the current R3 as 3MF.”

Expected source facts are frozen in `fixtures/canonical-demo`: origin at base center
and Z=0; R1 bounds 80×40×46 with hole centers ±25,-10; R2 bounds 100×40×46 with
hole centers ±35,-10; R3 gussets centered at X=±35 spanning Y=-6..14 and Z=6..26;
3MF declares millimeters and binds R3's revision/source hash.

Run `pnpm --filter @theoryfoundry/runtime test` after `pnpm build:packages` for the
scripted journey with the test renderer. Use the [headless proof](headless-renderer-proof.md)
for real OpenSCAD execution.
