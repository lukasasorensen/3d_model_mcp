# Security model

Treat OpenSCAD as untrusted input. Tool IDs are opaque and schemas reject paths.
The server bounds source to 256 KiB and allows only `BOSL2/...` library references.
[Managed parameters](project-parameters.md#body-ownership-and-conflicts) and
[model files](model-files.md#proposal-and-composition) impose tighter rules.
The agent cannot choose the WASM module, backend, library bundle, command flags
or virtual paths. The scanner checks references across comments and strings.

Each job uses a fresh Web Worker and in-memory Emscripten filesystem. The worker is
terminated on completion, cancellation, or the 60-second deadline. Preview limits
are 10 MiB and 250,000 triangles; 3MF is limited to 25 MiB. One-time completion
tokens bind browser results to the session, candidate, source hash, renderer pins,
owner, project, and deadline, and cannot be replayed. PostgreSQL stores only the
token hash and bounded completion metadata. Hosted and local bridge completion
handlers enforce 128 KiB while reading the stream, including absent or understated
Content-Length, and cancel oversized streams before JSON/schema parsing.

The server checks mesh topology, object references and source linkage. For 3MF,
repeated identity-transform items contribute to triangle totals without duplicating
vertex tables. Bounded XML scans reject malformed object and build sections.
Both MCP servers cap tool inputs at 65,536 elements before schema validation.

Session cookies or OAuth identify the owner. The repository scopes reads and writes
to that identity and reports inaccessible projects as missing. Promotion checks
the parent under a row lock. Cancellation can race a committed save, so the client
reconciles against history.

Observability uses a versioned bounded schema. Prompts, source, credentials, tokens,
host paths, raw environments, and container commands are not fields and seeded
canaries are redacted. Metadata has bounded key/value cardinality; metric labels are
only service, operation, outcome, and diagnostic code—never IDs. Each request is
capped at 1,000 records and 1 MiB with one truncation marker.

Browser and worker validation is client-attested. The server checks compatibility
and integrity. Use [invitation-only enrollment](system-invitations.md) and follow
[erasure and recovery](data-erasure.md) when restoring backups.
