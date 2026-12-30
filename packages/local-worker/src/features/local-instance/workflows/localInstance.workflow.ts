import {
  redactLocalLogs,
  isLocalFailure,
} from "../utils/localDiagnostics.util.js";
import { readFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import type {
  LocalCommand,
  LocalInstallation,
  LocalSecrets,
  LocalInstanceCapabilities,
} from "../../../domains/local-instance/index.js";
import {
  privateDirectory,
  readInstallation,
  saveInstallation,
  createInstallation,
  requireLocalSecrets,
} from "../services/localInstallation.service.js";
import {
  runCompose,
  stopLocalContainers,
  requireFreePort,
  localReadiness,
  initializeLocalJournal,
} from "../services/localCompose.service.js";
import { prepareLocalImages } from "../services/localImages.service.js";
import { ownsLocalPort } from "../services/localOwnership.service.js";
import {
  writeLocalBackup,
  readLocalBackup,
  snapshotArguments,
} from "../services/localBackup.service.js";
import {
  localOrigin,
  localProject,
  localReleaseSchema,
  requireCompatible,
} from "../utils/localConfiguration.util.js";

type Commands = { [C in LocalCommand as C["command"]]: C };
type Result = Record<string, unknown>;
interface Context {
  capabilities: LocalInstanceCapabilities;
  workerVersion: string;
  installation: LocalInstallation | undefined;
}
type Handlers = {
  [K in keyof Commands]: (
    context: Context,
    command: Commands[K],
  ) => Promise<Result>;
};

function requireInstallation(context: Context): LocalInstallation {
  if (!context.installation)
    throw new Error("LOCAL_MISSING: Run local start first.");
  return context.installation;
}

function assertReadyForMigration(state: LocalInstallation): void {
  if (state.upgradePending)
    throw new Error(
      "UPGRADE_PENDING: A migration/restore failed. Keep this instance stopped and restore its backup to a new local home; do not start an older image against it.",
    );
}

async function backupPassword(
  capabilities: LocalInstanceCapabilities,
): Promise<string> {
  const password = await capabilities.prompt(
    "Encrypt backup with a passphrase (12+ characters): ",
  );
  if (
    password.length < 12 ||
    password !== (await capabilities.prompt("Repeat backup passphrase: "))
  )
    throw new Error(
      "BACKUP_PASSWORD: Passphrases must match and contain at least 12 characters.",
    );
  return password;
}

async function coldSnapshot(
  capabilities: LocalInstanceCapabilities,
  state: LocalInstallation,
  secrets: LocalSecrets,
  output: string,
  password: string,
): Promise<void> {
  // Cold physical snapshots keep database, exports and erasure journal consistent.
  await runCompose(capabilities, state, secrets, ["stop"]);
  await stopLocalContainers(capabilities, state);
  await writeLocalBackup(capabilities, state, secrets, output, password);
}

async function launch(
  capabilities: LocalInstanceCapabilities,
  state: LocalInstallation,
  secrets: LocalSecrets,
  command: Commands["start"] | Commands["upgrade"],
): Promise<Result> {
  state.localImages = await prepareLocalImages(
    capabilities,
    state,
    command.source,
  );
  await saveInstallation(capabilities.home, state);
  if (!state.journalInitialized) {
    await initializeLocalJournal(capabilities, state);
    state.journalInitialized = true;
    await saveInstallation(capabilities.home, state);
  }
  const ready = await localReadiness(state, capabilities.signal);
  if (!ready) {
    let owned = false;
    try {
      await requireFreePort(state.port);
    } catch (error) {
      if (!(await ownsLocalPort(capabilities, state))) throw error;
      owned = true;
    }
    try {
      // Quiesce this installation before running migrations during a repair.
      await runCompose(capabilities, state, secrets, ["stop", "proxy", "app"]);
      await stopLocalContainers(capabilities, state, "migrate");
      if (owned) await requireFreePort(state.port);
      // A fresh one-shot migration container is required on every start/upgrade.
      await runCompose(capabilities, state, secrets, [
        "up",
        "-d",
        "--wait",
        "--wait-timeout",
        "90",
        "postgres",
      ]);
      await runCompose(capabilities, state, secrets, [
        "run",
        "--rm",
        "--no-deps",
        "migrate",
      ]);
      await runCompose(capabilities, state, secrets, [
        "up",
        "-d",
        "--no-deps",
        "--wait",
        "--wait-timeout",
        "120",
        "app",
      ]);
      await runCompose(capabilities, state, secrets, [
        "up",
        "-d",
        "--no-deps",
        "--wait",
        "--wait-timeout",
        "45",
        "proxy",
      ]);
      if (!(await localReadiness(state, capabilities.signal)))
        throw new Error("READINESS_FAILED: Application did not become ready.");
    } catch (error) {
      try {
        const cleanup = {
          ...capabilities,
          signal: AbortSignal.timeout(30000),
        };
        await runCompose(cleanup, state, secrets, ["stop", "--timeout", "10"]);
        await stopLocalContainers(cleanup, state);
      } catch {
        throw new Error(
          `${capabilities.signal.aborted ? "LOCAL_CANCELLED: Startup was cancelled." : isLocalFailure(error) ? error.message : "LOCAL_FAILED: Startup failed."} CLEANUP_PENDING: Containers may remain running. Run local stop.`,
          { cause: error },
        );
      }
      if (capabilities.signal.aborted)
        throw new Error(
          "LOCAL_CANCELLED: Startup was cancelled; local services were stopped.",
          { cause: error },
        );
      throw error;
    }
  }
  delete state.upgradePending;
  await saveInstallation(capabilities.home, state);
  if (command.open) await capabilities.open(`${localOrigin(state)}/projects`);
  return {
    ready: true,
    origin: localOrigin(state),
    project: localProject(state),
    release: state.release,
    next: "Run local setup for your first account, then connect --server <origin> --allow-loopback-http.",
  };
}

const handlers: Handlers = {
  async status({ installation: state, capabilities }) {
    return state
      ? {
          installed: true,
          ready: await localReadiness(state, capabilities.signal),
          origin: localOrigin(state),
          release: state.release,
          upgradePending: state.upgradePending ?? false,
        }
      : { installed: false, ready: false };
  },
  async restore({ installation, capabilities, workerVersion }, command) {
    if (installation)
      throw new Error(
        "RESTORE_TARGET: Restore requires an empty local home. Use THEORYFOUNDRY_LOCAL_HOME for a separate installation; existing volumes are never overwritten.",
      );
    const password = await capabilities.prompt("Backup passphrase: ");
    const backup = await readLocalBackup(command.input, password);
    const state: LocalInstallation = {
      ...backup.state,
      id: randomBytes(8).toString("hex"),
      port: command.port ?? backup.state.port,
      upgradePending: true,
    };
    requireCompatible(state.release, workerVersion);
    await requireFreePort(state.port);
    state.localImages = await prepareLocalImages(capabilities, state);
    await capabilities.secrets(state.id, backup.secrets);
    await saveInstallation(capabilities.home, state);
    const restored = await capabilities.run(snapshotArguments(state, true), {
      input: backup.archive,
      signal: capabilities.signal,
    });
    if (restored.code !== 0)
      throw new Error(
        "RESTORE_FAILED: New installation remains stopped. Source installation is unchanged.",
      );
    delete state.upgradePending;
    await saveInstallation(capabilities.home, state);
    return {
      restored: true,
      origin: localOrigin(state),
      next: "Run local start, then connect to authorize this origin.",
    };
  },
  async stop(context) {
    const { capabilities } = context;
    const state = requireInstallation(context);
    // Stopping existing containers must remain possible with a locked credential store.
    const placeholders = {
      database: "0".repeat(64),
      auth: "0".repeat(64),
      setup: "0".repeat(64),
      ai: Buffer.alloc(32).toString("base64"),
    };
    await runCompose(capabilities, state, placeholders, ["stop"]);
    await stopLocalContainers(capabilities, state);
    return { stopped: true, dataPreserved: true };
  },
  async logs(context) {
    const { capabilities } = context;
    const state = requireInstallation(context);
    const secrets = await requireLocalSecrets(capabilities, state);
    const logs = (
      await runCompose(capabilities, state, secrets, [
        "logs",
        "--no-color",
        "--tail",
        "100",
        "app",
        "migrate",
      ])
    ).toString("utf8");
    return { logs: redactLocalLogs(logs, secrets) };
  },
  async setup(context) {
    const { capabilities } = context;
    const state = requireInstallation(context);
    const secrets = await requireLocalSecrets(capabilities, state);
    if (!(await localReadiness(state, capabilities.signal)))
      throw new Error("LOCAL_NOT_READY: Run local start before setup.");
    await capabilities.open(
      `${localOrigin(state)}/local-setup#token=${secrets.setup}`,
    );
    return {
      opened: true,
      origin: localOrigin(state),
      next: "Create your account in the browser; then run connect.",
    };
  },
  async backup(context, command) {
    const { capabilities, workerVersion } = context;
    const state = requireInstallation(context);
    const secrets = await requireLocalSecrets(capabilities, state);
    requireCompatible(state.release, workerVersion);
    assertReadyForMigration(state);
    await coldSnapshot(
      capabilities,
      state,
      secrets,
      command.output,
      await backupPassword(capabilities),
    );
    return {
      backup: command.output,
      stopped: true,
      next: "Run local start to resume.",
    };
  },
  async upgrade(context, command) {
    const { capabilities, workerVersion } = context;
    const state = requireInstallation(context);
    const secrets = await requireLocalSecrets(capabilities, state);
    assertReadyForMigration(state);
    const password = await backupPassword(capabilities);
    const release = localReleaseSchema.parse(
      JSON.parse(await readFile(command.release, "utf8")),
    );
    requireCompatible(release, workerVersion);
    const current = state.release.version.split(".").map(Number);
    const next = release.version.split(".").map(Number);
    const difference = next.findIndex((part, index) => part !== current[index]);
    if (difference < 0 || next[difference]! < current[difference]!)
      throw new Error(
        "UPGRADE_VERSION: Select a newer immutable release; restore a backup to downgrade.",
      );
    const localImages = await prepareLocalImages(
      capabilities,
      { ...state, release, localImages: undefined },
      command.source,
    );

    await coldSnapshot(capabilities, state, secrets, command.output, password);
    const pending = { ...state, release, localImages, upgradePending: true };
    await saveInstallation(capabilities.home, pending);
    return launch(capabilities, pending, secrets, command);
  },
  async start({ capabilities, workerVersion, installation }, command) {
    let state = installation;
    if (!state) {
      await requireFreePort(command.port ?? 43100);
      state = await createInstallation(capabilities, command.port);
    }
    if (command.port !== undefined && command.port !== state.port)
      throw new Error(
        "PORT_FIXED: Existing installations retain their origin. Restore to a new local home to change ports.",
      );
    const secrets = await requireLocalSecrets(capabilities, state);
    requireCompatible(state.release, workerVersion);
    assertReadyForMigration(state);
    return launch(capabilities, state, secrets, command);
  },
};

function dispatch<K extends keyof Commands>(
  context: Context,
  command: Commands[K] & { command: K },
): Promise<Result> {
  return handlers[command.command](context, command);
}

export async function runLocalInstance(
  command: LocalCommand,
  capabilities: LocalInstanceCapabilities,
  workerVersion: string,
): Promise<Record<string, unknown>> {
  await privateDirectory(capabilities.home);
  const lock = join(capabilities.home, "operation.lock");
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch {
    throw new Error(
      "LOCAL_BUSY: Another lifecycle operation is running. After a crash, stop all local CLI operations before removing the operation.lock directory.",
    );
  }
  try {
    const installation = await readInstallation(capabilities.home);
    return await dispatch(
      { installation, capabilities, workerVersion },
      command,
    );
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
