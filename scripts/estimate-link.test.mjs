import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyChangeOrderLink } from '../plugins/remcod/helpers/estimate-readback.mjs';

function fixture() {
  return {
    expected: { projectId: 'project-A', baseEstimateId: 'original', draftEstimateId: 'extra', changeOrderId: 'change' },
    base: { id: 'original', projectId: 'project-A', versionGroupId: null },
    estimate: { id: 'extra', projectId: 'project-A', versionGroupId: 'extra', parentEstimateId: 'original' },
    changeOrder: { id: 'change', projectId: 'project-A', baseEstimateId: 'original', draftEstimateId: 'extra' },
  };
}

test('linked additive estimate can use its own group and a legacy root', () => {
  assert.deepEqual(verifyChangeOrderLink(fixture()), { linkStatus: 'verified', missing: [], conflicts: [] });
});

test('standalone document with the expected name and price does not prove a link', () => {
  const data = fixture();
  data.estimate = { ...data.estimate, parentEstimateId: null, title: 'Допработы', amount: 1000 };
  delete data.changeOrder;
  const result = verifyChangeOrderLink(data);
  assert.equal(result.linkStatus, 'conflict');
  assert.ok(result.conflicts.includes('estimate.parentEstimateId'));
  assert.ok(result.missing.includes('changeOrder.id'));
});

test('a new version in the original group cannot pass as additive work', () => {
  const data = fixture();
  data.estimate.versionGroupId = 'original';
  assert.deepEqual(verifyChangeOrderLink(data).conflicts, ['estimate.versionGroupId']);
});

test('an unrelated group is a conflict; an explicitly preserved existing group is verified', () => {
  const data = fixture();
  data.estimate.versionGroupId = 'existing-draft-group';
  assert.deepEqual(verifyChangeOrderLink(data).conflicts, ['estimate.versionGroupId']);
  data.expected.draftVersionGroupId = 'existing-draft-group';
  assert.equal(verifyChangeOrderLink(data).linkStatus, 'verified');
  data.expected.draftVersionGroupId = '';
  assert.equal(verifyChangeOrderLink(data).linkStatus, 'incomplete');
});

test('missing parent, version group or change order is incomplete readback', () => {
  for (const [record, key] of [['estimate', 'parentEstimateId'], ['base', 'versionGroupId'], ['changeOrder', 'id']]) {
    const data = fixture();
    delete data[record][key];
    const result = verifyChangeOrderLink(data);
    assert.equal(result.linkStatus, 'incomplete');
    assert.deepEqual(result.missing, [`${record}.${key}`]);
  }
});

test('a different project, action result, base or attached document is a conflict', () => {
  for (const [record, key] of [
    ['changeOrder', 'projectId'], ['estimate', 'projectId'], ['base', 'projectId'],
    ['changeOrder', 'baseEstimateId'], ['changeOrder', 'draftEstimateId'], ['changeOrder', 'id'],
    ['estimate', 'parentEstimateId'], ['estimate', 'id'], ['base', 'id'],
  ]) {
    const data = fixture();
    data[record][key] = 'unrelated';
    const result = verifyChangeOrderLink(data);
    assert.equal(result.linkStatus, 'conflict');
    assert.ok(result.conflicts.includes(`${record}.${key}`));
  }
});

test('cannot infer expected base from the readback or attach a document to itself', () => {
  const data = fixture();
  delete data.expected.baseEstimateId;
  assert.equal(verifyChangeOrderLink(data).linkStatus, 'incomplete');
  data.expected.baseEstimateId = data.expected.draftEstimateId;
  assert.ok(verifyChangeOrderLink(data).conflicts.includes('expected.draftEstimateId'));
});

test('packaged CLI distinguishes confirmed links, incomplete evidence and invalid JSON', async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const script = fileURLToPath(new URL('../plugins/remcod/helpers/estimate-readback.mjs', import.meta.url));
  for (const [input, code, status] of [
    [JSON.stringify(fixture()), 0, 'verified'],
    ['{}', 1, 'incomplete'],
    ['{', 2, null],
  ]) {
    const result = spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
    assert.equal(result.status, code);
    if (status) assert.equal(JSON.parse(result.stdout).linkStatus, status);
    else assert.match(result.stderr, /Expected a JSON object/);
  }
});
