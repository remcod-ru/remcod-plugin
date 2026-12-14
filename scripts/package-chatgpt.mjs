import assert from "node:assert/strict";
import { constants } from "node:fs";
import { access, chmod, copyFile, lstat, mkdir, mkdtemp, readFile, rm, utimes } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const pluginRoot = join(root, "plugins/remcod");
const outputArg = process.argv[2];

if (!outputArg) {
  throw new Error("Usage: node scripts/package-chatgpt.mjs <new-output.zip>");
}

const output = resolve(outputArg);
const fromPlugin = relative(pluginRoot, output);
if (fromPlugin === "" || (!fromPlugin.startsWith(`..${sep}`) && fromPlugin !== ".." && !fromPlugin.startsWith(sep))) {
  throw new Error("Write the archive outside the plugin source directory");
}

try {
  await access(output);
  throw new Error("Refusing to overwrite an existing archive");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const manifest = JSON.parse(await readFile(join(pluginRoot, "plugin.json"), "utf8"));
assert.match(manifest.name, /^[a-z0-9][a-z0-9-]{0,63}$/u, "plugin name must be a safe directory name");
assert.match(manifest.version, /^\d+\.\d+\.\d+$/u, "plugin version must be semantic versioning");

const staging = await mkdtemp(join(tmpdir(), "remcod-plugin-chatgpt-"));
try {
  const files = JSON.parse(await readFile(join(root, "scripts/package-files.json"), "utf8"));
  assert.ok(Array.isArray(files) && files.length > 0 && new Set(files).size === files.length, "invalid package inventory");
  const directories = new Set([manifest.name]);
  const archiveTime = new Date("1980-01-01T00:00:00Z");
  for (const file of files) {
    const parts = file.split("/");
    assert.ok(parts.every(part => /^[.A-Za-z0-9_-]+$/u.test(part) && part !== "." && part !== ".."), "invalid package path");
    let source = pluginRoot;
    for (const part of parts) {
      source = join(source, part);
      assert.ok(!(await lstat(source)).isSymbolicLink(), "package entry is a symlink");
    }
    const target = join(staging, manifest.name, file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
    await chmod(target, 0o644);
    await utimes(target, archiveTime, archiveTime);
    for (let i = 1; i < parts.length; i++) {
      directories.add([manifest.name, ...parts.slice(0, i)].join("/"));
    }
  }
  // Stage only approved files; remove filesystem metadata and ordering as
  // sources of checksum drift between otherwise identical package builds.
  for (const directory of directories) {
    const staged = join(staging, directory);
    await chmod(staged, 0o755);
    await utimes(staged, archiveTime, archiveTime);
  }
  const expectedEntries = [
    ...[...directories].map(directory => directory + "/"),
    ...files.map(file => manifest.name + "/" + file),
  ].sort();
  const archive = join(staging, "package.zip");
  // Info-ZIP also reads options from the environment, including defaults
  // that rewrite line endings. Only pass the tool path and fixed locale.
  const env = { PATH: process.env.PATH, LC_ALL: "C", TZ: "UTC" };
  const zipped = spawnSync("zip", ["-X", "-q", archive, "-@"], {
    cwd: staging,
    env,
    input: expectedEntries.join("\n") + "\n",
    encoding: "utf8",
  });
  if (zipped.error) throw zipped.error;
  if (zipped.status !== 0) throw new Error(zipped.stderr || "zip failed");

  const listing = spawnSync("unzip", ["-Z1", archive], { env, encoding: "utf8" });
  if (listing.error) throw listing.error;
  if (listing.status !== 0) throw new Error(listing.stderr || "unzip listing failed");

  const entries = listing.stdout.split(/\r?\n/u).filter(Boolean);
  assert.deepEqual(entries.sort(), expectedEntries);
  const roots = new Set(entries.map((entry) => entry.split("/")[0]));
  assert.deepEqual([...roots], [manifest.name], "archive must contain exactly one plugin directory");
  assert.ok(entries.includes(`${manifest.name}/plugin.json`), "plugin.json must be inside the plugin directory");
  assert.ok(entries.includes(`${manifest.name}/mcp.json`), "mcp.json must be inside the plugin directory");
  assert.ok(entries.some((entry) => entry.startsWith(`${manifest.name}/skills/`)), "skills must be inside the plugin directory");

  // A correct file listing alone does not guarantee a faithful export.
  const extracted = join(staging, "verified");
  const unpacked = spawnSync("unzip", ["-q", archive, "-d", extracted], { env, encoding: "utf8" });
  if (unpacked.error) throw unpacked.error;
  if (unpacked.status !== 0) throw new Error(unpacked.stderr || "archive extraction failed");
  for (const file of files) {
    const source = await readFile(join(pluginRoot, file));
    const packaged = await readFile(join(extracted, manifest.name, file));
    assert.ok(packaged.equals(source), `archive content differs: ${file}`);
  }

  await copyFile(archive, output, constants.COPYFILE_EXCL);
  console.log(JSON.stringify({ status: "passed", version: manifest.version, packageRoot: manifest.name, entries: entries.length, archive: output }, null, 2));
} finally {
  await rm(staging, { recursive: true, force: true });
}
