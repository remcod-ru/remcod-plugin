import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const listKeys = new Map([['list_projects', 'projects'], ['list_estimates', 'estimates']]);

function cardPath(value) {
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') &&
      !/[\\\u0000-\u001f\u007f]/u.test(value)) return value;
}

// The caller supplies decoded service responses and the inputs actually sent.
// Only rows reached from the first page of one query can establish completeness.
export function summarizeDirectory({ tool, input = {}, pages }) {
  const key = listKeys.get(tool);
  if (!key || !input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(pages)) {
    throw new TypeError('Expected list_projects or list_estimates, input and pages.');
  }
  const filters = key === 'projects' ? ['query', 'status'] : ['query', 'status', 'projectId'];
  const allowed = [...filters, 'limit', 'includeTotal'];
  if (Object.keys(input).some(field => !allowed.includes(field))) throw new TypeError('Invalid initial directory filters.');
  const rows = new Map();
  const seenCursors = new Set();
  let pageCount = 0;
  let nextCursor = null;
  let totalCount;
  let countInvalid = false;
  const summary = (complete, reason = null) => ({
    complete, reason, pageCount, readCount: rows.size, totalCount, nextCursor, items: [...rows.values()],
  });
  for (const [index, page] of pages.entries()) {
    const request = page?.input;
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).some(field => ![...allowed, 'cursor'].includes(field)) ||
        (request.cursor ?? null) !== nextCursor || filters.some(field => request[field] !== input[field]) ||
        (index === 0 && ['limit', 'includeTotal'].some(field => input[field] !== undefined && request[field] !== input[field]))) {
      return summary(false, 'request_mismatch');
    }
    const result = page.response;
    if (!result || result.error || result.isError || result.ok === false || result.truncated || result.complete === false || !Array.isArray(result[key])) {
      return summary(false, 'page_unavailable');
    }
    const meta = result.pageInfo;
    if (!meta || typeof meta.hasMore !== 'boolean' ||
        (meta.hasMore ? typeof meta.nextCursor !== 'string' || !meta.nextCursor.trim() : meta.nextCursor !== null)) {
      return summary(false, 'pagination_unconfirmed');
    }
    if (result[key].some(item => typeof item?.id !== 'string' || !item.id.trim() || typeof item.title !== 'string' ||
        (input.projectId !== undefined && item.projectId !== input.projectId) ||
        (input.status !== undefined && item.status !== input.status))) {
      return summary(false, 'invalid_rows');
    }
    if (index === 0 && request.includeTotal === true && Object.hasOwn(result, 'totalCount')) {
      const countMatchesPage = Number.isSafeInteger(result.totalCount) && result.totalCount >= 0 &&
        (meta.hasMore ? result.totalCount > result[key].length : result.totalCount === result[key].length);
      if (countMatchesPage) totalCount = result.totalCount;
      else countInvalid = true;
    }
    for (const item of result[key]) {
      // Count a moving record once. Money and other unrelated fields stay out of the directory.
      const { id, title, projectId, project, status, version, address, href } = item;
      const projectTitle = project?.id === projectId && typeof project?.title === 'string' ? project.title : undefined;
      rows.set(id, { id, title, projectId, projectTitle, status, version, address, href: cardPath(href) ?? rows.get(id)?.href });
    }
    pageCount++;
    nextCursor = meta.nextCursor;
    if (!meta.hasMore) {
      if (index !== pages.length - 1) return summary(false, 'pages_after_end');
      // A cursor traversal is not a stable snapshot. When the first-page
      // count contradicts the distinct final rows, do not claim a full list.
      if (countInvalid || (totalCount !== undefined && totalCount !== rows.size)) return summary(false, 'count_mismatch');
      return summary(true);
    }
    if (seenCursors.has(nextCursor) || !result[key].length) {
      nextCursor = null;
      return summary(false, 'pagination_stalled');
    }
    seenCursors.add(nextCursor);
  }
  return summary(false, pages.length ? 'more_pages' : 'no_pages');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = summarizeDirectory(JSON.parse(readFileSync(0, 'utf8')));
    console.log(JSON.stringify(result));
    if (!result.complete) process.exitCode = 1;
  } catch {
    console.error('Ожидается JSON с полями tool, input и pages.');
    process.exitCode = 2;
  }
}
