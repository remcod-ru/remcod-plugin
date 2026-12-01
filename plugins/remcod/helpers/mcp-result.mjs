// Normalize object-valued REMCOD read results, without network calls or writes.
// The MCP envelope is not a business record. A failure at any layer wins.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function invalid(value) {
  return !object(value) || Boolean(value.error) || Boolean(value.isError) ||
    value.ok === false || Boolean(value.truncated) || value.complete === false;
}

export function decodeMcpObject(input) {
  if (invalid(input)) return null;
  let result = input;
  if (Object.hasOwn(input, 'jsonrpc')) {
    if (input.jsonrpc !== '2.0' || !Object.hasOwn(input, 'result')) return null;
    result = input.result;
  }
  if (invalid(result)) return null;
  let payload = result;
  if (Object.hasOwn(result, 'structuredContent')) {
    // Explicit null, array and scalar results do not satisfy these REMCOD object contracts.
    // Do not recover a failed or invalid structured response from its text representation.
    payload = result.structuredContent;
  } else if (Object.hasOwn(result, 'content')) {
    const blocks = result.content;
    if (!Array.isArray(blocks) || blocks.length !== 1 ||
        blocks[0]?.type !== 'text' || typeof blocks[0].text !== 'string') return null;
    try { payload = JSON.parse(blocks[0].text); } catch { return null; }
  }
  if (invalid(payload)) return null;
  // Never accept a second, unrecognized wrapper as a business record.
  if (Object.hasOwn(payload, 'jsonrpc') || Object.hasOwn(payload, 'structuredContent')) return null;
  return payload;
}
