import assert from 'node:assert/strict';
import { Readable, PassThrough } from 'node:stream';
import { test } from 'node:test';
import {
  DEFAULT_USER_AGENT,
  PACKAGE_VERSION,
  SERVERS,
  SseParser,
  encodeStdio,
  extractMessages,
  flushRest,
  helpText,
  parseArgs,
  parseSse,
  postMessage,
  runBridge,
} from '../src/bridge.js';
import { listen, parseNdjson, readJson, sse } from './support.js';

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

test('SseParser handles CRLF, split chunks, comments and multi-line data', () => {
  const parser = new SseParser();
  const whole = ': keep-alive\r\nevent: message\r\ndata: {"a":\r\ndata: 1}\r\n\r\ndata: {"b":2}\r\n\r\n';
  const seen = [];
  for (const ch of whole) seen.push(...parser.push(ch)); // one character at a time
  seen.push(...parser.end());
  assert.deepEqual(seen, [{ a: 1 }, { b: 2 }]);
});

test('help text names both remotes, the framing, and that no secrets are needed', () => {
  const text = helpText();
  assert.match(text, /phoenix-collective.app\/api\/mcp/);
  assert.match(text, /sa-ecosystem-node-dashboard.vercel.app\/api\/mcp/);
  assert.match(text, /No sign-in, API key, or environment variable/);
  assert.match(text, /one JSON object followed by a newline/);
  assert.doesNotMatch(text, /phoenix-mcp-smoke/);
});

// Fix 1: newline-delimited JSON on stdout; byte-accurate input framing ---------------------

test('encodeStdio is newline-delimited JSON with no Content-Length', () => {
  const message = { jsonrpc: '2.0', id: 1, result: { text: 'café ☕ 😀' } };
  assert.equal(encodeStdio(message), `${JSON.stringify(message)}\n`);
  assert.doesNotMatch(encodeStdio(message), /Content-Length/i);
  assert.equal(encodeStdio(message).split('\n').length, 2);
});

