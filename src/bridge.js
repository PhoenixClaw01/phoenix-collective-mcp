/**
 * Stdio-to-Streamable-HTTP bridge for the public Phoenix Collective MCP.
 * Zero runtime dependencies. No secrets or environment variables are required.
 */

import { readFileSync } from 'node:fs';
import { isIPv4, isIPv6 } from 'node:net';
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
export const EOF_GRACE_MS = 1_000;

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
      out.url = validateUrl(value);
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
    'phoenix-collective-mcp — stdio bridge to the public Phoenix Collective MCP.',
    '',
    'Usage:',
    '  npx -y phoenix-collective-mcp',
    '  npx -y phoenix-collective-mcp --server sa',
    '  npx phoenix-collective-mcp@latest install --client cursor|claude|windsurf',
    '',
    'Options:',
    '  --server collective   Phoenix Collective (default)',
    '                        https://phoenix-collective.app/api/mcp',
    '  --server sa           Star Atlas ecosystem node',
    '                        https://sa-ecosystem-node-dashboard.vercel.app/api/mcp',
    '  --url <url>           Use a different Streamable HTTP endpoint. https to a public',
    '                        host only; http is allowed only for localhost, ::1 and',
    '                        127.0.0.0/8. URLs with credentials, other schemes, or',
    '                        private, link-local, CGNAT, 0.0.0.0 or metadata addresses',
    '                        are refused. Redirects are not followed.',
    '  --user-agent <name>   Override the User-Agent (default: ' + DEFAULT_USER_AGENT + ')',
    '  -h, --help            Show this help',
    '  -v, --version         Print the package version',
    '',
    'No sign-in, API key, or environment variable is needed.',
    'Each stdin and stdout message is one JSON object followed by a newline.',
    'Logs and errors are written to stderr only. The default User-Agent is ' + DEFAULT_USER_AGENT + '.',
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* --url validation                                                     */
/* ------------------------------------------------------------------ */

function ipv4Bytes(text) {
  const parts = text.split('.').map(Number);
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? parts : null;
}

function ipv6Bytes(text) {
  let work = text;
  const dotted = work.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const v4 = ipv4Bytes(dotted[1]);
    if (!v4) return null;
    work = work.slice(0, -dotted[1].length)
      + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = work.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0 || (halves.length === 1 && left.length !== 8)) return null;
  const groups = [...left, ...Array(fill).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const bytes = [];
  for (const group of groups) {
    const n = Number.parseInt(group, 16);
    if (!/^[0-9a-f]{1,4}$/i.test(group) || Number.isNaN(n)) return null;
    bytes.push(n >> 8, n & 0xff);
  }
  return bytes;
}

/** 'loopback', 'public', or a string saying why the IPv4 address is refused. */
function classifyIPv4(b) {
  if (b[0] === 127) return 'loopback';
  if (b[0] === 0) return 'unspecified or "this network" address (0.0.0.0/8)';
  if (b[0] === 10) return 'private address (10.0.0.0/8)';
  if (b[0] === 172 && b[1] >= 16 && b[1] <= 31) return 'private address (172.16.0.0/12)';
  if (b[0] === 192 && b[1] === 168) return 'private address (192.168.0.0/16)';
  if (b[0] === 169 && b[1] === 254) return 'link-local address (169.254.0.0/16)';
  if (b[0] === 100 && b[1] >= 64 && b[1] <= 127) return 'carrier-grade NAT address (100.64.0.0/10)';
  if (b[0] === 192 && b[1] === 0 && b[2] === 0) return 'reserved address (192.0.0.0/24)';
  if (b[0] === 198 && (b[1] === 18 || b[1] === 19)) return 'benchmarking address (198.18.0.0/15)';
  if (b[0] >= 224) return 'multicast or reserved address (224.0.0.0 and above)';
  return 'public';
}

function classifyIPv6(b) {
  const allZero = (from, to) => b.slice(from, to).every((x) => x === 0);
  if (allZero(0, 15) && b[15] === 1) return 'loopback';
  if (allZero(0, 16)) return 'unspecified address (::)';
  // Deprecated IPv4-compatible ::/96 (e.g. ::10.0.0.1, ::c0a8:1). After :: and ::1, so those stay distinct.
  if (allZero(0, 12)) return classifyIPv4(b.slice(12));
  if (allZero(0, 10) && b[10] === 0xff && b[11] === 0xff) return classifyIPv4(b.slice(12)); // ::ffff:a.b.c.d
  if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && allZero(4, 12)) {
    return classifyIPv4(b.slice(12)); // 64:ff9b::/96
  }
  if (b[0] === 0x20 && b[1] === 0x02) return classifyIPv4(b.slice(2, 6)); // 2002::/16 (6to4)
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return 'link-local address (fe80::/10)';
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) return 'site-local address (fec0::/10)';
  if ((b[0] & 0xfe) === 0xfc) return 'private address (fc00::/7)';
  if (b[0] === 0xff) return 'multicast address (ff00::/8)';
  return 'public';
}

