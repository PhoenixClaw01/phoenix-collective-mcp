import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Readable, PassThrough } from 'node:stream';
import { test } from 'node:test';
import {
  DEFAULT_USER_AGENT,
  PACKAGE_VERSION,
  SERVERS,
  encodeStdio,
  extractMessages,
  flushRest,
  helpText,
  parseArgs,
  parseSse,
  postMessage,
  runBridge,
} from '../src/bridge.js';

test('parseArgs defaults to the Collective endpoint and the npx User-Agent', () => {
  const options = parseArgs([]);
  assert.equal(options.server, 'collective');
  assert.equal(options.url, SERVERS.collective);
  assert.equal(options.userAgent, `phoenix-collective-mcp-npx/${PACKAGE_VERSION}`);
  assert.equal(options.userAgent, DEFAULT_USER_AGENT);
  assert.equal(options.help, false);
});

test('parseArgs --server sa points at the Star Atlas node', () => {
  assert.equal(parseArgs(['--server', 'sa']).url, SERVERS.sa);
  assert.equal(parseArgs(['--server=star-atlas']).server, 'sa');
});

test('parseArgs rejects an unknown server or flag', () => {
  assert.throws(() => parseArgs(['--server', 'prod']), /Unknown --server/);
  assert.throws(() => parseArgs(['--token', 'secret']), /Unknown argument/);
});

test('parseSse reads one or more event: message blocks', () => {
  const text = [
    'event: message',
    'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    '',
    'event: message',
    'data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"n":1}}',
    '',
  ].join('\n');
  const messages = parseSse(text);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].id, 1);
  assert.equal(messages[0].result.ok, true);
  assert.equal(messages[1].method, 'notifications/progress');
});

test('extractMessages reads Content-Length frames and leftover NDJSON', () => {
  const first = { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} };
  const second = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };
  const buffer = `${encodeStdio(first)}${JSON.stringify(second)}\n`;
  const { messages, rest } = extractMessages(buffer);
  assert.deepEqual(messages, [first, second]);
  assert.equal(rest, '');
  assert.deepEqual(flushRest(''), []);
});

test('help text names both remotes and that no secrets are needed', () => {
  const text = helpText();
  assert.match(text, /phoenix-collective.app\/api\/mcp/);
  assert.match(text, /sa-ecosystem-node-dashboard.vercel.app\/api\/mcp/);
  assert.match(text, /No sign-in, API key, or environment variable/);
  assert.doesNotMatch(text, /phoenix-mcp-smoke/);
});

function listen(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/mcp` });
    });
  });
}

test('postMessage parses SSE, records Mcp-Session-Id, and sends it on the next call', async () => {
  const seen = [];
  const { server, url } = await listen((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({
        ua: req.headers['user-agent'],
        session: req.headers['mcp-session-id'] || null,
        accept: req.headers.accept,
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Mcp-Session-Id': 'sess-1',
      });
      res.end('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n\n');
    });
  });
  try {
    const first = await postMessage({
      url,
      message: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      userAgent: 'test-agent/1',
    });
    assert.equal(first.ok, true);
    assert.equal(first.sessionId, 'sess-1');
    assert.deepEqual(first.messages[0].result, { tools: [] });
    const second = await postMessage({
      url,
      message: { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      sessionId: first.sessionId,
      userAgent: 'test-agent/1',
    });
    assert.equal(second.ok, true);
    assert.equal(seen.length, 2);
    assert.equal(seen[0].session, null);
    assert.equal(seen[1].session, 'sess-1');
    assert.equal(seen[0].ua, 'test-agent/1');
    assert.match(seen[0].accept, /text\/event-stream/);
    assert.match(seen[0].accept, /application\/json/);
  } finally {
    server.close();
  }
});

test('postMessage parses a JSON body and surfaces a clean remote error', async () => {
  let n = 0;
  const { server, url } = await listen((req, res) => {
    n += 1;
    if (n === 1) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }));
      return;
    }
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    res.end('temporary issue');
  });
  try {
    const ok = await postMessage({
      url,
      message: { jsonrpc: '2.0', id: 1, method: 'ping' },
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.messages[0].result.ok, true);
    const fail = await postMessage({
      url,
      message: { jsonrpc: '2.0', id: 2, method: 'ping' },
    });
    assert.equal(fail.ok, false);
    assert.equal(fail.status, 503);
    assert.match(fail.error, /503/);
    assert.match(fail.error, /temporary issue/);
  } finally {
    server.close();
  }
});

test('runBridge proxies a request over stdio and writes a JSON-RPC error on a failed POST', async () => {
  const { server, url } = await listen((req, res) => {
    if (req.method === 'DELETE') {
      res.writeHead(200);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Mcp-Session-Id': 'abc',
    });
    res.end('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26"}}\n\n');
  });
  const stdin = Readable.from([encodeStdio({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })]);
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = '';
  stdout.on('data', (chunk) => {
    out += chunk.toString();
  });
  try {
    const code = await runBridge({
      stdin,
      stdout,
      stderr,
      argv: ['--url', url, '--user-agent', 'test-agent/1'],
    });
    assert.equal(code, 0);
    const { messages } = extractMessages(out);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].result.protocolVersion, '2025-03-26');
  } finally {
    server.close();
  }

  const down = Readable.from([encodeStdio({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} })]);
  const downOut = new PassThrough();
  const downErr = new PassThrough();
  let errText = '';
  let downText = '';
  downErr.on('data', (chunk) => {
    errText += chunk.toString();
  });
  downOut.on('data', (chunk) => {
    downText += chunk.toString();
  });
  const code = await runBridge({
    stdin: down,
    stdout: downOut,
    stderr: downErr,
    argv: ['--url', 'http://127.0.0.1:1/mcp'],
  });
  assert.equal(code, 0);
  assert.match(errText, /^phoenix-collective-mcp: Failed to reach /);
  const { messages } = extractMessages(downText);
  assert.equal(messages[0].id, 9);
  assert.equal(messages[0].error.code, -32000);
});
