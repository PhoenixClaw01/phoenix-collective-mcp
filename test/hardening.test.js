import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { helpText, parseArgs, postMessage, validateUrl } from '../src/bridge.js';
import {
  INIT, INITIALIZED, listen, parseNdjson, readJson, sse, startBridge, waitFor, waitForInitialized,
} from './support.js';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'phoenix-collective-mcp.js');

/** A small stateful mock MCP server that records every request. */
function mockServer({ onPost, onInitialize, protocolVersion = '2025-06-18' } = {}) {
  const requests = [];
  const sessions = new Set();
  let counter = 0;
  const state = { requests, sessions, dead: new Set() };
  const ready = listen(async (req, res) => {
    const session = req.headers['mcp-session-id'] || null;
    const protocol = req.headers['mcp-protocol-version'] || null;
    const body = req.method === 'POST' ? await readJson(req) : null;
    const record = { method: req.method, session, protocol, body };
    requests.push(record);
    if (req.method === 'DELETE') {
      res.writeHead(200);
      res.end();
      return;
    }
    if (session && state.dead.has(session)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Session not found' } }));
      return;
    }
    if (body.method === 'initialize') {
      if (onInitialize) {
        const skip = await onInitialize(req, res, record);
        if (skip) return;
      }
      counter += 1;
      const id = `S${counter}`;
      sessions.add(id);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': id });
      res.end(sse({ jsonrpc: '2.0', id: body.id, result: { protocolVersion, serverInfo: { name: 'mock' } } }));
      return;
    }
    if (onPost && (await onPost(req, res, record))) return;
    if (body.id === undefined) {
      res.writeHead(202);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end(sse({ jsonrpc: '2.0', id: body.id, result: { ok: true, method: body.method } }));
  });
  return ready.then((h) => Object.assign(state, h));
}

// Fix 2 -----------------------------------------------------------------------------------

test('fix 2: MCP-Protocol-Version is the negotiated result version, on every call after initialize incl. DELETE, never on initialize', async () => {
  const mock = await mockServer();
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT); // client asks 2025-03-26, server negotiates 2025-06-18
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    bridge.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'x' } });
    await waitFor(() => bridge.messages.length >= 3, 5000, 'three responses');
    bridge.end();
    assert.equal(await bridge.done, 0);

    const [init, ...rest] = mock.requests;
    assert.equal(init.body.method, 'initialize');
    assert.equal(init.protocol, null);
    assert.equal(init.session, null);
    assert.ok(rest.length >= 4);
    for (const request of rest) {
      assert.equal(request.protocol, '2025-06-18', JSON.stringify(request));
      assert.equal(request.session, 'S1');
    }
    assert.equal(rest.at(-1).method, 'DELETE');
    assert.equal(mock.requests.filter((r) => r.body?.method === 'initialize').length, 1);
  } finally {
    mock.close();
  }
});

test('fix 2: postMessage never sends the protocol header on initialize', async () => {
  const mock = await mockServer();
  try {
    await postMessage({ url: mock.url, message: INIT, protocolVersion: '2025-06-18' });
    await postMessage({
      url: mock.url, message: { jsonrpc: '2.0', id: 5, method: 'ping' }, protocolVersion: '2025-06-18',
    });
    assert.equal(mock.requests[0].protocol, null);
    assert.equal(mock.requests[1].protocol, '2025-06-18');
  } finally {
    mock.close();
  }
});

// Fix 3 -----------------------------------------------------------------------------------

test('fix 3: a 404 for a known session drops it, silently re-initializes, and retries the request once', async () => {
  const mock = await mockServer();
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    await waitFor(() => bridge.messages.length >= 1, 5000, 'initialize result');
    await waitForInitialized(mock);
    mock.dead.add('S1'); // server forgets the session
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await waitFor(() => bridge.messages.length >= 2, 5000, 'retried result');
    bridge.end();
    await bridge.done;

    const stdout = bridge.messages;
    assert.equal(stdout.length, 2, `only the client-visible results are written: ${JSON.stringify(stdout)}`);
    assert.equal(stdout[0].id, 1);
    assert.equal(stdout[1].id, 2);
    assert.equal(stdout[1].result.method, 'tools/list');
    assert.doesNotMatch(bridge.out, /serverInfo[\s\S]*serverInfo/); // initialize result written once

    const seq = mock.requests.map((r) => `${r.method}:${r.body?.method ?? ''}:${r.session ?? '-'}:${r.protocol ?? '-'}`);
    assert.deepEqual(seq, [
      'POST:initialize:-:-',
      'POST:notifications/initialized:S1:2025-06-18',
      'POST:tools/list:S1:2025-06-18', // 404
      'POST:initialize:-:-', // original initialize again: no session, no protocol header
      'POST:notifications/initialized:S2:2025-06-18',
      'POST:tools/list:S2:2025-06-18', // retried exactly once
      'DELETE::S2:2025-06-18',
    ]);
    assert.deepEqual(mock.requests[3].body, INIT);
    assert.match(bridge.err, /404/);
  } finally {
    mock.close();
  }
});

