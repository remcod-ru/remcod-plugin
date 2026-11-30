import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const isId = value => typeof value === 'string' && value.trim().length > 0;

// Inputs are projections of three separately read records, plus IDs from the
// request and the action result. No network access, persistence or write path.
export function verifyChangeOrderLink({ expected, base, estimate, changeOrder } = {}) {
  const missing = [];
  const conflicts = [];

  function requireId(value, path) {
    if (isId(value)) return true;
    missing.push(path);
    return false;
  }

  function match(value, target, path) {
    if (requireId(value, path) && isId(target) && value !== target) conflicts.push(path);
  }

  for (const field of ['projectId', 'baseEstimateId', 'draftEstimateId']) {
    requireId(expected?.[field], `expected.${field}`);
  }
  for (const field of ['changeOrderId', 'draftVersionGroupId']) {
    if (expected?.[field] !== undefined) requireId(expected[field], `expected.${field}`);
  }
  if (isId(expected?.baseEstimateId) && expected.baseEstimateId === expected.draftEstimateId) {
    conflicts.push('expected.draftEstimateId');
  }

  match(base?.id, expected?.baseEstimateId, 'base.id');
  match(estimate?.id, expected?.draftEstimateId, 'estimate.id');
  for (const [key, record] of Object.entries({ base, estimate, changeOrder })) {
    match(record?.projectId, expected?.projectId, `${key}.projectId`);
  }
  // An explicit null parent means an independent estimate; omission means we
  // do not have enough readback evidence, including in a redacted response.
  if (estimate?.parentEstimateId === null) conflicts.push('estimate.parentEstimateId');
  else match(estimate?.parentEstimateId, expected?.baseEstimateId, 'estimate.parentEstimateId');

  match(changeOrder?.id, expected?.changeOrderId, 'changeOrder.id');
  match(changeOrder?.baseEstimateId, expected?.baseEstimateId, 'changeOrder.baseEstimateId');
  match(changeOrder?.draftEstimateId, expected?.draftEstimateId, 'changeOrder.draftEstimateId');

  // The backend treats an explicit legacy null group as the estimate's own ID.
  const baseGroup = base?.versionGroupId === null ? base.id : base?.versionGroupId;
  const estimateGroup = estimate?.versionGroupId === null ? estimate.id : estimate?.versionGroupId;
  requireId(baseGroup, 'base.versionGroupId');
  // New additive documents start their own group. When attaching an existing
  // draft, the reviewed action may preserve its distinct, previously read group.
  const expectedGroup = expected?.draftVersionGroupId ?? expected?.draftEstimateId;
  if (requireId(estimateGroup, 'estimate.versionGroupId') && (
    estimateGroup === baseGroup || (isId(expectedGroup) && estimateGroup !== expectedGroup)
  )) conflicts.push('estimate.versionGroupId');

  let linkStatus = 'verified';
  if (missing.length) linkStatus = 'incomplete';
  if (conflicts.length) linkStatus = 'conflict';
  return { linkStatus, missing, conflicts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = verifyChangeOrderLink(JSON.parse(readFileSync(0, 'utf8')));
    console.log(JSON.stringify(result));
    if (result.linkStatus !== 'verified') process.exitCode = 1;
  } catch {
    console.error('Expected a JSON object with expected, base, estimate and changeOrder on stdin.');
    process.exitCode = 2;
  }
}
