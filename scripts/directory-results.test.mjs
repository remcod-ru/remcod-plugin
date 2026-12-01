import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeDirectory } from '../plugins/remcod/helpers/directory-results.mjs';

const input = { query: 'Ленина' };
const first = { input, response: { projects: [{ id: 'a', title: 'Ленина 1', href: '/projects/a' }], pageInfo: { hasMore: true, nextCursor: 'c1' } } };
const last = { input: { ...input, cursor: 'c1', limit: 2 }, response: { projects: [{ id: 'a', title: 'Ленина 1' }, { id: 'b', title: 'Ленина 12' }], pageInfo: { hasMore: false, nextCursor: null } } };
const read = pages => summarizeDirectory({ tool: 'list_projects', input, pages });

test('counts distinct directory records through the explicit final page', () => {
  assert.equal(read([first]).complete, false);
  const result = read([first, last]);
  assert.equal(result.complete, true);
  assert.equal(result.readCount, 2);
  assert.equal(result.pageCount, 2);
  assert.equal(result.nextCursor, null);
  assert.equal(result.items[0].href, '/projects/a');
});
test('distinguishes a confirmed empty result from an old or truncated response', () => {
  const base = { tool: 'list_estimates', input: { projectId: 'p' } };
  const summarize = response => summarizeDirectory({ ...base, pages: [{ input: base.input, response }] });
  const estimate = { id: 'e', title: 'Отделка', projectId: 'p', project: { id: 'p', title: 'Дом на Ленина' } };
  assert.equal(summarize({ estimates: [estimate], pageInfo: { hasMore: false, nextCursor: null } }).items[0].projectTitle, 'Дом на Ленина');
  assert.equal(summarize({ estimates: [], pageInfo: { hasMore: false, nextCursor: null } }).complete, true);
  assert.equal(summarize({ estimates: [] }).complete, false);
  assert.equal(summarize({ truncated: true, estimates: [], pageInfo: { hasMore: false, nextCursor: null } }).complete, false);
});
test('retains the last good page on interruption, changed filters, wrong cursor or an error', () => {
  for (const page of [{ ...last, input: { cursor: 'c1' } }, { ...last, input }, { ...last, response: { error: 'forbidden' } }]) {
    const result = read([first, page]);
    assert.equal(result.complete, false);
    assert.equal(result.readCount, 1);
    assert.equal(result.nextCursor, 'c1');
  }
  const result = read([first]);
  assert.equal(result.reason, 'more_pages');
  assert.equal(result.items[0].href, '/projects/a');
});
test('a repeated cursor, an extra page or cross-project rows cannot prove completeness', () => {
  assert.equal(read([first, { ...last, response: first.response }]).reason, 'pagination_stalled');
  assert.equal(read([first, last, last]).complete, false);
  const input = { projectId: 'expected' };
  const response = { estimates: [{ id: 'a', title: 'Смета', projectId: 'other' }], pageInfo: { hasMore: false, nextCursor: null } };
  assert.equal(summarizeDirectory({ tool: 'list_estimates', input, pages: [{ input, response }] }).readCount, 0);
});

test('drops off-site links and detects rows outside the requested status', () => {
  const input = { status: 'active' };
  const page = { input, response: { projects: [{ id: 'a', title: 'Дом', status: 'active', href: '//other.test/path' }], pageInfo: { hasMore: false, nextCursor: null } } };
  const run = () => summarizeDirectory({ tool: 'list_projects', input, pages: [page] });
  assert.equal(run().items[0].href, undefined);
  page.response.projects[0].status = 'archived';
  assert.equal(run().reason, 'invalid_rows');
});

test('keeps the server count separate from the number of downloaded records', () => {
  const page = { input: { ...input, includeTotal: true, limit: 1 }, response: { ...first.response, totalCount: 1649 } };
  const run = () => summarizeDirectory({ tool: 'list_projects', input: page.input, pages: [page] });
  assert.equal(run().readCount, 1);
  assert.equal(run().totalCount, 1649);
  assert.equal(run().complete, false);
  page.response.totalCount = 1;
  assert.equal(run().totalCount, undefined);
  page.response = { projects: [], pageInfo: { hasMore: false, nextCursor: null }, totalCount: 0 };
  assert.equal(run().totalCount, 0);
});

test('does not claim completeness when the server count and final distinct rows disagree', () => {
  const query = { ...input, includeTotal: true };
  for (const totalCount of [2, 3]) {
    const start = { input: query, response: { ...first.response, totalCount } };
    const end = { input: { ...query, cursor: 'c1' }, response: last.response };
    const result = summarizeDirectory({ tool: 'list_projects', input: query, pages: [start, end] });
    assert.equal(result.readCount, 2);
    assert.equal(result.totalCount, totalCount);
    assert.equal(result.complete, totalCount === 2);
    assert.equal(result.reason, totalCount === 2 ? null : 'count_mismatch');
  }
});

