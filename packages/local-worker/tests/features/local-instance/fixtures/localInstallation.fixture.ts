import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  LocalInstanceCapabilities,
  ProcessResult,
  LocalSecrets,
} from "../../../../src/domains/local-instance/index.js";
export const release = {
  version: "0.8.0",
  workerVersion: "0.3.0",
  postgresMajor: 18,
  appImage: "theoryfoundry/local-app:0.8.0",
  toolingImage: "theoryfoundry/local-tooling:0.8.0",
};
export async function fixture(): Promise<{
  root: string;
  calls: string[][];
  credentials: Map<string, LocalSecrets>;
  caps: LocalInstanceCapabilities;
}> {
  const root = await mkdtemp(join(tmpdir(), "tf-local-test-"));
  const assets = join(root, "assets");
  await mkdir(assets);
  await writeFile(join(assets, "local-release.json"), JSON.stringify(release));
  const credentials = new Map<string, LocalSecrets>();
  const calls: string[][] = [];
  return {
    root,
    calls,
    credentials,
    caps: {
      assets,
      home: join(root, "home"),
      signal: new AbortController().signal,
      prompt: async () => "a long backup password",
      open: async () => undefined,
      secrets: async (id, value): Promise<LocalSecrets | undefined> => {
        if (value) credentials.set(id, value);
        return credentials.get(id);
      },
      run: async (args): Promise<ProcessResult> => {
        calls.push(args);
        return {
          code: 0,
          stdout:
            args[0] === "run"
              ? Buffer.from("fixture snapshot")
              : Buffer.alloc(0),
        };
      },
    },
  };
}
export async function installFixture(
  f: Awaited<ReturnType<typeof fixture>>,
): Promise<void> {
  await mkdir(f.caps.home);
  const state = { format: 1, id: "0123456789abcdef", port: 53242, release };
  await writeFile(
    join(f.caps.home, "installation.json"),
    JSON.stringify(state),
  );
  f.credentials.set(state.id, {
    database: "a".repeat(64),
    auth: "b".repeat(64),
    setup: "c".repeat(64),
    ai: Buffer.alloc(32, 1).toString("base64"),
  });
}
