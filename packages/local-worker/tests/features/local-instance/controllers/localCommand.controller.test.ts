import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { parseLocalCommand } from "../../../../src/features/local-instance/controllers/localCommand.controller.js";
void test("lifecycle commands parse only their own options and require snapshot paths", () => {
  for (const command of ["stop", "status", "logs", "setup"]) {
    assert.deepEqual(parseLocalCommand([command, "--json"]), {
      command,
      open: false,
    });
    assert.throws(() => parseLocalCommand([command, "--port", "43100"]));
  }
  assert.deepEqual(parseLocalCommand(["start", "--open", "--port", "43100"]), {
    command: "start",
    port: 43100,
    open: true,
  });
  const output = resolve("archive");
  assert.deepEqual(parseLocalCommand(["backup", "--output", "archive"]), {
    command: "backup",
    output,
    open: false,
  });
  assert.deepEqual(parseLocalCommand(["restore", "--input", "archive"]), {
    command: "restore",
    input: output,
    open: false,
  });
  assert.deepEqual(
    parseLocalCommand([
      "upgrade",
      "--release",
      "release",
      "--output",
      "archive",
    ]),
    { command: "upgrade", release: resolve("release"), output, open: false },
  );
  for (const argv of [
    ["constructor"],
    ["backup"],
    ["restore"],
    ["upgrade", "--release", "a"],
    ["upgrade", "--output", "b"],
    ["restore", "--input", "a", "--open"],
    ["start", "--port", "1e4"],
  ])
    assert.throws(() => parseLocalCommand(argv));
});
