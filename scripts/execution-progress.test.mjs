import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { summarizeExecutionProgress } from '../plugins/remcod/helpers/execution-progress.mjs';

const options = { estimateId: 'test-estimate', kind: 'works', basis: 'estimate' };

function snapshot() {
  return {
    estimate: { id: options.estimateId, projectId: 'test-project', version: 2 },
    execution: {
      currency: 'RUB',
      scope: { estimateId: options.estimateId, kind: 'works', fact: 'directExecutionItemsOfSelectedVersion' },
      asOf: '2026-11-30T10:00:00.000Z',
      coverage: {
        positions: 3, pricedPositions: 3, linkedPositions: 3, multipleExecutionPositions: 0,
        incompatibleExecutionPositions: 0, unmappedExecutionItems: 0, otherVersionFacts: false,
        estimateFactComplete: true, operationalPlanComplete: true,
      },
      contract: { scope: 'allEstimatePositions', customerTotal: 215820 },
      positionValuesWithOpenMarkup: { leftAgainstEstimate: 57530, leftAgainstExecutionPlan: 25000 },
      valuationWithPercentageMarkupsAndVat: {
        hasFixedNamedMarkups: false, leftAgainstEstimate: 79736.58, leftAgainstExecutionPlan: 34650,
        estimatePlan: 140000, operationalPlan: 100000, actualAtCurrentRate: 60000,
      },
    },
  };
}

test('выбирает базу и сообщает текущую оценку факта из соответствующего серверного среза', () => {
  const data = snapshot();
  const estimate = summarizeExecutionProgress(data, options);
  assert.deepEqual(estimate, { ...options, status: 'confirmed', remainingRub: 79736.58,
    planRub: 140000, actualAtCurrentRateRub: 60000, currency: 'RUB', projectId: 'test-project',
    version: 2, asOf: data.execution.asOf });
  const operational = summarizeExecutionProgress(data, { ...options, basis: 'operational' });
  assert.equal(operational.remainingRub, 34650);
  assert.equal(operational.planRub, 100000);
});

test('MCP structuredContent, JSON text и JSON-RPC возвращают тот же результат', () => {
  const data = snapshot();
  const expected = summarizeExecutionProgress(data, options);
  const text = { content: [{ type: 'text', text: JSON.stringify(data) }] };
  const wrapped = { structuredContent: data, content: [{ type: 'text', text: 'обрезано' }] };
  for (const result of [text, wrapped, { jsonrpc: '2.0', id: 2, result: wrapped }]) {
    assert.deepEqual(summarizeExecutionProgress(result, options), expected);
  }
});

test('неполный оперативный план не обесценивает подтверждённый остаток по смете', () => {
  const data = snapshot();
  data.execution.coverage.operationalPlanComplete = false;
  data.execution.coverage.linkedPositions = 2;
  assert.equal(summarizeExecutionProgress(data, options).status, 'confirmed');
  const operational = summarizeExecutionProgress(data, { ...options, basis: 'operational' });
  assert.equal(operational.reason, 'incomplete_coverage');
  assert.equal(operational.remainingRub, null);
  data.execution.coverage.operationalPlanComplete = true;
  assert.equal(summarizeExecutionProgress(data, { ...options, basis: 'operational' }).reason, 'incomplete_coverage');
  assert.equal(summarizeExecutionProgress(data, options).status, 'confirmed');
});

test('не использует цену договора или открытые наценки как полный остаток', () => {
  const data = snapshot();
  data.execution.valuationWithPercentageMarkupsAndVat.hasFixedNamedMarkups = true;
  data.execution.valuationWithPercentageMarkupsAndVat.leftAgainstEstimate = null;
  const fixed = summarizeExecutionProgress(data, options);
  assert.equal(fixed.remainingRub, null);
  assert.equal(fixed.reason, 'fixed_markup_allocation');
  assert.equal(fixed.remainingWithOpenMarkupOnlyRub, 57530);
  data.execution.valuationWithPercentageMarkupsAndVat.hasFixedNamedMarkups = false;
  assert.equal(summarizeExecutionProgress(data, options).reason, 'valuation_missing');
  data.execution.valuationWithPercentageMarkupsAndVat.leftAgainstEstimate = 0;
  assert.equal(summarizeExecutionProgress(data, options).remainingRub, 0);
});

test('выявляет неполный факт и ошибки сопоставления, даже когда сохранилась сумма', () => {
  for (const patch of [
    { estimateFactComplete: false }, { pricedPositions: 2 }, { positions: -1, pricedPositions: -1 },
    { unmappedExecutionItems: 1 }, { otherVersionFacts: true },
    { multipleExecutionPositions: 1 }, { incompatibleExecutionPositions: 1 },
  ]) {
    const data = snapshot();
    Object.assign(data.execution.coverage, patch);
    const result = summarizeExecutionProgress(data, options);
    assert.equal(result.remainingRub, null);
    assert.equal(result.reason, 'incomplete_coverage');
  }
});

test('проверяет ID, валюту, вид и происхождение результата', () => {
  for (const apply of [
    data => { data.estimate.id = 'another'; }, data => { data.execution.scope.estimateId = 'another'; },
    data => { data.execution.scope.kind = 'all'; }, data => { data.execution.scope.fact = 'other'; },
    data => { data.execution.currency = 'USD'; },
  ]) {
    const data = snapshot();
    apply(data);
    assert.equal(summarizeExecutionProgress(data, options).reason, 'scope_mismatch');
  }
  const materials = snapshot();
  materials.execution.scope.kind = 'procurements';
  assert.equal(summarizeExecutionProgress(materials, { ...options, kind: 'procurements' }).status, 'confirmed');
});

test('старые ответы, отказ, неполный и повреждённый ответ не дают денежного остатка', () => {
  for (const input of [
    { estimate: { id: options.estimateId }, stages: [] }, { execution: { baseLeftAgainstEstimate: '765.00' } },
    { isError: true, structuredContent: snapshot() }, { structuredContent: { error: { status: 403 } } },
    { ...snapshot(), truncated: true }, { structuredContent: snapshot(), complete: false }, { ok: false }, { content: [{ type: 'text', text: '{' }] },
    { jsonrpc: '2.0', error: { code: -32000 } }, { ok: false, structuredContent: snapshot() },
    { jsonrpc: '2.0', ok: false, result: { structuredContent: snapshot() } },
    { jsonrpc: '2.0', result: { ok: false, structuredContent: snapshot() } },
    { structuredContent: { ...snapshot(), isError: true } },
  ]) {
    const result = summarizeExecutionProgress(input, options);
    assert.equal(result.status, 'unavailable');
    assert.equal(result.remainingRub, null);
  }
});

test('поставляемый CLI принимает JSON в stdin, различает 0 и ошибку ввода', () => {
  const path = fileURLToPath(new URL('../plugins/remcod/helpers/execution-progress.mjs', import.meta.url));
  const data = snapshot();
  data.execution.valuationWithPercentageMarkupsAndVat.leftAgainstEstimate = 0;
  const run = (body, args) => spawnSync(process.execPath, [path, ...args], { input: body, encoding: 'utf8' });
  const args = [options.estimateId, options.kind, options.basis];
  const ok = run(JSON.stringify(data), args);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).remainingRub, 0);
  assert.equal(run('{', args).status, 1);
  assert.equal(run(JSON.stringify(data), ['test-estimate', 'work', 'price']).status, 1);
});