test('extractMessages reads Content-Length frames by bytes (é round-trips)', () => {
  const first = { jsonrpc: '2.0', id: 1, method: 'x', params: { s: 'é' } };
  const body = JSON.stringify(first);
  assert.ok(Buffer.byteLength(body) > body.length);
  const frame = Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`, 'utf8');
  const { messages, rest, errors } = extractMessages(frame);
  assert.deepEqual(messages, [first]);
  assert.equal(rest.length, 0);
  assert.deepEqual(errors, []);
});

test('extractMessages reads newline JSON with é and mixed framings', () => {
  const a = { jsonrpc: '2.0', id: 1, method: 'a', params: { s: 'é' } };
  const b = { jsonrpc: '2.0', id: 2, method: 'b', params: { s: '😀' } };
  const c = { jsonrpc: '2.0', id: 3, method: 'c' };
  const bodyB = JSON.stringify(b);
  const input = Buffer.from(
    `${JSON.stringify(a)}\n`
    + `Content-Length: ${Buffer.byteLength(bodyB)}\r\n\r\n${bodyB}`
    + `${JSON.stringify(c)}\r\n`,
  );
  const { messages, rest } = extractMessages(input);
  assert.deepEqual(messages, [a, b, c]);
  assert.equal(rest.length, 0);
});

test('extractMessages is stable when bytes arrive one at a time', () => {
  const a = { jsonrpc: '2.0', id: 1, method: 'a', params: { s: 'éé' } };
  const bodyB = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'b', params: { s: 'ü' } });
  const bytes = Buffer.from(`${JSON.stringify(a)}\nContent-Length: ${Buffer.byteLength(bodyB)}\r\n\r\n${bodyB}`);
  let buffer = Buffer.alloc(0);
  const seen = [];
  for (const byte of bytes) {
    buffer = Buffer.concat([buffer, Buffer.from([byte])]);
    const extracted = extractMessages(buffer);
    buffer = extracted.rest;
    seen.push(...extracted.messages);
  }
  assert.equal(seen.length, 2);
  assert.equal(seen[0].params.s, 'éé');
  assert.equal(seen[1].params.s, 'ü');
});

test('extractMessages skips bad lines and reports them', () => {
  const { messages, errors } = extractMessages('{"jsonrpc":"2.0","id":1,"method":"ok"}\nnot json\n{broken\n');
  assert.equal(messages.length, 1);
  assert.equal(errors.length, 2);
  assert.deepEqual(flushRest(''), []);
});

test('runBridge: both input framings round-trip é and stdout is parseable newline JSON', async () => {
  const seen = [];
  const { close, url } = await listen(async (req, res) => {
    const body = await readJson(req);
    seen.push(body);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end(sse({ jsonrpc: '2.0', id: body.id, result: { echo: body.params.s } }));
  });
  try {
    const framed = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'echo', params: { s: 'é' } });
    const lined = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'echo', params: { s: 'é' } });
    const stdin = Readable.from([
      Buffer.from(`Content-Length: ${Buffer.byteLength(framed)}\r\n\r\n${framed}`),
      Buffer.from(`${lined}\n`),
    ]);
    const stdout = new PassThrough();
    let out = '';
    stdout.on('data', (chunk) => { out += chunk.toString('utf8'); });
    await runBridge({ stdin, stdout, stderr: new PassThrough(), argv: ['--url', url] });
    const messages = parseNdjson(out);
    assert.deepEqual(messages.map((m) => m.result.echo).sort(), ['é', 'é']);
    assert.deepEqual(seen.map((m) => m.params.s), ['é', 'é']);
  } finally {
    close();
  }
});

// postMessage ----------------------------------------------------------------------------

test('postMessage parses SSE, records Mcp-Session-Id, and sends it on the next call', async () => {
  const seen = [];
  const { close, url } = await listen(async (req, res) => {
    seen.push({
      ua: req.headers['user-agent'],
      session: req.headers['mcp-session-id'] || null,
      accept: req.headers.accept,
      body: await readJson(req),
    });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 'sess-1' });
    res.end(sse({ jsonrpc: '2.0', id: 1, result: { tools: [] } }));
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
    close();
  }
});

test('postMessage parses a JSON body and surfaces a clean remote error', async () => {
  let n = 0;
  const { close, url } = await listen((req, res) => {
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
    const ok = await postMessage({ url, message: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    assert.equal(ok.ok, true);
    assert.equal(ok.messages[0].result.ok, true);
    const fail = await postMessage({ url, message: { jsonrpc: '2.0', id: 2, method: 'ping' } });
    assert.equal(fail.ok, false);
    assert.equal(fail.status, 503);
    assert.match(fail.error, /503/);
    assert.match(fail.error, /temporary issue/);
  } finally {
    close();
  }
});

test('runBridge proxies a request and writes a JSON-RPC error when the remote is unreachable', async () => {
  const { close, url } = await listen((req, res) => {
    if (req.method === 'DELETE') {
      res.writeHead(200);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 'abc' });
    res.end(sse({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26' } }));
  });
  const stdin = Readable.from([encodeStdio({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })]);
  const stdout = new PassThrough();
  let out = '';
  stdout.on('data', (chunk) => { out += chunk.toString(); });
  try {
    const code = await runBridge({
      stdin, stdout, stderr: new PassThrough(), argv: ['--url', url, '--user-agent', 'test-agent/1'],
    });
    assert.equal(code, 0);
    const messages = parseNdjson(out);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].result.protocolVersion, '2025-03-26');
  } finally {
    close();
  }

  const downOut = new PassThrough();
  const downErr = new PassThrough();
  let errText = '';
  let downText = '';
  downErr.on('data', (chunk) => { errText += chunk.toString(); });
  downOut.on('data', (chunk) => { downText += chunk.toString(); });
  const code = await runBridge({
    stdin: Readable.from([encodeStdio({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} })]),
    stdout: downOut,
    stderr: downErr,
    argv: ['--url', 'http://127.0.0.1:1/mcp'],
  });
  assert.equal(code, 0);
  assert.match(errText, /^phoenix-collective-mcp: Failed to reach /);
  const messages = parseNdjson(downText);
  assert.equal(messages[0].id, 9);
  assert.equal(messages[0].error.code, -32000);
});
