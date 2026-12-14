import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const packer = fileURLToPath(new URL("./package-chatgpt.mjs", import.meta.url));

test("package ZIP is byte-identical across timezone, umask and Info-ZIP defaults", async () => {
  const directory = await mkdtemp(join(tmpdir(), "remcod-zip-test-"));
  try {
    const hash = async (name, tz, mask, overrides = {}) => {
      const archive = join(directory, name);
      const result = spawnSync("/bin/sh", [
        "-c", 'umask "$1"; exec "$2" "$3" "$4"', "package-test",
        mask, process.execPath, packer, archive,
      ], { env: { ...process.env, TZ: tz, ZIPOPT: "", ...overrides }, encoding: "utf8" });
      assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
      return createHash("sha256").update(await readFile(archive)).digest("hex");
    };
    const reference = await hash("first.zip", "UTC", "022");
    assert.equal(await hash("second.zip", "America/Los_Angeles", "077"), reference);
    assert.equal(await hash("stored.zip", "UTC", "022", { ZIPOPT: "-0" }), reference);
    assert.equal(await hash("converted.zip", "UTC", "022", {
      ZIPOPT: "-l", ZIPINFOOPT: "-t", UNZIPOPT: "-a",
    }), reference);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a ZIP with correct names but changed bytes is rejected before delivery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "remcod-zip-bytes-"));
  try {
    // Simulate a packer that changes LF to CRLF despite the requested flags.
    const wrapper = join(directory, "zip");
    await writeFile(wrapper, '#!/bin/sh\nPATH=${PATH#*:}\nexec zip -l "$@"\n', { mode: 0o755 });
    const output = join(directory, "altered.zip");
    const result = spawnSync(process.execPath, [packer, output], {
      env: { ...process.env, PATH: directory + ":" + process.env.PATH }, encoding: "utf8",
    });
    assert.equal(result.status, 1, result.error?.message || result.stdout);
    assert.match(result.stderr, /archive content differs/);
    await assert.rejects(access(output), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
