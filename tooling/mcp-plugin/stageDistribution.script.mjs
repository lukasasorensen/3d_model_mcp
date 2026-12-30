import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import application from "../../package.json" with { type: "json" };
import metadata from "../../plugins/theoryfoundry/plugin.metadata.json" with { type: "json" };

const {
  values: { candidate, repository, confirm, digest, base },
} = parseArgs({
  options: {
    candidate: { type: "string" },
    repository: { type: "string" },
    confirm: { type: "string" },
    digest: { type: "string" },
    base: { type: "string" },
  },
});

const { name, version } = metadata;
const tag = "v" + version;
const clients = ["codex", "claude"];
const catalogs = [
  ".agents/plugins/marketplace.json",
  ".claude-plugin/marketplace.json",
];
const skills = [
  "connect-theoryfoundry",
  "create-model",
  "create-model-from-drawing",
  "fix-model",
  "plan-model",
];
const published = [
  ...catalogs,
  ...clients.flatMap((client) => [
    `${client}/.${client}-plugin/plugin.json`,
    `${client}/.mcp.json`,
    `${client}/README.md`,
    `${client}/assets/logo.svg`,
    ...skills.map((skill) => `${client}/skills/${skill}/SKILL.md`),
  ]),
];
const archives = clients.map((client) => `${name}-${client}-${version}.zip`);

function versionParts(value) {
  if (!/^\d+\.\d+\.\d+$/.test(value))
    throw new Error("Invalid release version");
  return value.split(".").map(Number);
}

function isNewer(next, prior) {
  const previous = versionParts(prior);
  const parts = versionParts(next);
  const index = parts.findIndex((value, i) => value !== previous[i]);
  return index !== -1 && parts[index] > previous[index];
}

function publicPlugin(path) {
  const { plugins } = JSON.parse(git("show", "HEAD:" + path));
  if (plugins?.length !== 1 || plugins[0].name !== name)
    throw new Error("Refusing to replace an unexpected catalog: " + path);
  return plugins[0];
}

function git(...args) {
  return execFileSync(
    "git",
    [
      "--git-dir",
      resolve(repository, ".git"),
      "--work-tree",
      resolve(candidate),
      ...args,
    ],
    { cwd: candidate, encoding: "utf8" },
  ).trimEnd();
}

function candidateDigest() {
  const expected = new Set([
    ...published,
    ...archives,
    "release-readiness.json",
  ]);
  for (const entry of readdirSync(candidate, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isDirectory()) continue;
    const path = relative(candidate, join(entry.parentPath, entry.name));
    if (!entry.isFile() || !expected.delete(path))
      throw new Error("Unexpected candidate file: " + path);
  }
  if (expected.size)
    throw new Error("Missing candidate file: " + [...expected].join(", "));
  const hash = createHash("sha256");
  for (const path of [...published, ...archives, "release-readiness.json"]) {
    const bytes = readFileSync(join(candidate, path));
    hash.update(path).update(createHash("sha256").update(bytes).digest());
  }
  return hash.digest("hex");
}

function checkArchive(client, index, unzipSync) {
  const archive = join(candidate, archives[index]);
  const prefix = client + "/";
  const entries = published
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length));
  const names = [];
  const files = unzipSync(readFileSync(archive), {
    filter({ name }) {
      names.push(name);
      return entries.includes(name);
    },
  });
  if (JSON.stringify(names.sort()) !== JSON.stringify(entries.sort()))
    throw new Error("Unexpected archive contents: " + archive);
  for (const entry of entries) {
    if (!readFileSync(join(candidate, client, entry)).equals(files[entry]))
      throw new Error("Archive mismatch: " + entry);
  }
}

if (!candidate || !repository || existsSync(join(repository, ".git", "index")))
  throw new Error(
    "Supply a candidate directory and a fresh --no-checkout clone",
  );
if (application.version !== version)
  throw new Error("Unexpected application version");
versionParts(version);
if (confirm !== undefined && confirm !== version)
  throw new Error("Confirm the exact application version without a v prefix");
const publicBase = git("rev-parse", "HEAD");
if (digest !== undefined && !base)
  throw new Error("Missing public base from preparation");
if (base !== undefined && base !== publicBase)
  throw new Error("Public main changed since preparation. Review a new run.");
const fingerprint = candidateDigest();
// The publisher has no installed dependencies. Verify the exact bytes inspected
// in preparation before allowing them into its fresh clone.
if (digest === undefined) {
  const { unzipSync } = await import("fflate");
  clients.forEach((client, index) => checkArchive(client, index, unzipSync));
} else if (fingerprint !== digest) {
  throw new Error("Candidate changed after verification");
}
if (git("tag", "--list", tag)) throw new Error("Tag already exists: " + tag);
const [, claudePlugin] = catalogs.map(publicPlugin);
const previous = claudePlugin.version;
if (!isNewer(version, previous))
  throw new Error("Version must be newer than " + previous);

// Preserve unrelated public files in the index without checking them out.
git("read-tree", "HEAD");
for (const path of git("ls-files", "-z", "--", ...clients).split("\0")) {
  if (path && !published.includes(path))
    throw new Error("Unexpected existing plugin file: " + path);
}
git("add", "--force", "--", ...published);
for (const path of published) {
  const staged = execFileSync("git", ["-C", repository, "show", ":" + path]);
  if (!staged.equals(readFileSync(join(candidate, path))))
    throw new Error("Git changed " + path);
}
console.log(git("diff", "--cached", "--stat"));
const identity = [
  "-c",
  "user.name=github-actions[bot]",
  "-c",
  "user.email=41898282+github-actions[bot]@users.noreply.github.com",
];
git(...identity, "commit", "-m", "Release TheoryFoundry CAD " + tag);
git(...identity, "tag", "-a", tag, "-m", "TheoryFoundry CAD " + tag);
console.log(
  `Prepared ${tag} from ${previous}. Candidate SHA-256: ${fingerprint}`,
);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `tag=${tag}\nbase=${publicBase}\ndigest=${fingerprint}\narchives=${archives.join(" ")}\n`,
  );
}
