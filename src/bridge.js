/**
 * Stdio-to-Streamable-HTTP bridge for the public Phoenix Collective MCP.
 * Zero runtime dependencies. No secrets or environment variables are required.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVERS = Object.freeze({
  collective: 'https://phoenix-collective.app/api/mcp',
  sa: 'https://sa-ecosystem-node-dashboard.vercel.app/api/mcp',
});

export const SERVER_ALIASES = Object.freeze({
  collective: 'collective',
  default: 'collective',
  phoenix: 'collective',
  'phoenix-collective': 'collective',
  sa: 'sa',
  'star-atlas': 'sa',
  'sa-ecosystem-node': 'sa',
});

const PACKAGE = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'),
);

export const PACKAGE_VERSION = PACKAGE.version;
export const DEFAULT_USER_AGENT = `phoenix-collective-mcp-npx/${PACKAGE_VERSION}`;
export const REQUEST_TIMEOUT_MS = 60_000;

export function parseArgs(argv, defaults = {}) {
  const out = {
    server: 'collective',
    url: null,
    userAgent: defaults.userAgent ?? DEFAULT_USER_AGENT,
    help: false,
    version: false,
  };
  const args = argv.slice();
  while (args.length) {
    const arg = args.shift();
    if (arg === '-h' || arg === '--help') {
      out.help = true;
      continue;
    }
    if (arg === '-v' || arg === '--version') {
      out.version = true;
      continue;
    }
    if (arg === '--server' || arg.startsWith('--server=')) {
      const value = arg.includes('=') ? arg.slice('--server='.length) : args.shift();
      if (!value) throw new Error('Missing value for --server. Use collective or sa.');
      const key = SERVER_ALIASES[value];
      if (!key) throw new Error(`Unknown --server ${value}. Use collective or sa.`);
      out.server = key;
      continue;
    }
    if (arg === '--url' || arg.startsWith('--url=')) {
      const value = arg.includes('=') ? arg.slice('--url='.length) : args.shift();
      if (!value) throw new Error('Missing value for --url.');
      out.url = value;
      continue;
    }
    if (arg === '--user-agent' || arg.startsWith('--user-agent=')) {
      const value = arg.includes('=') ? arg.slice('--user-agent='.length) : args.shift();
      if (!value) throw new Error('Missing value for --user-agent.');
      out.userAgent = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  out.url = out.url ?? SERVERS[out.server];
  return out;
}

export function helpText() {
  return [
    'phoenix-collective-mcp — stdio bridge to the public, read-only Phoenix Collective MCP.',
    '',
    'Usage:',
    '  npx -y phoenix-collective-mcp',
    '  npx -y phoenix-collective-mcp --server sa',
    '',
    'Options:',
    '  --server collective   Phoenix Collective (default)',
    '                        https://phoenix-collective.app/api/mcp',
    '  --server sa           Star Atlas ecosystem node',
    '                        https://sa-ecosystem-node-dashboard.vercel.app/api/mcp',
    '  --url <url>           Use a different Streamable HTTP endpoint',
    '  --user-agent <name>   Override the User-Agent (default: ' + DEFAULT_USER_AGENT + ')',
    '  -h, --help            Show this help',
    '  -v, --version         Print the package version',
    '',
    'No sign-in, API key, or environment variable is needed.',
    'Errors are written to stderr. The default User-Agent is ' + DEFAULT_USER_AGENT + '.',
  ].join('\n');
}

/** Content-Length framed MCP stdio message. */
export function encodeStdio(message) {
  const body = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`;
}

/**
 * Parse SSE text into JSON-RPC messages.
 * Each event's data: lines are joined and parsed as one JSON value.
 */
export function parseSse(text) {
  const messages = [];
  const blocks = String(text).split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const dataLines = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (rawLine.startsWith('data:')) dataLines.push(rawLine.slice(5).replace(/^ /, ''));
    }
    if (!dataLines.length) continue;
    const data = dataLines.join('\n').trim();
    if (!data || data === '[DONE]') continue;
    messages.push(JSON.parse(data));
  }
  return messages;
}

function headerEndIndex(text) {
  const crlf = text.indexOf('\r\n\r\n');
  const lf = text.indexOf('\n\n');
  if (crlf === -1) return lf;
  if (lf === -1) return crlf;
  return Math.min(crlf, lf);
}

function headerBlockLength(text, at) {
  return text.startsWith('\r\n\r\n', at) ? at + 4 : at + 2;
}

/**
 * Pull complete MCP messages out of a stdio buffer.
 * Accepts Content-Length framing (preferred) and newline-delimited JSON.
 */
export function extractMessages(buffer) {
  let rest = typeof buffer === 'string' ? buffer : buffer.toString('utf8');
  const messages = [];
  while (rest.length) {
    const start = rest.search(/\S/);
    if (start === -1) {
      rest = '';
      break;
    }
    if (start > 0) rest = rest.slice(start);

    if (/^Content-Length:/i.test(rest)) {
      const at = headerEndIndex(rest);
      if (at === -1) break;
      const header = rest.slice(0, at);
      const match = header.match(/^Content-Length:\s*(\d+)/i);
      if (!match) throw new Error('stdio message is missing a Content-Length header.');
      const length = Number(match[1]);
      const bodyAt = headerBlockLength(rest, at);
      if (rest.length < bodyAt + length) break;
      const body = rest.slice(bodyAt, bodyAt + length);
      messages.push(JSON.parse(body));
      rest = rest.slice(bodyAt + length);
      continue;
    }

    if (rest[0] === '{' || rest[0] === '[') {
      const nl = rest.search(/\r?\n/);
      if (nl === -1) break;
      const line = rest.slice(0, nl).trim();
      rest = rest.slice(nl).replace(/^\r?\n/, '');
      if (line) messages.push(JSON.parse(line));
      continue;
    }

    const nl = rest.search(/\r?\n/);
    if (nl === -1) break;
    throw new Error(`Unexpected stdio input: ${rest.slice(0, 80)}`);
  }
  return { messages, rest };
}

/** Flush a leftover buffer at end-of-stream, if it is one complete JSON value. */
export function flushRest(rest) {
  const text = rest.trim();
  if (!text) return [];
  return [JSON.parse(text)];
}

function jsonRpcId(message) {
  if (Array.isArray(message)) return null;
  if (message && Object.prototype.hasOwnProperty.call(message, 'id')) return message.id;
  return undefined;
}

function rpcError(id, message) {
  if (id === undefined || id === null) return null;
  return { jsonrpc: '2.0', id, error: { code: -32000, message } };
}

function abortSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms).unref?.();
  return controller.signal;
}

export async function postMessage({
  url,
  message,
  sessionId = null,
  userAgent = DEFAULT_USER_AGENT,
  fetchImpl = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available. Node 18 or later is required.');
  }
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'User-Agent': userAgent,
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
      signal: abortSignal(timeoutMs),
    });
  } catch (error) {
    const reason = error?.name === 'TimeoutError' || error?.name === 'AbortError'
      ? `timed out after ${timeoutMs}ms`
      : error?.message || String(error);
    const text = `Failed to reach ${url}: ${reason}`;
    return { ok: false, status: 0, sessionId, messages: [], error: text };
  }

  const nextSession = response.headers.get('mcp-session-id') || sessionId;
  const contentType = response.headers.get('content-type') || '';
  const body = await response.text();

  if (response.status === 202) {
    return { ok: true, status: 202, sessionId: nextSession, messages: [] };
  }

  if (!response.ok) {
    const excerpt = body.replace(/\s+/g, ' ').trim().slice(0, 200);
    const text = `Remote ${url} responded ${response.status}${excerpt ? `: ${excerpt}` : ''}`;
    return { ok: false, status: response.status, sessionId: nextSession, messages: [], error: text };
  }

  let messages;
  try {
    if (contentType.includes('text/event-stream') || /^\s*event:|^\s*data:/m.test(body)) {
      messages = parseSse(body);
    } else if (!body.trim()) {
      messages = [];
    } else {
      const parsed = JSON.parse(body);
      messages = Array.isArray(parsed) && parsed.every((item) => item && item.jsonrpc)
        ? parsed
        : [parsed];
    }
  } catch (error) {
    const text = `Could not parse the response from ${url}: ${error.message}`;
    return { ok: false, status: response.status, sessionId: nextSession, messages: [], error: text };
  }

  return { ok: true, status: response.status, sessionId: nextSession, messages };
}

export async function closeSession({
  url,
  sessionId,
  userAgent = DEFAULT_USER_AGENT,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!sessionId) return;
  try {
    await fetchImpl(url, {
      method: 'DELETE',
      headers: {
        'Mcp-Session-Id': sessionId,
        'User-Agent': userAgent,
      },
      signal: abortSignal(5_000),
    });
  } catch {
    // Best effort. The process is exiting either way.
  }
}

export async function runBridge({
  stdin,
  stdout,
  stderr,
  argv = [],
  fetchImpl = globalThis.fetch,
} = {}) {
  const options = parseArgs(argv);
  if (options.help) {
    stdout.write(`${helpText()}\n`);
    return 0;
  }
  if (options.version) {
    stdout.write(`${PACKAGE_VERSION}\n`);
    return 0;
  }

  const { url, userAgent } = options;
  let sessionId = null;
  let buffer = '';
  let closed = false;

  const write = (message) => {
    stdout.write(encodeStdio(message));
  };

  const fail = (request, error) => {
    stderr.write(`phoenix-collective-mcp: ${error}\n`);
    const reply = rpcError(jsonRpcId(request), error);
    if (reply) write(reply);
  };

  const handle = async (message) => {
    const result = await postMessage({ url, message, sessionId, userAgent, fetchImpl });
    if (result.sessionId) sessionId = result.sessionId;
    if (!result.ok) {
      fail(message, result.error);
      return;
    }
    for (const outgoing of result.messages) write(outgoing);
  };

  const pump = async (chunk, ending = false) => {
    if (chunk) buffer += chunk;
    const extracted = extractMessages(buffer);
    buffer = extracted.rest;
    if (ending) {
      try {
        extracted.messages.push(...flushRest(buffer));
        buffer = '';
      } catch (error) {
        fail(null, `Invalid leftover stdio input: ${error.message}`);
      }
    }
    for (const message of extracted.messages) {
      try {
        await handle(message);
      } catch (error) {
        fail(message, error.message || String(error));
      }
    }
  };

  stdin.setEncoding?.('utf8');
  for await (const chunk of stdin) {
    if (closed) break;
    await pump(chunk, false);
  }
  if (!closed) await pump('', true);

  await closeSession({ url, sessionId, userAgent, fetchImpl });
  return 0;
}