test('fix 3: the retry happens only once; a second 404 becomes a JSON-RPC error', async () => {
  const mock = await mockServer({
    onPost: (req, res, record) => {
      if (record.body.method === 'tools/list') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('gone');
        return true;
      }
      return false;
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await waitFor(() => bridge.messages.length >= 2, 5000, 'error reply');
    bridge.end();
    await bridge.done;
    const reply = bridge.messages.find((m) => m.id === 2);
    assert.equal(reply.error.code, -32000);
    assert.equal(mock.requests.filter((r) => r.body?.method === 'tools/list').length, 2);
    assert.equal(mock.requests.filter((r) => r.body?.method === 'initialize').length, 2);
  } finally {
    mock.close();
  }
});

test('fix 3: postMessage returns a null session on 404 and a session id otherwise', async () => {
  const mock = await mockServer();
  try {
    mock.dead.add('gone');
    const dead = await postMessage({
      url: mock.url, message: { jsonrpc: '2.0', id: 1, method: 'ping' }, sessionId: 'gone',
    });
    assert.equal(dead.status, 404);
    assert.equal(dead.notFound, true);
    assert.equal(dead.sessionId, null);
    const none = await postMessage({ url: mock.url, message: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    assert.equal(none.sessionId, null); // not undefined, not ''
    const init = await postMessage({ url: mock.url, message: INIT });
    assert.equal(init.sessionId, 'S1');
  } finally {
    mock.close();
  }
});

test('fix 3: a 404 without a session id is an ordinary error (no re-initialize)', async () => {
  const { close, url } = await listen(async (req, res) => {
    await readJson(req);
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('nope');
  });
  try {
    const bridge = startBridge({ argv: ['--url', url] });
    bridge.send({ jsonrpc: '2.0', id: 1, method: 'ping' });
    await waitFor(() => bridge.messages.length >= 1);
    bridge.end();
    await bridge.done;
    assert.equal(bridge.messages[0].error.code, -32000);
    assert.match(bridge.messages[0].error.message, /404/);
  } finally {
    close();
  }
});

// Fix 4 -----------------------------------------------------------------------------------

test('fix 4: JSON-RPC arrays are rejected locally, one -32000 error per element with an id', async () => {
  const mock = await mockServer();
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.stdin.write(`${JSON.stringify([
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/x' },
      { jsonrpc: '2.0', id: 'b', method: 'ping' },
    ])}\n`);
    bridge.end();
    await bridge.done;
    const messages = bridge.messages;
    assert.equal(messages.length, 2);
    assert.deepEqual(messages.map((m) => m.id), [1, 'b']);
    for (const m of messages) {
      assert.equal(m.error.code, -32000);
      assert.match(m.error.message, /batch/i);
    }
    assert.equal(mock.requests.length, 0, 'nothing is sent to the remote');
    assert.match(bridge.err, /batch/i);
  } finally {
    mock.close();
  }
});

// Fix 5 -----------------------------------------------------------------------------------

test('fix 5: validateUrl allows https public hosts and http loopback only', () => {
  for (const ok of [
    'https://phoenix-collective.app/api/mcp',
    'https://sa-ecosystem-node-dashboard.vercel.app/api/mcp',
    'https://example.com:8443/mcp',
    'https://8.8.8.8/mcp',
    'https://[2606:4700:4700::1111]/mcp',
    'http://localhost:3000/mcp',
    'http://LOCALHOST/mcp',
    'http://127.0.0.1:8080/mcp',
    'http://127.5.6.7/mcp',
    'http://[::1]:8080/mcp',
  ]) {
    assert.equal(typeof validateUrl(ok), 'string', ok);
    assert.equal(parseArgs(['--url', ok]).url, new URL(ok).toString());
  }
});

test('fix 5: validateUrl refuses credentials, odd schemes, plain http, and non-public hosts', () => {
  const refused = [
    'http://example.com/mcp',
    'http://8.8.8.8/mcp',
    'https://user:pw@example.com/mcp',
    'https://user@example.com/mcp',
    'http://user:pw@localhost/mcp',
    'ftp://example.com/mcp',
    'file:///etc/passwd',
    'ws://localhost/mcp',
    'javascript:alert(1)',
    'not a url',
    // link-local
    'https://169.254.169.254/latest/meta-data',
    'http://169.254.0.1/',
    'https://[fe80::1]/mcp',
    'https://[febf::1]/mcp',
    // private
    'https://10.0.0.1/mcp',
    'https://10.255.255.255/mcp',
    'https://172.16.0.1/mcp',
    'https://172.31.255.255/mcp',
    'https://192.168.1.10/mcp',
    'https://[fc00::1]/mcp',
    'https://[fd12:3456::1]/mcp',
    // CGNAT, unspecified
    'https://100.64.0.1/mcp',
    'https://100.127.255.254/mcp',
    'https://0.0.0.0/mcp',
    'http://0.0.0.0:8080/mcp',
    'https://[::]/mcp',
    // metadata and internal names
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://METADATA.GOOGLE.INTERNAL./x',
    'https://printer.local/mcp',
    'https://intranet/mcp',
    // numeric tricks that URL() normalizes to the same address
    'https://2130706433.nip/mcp'.replace('2130706433.nip', '0x0a000001'),
    'https://3232235777/mcp',
    // IPv4-mapped IPv6
    'https://[::ffff:10.0.0.1]/mcp',
    'https://[::ffff:169.254.169.254]/mcp',
  ];
  for (const url of refused) {
    assert.throws(() => validateUrl(url), /Refused --url|Invalid --url/, url);
    assert.throws(() => parseArgs(['--url', url]), /Refused --url|Invalid --url/, url);
  }
  // 172.15 and 172.32 are outside 172.16/12, 100.63 and 100.128 outside 100.64/10
  for (const url of ['https://172.15.0.1/', 'https://172.32.0.1/', 'https://100.63.0.1/', 'https://100.128.0.1/']) {
    assert.equal(typeof validateUrl(url), 'string', url);
  }
});

test('fix 5: the credential error never echoes the secret; help documents the rules', () => {
  try {
    validateUrl('https://admin:hunter2@example.com/mcp');
    assert.fail('should refuse');
  } catch (error) {
    assert.doesNotMatch(error.message, /hunter2|admin/);
  }
  const text = helpText();
  assert.match(text, /https to a public/);
  assert.match(text, /localhost, ::1 and/);
  assert.match(text, /127\.0\.0\.0\/8/);
});

test('fix 5: redirects are not followed', async () => {
  const { close, url } = await listen((req, res) => {
    res.writeHead(307, { Location: 'http://169.254.169.254/latest/meta-data' });
    res.end();
  });
  try {
    const result = await postMessage({ url, message: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    assert.equal(result.ok, false);
    assert.match(result.error, /Failed to reach/);
  } finally {
    close();
  }
});

// Fix 6 -----------------------------------------------------------------------------------

test('fix 6: an abort signal cancels in-flight POSTs, ends stdin, and sends DELETE with the protocol header', async () => {
  let hangClosed = false;
  const mock = await mockServer({
    onPost: (req, res, record) => {
      if (record.body.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(sse({ jsonrpc: '2.0', method: 'notifications/progress', params: { n: 1 } }));
        res.on('close', () => { hangClosed = true; });
        return true; // never ends
      }
      return false;
    },
  });
  try {
    const controller = new AbortController();
    const bridge = startBridge({ argv: ['--url', mock.url], signal: controller.signal });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'slow' } });
    await waitFor(() => bridge.messages.some((m) => m.method === 'notifications/progress'), 5000, 'progress');
    const started = Date.now();
    controller.abort();
    assert.equal(await bridge.done, 0);
    assert.ok(Date.now() - started < 2000);
    assert.equal(bridge.stdin.destroyed, true, 'stdin is destroyed');
    await waitFor(() => hangClosed, 3000, 'server sees the aborted POST close');
    const last = mock.requests.at(-1);
    assert.equal(last.method, 'DELETE');
    assert.equal(last.session, 'S1');
    assert.equal(last.protocol, '2025-06-18');
    assert.equal(bridge.messages.some((m) => m.id === 2), false, 'no error reply is written during shutdown');
  } finally {
    mock.close();
  }
});

test('fix 6: on stdin EOF started work finishes, a POST still open after the grace period is aborted', async () => {
  let hangClosed = false;
  const mock = await mockServer({
    onPost: (req, res, record) => {
      if (record.body.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(': open\n\n');
        res.on('close', () => { hangClosed = true; });
        return true;
      }
      return false;
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url], eofGraceMs: 150 });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); // quick: must finish
    bridge.send({ jsonrpc: '2.0', id: 3, method: 'tools/call' }); // hangs: must be aborted
    bridge.end();
    const started = Date.now();
    assert.equal(await bridge.done, 0);
    const took = Date.now() - started;
    assert.ok(took >= 100 && took < 3000, `took ${took}ms`);
    assert.ok(bridge.messages.some((m) => m.id === 2 && m.result), 'work already read finished');
    const aborted = bridge.messages.find((m) => m.id === 3);
    assert.equal(aborted.error.code, -32000);
    await waitFor(() => hangClosed, 3000, 'hung POST closed');
    assert.equal(mock.requests.at(-1).method, 'DELETE');
  } finally {
    mock.close();
  }
});

