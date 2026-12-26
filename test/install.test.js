import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CLIENT_ENTRIES,
  MCP_URL,
  defaultConfigPaths,
  mergeServerEntry,
  parseInstallArgs,
  planInstall,
  runInstall,
} from '../src/install.js';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'phoenix-collective-mcp.js');

function tempHome() {
  return mkdtempSync(join(tmpdir(), 'phoenix-mcp-install-'));
}

function collect() {
  let text = '';
  return {
    stream: { write(chunk) { text += chunk; } },
    get text() { return text; },
  };
}

async function runBin(args, env = {}) {
  const child = spawn(process.execPath, [BIN, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => { out += chunk.toString('utf8'); });
  child.stderr.on('data', (chunk) => { err += chunk.toString('utf8'); });
  const [code] = await once(child, 'exit');
  return { code, out, err };
}

test('parseInstallArgs requires a known client and accepts --dry-run', () => {
  assert.deepEqual(parseInstallArgs(['--client', 'cursor', '--dry-run']), {
    client: 'cursor', dryRun: true, configPath: null, help: false,
  });
  assert.equal(parseInstallArgs(['--client=claude']).client, 'claude');
  assert.equal(parseInstallArgs(['--client', 'windsurf']).client, 'windsurf');
  assert.throws(() => parseInstallArgs([]), /Missing --client/);
  assert.throws(() => parseInstallArgs(['--client', 'vscode']), /Unknown --client/);
});

test('default config paths match each client', () => {
  const home = '/tmp/home';
  assert.deepEqual(defaultConfigPaths('cursor', { homedir: home, env: {}, platform: 'linux' }), [
    join(home, '.cursor', 'mcp.json'),
  ]);
  assert.deepEqual(defaultConfigPaths('claude', { homedir: home, env: {}, platform: 'linux' }), [
    join(home, '.claude.json'),
  ]);
  assert.deepEqual(
    defaultConfigPaths('claude', { homedir: home, env: { CLAUDE_CONFIG_DIR: '/tmp/claude-dir' }, platform: 'linux' }),
    [join('/tmp/claude-dir', '.claude.json')],
  );
  assert.deepEqual(defaultConfigPaths('windsurf', { homedir: home, env: {}, platform: 'linux' }), [
    join(home, '.config', 'devin', 'mcp_config.json'),
    join(home, '.codeium', 'windsurf', 'mcp_config.json'),
  ]);
});

test('client entries point at the hosted Streamable HTTP endpoint', () => {
  assert.equal(MCP_URL, 'https://phoenix-collective.app/api/mcp');
  assert.deepEqual(CLIENT_ENTRIES.cursor, { url: MCP_URL });
  assert.deepEqual(CLIENT_ENTRIES.claude, { type: 'http', url: MCP_URL });
  assert.deepEqual(CLIENT_ENTRIES.windsurf, { serverUrl: MCP_URL });
});

test('mergeServerEntry keeps other servers and top-level keys', () => {
  const merged = mergeServerEntry({
    theme: 'dark',
    mcpServers: {
      other: { command: 'npx', args: ['-y', 'other-mcp'] },
    },
  }, 'cursor');
  assert.equal(merged.theme, 'dark');
  assert.deepEqual(merged.mcpServers.other, { command: 'npx', args: ['-y', 'other-mcp'] });
  assert.deepEqual(merged.mcpServers['phoenix-collective'], { url: MCP_URL });
});

test('install --client cursor writes ~/.cursor/mcp.json and creates parent dirs', async () => {
  const home = tempHome();
  const stdout = collect();
  const stderr = collect();
  const code = await runInstall({
    argv: ['--client', 'cursor'],
    stdout: stdout.stream,
    stderr: stderr.stream,
    homedir: home,
    env: {},
    platform: 'linux',
  });
  assert.equal(code, 0, stderr.text);
  const path = join(home, '.cursor', 'mcp.json');
  const written = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(written, { mcpServers: { 'phoenix-collective': { url: MCP_URL } } });
  assert.match(stdout.text, /Installed phoenix-collective for cursor/);
});

test('install --client claude writes ~/.claude.json with type http', async () => {
  const home = tempHome();
  const stdout = collect();
  const code = await runInstall({
    argv: ['--client', 'claude'],
    stdout: stdout.stream,
    stderr: collect().stream,
    homedir: home,
    env: {},
    platform: 'linux',
  });
  assert.equal(code, 0);
  const written = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8'));
  assert.deepEqual(written.mcpServers['phoenix-collective'], { type: 'http', url: MCP_URL });
});

test('install --client windsurf writes both Windsurf config files', async () => {
  const home = tempHome();
  const code = await runInstall({
    argv: ['--client', 'windsurf'],
    stdout: collect().stream,
    stderr: collect().stream,
    homedir: home,
    env: {},
    platform: 'linux',
  });
  assert.equal(code, 0);
  for (const path of [
    join(home, '.config', 'devin', 'mcp_config.json'),
    join(home, '.codeium', 'windsurf', 'mcp_config.json'),
  ]) {
    const written = JSON.parse(readFileSync(path, 'utf8'));
    assert.deepEqual(written.mcpServers['phoenix-collective'], { serverUrl: MCP_URL });
  }
});

test('install merges into an existing config without clobbering other servers', async () => {
  const home = tempHome();
  const path = join(home, '.cursor', 'mcp.json');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({
    mcpServers: {
      filesystem: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'] },
    },
    extra: true,
  }, null, 2)}\n`);

  const code = await runInstall({
    argv: ['--client', 'cursor'],
    stdout: collect().stream,
    stderr: collect().stream,
    homedir: home,
    env: {},
    platform: 'linux',
  });
  assert.equal(code, 0);
  const written = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(written.extra, true);
  assert.deepEqual(written.mcpServers.filesystem.args, ['-y', '@modelcontextprotocol/server-filesystem', '/tmp']);
  assert.deepEqual(written.mcpServers['phoenix-collective'], { url: MCP_URL });
});

test('install --dry-run prints the merged config and does not write files', async () => {
  const home = tempHome();
  const path = join(home, '.claude.json');
  writeFileSync(path, `${JSON.stringify({
    mcpServers: { keep: { type: 'http', url: 'https://example.com/mcp' } },
    projects: { '/tmp/app': { allowedTools: [] } },
  }, null, 2)}\n`);

  const stdout = collect();
  const code = await runInstall({
    argv: ['--client', 'claude', '--dry-run'],
    stdout: stdout.stream,
    stderr: collect().stream,
    homedir: home,
    env: {},
    platform: 'linux',
  });
  assert.equal(code, 0);
  assert.match(stdout.text, /dry-run: would install phoenix-collective for claude/);
  assert.match(stdout.text, /"type": "http"/);
  assert.match(stdout.text, /https:\/\/phoenix-collective.app\/api\/mcp/);
  assert.match(stdout.text, /"keep"/);
  const still = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(still.mcpServers['phoenix-collective'], undefined);
  assert.deepEqual(still.mcpServers.keep, { type: 'http', url: 'https://example.com/mcp' });
  assert.equal(existsSync(join(home, '.cursor', 'mcp.json')), false);
});

test('planInstall --config overrides the default path', () => {
  const home = tempHome();
  const custom = join(home, 'custom', 'mcp.json');
  const plan = planInstall({ client: 'cursor', configPath: custom, homedir: home, env: {}, platform: 'linux' });
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].path, custom);
});

test('the real bin install --dry-run --client cursor exits 0 and writes nothing', async () => {
  const home = tempHome();
  const run = await runBin(['install', '--client', 'cursor', '--dry-run'], { HOME: home, USERPROFILE: home });
  assert.equal(run.code, 0, run.err);
  assert.match(run.out, /dry-run: would install phoenix-collective for cursor/);
  assert.match(run.out, /"url": "https:\/\/phoenix-collective.app\/api\/mcp"/);
  assert.equal(existsSync(join(home, '.cursor', 'mcp.json')), false);
});

test('the real bin install --client claude writes the user config', async () => {
  const home = tempHome();
  const run = await runBin(['install', '--client', 'claude'], { HOME: home, USERPROFILE: home });
  assert.equal(run.code, 0, run.err);
  const written = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8'));
  assert.deepEqual(written.mcpServers['phoenix-collective'], { type: 'http', url: MCP_URL });
});

test('the real bin refuses a missing --client', async () => {
  const run = await runBin(['install']);
  assert.equal(run.code, 1);
  assert.match(run.err, /Missing --client/);
});
