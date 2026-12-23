import { parseArgs } from "node:util";
import { resolve } from "node:path";
import type { LocalCommand } from "../../../domains/local-instance/index.js";
const allowed: Record<LocalCommand["command"], string[]> = {
  start: ["source", "port", "open", "json"],
  status: ["json"],
  stop: ["json"],
  logs: ["json"],
  setup: ["json"],
  backup: ["output", "json"],
  restore: ["input", "port", "json"],
  upgrade: ["release", "output", "source", "json"],
};

function isCommand(
  value: string | undefined,
): value is LocalCommand["command"] {
  return value !== undefined && Object.hasOwn(allowed, value);
}
function isDecimalPort(value: string): boolean {
  return /^\d+$/.test(value);
}
function requiredPath(value: string | undefined): string {
  if (!value)
    throw new Error(
      "USAGE: Backup/restore/upgrade require explicit artifact paths.",
    );
  return resolve(value);
}
export function parseLocalCommand(args: string[]): LocalCommand {
  const command = args[0];
  if (!isCommand(command))
    throw new Error(
      "USAGE: local start|status|stop|logs|setup|backup --output <file>|restore --input <file>|upgrade --release <file> --output <backup> [--port <port>] [--source <checkout>] [--open] [--json]",
    );
  const parsed = parseArgs({
    args: args.slice(1),
    options: {
      source: { type: "string" },
      port: { type: "string" },
      output: { type: "string" },
      input: { type: "string" },
      release: { type: "string" },
      open: { type: "boolean" },
      json: { type: "boolean" },
    },
    strict: true,
    allowPositionals: false,
    tokens: true,
  });
  const names = parsed.tokens
    .filter((t) => t.kind === "option")
    .map((t) => t.name);
  if (new Set(names).size !== names.length)
    throw new Error("USAGE: Duplicate options are not supported.");
  const { values } = parsed;
  if (names.some((name) => !allowed[command].includes(name)))
    throw new Error("USAGE: Option does not apply to this operation.");
  const port = values.port === undefined ? undefined : Number(values.port);
  if (
    values.port !== undefined &&
    (!isDecimalPort(values.port) || !port || port < 1024 || port > 65535)
  )
    throw new Error("USAGE: Port must be between 1024 and 65535.");
  const portOption = port === undefined ? {} : { port };
  const source = values.source ? { source: resolve(values.source) } : {};
  const parse: {
    [K in LocalCommand["command"]]: () => Extract<LocalCommand, { command: K }>;
  } = {
    start: () => ({
      command: "start",
      open: values.open ?? false,
      ...source,
      ...portOption,
    }),
    status: () => ({ command: "status", open: false }),
    logs: () => ({ command: "logs", open: false }),
    stop: () => ({ command: "stop", open: false }),
    setup: () => ({ command: "setup", open: false }),
    backup: () => ({
      command: "backup",
      open: false,
      output: requiredPath(values.output),
    }),
    restore: () => ({
      command: "restore",
      open: false,
      input: requiredPath(values.input),
      ...portOption,
    }),
    upgrade: () => ({
      command: "upgrade",
      open: false,
      output: requiredPath(values.output),
      release: requiredPath(values.release),
      ...source,
    }),
  };
  return parse[command]();
}