async function runBin(args, { afterInit } = {}) {
  const child = spawn(process.execPath, [BIN, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (c) => { out += c.toString('utf8'); });
  child.stderr.on('data', (c) => { err += c.toString('utf8'); });
  return { child, get out() { return out; }, get err() { return err; } };
}

for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`fix 6: ${signal} makes the real bin DELETE the session and exit ${code}`, async () => {
    let hangClosed = false;
    const mock = await mockServer({
      onPost: (req, res, record) => {
        if (record.body.method === 'tools/call') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(': open\n\n');
          res.on('close', () => { hangClosed = true; });
          return true;
        }
        return false;
      },
    });
    try {
      const run = await runBin(['--url', mock.url, '--user-agent', 'phoenix-mcp-smoke']);
      const send = (m) => run.child.stdin.write(`${JSON.stringify(m)}\n`);
      send(INIT);
      send(INITIALIZED);
      await waitFor(() => parseNdjson(run.out).length >= 1, 5000, 'init result');
      send({ jsonrpc: '2.0', id: 2, method: 'tools/call' });
      await waitFor(() => mock.requests.some((r) => r.body?.method === 'tools/call'), 5000, 'hung call');
      run.child.kill(signal);
      const [exitCode] = await Promise.race([
        once(run.child, 'exit'),
        new Promise((_, reject) => setTimeout(() => reject(new Error('bin did not exit')), 5000)),
      ]);
      assert.equal(exitCode, code);
      assert.equal(hangClosed, true);
      const del = mock.requests.at(-1);
      assert.equal(del.method, 'DELETE');
      assert.equal(del.session, 'S1');
      assert.equal(del.protocol, '2025-06-18');
    } finally {
      mock.close();
    }
  });
}

