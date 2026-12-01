import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const packer = fileURLToPath(new URL("./package-chatgpt.mjs", import.meta.url));

test("package ZIP is byte-identical across timezone and umask changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "remcod-zip-test-"));
  try {
    const hash = async (name, tz, mask) => {
      const archive = join(directory, name);
      const result = spawnSync("/bin/sh", [
        "-c", 'umask "$1"; exec "$2" "$3" "$4"', "package-test",
        mask, process.execPath, packer, archive,
      ], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
      assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
      return createHash("sha256").update(await readFile(archive)).digest("hex");
    };
    assert.equal(
      await hash("first.zip", "UTC", "022"),
      await hash("second.zip", "America/Los_Angeles", "077"),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