const INTERNAL_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'];

function classifyHost(rawHost) {
  let host = rawHost.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  host = host.replace(/\.+$/, '');
  if (host === 'localhost') return 'loopback';
  if (isIPv4(host)) {
    const bytes = ipv4Bytes(host);
    return bytes ? classifyIPv4(bytes) : 'invalid IPv4 address';
  }
  if (isIPv6(host)) {
    const bytes = ipv6Bytes(host);
    return bytes ? classifyIPv6(bytes) : 'invalid IPv6 address';
  }
  if (host === 'metadata.google.internal' || host === 'metadata') return 'cloud metadata host';
  if (INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return 'internal host name';
  if (!host.includes('.')) return 'single-label host name';
  return 'public';
}

/**
 * Check a --url value and return its normalized string.
 * https is allowed for public hosts. http is allowed only for localhost, ::1 and 127.0.0.0/8.
 * Credentials, other schemes, and private, link-local, CGNAT, unspecified or metadata hosts are refused.
 * Host names are checked by name only; they are not resolved.
 */
export function validateUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid --url: not a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Refused --url: scheme ${url.protocol} is not allowed. Use https (or http for localhost).`);
  }
  if (url.username || url.password) {
    throw new Error('Refused --url: credentials in the URL are not allowed.');
  }
  const kind = classifyHost(url.hostname);
  if (kind === 'loopback') {
    if (url.protocol !== 'http:') {
      throw new Error('Refused --url: https is only allowed for public hosts. Use http for localhost, ::1 and 127.0.0.0/8.');
    }
    return url.toString();
  }
  if (kind !== 'public') {
    throw new Error(`Refused --url: ${url.hostname} is a ${kind}. Only public hosts (or localhost over http) are allowed.`);
  }
  if (url.protocol !== 'https:') {
    throw new Error('Refused --url: http is only allowed for localhost, ::1 and 127.0.0.0/8. Use https.');
  }
  return url.toString();
}

/* ------------------------------------------------------------------ */
/* stdio framing                                                        */
/* ------------------------------------------------------------------ */

/** MCP stdio message: one JSON object followed by a newline. */
export function encodeStdio(message) {
  return `${JSON.stringify(message)}\n`;
}

/**
 * Parse SSE text into JSON-RPC messages.
 * Each event's data: lines are joined and parsed as one JSON value.
 */
export function parseSse(text) {
  const parser = new SseParser();
  const messages = parser.push(String(text));
  messages.push(...parser.end());
  return messages;
}

/** Incremental SSE parser. push() returns the JSON values of every event completed so far. */
export class SseParser {
  constructor() {
    this.pending = '';
    this.data = [];
  }

  #dispatch(out) {
    if (!this.data.length) return;
    const data = this.data.join('\n').trim();
    this.data = [];
    if (!data || data === '[DONE]') return;
    out.push(JSON.parse(data));
  }

  #line(line, out) {
    if (line === '') {
      this.#dispatch(out);
    } else if (line.startsWith('data:')) {
      this.data.push(line.slice(5).replace(/^ /, ''));
    }
  }

  push(text) {
    const out = [];
    this.pending += text;
    let from = 0;
    for (;;) {
      const lf = this.pending.indexOf('\n', from);
      const cr = this.pending.indexOf('\r', from);
      let end = lf === -1 ? cr : cr === -1 ? lf : Math.min(lf, cr);
      if (end === -1) break;
      // A lone CR at the very end may be the first half of CRLF: wait for more input.
      if (this.pending[end] === '\r' && end === this.pending.length - 1) break;
      const line = this.pending.slice(from, end);
      end += this.pending[end] === '\r' && this.pending[end + 1] === '\n' ? 2 : 1;
      from = end;
      this.#line(line, out);
    }
    this.pending = this.pending.slice(from);
    return out;
  }

  end() {
    const out = [];
    if (this.pending) {
      this.#line(this.pending.replace(/\r$/, ''), out);
      this.pending = '';
    }
    this.#dispatch(out);
    return out;
  }
}

const WS = new Set([0x20, 0x09, 0x0a, 0x0d]);
const CL_PREFIX = Buffer.from('content-length:');

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  return Buffer.from(value);
}

function lowerStarts(buffer, prefix) {
  for (let i = 0; i < prefix.length; i += 1) {
    const c = buffer[i];
    if ((c >= 0x41 && c <= 0x5a ? c + 32 : c) !== prefix[i]) return false;
  }
  return true;
}

/**
 * Pull complete MCP messages out of a stdio byte buffer.
 * Accepts newline-delimited JSON and Content-Length framed input.
 * Content-Length is counted in bytes, never in UTF-16 characters.
 * Returns { messages, rest, errors }. rest is a Buffer of unconsumed bytes.
 * Bad lines or frames are skipped and reported in errors.
 */
export function extractMessages(input) {
  let buf = toBuffer(input);
  const messages = [];
  const errors = [];
  const parse = (bytes) => {
    try {
      messages.push(JSON.parse(bytes.toString('utf8')));
    } catch (error) {
      errors.push(`Invalid JSON on stdin: ${error.message}`);
    }
  };

  for (;;) {
    let start = 0;
    while (start < buf.length && WS.has(buf[start])) start += 1;
    if (start) buf = buf.subarray(start);
    if (!buf.length) break;

    if (buf.length >= CL_PREFIX.length ? lowerStarts(buf, CL_PREFIX) : lowerStarts(buf, CL_PREFIX.subarray(0, buf.length))) {
      if (buf.length < CL_PREFIX.length) break; // could still become a Content-Length header
      const crlf = buf.indexOf('\r\n\r\n');
      const lf = buf.indexOf('\n\n');
      let at;
      let sep;
      if (crlf !== -1 && (lf === -1 || crlf < lf)) { at = crlf; sep = 4; } else { at = lf; sep = 2; }
      if (at === -1) break;
      const header = buf.subarray(0, at).toString('latin1');
      const match = header.match(/^Content-Length:[ \t]*(\d+)/i);
      const length = match ? Number(match[1]) : NaN;
      if (!Number.isSafeInteger(length)) {
        errors.push('Invalid Content-Length header on stdin.');
        buf = buf.subarray(at + sep);
        continue;
      }
      if (buf.length < at + sep + length) break;
      parse(buf.subarray(at + sep, at + sep + length));
      buf = buf.subarray(at + sep + length);
      continue;
    }

    const nl = buf.indexOf(0x0a);
    if (nl === -1) break;
    const line = buf.subarray(0, nl);
    buf = buf.subarray(nl + 1);
    if (line[0] === 0x7b || line[0] === 0x5b) {
      parse(line);
    } else {
      errors.push(`Unexpected stdio input: ${line.toString('utf8').trim().slice(0, 80)}`);
    }
  }
  return { messages, rest: Buffer.from(buf), errors };
}

/** Flush a leftover buffer at end-of-stream, if it is one complete JSON value. */
export function flushRest(rest) {
  const text = toBuffer(rest).toString('utf8').trim();
  if (!text) return [];
  return [JSON.parse(text)];
}

/* ------------------------------------------------------------------ */
/* JSON-RPC helpers                                                     */
/* ------------------------------------------------------------------ */

const hasId = (m) => m !== null && typeof m === 'object' && !Array.isArray(m)
  && Object.prototype.hasOwnProperty.call(m, 'id') && m.id !== null && m.id !== undefined;
const isRequest = (m) => hasId(m) && typeof m.method === 'string';
const isResponse = (m) => hasId(m) && m.method === undefined && ('result' in m || 'error' in m);

function rpcError(id, message, code = -32000) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function isRpcErrorBody(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && value.jsonrpc === '2.0' && value.error !== null && typeof value.error === 'object';
}

function linkSignals(timeoutMs, outer) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();
  const onAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    get timedOut() { return timedOut; },
    cleanup() {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                 */
/* ------------------------------------------------------------------ */

function endpointHeaders({ userAgent, sessionId, protocolVersion, method }) {
  const headers = { 'User-Agent': userAgent };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  if (protocolVersion && method !== 'initialize') headers['MCP-Protocol-Version'] = protocolVersion;
  return headers;
}

/**
 * POST one JSON-RPC message to the remote.
 *
 * Server messages are handed to onMessage as they arrive (SSE is read incrementally). When
 * expectId is given, the body is cancelled as soon as the JSON-RPC response for that id is seen.
 * MCP-Protocol-Version is sent on every call except initialize.
 *
 * Resolves with { ok, status, sessionId, messages, sawResponse, error, notFound, rpcError, aborted }.
 * A 404 for a request that carried a session id resolves with notFound: true and sessionId: null.
 */
export async function postMessage({
  url,
  message,
  sessionId = null,
  protocolVersion = null,
  userAgent = DEFAULT_USER_AGENT,
  fetchImpl = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
  signal = undefined,
  expectId = undefined,
  onMessage = undefined,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available. Node 18 or later is required.');
  }
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...endpointHeaders({ userAgent, sessionId, protocolVersion, method: message?.method }),
  };
  const messages = [];
  const result = {
    ok: false, status: 0, sessionId: sessionId || null, messages, sawResponse: false,
  };
  const link = linkSignals(timeoutMs, signal);
  const emit = (value) => {
    messages.push(value);
    if (expectId !== undefined && isResponse(value) && value.id === expectId) result.sawResponse = true;
    onMessage?.(value);
  };

  let reader = null;
  try {
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(message),
        signal: link.signal,
        redirect: 'error',
      });
    } catch (error) {
      return failure(result, link, signal, url, timeoutMs, error, 'Failed to reach');
    }

    result.status = response.status;
    result.sessionId = response.headers.get('mcp-session-id') || sessionId || null;
    const contentType = response.headers.get('content-type') || '';

    if (response.status === 404 && sessionId) {
      result.sessionId = null;
      result.notFound = true;
      result.error = `Remote ${url} responded 404: the session is no longer known`;
      try { await response.body?.cancel?.(); } catch { /* ignore */ }
      return result;
    }

    if (response.status === 202) {
      try { await response.body?.cancel?.(); } catch { /* ignore */ }
      result.ok = true;
      return result;
    }

    if (!response.ok) {
      let body = '';
      try {
        body = await response.text();
      } catch { /* an unreadable error body is reported without an excerpt */ }
      const excerpt = body.replace(/\s+/g, ' ').trim().slice(0, 200);
      result.error = `Remote ${url} responded ${response.status}${excerpt ? `: ${excerpt}` : ''}`;
      try {
        const parsed = JSON.parse(body);
        if (isRpcErrorBody(parsed)) result.rpcError = parsed;
      } catch { /* not JSON */ }
      return result;
    }

    const isSse = contentType.includes('text/event-stream');
    try {
      if (isSse && response.body?.getReader) {
        reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parser = new SseParser();
        read: for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const item of parser.push(decoder.decode(value, { stream: true }))) {
            emit(item);
            if (result.sawResponse) break read;
          }
        }
        if (!result.sawResponse) {
          for (const item of parser.push(decoder.decode())) emit(item);
          for (const item of parser.end()) emit(item);
        }
        if (result.sawResponse) {
          await reader.cancel().catch(() => {});
        }
      } else {
        const body = await response.text();
        if (isSse || /^\s*event:|^\s*data:/m.test(body)) {
          for (const item of parseSse(body)) emit(item);
        } else if (body.trim()) {
          const parsed = JSON.parse(body);
          const items = Array.isArray(parsed) && parsed.every((item) => item && item.jsonrpc) ? parsed : [parsed];
          for (const item of items) emit(item);
        }
      }
    } catch (error) {
      if (reader) await reader.cancel().catch(() => {});
      if (link.signal.aborted) {
        return failure(result, link, signal, url, timeoutMs, error, 'Lost the response from');
      }
      result.error = `Could not parse the response from ${url}: ${error.message}`;
      return result;
    }
    result.ok = true;
    return result;
  } finally {
    link.cleanup();
  }
}

function failure(result, link, outer, url, timeoutMs, error, prefix) {
  if (outer?.aborted) {
    result.aborted = true;
    result.error = `${prefix} ${url}: aborted`;
  } else if (link.timedOut || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    result.error = `${prefix} ${url}: timed out after ${timeoutMs}ms`;
  } else {
    result.error = `${prefix} ${url}: ${error?.cause?.code ? `${error.message} (${error.cause.code})` : error?.message || String(error)}`;
  }
  return result;
}

export async function closeSession({
  url,
  sessionId,
  protocolVersion = null,
  userAgent = DEFAULT_USER_AGENT,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!sessionId) return;
  const link = linkSignals(5_000);
  try {
    await fetchImpl(url, {
      method: 'DELETE',
      headers: endpointHeaders({ userAgent, sessionId, protocolVersion, method: 'DELETE' }),
      signal: link.signal,
      redirect: 'error',
    });
  } catch {
    // Best effort. The process is exiting either way.
  } finally {
    link.cleanup();
  }
}

/* ------------------------------------------------------------------ */
/* bridge                                                               */
/* ------------------------------------------------------------------ */

export async function runBridge({
  stdin,
  stdout,
  stderr,
  argv = [],
  fetchImpl = globalThis.fetch,
  signal = undefined,
  eofGraceMs = EOF_GRACE_MS,
  timeoutMs = REQUEST_TIMEOUT_MS,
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
  let protocolVersion = null;
  let initMessage = null;
  let initializedMessage = null;
  // Handshake and session-renewal gates. Non-response messages wait on these;
  // when both are idle, handle() is called synchronously so fetch starts
  // before the first await and stdin order is preserved inside one chunk.
  let lifecycleOpen = Promise.resolve();
  let lifecycleDone = true;
  let sessionPending = false;
  let sessionGate = Promise.resolve();
  let shuttingDown = false;
  const pending = new Set();

  // Aborts every in-flight fetch. Linked to the caller's shutdown signal.
  const inflight = new AbortController();
  const onShutdown = () => {
    shuttingDown = true;
    inflight.abort();
  };
  if (signal) {
    if (signal.aborted) onShutdown();
    else signal.addEventListener('abort', onShutdown, { once: true });
  }

  const write = (message) => {
    stdout.write(encodeStdio(message));
  };
  const log = (text) => {
    stderr.write(`phoenix-collective-mcp: ${text}\n`);
  };
  const fail = (request, error) => {
    log(error);
    if (isRequest(request) && !shuttingDown) write(rpcError(request.id, error));
  };

  const post = (message, extra = {}) => postMessage({
    url,
    message,
    sessionId: message.method === 'initialize' ? null : sessionId,
    protocolVersion,
    userAgent,
    fetchImpl,
    timeoutMs,
    signal: inflight.signal,
    ...extra,
  });

  const captureVersion = (request, value) => {
    if (request.method === 'initialize' && isResponse(value) && value.id === request.id
      && typeof value.result?.protocolVersion === 'string') {
      protocolVersion = value.result.protocolVersion;
    }
  };

  // Drop the stale session, replay the original initialize silently, then replay `initialized`.
  // One renewal per stale session id, shared by every request that hit the same 404.
  const renewals = new Map();
  const renew = (stale) => {
    if (renewals.has(stale)) return renewals.get(stale);
    sessionPending = true;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    sessionGate = gate;
    const run = (async () => {
      try {
        if (sessionId === stale) sessionId = null;
        if (!initMessage) return false;
        log('Remote no longer knows the session (404); starting a new one.');
        const init = await postMessage({
          url,
          message: initMessage,
          sessionId: null,
          userAgent,
          fetchImpl,
          timeoutMs,
          signal: inflight.signal,
          expectId: initMessage.id,
          onMessage: (value) => captureVersion(initMessage, value),
        });
        if (!init.ok || !init.sawResponse || init.messages.some((m) => isResponse(m) && m.error)) {
          log(`Could not start a new session: ${init.error || 'initialize failed'}`);
          return false;
        }
        sessionId = init.sessionId;
        if (initializedMessage) {
          const note = await post(initializedMessage);
          if (!note.ok) log(`Could not replay notifications/initialized: ${note.error}`);
        }
        return true;
      } finally {
        sessionPending = false;
        release();
      }
    })();
    renewals.set(stale, run);
    return run;
  };

  const attempt = async (message) => {
    const usedSession = message.method === 'initialize' ? null : sessionId;
    const result = await post(message, {
      expectId: isRequest(message) ? message.id : undefined,
      onMessage: (value) => {
        captureVersion(message, value);
        write(value);
      },
    });
    if (message.method === 'initialize') {
      if (result.ok) sessionId = result.sessionId;
    } else if (result.notFound) {
      if (sessionId === usedSession) sessionId = null;
    } else if (result.sessionId && sessionId === usedSession) {
      sessionId = result.sessionId;
    }
    return { result, usedSession };
  };

  const handle = async (message) => {
    if (message.method === 'initialize') {
      initMessage = message;
      protocolVersion = null;
    } else if (message.method === 'notifications/initialized') {
      initializedMessage = message;
    }

    let { result, usedSession } = await attempt(message);
    if (result.notFound && usedSession && message.method !== 'initialize') {
      const renewed = await renew(usedSession);
      if (!renewed) {
        fail(message, 'Remote no longer knows the session and a new one could not be started.');
        return;
      }
      ({ result } = await attempt(message));
    }

    if (result.aborted) {
      if (!shuttingDown) fail(message, result.error);
      return;
    }
    if (result.rpcError) {
      log(result.error);
      const body = { ...result.rpcError };
      if (body.id === null || body.id === undefined) body.id = hasId(message) ? message.id : null;
      if (body.id !== null) write(body);
      return;
    }
    if (!result.ok) {
      fail(message, result.error);
      return;
    }
    if (isRequest(message) && !result.sawResponse) {
      fail(message, `Remote ${url} ended the response without answering request ${JSON.stringify(message.id)}.`);
    }
  };

  const dispatch = (message) => {
    if (Array.isArray(message)) {
      log('JSON-RPC batch requests are not supported.');
      for (const element of message) {
        if (hasId(element)) {
          write(rpcError(element.id, 'JSON-RPC batch requests are not supported. Send each message on its own line.'));
        }
      }
      return;
    }
    if (message === null || typeof message !== 'object') {
      log('Ignoring a stdin value that is not a JSON-RPC object.');
      return;
    }

    // Replies to server requests skip the wait so they can go out during an
    // open stream. When the handshake is done and no renewal is in flight,
    // handle() runs now, so fetch starts before the first await and a later
    // message in the same chunk cannot jump the queue.
    const response = isResponse(message);
    const isLifecycle = message.method === 'initialize' || message.method === 'notifications/initialized';
    const run = () => handle(message).catch((error) => {
      fail(message, error?.message || String(error));
    });
    let task;
    if (!response && (!lifecycleDone || sessionPending)) {
      task = (async () => {
        await lifecycleOpen;
        while (sessionPending) await sessionGate;
        return run();
      })();
    } else {
      task = run();
    }
    if (isLifecycle) {
      lifecycleDone = false;
      lifecycleOpen = task;
      task.finally(() => {
        if (lifecycleOpen === task) lifecycleDone = true;
      });
    }
    pending.add(task);
    task.finally(() => pending.delete(task));
  };

  const dispatchAll = (extracted) => {
    for (const error of extracted.errors) {
      log(error);
      write(rpcError(null, error, -32700));
    }
    for (const message of extracted.messages) dispatch(message);
  };

  // --- read stdin ---
  let buffer = Buffer.alloc(0);
  await new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener('abort', onAbortStdin);
      resolve();
    };
    const onAbortStdin = () => {
      stdin.destroy?.();
      done();
    };
    if (signal?.aborted) {
      onAbortStdin();
      return;
    }
    signal?.addEventListener('abort', onAbortStdin, { once: true });
    stdin.on('data', (chunk) => {
      if (shuttingDown) return;
      buffer = Buffer.concat([buffer, toBuffer(chunk)]);
      const extracted = extractMessages(buffer);
      buffer = extracted.rest;
      dispatchAll(extracted);
    });
    stdin.on('end', done);
    stdin.on('close', done);
    stdin.on('error', (error) => {
      log(`stdin error: ${error.message}`);
      done();
    });
  });

  if (!shuttingDown) {
    // End of input: handle a final unterminated JSON value, then let started work finish.
    if (buffer.length) {
      try {
        for (const message of flushRest(buffer)) dispatch(message);
      } catch (error) {
        log(`Invalid leftover stdio input: ${error.message}`);
        write(rpcError(null, `Invalid leftover stdio input: ${error.message}`, -32700));
      }
    }
    if (pending.size) {
      let timer;
      const grace = new Promise((resolve) => {
        timer = setTimeout(resolve, eofGraceMs);
      });
      const settled = Promise.allSettled([...pending]);
      await Promise.race([settled, grace]);
      clearTimeout(timer);
      if (pending.size) {
        inflight.abort(); // a POST is still open after the grace period
        await Promise.allSettled([...pending]);
      }
    }
  } else {
    await Promise.allSettled([...pending]);
  }

  signal?.removeEventListener('abort', onShutdown);
  await closeSession({ url, sessionId, protocolVersion, userAgent, fetchImpl });
  return 0;
}