test('fix 6: the real bin exits by itself on stdin EOF, aborting a POST that is still open after 1s', async () => {
  const mock = await mockServer({
    onPost: (req, res, record) => {
      if (record.body.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(': open\n\n');
        return true;
      }
      return false;
    },
  });
  try {
    const run = await runBin(['--url', mock.url]);
    const send = (m) => run.child.stdin.write(`${JSON.stringify(m)}\n`);
    send(INIT);
    send(INITIALIZED);
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call' });
    await waitFor(() => mock.requests.some((r) => r.body?.method === 'tools/call'), 5000);
    const started = Date.now();
    run.child.stdin.end();
    const [exitCode] = await Promise.race([
      once(run.child, 'exit'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('bin did not exit')), 6000)),
    ]);
    const took = Date.now() - started;
    assert.equal(exitCode, 0);
    assert.ok(took >= 900 && took < 4000, `took ${took}ms`);
    assert.equal(mock.requests.at(-1).method, 'DELETE');
    const lines = parseNdjson(run.out);
    assert.equal(lines.find((m) => m.id === 2).error.code, -32000);
  } finally {
    mock.close();
  }
});

test('fix 6: the real bin refuses a bad --url on stderr and exits 1', async () => {
  const run = await runBin(['--url', 'http://169.254.169.254/']);
  const [exitCode] = await once(run.child, 'exit');
  assert.equal(exitCode, 1);
  assert.match(run.err, /Refused --url/);
  assert.equal(run.out, '');
});

