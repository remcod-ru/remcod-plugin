import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { decodeMcpObject } from './mcp-result.mjs';

const bases = new Map([
  ['estimate', { remaining: 'leftAgainstEstimate', plan: 'estimatePlan', coverage: 'estimateFactComplete' }],
  ['operational', { remaining: 'leftAgainstExecutionPlan', plan: 'operationalPlan', coverage: 'operationalPlanComplete' }],
]);
const kinds = ['works', 'procurements', 'all'];

function rubles(value) {
  return Number.isFinite(value) ? value : null;
}

// Read a server valuation. This module intentionally contains no pricing or tax formula.
export function summarizeExecutionProgress(input, { estimateId, kind, basis }) {
  const fields = bases.get(basis);
  if (typeof estimateId !== 'string' || !estimateId.trim() || !kinds.includes(kind) || !fields) {
    throw new TypeError('Укажите ID сметы, категорию works|procurements|all и базу estimate|operational.');
  }

  const result = decodeMcpObject(input);
  const empty = { estimateId, kind, basis, remainingRub: null };
  if (!result) {
    return { ...empty, status: 'unavailable', reason: 'read_failed' };
  }
  const { estimate, execution } = result;
  if (!execution?.valuationWithPercentageMarkupsAndVat || !execution.coverage) {
    return { ...empty, status: 'unavailable', reason: 'customer_pricing_missing' };
  }
  if (estimate?.id !== estimateId || execution.scope?.estimateId !== estimateId ||
      execution.scope?.kind !== kind || execution.scope?.fact !== 'directExecutionItemsOfSelectedVersion' ||
      execution.currency !== 'RUB') {
    return { ...empty, status: 'unavailable', reason: 'scope_mismatch' };
  }

  const { coverage, valuationWithPercentageMarkupsAndVat: valuation } = execution;
  const snapshot = {
    ...empty,
    projectId: estimate.projectId,
    version: estimate.version,
    asOf: execution.asOf ?? null,
    currency: execution.currency,
  };
  const allPositionsPriced = Number.isSafeInteger(coverage.positions) && coverage.positions >= 0 &&
    coverage.pricedPositions === coverage.positions;
  const missingOperationalLinks = basis === 'operational' && coverage.linkedPositions !== coverage.positions;
  if (!allPositionsPriced || missingOperationalLinks ||
      coverage[fields.coverage] !== true || coverage.estimateFactComplete !== true ||
      coverage.unmappedExecutionItems !== 0 || coverage.otherVersionFacts !== false ||
      coverage.multipleExecutionPositions !== 0 || coverage.incompatibleExecutionPositions !== 0) {
    return { ...snapshot, status: 'unavailable', reason: 'incomplete_coverage' };
  }
  if (valuation.hasFixedNamedMarkups === true) {
    return {
      ...snapshot, status: 'unavailable', reason: 'fixed_markup_allocation',
      remainingWithOpenMarkupOnlyRub: rubles(execution.positionValuesWithOpenMarkup?.[fields.remaining]),
    };
  }
  const remainingRub = rubles(valuation[fields.remaining]);
  if (valuation.hasFixedNamedMarkups !== false || remainingRub === null) {
    return { ...snapshot, status: 'unavailable', reason: 'valuation_missing' };
  }
  return {
    ...snapshot, status: 'confirmed', remainingRub,
    planRub: rubles(valuation[fields.plan]),
    actualAtCurrentRateRub: rubles(valuation.actualAtCurrentRate),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [estimateId, kind, basis] = process.argv.slice(2);
    const input = JSON.parse(readFileSync(0, 'utf8'));
    console.log(JSON.stringify(summarizeExecutionProgress(input, { estimateId, kind, basis }), null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Ожидается JSON в stdin.' : error.message);
    process.exitCode = 1;
  }
}
