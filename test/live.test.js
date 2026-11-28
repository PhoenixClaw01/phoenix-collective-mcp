import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { encodeStdio, extractMessages, SERVERS } from '../src/bridge.js';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'phoenix-collective-mcp.js');
const SMOKE_UA = 'phoenix-mcp-smoke';

const INIT = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'phoenix-mcp-smoke', version: '0' },
  },
};

const TOOLS_LIST = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };

function collect(stream) {
  let buffer = '';
  const messages = [];
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const extracted = extractMessages(buffer);
    buffer = extracted.rest;
    messages.push(...extracted.messages);
  });
  return {
    messages,
    waitFor(count, ms = 30_000) {
      return new Promise((resolve, reject) => {
        const start = Date.now();
        const tick = () => {
          if (messages.length >= count) return resolve(messages.slice());
          if (Date.now() - start > ms) {
            return reject(new Error(`Timed out waiting for ${count} stdio messages, got ${messages.length}`));
          }
          setTimeout(tick, 25);
        };
        tick();
      });
    },
  };
}

async function initializeAndList(args) {
  const child = spawn(process.execPath, [BIN, '--user-agent', SMOKE_UA, ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const stdout = collect(child.stdout);
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  try {
    child.stdin.write(encodeStdio(INIT));
    const afterInit = await stdout.waitFor(1);
    const initialize = afterInit[0];
    assert.equal(initialize.id, 1, stderr);
    assert.ok(initialize.result, `initialize failed: ${JSON.stringify(initialize)} ${stderr}`);
    assert.ok(initialize.result.protocolVersion);
    assert.ok(initialize.result.serverInfo?.name);

    child.stdin.write(encodeStdio({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }));
    child.stdin.write(encodeStdio(TOOLS_LIST));
    const afterList = await stdout.waitFor(2);
    const toolsList = afterList.find((message) => message.id === 2);
    assert.ok(toolsList, `tools/list missing: ${JSON.stringify(afterList)} ${stderr}`);
    assert.ok(Array.isArray(toolsList.result?.tools));
    assert.ok(toolsList.result.tools.length >= 1);
    return { initialize, toolsList, stderr };
  } finally {
    child.stdin.end();
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 2000))]);
  }
}

test('live: initialize and tools/list against Phoenix Collective', { timeout: 45_000 }, async () => {
  const { initialize, toolsList, stderr } = await initializeAndList([]);
  assert.equal(stderr, '');
  assert.equal(initialize.result.serverInfo.name, 'phoenix-collective');
  const names = toolsList.result.tools.map((tool) => tool.name);
  assert.ok(names.includes('rebate_check'), names.join(','));
  assert.ok(names.includes('phoenix_about'), names.join(','));
});

test('live: initialize and tools/list against the Star Atlas node (--server sa)', { timeout: 45_000 }, async () => {
  const { initialize, toolsList, stderr } = await initializeAndList(['--server', 'sa']);
  assert.equal(stderr, '');
  assert.equal(initialize.result.serverInfo.name, 'sa-ecosystem-node');
  assert.ok(toolsList.result.tools.length >= 10);
  assert.equal(SERVERS.sa.includes('sa-ecosystem-node-dashboard.vercel.app'), true);
});