// Fix 7 -----------------------------------------------------------------------------------

test('fix 7: SSE events reach stdout as they arrive and the body is cancelled once the response is seen', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let streamClosed = false;
  const mock = await mockServer({
    onPost: async (req, res, record) => {
      if (record.body.method !== 'tools/call') return false;
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(sse({ jsonrpc: '2.0', method: 'notifications/progress', params: { n: 1 } }));
      await gate;
      res.write(sse({ jsonrpc: '2.0', id: record.body.id, result: { done: true } }));
      res.on('close', () => { streamClosed = true; });
      return true; // leaves the stream open on purpose
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/call' });
    await waitFor(() => bridge.messages.some((m) => m.method === 'notifications/progress'), 5000, 'early event');
    assert.equal(bridge.messages.some((m) => m.id === 2), false, 'response has not been sent yet');
    release();
    await waitFor(() => bridge.messages.some((m) => m.id === 2 && m.result?.done), 5000, 'response');
    await waitFor(() => streamClosed, 3000, 'bridge cancelled the open body');
    bridge.end();
    await bridge.done;
  } finally {
    mock.close();
  }
});

test('fix 7: client responses are POSTed at once while a POST stream is open', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const mock = await mockServer({
    onPost: async (req, res, record) => {
      if (record.body.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(sse({ jsonrpc: '2.0', id: 'srv-1', method: 'sampling/createMessage', params: {} }));
        await gate; // the tool is blocked on the client's answer
        res.end(sse({ jsonrpc: '2.0', id: record.body.id, result: { answered: true } }));
        return true;
      }
      return false;
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/call' });
    await waitFor(() => bridge.messages.some((m) => m.id === 'srv-1'), 5000, 'server request on stdout');
    bridge.send({ jsonrpc: '2.0', id: 'srv-1', result: { role: 'assistant' } });
    await waitFor(
      () => mock.requests.some((r) => r.body?.id === 'srv-1' && r.body.result),
      3000,
      'client response POSTed while stream is open',
    );
    assert.equal(bridge.messages.some((m) => m.id === 2), false, 'tool call is still running');
    release();
    await waitFor(() => bridge.messages.some((m) => m.id === 2 && m.result?.answered), 5000, 'final response');
    bridge.end();
    await bridge.done;
  } finally {
    mock.close();
  }
});

test('fix 7: a timeout keeps events that already arrived and then reports an error', async () => {
  const mock = await mockServer({
    onPost: (req, res, record) => {
      if (record.body.method !== 'tools/call') return false;
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(sse({ jsonrpc: '2.0', method: 'notifications/progress', params: { n: 7 } }));
      return true; // then silence
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url], timeoutMs: 300 });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/call' });
    await waitFor(() => bridge.messages.some((m) => m.id === 2), 5000, 'timeout reply');
    bridge.end();
    await bridge.done;
    const progress = bridge.messages.find((m) => m.method === 'notifications/progress');
    assert.equal(progress.params.n, 7);
    const error = bridge.messages.find((m) => m.id === 2);
    assert.match(error.error.message, /timed out/);
  } finally {
    mock.close();
  }
});

test('fix 7: postMessage without a response id on the stream reports it', async () => {
  const mock = await mockServer({
    onPost: (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(sse({ jsonrpc: '2.0', method: 'notifications/message', params: {} }));
      return true;
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await waitFor(() => bridge.messages.some((m) => m.id === 2 && m.error));
    bridge.end();
    await bridge.done;
    assert.match(bridge.messages.find((m) => m.id === 2).error.message, /without answering/);
  } finally {
    mock.close();
  }
});

// Fix 8 -----------------------------------------------------------------------------------

test('fix 8: a non-2xx JSON-RPC error body is passed through, using the request id when the body id is null', async () => {
  const bodies = [
    { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Bad Request: missing header' } },
    { jsonrpc: '2.0', id: 'own', error: { code: -32602, message: 'Invalid params', data: { x: 1 } } },
  ];
  let n = 0;
  const { close, url } = await listen(async (req, res) => {
    await readJson(req);
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(bodies[n++]));
  });
  try {
    const bridge = startBridge({ argv: ['--url', url] });
    bridge.send({ jsonrpc: '2.0', id: 41, method: 'tools/list' });
    await waitFor(() => bridge.messages.length >= 1);
    bridge.send({ jsonrpc: '2.0', id: 42, method: 'tools/list' });
    await waitFor(() => bridge.messages.length >= 2);
    bridge.end();
    await bridge.done;
    const [first, second] = bridge.messages;
    assert.deepEqual(first, { jsonrpc: '2.0', id: 41, error: { code: -32600, message: 'Bad Request: missing header' } });
    assert.deepEqual(second, bodies[1]);
    assert.match(bridge.err, /^phoenix-collective-mcp: Remote .* responded 400/m);
  } finally {
    close();
  }
});

test('fix 8: a non-2xx body that is not JSON-RPC is still wrapped as -32000', async () => {
  const { close, url } = await listen(async (req, res) => {
    await readJson(req);
    res.writeHead(502, { 'Content-Type': 'text/html' });
    res.end('<html>Bad gateway</html>');
  });
  try {
    const bridge = startBridge({ argv: ['--url', url] });
    bridge.send({ jsonrpc: '2.0', id: 5, method: 'ping' });
    await waitFor(() => bridge.messages.length >= 1);
    bridge.end();
    await bridge.done;
    assert.equal(bridge.messages[0].id, 5);
    assert.equal(bridge.messages[0].error.code, -32000);
    assert.match(bridge.messages[0].error.message, /502/);
  } finally {
    close();
  }
});

test('fix 8: no reply is written for a failed notification', async () => {
  const { close, url } = await listen(async (req, res) => {
    await readJson(req);
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'bad' } }));
  });
  try {
    const bridge = startBridge({ argv: ['--url', url] });
    bridge.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} });
    bridge.end();
    await bridge.done;
    assert.equal(bridge.out, '');
    assert.match(bridge.err, /400/);
  } finally {
    close();
  }
});

