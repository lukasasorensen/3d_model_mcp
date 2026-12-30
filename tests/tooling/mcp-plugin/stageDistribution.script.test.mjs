import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { buildPluginPackages } from "../../../tooling/mcp-plugin/pluginPackage.service.mjs";
import metadata from "../../../plugins/theoryfoundry/plugin.metadata.json" with { type: "json" };

const root = fileURLToPath(new URL("../../../", import.meta.url));
const script = join(root, "tooling/mcp-plugin/stageDistribution.script.mjs");
const { name, version } = metadata;
const tag = "v" + version;
const catalog = ".claude-plugin/marketplace.json";
const codex = name + "-codex-" + version + ".zip";

function git(cwd, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function commitFixture(source, message) {
  git(
    source,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    message,
  );
}

async function fixture(t, previous = "0.0.1", otherPlugins = []) {
  const dir = mkdtempSync(join(tmpdir(), "plugin-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = join(dir, "source");
  const candidate = join(dir, "candidate");
  const remote = join(dir, "remote.git");
  await buildPluginPackages(root, candidate, true);
  mkdirSync(join(source, ".claude-plugin"), { recursive: true });
  mkdirSync(join(source, ".agents/plugins"), { recursive: true });
  writeFileSync(
    join(source, ".agents/plugins/marketplace.json"),
    JSON.stringify({ plugins: [{ name }, ...otherPlugins] }),
  );
  writeFileSync(
    join(source, catalog),
    JSON.stringify({ plugins: [{ name, version: previous }] }),
  );
  writeFileSync(join(source, "NOTICE"), "Keep this");
  git(source, "init", "-b", "main");
  git(source, "add", ".");
  commitFixture(source, "Initial catalog");
  git(dir, "clone", "--bare", source, remote);
  function stage(...args) {
    const repo = mkdtempSync(join(dir, "clone-"));
    git(dir, "clone", "--no-checkout", remote, repo);
    const output = join(dir, "output");
    writeFileSync(output, "");
    const result = spawnSync(
      process.execPath,
      [script, "--candidate", candidate, "--repository", repo, ...args],
      {
        cwd: dir,
        env: {
          ...process.env,
          GITHUB_OUTPUT: output,
          GIT_CONFIG_GLOBAL: "/dev/null",
        },
        encoding: "utf8",
      },
    );
    const outputs = Object.fromEntries(
      readFileSync(output, "utf8")
        .trim()
        .split("\n")
        .map((line) => line.split("=")),
    );
    return { repo, outputs, ...result };
  }
  return { source, remote, candidate, stage };
}

test("rehearse without writes, then publish only the verified tree and matching annotated tag to a disposable remote", async (t) => {
  const { remote, stage, candidate } = await fixture(t);
  const original = git(remote, "rev-parse", "main");
  const dry = stage();
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.outputs.base, original);
  assert.equal(dry.outputs.tag, tag);
  assert.deepEqual(dry.outputs.archives.split(" "), [
    codex,
    name + "-claude-" + version + ".zip",
  ]);
  assert.equal(git(remote, "rev-parse", "main"), original);
  assert.equal(git(remote, "tag"), "");
  const confirmed = stage(
    "--confirm=" + version,
    "--digest=" + dry.outputs.digest,
    "--base=" + dry.outputs.base,
  );
  assert.equal(confirmed.status, 0, confirmed.stderr);
  git(
    confirmed.repo,
    "push",
    "--atomic",
    "origin",
    "HEAD:refs/heads/main",
    "refs/tags/" + tag,
  );
  assert.equal(git(remote, "cat-file", "-t", tag), "tag");
  assert.equal(
    git(remote, "rev-parse", tag + "^{}"),
    git(remote, "rev-parse", "main"),
  );
  assert.equal(git(remote, "show", "main:NOTICE"), "Keep this");
  const paths = git(remote, "ls-tree", "-r", "--name-only", "main").split("\n");
  assert.equal(paths.length, 21);
  for (const path of paths.filter((path) => path !== "NOTICE")) {
    assert.ok(
      path === catalog ||
        path === ".agents/plugins/marketplace.json" ||
        path.startsWith("codex/") ||
        path.startsWith("claude/"),
    );
    assert.deepEqual(
      execFileSync("git", ["show", "main:" + path], { cwd: remote }),
      readFileSync(join(candidate, path)),
    );
  }
  assert.ok(stage().stderr.includes("Tag already exists"));
});

test("reject a public main change during approval even with the verified candidate", async (t) => {
  const { source, remote, stage } = await fixture(t);
  const { outputs } = stage();
  const digest = "--digest=" + outputs.digest;
  assert.ok(stage(digest).stderr.includes("Missing public base"));

  mkdirSync(join(source, "codex"));
  writeFileSync(join(source, "codex/README.md"), "Intervening correction");
  git(source, "add", "codex/README.md");
  commitFixture(source, "Correct public README");
  git(source, "push", remote, "main");
  const stale = stage(digest, "--base=" + outputs.base);
  assert.ok(stale.stderr.includes("Public main changed"));
  assert.equal(
    git(stale.repo, "rev-parse", "HEAD"),
    git(remote, "rev-parse", "main"),
  );
  assert.equal(git(stale.repo, "tag"), "");
});

test("decline empty or incorrect confirmation and changed artifacts", async (t) => {
  const { stage, candidate } = await fixture(t);
  for (const value of ["", tag, "wrong"]) {
    assert.ok(stage("--confirm=" + value).stderr.includes("Confirm the exact"));
  }
  const { outputs } = stage();
  assert.ok(outputs.digest);
  writeFileSync(join(candidate, catalog), "{}");
  assert.ok(
    stage(
      "--digest=" + outputs.digest,
      "--base=" + outputs.base,
    ).stderr.includes("Candidate changed"),
  );
});

test("decline a downgrade even if the tag is absent", async (t) => {
  const { stage } = await fixture(t, "9999.0.0");
  assert.ok(stage().stderr.includes("Version must be newer"));
});

test("preserve additional plugins if the public catalog expands", async (t) => {
  const { stage } = await fixture(t, "0.0.1", [{ name: "another-plugin" }]);
  assert.ok(
    stage().stderr.includes("Refusing to replace an unexpected catalog"),
  );
});

test("reject unexpected hidden files, symlinks and incomplete candidates", async (t) => {
  const { stage, candidate } = await fixture(t);
  const extra = join(candidate, "codex/.env");
  writeFileSync(extra, "unrelated");
  assert.ok(stage().stderr.includes("Unexpected candidate file"));
  rmSync(extra);
  const readme = join(candidate, "codex/README.md");
  rmSync(readme);
  assert.ok(stage().stderr.includes("Missing candidate file"));
  symlinkSync("../claude/README.md", readme);
  assert.ok(stage().stderr.includes("Unexpected candidate file"));
});

test("reject different ZIP payloads and additional archive entries", async (t) => {
  const { stage, candidate } = await fixture(t);
  const file = join(candidate, codex);
  const files = unzipSync(readFileSync(file));
  files["README.md"] = new TextEncoder().encode("modified");
  writeFileSync(file, zipSync(files));
  assert.ok(stage().stderr.includes("Archive mismatch"));
  files["unexpected.txt"] = new Uint8Array();
  writeFileSync(file, zipSync(files));
  assert.ok(stage().stderr.includes("Unexpected archive contents"));
});
