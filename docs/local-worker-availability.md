# Local worker availability

Set `THEORYFOUNDRY_REMOTE_MCP_ENABLED=1` for hosted MCP. The project and
Connected Apps dialogs offer Codex and Claude Code with browser rendering.
Set `THEORYFOUNDRY_LOCAL_WORKER_ENABLED=1` as well to offer **On your Mac**.
Only the exact string `1` enables either flag. Both default to `0` in Coolify.
These settings are independent of Unleash. See [MCP clients](mcp-clients.md)
for setup and [worker authentication](local-worker-authentication.md) for provisioning.

## API gates

All worker operations use the same server policy, independently of UI visibility:

| Route prefix             | Operations                                        |
| ------------------------ | ------------------------------------------------- |
| `/v1/worker/validation/` | `begin`, `status`, `complete`, `cancel`           |
| `/v1/worker/exports/`    | `begin`, `status`, multipart `complete`, `cancel` |
| `/v1/worker/preview/`    | `source`                                          |

When either flag is disabled, these nine POST routes return 404 `NOT_FOUND` with
`Cache-Control: no-store` before origin checks, authentication, body reads or
service/database creation. When enabled, existing OAuth bearer authentication,
resource/scope/current-grant checks, origin restrictions, input limits, ownership,
leases, error responses and idempotency remain authoritative.

The worker OAuth client and [AI companion](ai-connections.md#local-companion)
use remote MCP authorization independently of the rendering flag. Existing grants
cannot bypass disabled endpoints.

## Rollout and rollback

1. Before enabling, complete the [distribution review and client checks](worker-release.md).
   Apply migrations and provision the worker OAuth client. Check the effective flags
   and commit in the running container after redeployment.
2. Check both connection dialogs. With both flags enabled, verify validation, PNG,
   STL and 3MF with the project tab closed. With only remote MCP enabled, verify
   browser setup for both clients and render with the project tab visible.
3. To disable the worker, wait for active jobs to finish, set the worker flag to
   `0` and redeploy. Keep remote MCP enabled for browser access. Disabling also
   blocks status, completion and cancellation. Outstanding leases can expire.
4. Confirm all nine routes return 404 even with an existing grant. Check browser
   rendering and grant revocation. Preserve the database, OAuth registrations and
   volumes during rollback.