// Re-review of 5a228fee ----------------------------------------------------------

test('rereview 1: a request arriving during 404 renewal waits and is sent on S2, not lost', async () => {
  let releaseRenewal;
  const renewalHeld = new Promise((resolve) => { releaseRenewal = resolve; });
  let initializeCount = 0;
  let secondInitializeArrived;
  const secondInitializeSeen = new Promise((resolve) => { secondInitializeArrived = resolve; });
  const mock = await mockServer({
    onInitialize: async () => {
      initializeCount += 1;
      if (initializeCount === 2) {
        secondInitializeArrived();
        await renewalHeld; // hold the silent re-initialize so ping arrives mid-renewal
      }
    },
  });
  try {
    const bridge = startBridge({ argv: ['--url', mock.url] });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    await waitFor(() => bridge.messages.length >= 1, 5000, 'initialize result');
    await waitForInitialized(mock);
    mock.dead.add('S1');
    bridge.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await secondInitializeSeen;
    // Renewal is in flight (second initialize held). A ping must not go out with no session.
    bridge.send({ jsonrpc: '2.0', id: 3, method: 'ping' });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const mid = mock.requests.filter((r) => r.body?.method === 'ping');
    assert.equal(mid.length, 0, `ping escaped mid-renewal: ${JSON.stringify(mid)}`);
    releaseRenewal();
    await waitFor(() => bridge.messages.some((m) => m.id === 3 && m.result), 5000, 'ping result');
    await waitFor(() => bridge.messages.some((m) => m.id === 2 && m.result), 5000, 'retried tools/list');
    bridge.end();
    await bridge.done;

    const pings = mock.requests.filter((r) => r.body?.method === 'ping');
    assert.equal(pings.length, 1, JSON.stringify(pings));
    assert.equal(pings[0].session, 'S2');
    assert.equal(pings[0].protocol, '2025-06-18');
    const pingReply = bridge.messages.find((m) => m.id === 3);
    assert.equal(pingReply.result.ok, true);
    const retried = mock.requests.filter((r) => r.body?.method === 'tools/list');
    assert.equal(retried.at(-1).session, 'S2');
    assert.equal(bridge.messages.filter((m) => m.id === 1).length, 1, 'silent re-initialize is not written to stdout');
  } finally {
    mock.close();
  }
});

