import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const pluginRoot = join(root, 'plugins/remcod');
const json = async name => JSON.parse(await readFile(join(root, name), 'utf8'));
const plugin = await json('plugins/remcod/plugin.json');
const mcp = await json('plugins/remcod/mcp.json');
assert.equal(plugin.name, 'remcod');
assert.equal(plugin.homepage, 'https://buildgen.ru');
const brand = plugin.extensions['com.openai'].interface;
assert.equal(brand.displayName, 'ГЕНПОДРЯД');
assert.equal(brand.websiteURL, 'https://buildgen.ru');
assert.equal(brand.privacyPolicyURL, 'https://buildgen.ru/legal/privacy');
assert.equal(brand.termsOfServiceURL, 'https://buildgen.ru/legal/terms');
assert.match(plugin.description, /General Contracting/u);
assert.match(plugin.description, /Разработчик REMCOD/u);
assert.match(plugin.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
const releaseNotes = await readFile(join(root, 'RELEASE.md'), 'utf8');
assert.equal(releaseNotes.split(/\r?\n/u)[0], `# General Contracting Plugin ${plugin.version}`, 'Release notes must match manifest version');
assert.ok((await readFile(join(pluginRoot, 'README.md'), 'utf8')).includes(`**Версия:** ${plugin.version}.`), 'Package README version must match manifest');
assert.ok(plugin.extensions['com.openai'].interface.shortDescription.length <= 30);
assert.deepEqual(Object.keys(mcp.mcpServers), ['remcod']);
assert.deepEqual(mcp.mcpServers.remcod, { type: 'streamable-http', url: 'https://app.buildgen.ru/api/mcp' });
for (const name of ['.codex-plugin', '.claude-plugin']) {
  const compatibility = await json(`plugins/remcod/${name}/plugin.json`);
  assert.equal(compatibility.name, plugin.name);
  assert.equal(compatibility.version, plugin.version);
  assert.equal(compatibility.homepage, plugin.homepage);
  assert.equal(compatibility.description, plugin.description);
}
const endpoint = mcp.mcpServers.remcod.url;
const codex = await json('plugins/remcod/.codex-plugin/plugin.json');
const claude = await json('plugins/remcod/.claude-plugin/plugin.json');
assert.equal(codex.interface.displayName, brand.displayName);
assert.equal(codex.interface.websiteURL, brand.websiteURL);
assert.equal(codex.interface.privacyPolicyURL, brand.privacyPolicyURL);
assert.equal(codex.interface.termsOfServiceURL, brand.termsOfServiceURL);
assert.equal(codex.mcpServers, './.mcp.json');
assert.equal(codex.skills, './skills/');
assert.deepEqual((await json('plugins/remcod/.mcp.json')).mcpServers, { remcod: { type: 'http', url: endpoint, oauth_resource: endpoint } });
assert.deepEqual(claude.mcpServers, { remcod: { type: 'http', url: endpoint } });
for (const name of ['.agents/plugins/marketplace.json', '.claude-plugin/marketplace.json']) {
  const market = await json(name);
  assert.equal(market.plugins.length, 1);
  if (name.startsWith('.claude-plugin')) {
    assert.equal(market.plugins[0].version, plugin.version);
    assert.equal(market.plugins[0].description, plugin.description);
  } else assert.equal(market.interface.displayName, brand.displayName);
  const source = market.plugins[0].source;
  assert.equal(typeof source === 'string' ? source : source.path, './plugins/remcod');
}
const skillIndex = await readFile(join(pluginRoot, 'skills/remcod-index/SKILL.md'), 'utf8');
const inventory = await json('scripts/package-files.json');
for (const required of ['plugin.json', 'mcp.json', '.mcp.json', '.codex-plugin/plugin.json', '.claude-plugin/plugin.json']) {
  assert.ok(inventory.includes(required), `Missing compatibility file: ${required}`);
}
for (const helper of await readdir(join(pluginRoot, 'helpers'))) {
  assert.ok(inventory.includes(`helpers/${helper}`), `Missing packaged helper: ${helper}`);
}
const routed = new Set([...skillIndex.matchAll(/`(remcod-[a-z0-9-]+)`/gu)].map(match => match[1]));
let skillCount = 0;
for (const dir of await readdir(join(pluginRoot, 'skills'))) {
  const text = await readFile(join(pluginRoot, 'skills', dir, 'SKILL.md'), 'utf8');
  const header = /^---\nname: ([a-z0-9-]+)\ndescription: ([^\n]+)\n---\n/u.exec(text);
  assert.equal(header?.[1], dir, `Invalid skill header: ${dir}`);
  // This package uses plain, single-line YAML descriptions.
  assert.doesNotMatch(header[2], /:\s|(?:^|\s)#/u, `Invalid plain YAML description: ${dir}`);
  assert.ok(inventory.includes(`skills/${dir}/SKILL.md`), dir);
  if (dir !== 'remcod-index') assert.ok(routed.delete(dir), `Missing index route: ${dir}`);
  skillCount++;
}
assert.deepEqual([...routed], [], 'Index must refer to installed skills');
assert.ok(inventory.includes('skills/remcod-mcp-compatibility/SKILL.md'));
assert.match(skillIndex, /General Contracting/u);
assert.match(skillIndex, /https:\/\/app\.buildgen\.ru\/api\/mcp/u);
async function walk(directory, relative = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (relative === '' && entry.name === '.git') continue;
    assert.ok(!['node_modules', 'backend', 'apps', '.env'].includes(entry.name), `Unexpected ${entry.name}`);
    assert.ok(!entry.name.startsWith('.env'), `Unexpected ${entry.name}`);
    const path = join(directory, entry.name);
    assert.equal((await lstat(path)).isSymbolicLink(), false, path);
    if (entry.isDirectory()) await walk(path, `${relative}/${entry.name}`);
    else {
      const text = await readFile(path, 'utf8');
      assert.ok(!/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|rmc[dor]_[A-Za-z0-9_-]{24,}|sk-[A-Za-z0-9_-]{24,})/u.test(text), `Sensitive material: ${entry.name}`);
    }
  }
}
await walk(root);
const tests = (await readdir(join(root, 'scripts'))).filter(file => file.endsWith('.test.mjs')).sort();
assert.ok(tests.length, 'No workflow tests in package checkout');
const result = spawnSync(process.execPath, ['--test', ...tests.map(file => join('scripts', file))], { cwd: root, encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.error?.message || result.stdout + result.stderr);
console.log(JSON.stringify({ status: 'passed', version: plugin.version, skills: skillCount, validation: 'package only; no authenticated business calls' }));
