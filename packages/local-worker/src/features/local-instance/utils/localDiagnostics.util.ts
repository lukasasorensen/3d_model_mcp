import type { LocalSecrets } from "../../../domains/local-instance/index.js";
export function isLocalFailure(error: unknown): error is Error {
  return error instanceof Error && /^[A-Z_]+:/.test(error.message);
}
export function redactLocalLogs(logs: string, secrets: LocalSecrets): string {
  return Object.values(secrets)
    .reduce((text, secret) => text.replaceAll(secret, "[redacted]"), logs)
    .replace(/([?&](?:token|code|sig)=)[^\s&]+/gi, "$1[redacted]");
}