test('rereview 2: ping then a client response in one chunk keep stdin order', async () => {
  const mock = await mockServer();
  const order = [];
  const fetchImpl = (input, init) => {
    if (init?.method === 'POST' && init.body) {
      const body = JSON.parse(init.body);
      order.push(body.method ?? `result:${body.id}`);
    }
    return fetch(input, init);
  };
  try {
    const bridge = startBridge({ argv: ['--url', mock.url], fetchImpl });
    bridge.send(INIT);
    bridge.send(INITIALIZED);
    await waitFor(() => bridge.messages.length >= 1, 5000, 'initialize result');
    await waitForInitialized(mock);
    // One write, two messages: a request then a client response. The response must not jump the ping.
    bridge.stdin.write([
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
      JSON.stringify({ jsonrpc: '2.0', id: 'srv-1', result: { role: 'assistant' } }),
    ].join('\n') + '\n');
    await waitFor(() => bridge.messages.some((m) => m.id === 2), 5000, 'ping reply');
    bridge.end();
    await bridge.done;
    const pingAt = order.indexOf('ping');
    const responseAt = order.indexOf('result:srv-1');
    assert.ok(pingAt !== -1 && responseAt !== -1, `order=${JSON.stringify(order)}`);
    assert.ok(pingAt < responseAt, `response jumped ping: ${JSON.stringify(order)}`);
    const pingReq = mock.requests.find((r) => r.body?.method === 'ping');
    const replyReq = mock.requests.find((r) => r.body?.id === 'srv-1' && r.body.result);
    assert.equal(pingReq.session, 'S1');
    assert.equal(replyReq.session, 'S1');
  } finally {
    mock.close();
  }
});

test('rereview 3: IPv4-compatible ::/96 addresses are not classed as public', () => {
  for (const url of [
    'https://[::10.0.0.1]/mcp',
    'https://[::c0a8:1]/mcp',
    'https://[::a00:1]/mcp',
    'https://[::c0a8:1]/',
    'http://[::10.0.0.1]/mcp',
    'https://[::ffff:10.0.0.1]/mcp',
  ]) {
    assert.throws(() => validateUrl(url), /Refused --url/, url);
  }
  // A public IPv4-compatible address is still public (and allowed on https only).
  assert.equal(typeof validateUrl('https://[::808:808]/mcp'), 'string');
  assert.throws(() => validateUrl('http://[::808:808]/mcp'), /http is only allowed/);
  // ::1 stays loopback (http only), not "0.0.0.1".
  assert.equal(typeof validateUrl('http://[::1]/mcp'), 'string');
  assert.throws(() => validateUrl('https://[::1]/mcp'), /https is only allowed for public hosts/);
});

test('rereview 4: loopback is refused on https and allowed only on http, including odd spellings', () => {
  const loopbackHttps = [
    'https://localhost/mcp',
    'https://LOCALHOST/mcp',
    'https://127.0.0.1/mcp',
    'https://127.1/mcp',
    'https://127.0.1/mcp',
    'https://0177.0.0.1/mcp',
    'https://0x7f.0.0.1/mcp',
    'https://2130706433/mcp',
    'https://[::1]/mcp',
    'https://[::ffff:127.0.0.1]/mcp',
    'https://[::ffff:7f00:1]/mcp',
    'https://[::7f00:1]/mcp',
  ];
  for (const url of loopbackHttps) {
    assert.throws(() => validateUrl(url), /https is only allowed for public hosts/, url);
    assert.throws(() => parseArgs(['--url', url]), /https is only allowed for public hosts/, url);
  }
  for (const url of [
    'http://localhost/mcp',
    'http://127.0.0.1/mcp',
    'http://127.1/mcp',
    'http://0177.0.0.1/mcp',
    'http://[::1]/mcp',
    'http://[::ffff:127.0.0.1]/mcp',
    'http://[::7f00:1]/mcp',
  ]) {
    assert.equal(typeof validateUrl(url), 'string', url);
  }
  // Help and README already say https is for public hosts only; keep that wording honest.
  assert.match(helpText(), /https to a public/);
  assert.match(helpText(), /http is allowed only for localhost, ::1 and/);
});
