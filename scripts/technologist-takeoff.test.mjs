import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const calculator = fileURLToPath(new URL('../plugins/remcod/helpers/material-takeoff.mjs', import.meta.url));
const example = {
  areaM2: 100, kgPerM2At10mm: 8.5, normSource: 'Данные примера', bagKg: 30, thicknessesMm: [10, 20, 30],
};
function run(input) {
  return spawnSync(process.execPath, [calculator], { input: JSON.stringify(input), encoding: 'utf8' });
}

test('расход на 100 м² для трёх вариантов слоя, покупка мешками и две явные цены', () => {
  const result = run({
    ...example, costPerBagRub: { amount: 650.5, source: 'Предложение поставщика А' },
    salePerBagRub: { amount: '750.25', source: 'Цена продажи в смете' },
  });
  assert.equal(result.status, 0, result.stderr);
  const takeoff = JSON.parse(result.stdout);
  assert.deepEqual(takeoff.scenarios.map(row => [row.netKg, row.wholeBags]), [['850', '29'], ['1700', '57'], ['2550', '85']]);
  assert.deepEqual(takeoff.scenarios[0], {
    thicknessMm: '10', netKg: '850', requiredKg: '850', wholeBags: '29', orderedKg: '870', purchaseCostRub: '18864.5', saleForWholeBagsRub: '21757.25',
  });
  assert.equal(takeoff.costPerBagRub.source, 'Предложение поставщика А');
});

test('точная фасовка, реальное превышение и явно заданный запас', () => {
  const result = run({
    ...example, areaM2: '0.1', kgPerM2At10mm: '3', bagKg: '0.33', wastePercent: '10', thicknessesMm: [10, '10.000000000000001'],
  });
  assert.equal(result.status, 0, result.stderr);
  const [exact, over] = JSON.parse(result.stdout).scenarios;
  assert.deepEqual(exact, { thicknessMm: '10', netKg: '0.3', requiredKg: '0.33', wholeBags: '1', orderedKg: '0.33' });
  assert.equal(over.wholeBags, '2');
});

test('не подставляет нормы, толщины, источники или ошибочно переданный запас', () => {
  for (const change of [
    { kgPerM2At10mm: undefined }, { areaM2: -1 }, { thicknessesMm: ['до 30'] }, { thicknessesMm: [] },
    { bagKg: 0 }, { wastePercent: null }, { wastePct: 10 }, { normSource: ' ' }, { salePerBagRub: { amount: 0 } },
  ]) {
    const result = run({ ...example, ...change });
    assert.equal(result.status, 1, JSON.stringify(change));
    assert.equal(result.stdout, '');
  }
});
