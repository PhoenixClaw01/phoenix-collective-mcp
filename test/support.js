import { createServer } from 'node:http';
import { PassThrough } from 'node:stream';
import { runBridge } from '../src/bridge.js';

export function listen(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}/mcp`,
        close: () => {
          server.closeAllConnections?.();
          server.close();
        },
      });
    });
  });
}

/** Read a request body as parsed JSON (or null for an empty body). */
export function readJson(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      resolve(text ? JSON.parse(text) : null);
    });
  });
}

export const sse = (message) => `event: message\ndata: ${JSON.stringify(message)}\n\n`;

/** Parse stdout the way a real MCP stdio client does: one JSON object per line. */
export function parseNdjson(text) {
  if (!text) return [];
  if (!text.endsWith('\n')) throw new Error(`stdout does not end with a newline: ${JSON.stringify(text.slice(-40))}`);
  if (/Content-Length/i.test(text)) throw new Error('stdout contains Content-Length framing');
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * Start the bridge in-process. Returns handles for writing stdin and reading stdout/stderr.
 * stdout and stderr are always read as newline-delimited text.
 */
export function startBridge({ argv, fetchImpl, signal, eofGraceMs, timeoutMs } = {}) {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = '';
  let err = '';
  stdout.on('data', (chunk) => { out += chunk.toString('utf8'); });
  stderr.on('data', (chunk) => { err += chunk.toString('utf8'); });
  const done = runBridge({ stdin, stdout, stderr, argv, fetchImpl, signal, eofGraceMs, timeoutMs });
  return {
    stdin,
    done,
    get out() { return out; },
    get err() { return err; },
    get messages() { return parseNdjson(out); },
    send(message) { stdin.write(`${JSON.stringify(message)}\n`); },
    end() { stdin.end(); },
  };
}

export async function waitFor(predicate, ms = 5000, label = 'condition') {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > ms) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** The initialize result can reach stdout before notifications/initialized is POSTed. */
export async function waitForInitialized(mock, ms = 5000) {
  await waitFor(
    () => mock.requests.some((request) => request.body?.method === 'notifications/initialized'),
    ms,
    'notifications/initialized posted',
  );
}

export const INIT = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } },
};
export const INITIALIZED = { jsonrpc: '2.0', method: 'notifications/initialized' };