test('contradictory counts on the final page never prove completeness', () => {
  const query = { ...input, includeTotal: true, limit: 1 };
  for (const totalCount of [0, 2, -1, 1.5, '1', null]) {
    const page = { input: query, response: { projects: first.response.projects, totalCount, pageInfo: { hasMore: false, nextCursor: null } } };
    const result = summarizeDirectory({ tool: 'list_projects', input: query, pages: [page] });
    assert.equal(result.complete, false);
    assert.equal(result.reason, 'count_mismatch');
    assert.equal(result.readCount, 1);
    assert.equal(result.totalCount, undefined);
  }
});
test('legacy omitted count permits enumeration but a failed response or changed initial request does not', () => {
  const query = { ...input, includeTotal: true, limit: 1 };
  const page = { input: query, response: { projects: first.response.projects, pageInfo: { hasMore: false, nextCursor: null } } };
  const run = p => summarizeDirectory({ tool: 'list_projects', input: query, pages: [p] });
  assert.equal(run(page).complete, true);
  assert.equal(run({ ...page, response: { ...page.response, ok: false } }).reason, 'page_unavailable');
  assert.equal(run({ ...page, input: { ...query, includeTotal: false } }).reason, 'request_mismatch');
  assert.equal(run({ ...page, input: { ...query, limit: 2 } }).reason, 'request_mismatch');
  assert.equal(run({ ...page, response: { ...page.response, projects: [{ id: ' ', title: 'x' }] } }).reason, 'invalid_rows');
});

test('accepts identical directory data from raw, structured, text and JSON-RPC clients', () => {
  const payload = { projects: [{ id: 'p1', title: 'Project' }], pageInfo: { hasMore: false, nextCursor: null } };
  const input = {};
  const run = response => summarizeDirectory({ tool: 'list_projects', input, pages: [{ input, response }] });
  const expected = run(payload);
  assert.equal(expected.complete, true);
  const structured = { structuredContent: payload, content: [{ type: 'text', text: 'preview only' }] };
  const text = { content: [{ type: 'text', text: JSON.stringify(payload) }] };
  for (const value of [structured, text, { jsonrpc: '2.0', id: 1, result: structured }, { jsonrpc: '2.0', id: 2, result: text }]) {
    assert.deepEqual(run(value), expected);
  }
});

test('rejects failures and invalid object payloads at each MCP layer without trusting fallback text', () => {
  const payload = { projects: [{ id: 'p1', title: 'Project' }], pageInfo: { hasMore: false, nextCursor: null } };
  const text = [{ type: 'text', text: JSON.stringify(payload) }];
  const input = {};
  const run = response => summarizeDirectory({ tool: 'list_projects', input, pages: [{ input, response }] });
  for (const value of [
    { isError: true, structuredContent: payload },
    { jsonrpc: '2.0', error: { code: -32603 }, result: { structuredContent: payload } },
    { jsonrpc: '1.0', result: { structuredContent: payload } },
    { jsonrpc: '2.0', result: { isError: true, structuredContent: payload } },
    { structuredContent: { ...payload, ok: false }, content: text },
    { structuredContent: { ...payload, truncated: true }, content: text },
    { structuredContent: null, content: text },
    { structuredContent: [], content: text },
    { structuredContent: 0, content: text },
    { content: [{ type: 'text', text: '{' }] },
    { content: [...text, ...text] },
    { content: [{ type: 'resource', resource: { uri: 'file:///example' } }] },
  ]) {
    const result = run(value);
    assert.equal(result.complete, false);
    assert.equal(result.readCount, 0);
    assert.equal(result.reason, 'page_unavailable');
  }
});

test('wrapped pagination preserves verified rows and the retry cursor on a failed later page', () => {
  const input = { query: 'Project' };
  const first = { projects: [{ id: 'p1', title: 'Project A' }], pageInfo: { hasMore: true, nextCursor: 'next-page' } };
  const second = { projects: [{ id: 'p2', title: 'Project B' }], pageInfo: { hasMore: false, nextCursor: null } };
  const start = { input, response: { jsonrpc: '2.0', id: 1, result: { structuredContent: first } } };
  const end = { input: { ...input, cursor: 'next-page' }, response: { content: [{ type: 'text', text: JSON.stringify(second) }] } };
  const run = pages => summarizeDirectory({ tool: 'list_projects', input, pages });
  const success = run([start, end]);
  assert.equal(success.complete, true);
  assert.equal(success.readCount, 2);
  const failed = run([start, { ...end, response: { isError: true, ...end.response } }]);
  assert.equal(failed.complete, false);
  assert.equal(failed.reason, 'page_unavailable');
  assert.equal(failed.readCount, 1);
  assert.equal(failed.nextCursor, 'next-page');
});
