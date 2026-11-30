import { readFileSync } from 'node:fs';

// Decimal arithmetic keeps an exactly full bag from rounding up to a second bag.
function decimal(value, field, allowZero = false) {
  const text = String(value);
  if (!['string', 'number'].includes(typeof value) || !/^\d+(\.\d+)?$/u.test(text)) {
    throw new Error(`${field}: ожидается десятичное число`);
  }
  if (typeof value === 'number' && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    throw new Error(`${field}: передайте большое число строкой`);
  }
  const [whole, fraction = ''] = text.split('.');
  const units = BigInt(whole + fraction);
  if (!allowZero && units === 0n) throw new Error(`${field}: значение должно быть больше нуля`);
  return { units, places: fraction.length };
}

function product(...values) {
  return values.reduce((left, right) => ({
    units: left.units * right.units, places: left.places + right.places,
  }));
}

function display({ units, places }) {
  if (!places) return units.toString();
  const digits = units.toString().padStart(places + 1, '0');
  const fraction = digits.slice(-places).replace(/0+$/u, '');
  return digits.slice(0, -places) + (fraction ? `.${fraction}` : '');
}

function sourceText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field}: укажите источник`);
  return value.trim();
}

function checkFields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Ожидается объект JSON');
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Неизвестный параметр ${key}`);
  }
}

function quote(input, field) {
  if (input === undefined) return undefined;
  checkFields(input, ['amount', 'source']);
  return { amount: decimal(input.amount, field, true), source: sourceText(input.source, field) };
}

function calculate(input) {
  checkFields(input, ['areaM2', 'thicknessesMm', 'kgPerM2At10mm', 'normSource', 'bagKg', 'wastePercent', 'costPerBagRub', 'salePerBagRub']);
  const area = decimal(input.areaM2, 'areaM2');
  const rate = decimal(input.kgPerM2At10mm, 'kgPerM2At10mm');
  const normSource = sourceText(input.normSource, 'normSource');
  const pack = decimal(input.bagKg, 'bagKg');
  const reserve = decimal(input.wastePercent === undefined ? 0 : input.wastePercent, 'wastePercent', true);
  const cost = quote(input.costPerBagRub, 'costPerBagRub');
  const sale = quote(input.salePerBagRub, 'salePerBagRub');
  if (!Array.isArray(input.thicknessesMm) || !input.thicknessesMm.length) {
    throw new Error('thicknessesMm: задайте хотя бы одну толщину');
  }
  // (100 + reserve) / 100
  const factor = { units: 100n * 10n ** BigInt(reserve.places) + reserve.units, places: reserve.places + 2 };

  const scenarios = input.thicknessesMm.map(value => {
    const thickness = decimal(value, 'thicknessesMm');
    const net = product(area, rate, thickness);
    net.places += 1; // Consumption was provided for a 10 mm reference layer.
    const required = product(net, factor);
    const numerator = required.units * 10n ** BigInt(pack.places);
    const denominator = pack.units * 10n ** BigInt(required.places);
    const bags = (numerator + denominator - 1n) / denominator;
    const count = { units: bags, places: 0 };
    return {
      thicknessMm: display(thickness), netKg: display(net), requiredKg: display(required),
      wholeBags: bags.toString(), orderedKg: display(product(count, pack)),
      ...(cost && { purchaseCostRub: display(product(count, cost.amount)) }),
      ...(sale && { saleForWholeBagsRub: display(product(count, sale.amount)) }),
    };
  });
  return {
    areaM2: display(area), kgPerM2At10mm: display(rate), normSource, bagKg: display(pack),
    wastePercent: display(reserve),
    ...(cost && { costPerBagRub: { amount: display(cost.amount), source: cost.source } }),
    ...(sale && { salePerBagRub: { amount: display(sale.amount), source: sale.source } }),
    scenarios,
  };
}

try {
  const result = calculate(JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
