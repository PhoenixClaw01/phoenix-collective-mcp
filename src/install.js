/**
 * Write the hosted Phoenix Collective MCP into a client's config file.
 * Zero runtime dependencies. Points clients at the remote Streamable HTTP
 * endpoint; no local server process is started.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { homedir as osHomedir } from 'node:os';
import { dirname, join } from 'node:path';

export const MCP_URL = 'https://phoenix-collective.app/api/mcp';
export const SERVER_NAME = 'phoenix-collective';
export const CLIENTS = Object.freeze(['cursor', 'claude', 'windsurf']);

export const CLIENT_ENTRIES = Object.freeze({
  cursor: Object.freeze({ url: MCP_URL }),
  claude: Object.freeze({ type: 'http', url: MCP_URL }),
  windsurf: Object.freeze({ serverUrl: MCP_URL }),
});

export function installHelpText() {
  return [
    'phoenix-collective-mcp install — add the hosted Phoenix Collective MCP to a client.',
    '',
    'Usage:',
    '  npx phoenix-collective-mcp@latest install --client cursor',
    '  npx phoenix-collective-mcp@latest install --client claude',
    '  npx phoenix-collective-mcp@latest install --client windsurf',
    '',
    'Options:',
    '  --client cursor|claude|windsurf   Client whose config file should be updated',
    '  --dry-run                         Print the resulting config; do not write',
    '  --config <path>                   Override the config file path',
    '  -h, --help                        Show this help',
    '',
    'The installer writes a remote Streamable HTTP entry for',
    MCP_URL + '.',
    'Existing MCP servers in the file are kept. Parent directories are created.',
    'No local server, sign-in, API key, or environment variable is needed.',
    '',
    'Default config files:',
    '  cursor    ~/.cursor/mcp.json',
    '  claude    ~/.claude.json  (Claude Code user scope; CLAUDE_CONFIG_DIR is honored)',
    '  windsurf  ~/.config/devin/mcp_config.json and ~/.codeium/windsurf/mcp_config.json',
  ].join('\n');
}

export function parseInstallArgs(argv) {
  const out = {
    client: null,
    dryRun: false,
    configPath: null,
    help: false,
  };
  const args = argv.slice();
  while (args.length) {
    const arg = args.shift();
    if (arg === '-h' || arg === '--help') {
      out.help = true;
      continue;
    }
    if (arg === '--dry-run') {
      out.dryRun = true;
      continue;
    }
    if (arg === '--client' || arg.startsWith('--client=')) {
      const value = arg.includes('=') ? arg.slice('--client='.length) : args.shift();
      if (!value) throw new Error('Missing value for --client. Use cursor, claude, or windsurf.');
      const client = String(value).toLowerCase();
      if (!CLIENTS.includes(client)) {
        throw new Error(`Unknown --client ${value}. Use cursor, claude, or windsurf.`);
      }
      out.client = client;
      continue;
    }
    if (arg === '--config' || arg.startsWith('--config=')) {
      const value = arg.includes('=') ? arg.slice('--config='.length) : args.shift();
      if (!value) throw new Error('Missing value for --config.');
      out.configPath = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (!out.help && !out.client) {
    throw new Error('Missing --client. Use cursor, claude, or windsurf.');
  }
  return out;
}

function xdgConfigHome(env, home) {
  return env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim()
    ? env.XDG_CONFIG_HOME
    : join(home, '.config');
}

/**
 * Default config file paths for a client.
 * Windsurf/Devin Desktop currently has two documented files: Cascade's
 * Cortex-managed mcp_config.json and the editor discovery file.
 */
export function defaultConfigPaths(client, {
  env = process.env,
  homedir = osHomedir(),
  platform = process.platform,
} = {}) {
  if (client === 'cursor') {
    return [join(homedir, '.cursor', 'mcp.json')];
  }
  if (client === 'claude') {
    const dir = env.CLAUDE_CONFIG_DIR && env.CLAUDE_CONFIG_DIR.trim()
      ? env.CLAUDE_CONFIG_DIR
      : homedir;
    return [join(dir, '.claude.json')];
  }
  if (client === 'windsurf') {
    const cascade = platform === 'win32'
      ? join(env.APPDATA || join(homedir, 'AppData', 'Roaming'), 'devin', 'mcp_config.json')
      : join(xdgConfigHome(env, homedir), 'devin', 'mcp_config.json');
    const editor = join(homedir, '.codeium', 'windsurf', 'mcp_config.json');
    return [cascade, editor];
  }
  throw new Error(`Unknown --client ${client}. Use cursor, claude, or windsurf.`);
}

export function readConfigFile(path, { readFile = readFileSync, exists = existsSync } = {}) {
  if (!exists(path)) return {};
  let text;
  try {
    text = readFile(path, 'utf8');
  } catch (error) {
    throw new Error(`Could not read ${path}: ${error.message}`);
  }
  if (!String(text).trim()) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Could not parse ${path} as JSON: ${error.message}`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${path} must contain a JSON object.`);
  }
  return parsed;
}

export function mergeServerEntry(config, client) {
  const entry = CLIENT_ENTRIES[client];
  if (!entry) throw new Error(`Unknown --client ${client}. Use cursor, claude, or windsurf.`);
  const next = { ...config };
  const servers = next.mcpServers;
  if (servers !== undefined && (servers === null || typeof servers !== 'object' || Array.isArray(servers))) {
    throw new Error('mcpServers must be a JSON object.');
  }
  next.mcpServers = { ...(servers || {}), [SERVER_NAME]: { ...entry } };
  return next;
}

export function formatConfig(config) {
  return `${JSON.stringify(config, null, 2)}\n`;
}

function writeConfigFile(path, text, {
  mkdir = mkdirSync,
  writeFile = writeFileSync,
  rename = renameSync,
} = {}) {
  mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFile(tmp, text, 'utf8');
  rename(tmp, path);
}

/**
 * Plan or apply an install. Returns { client, dryRun, writes } where each
 * write is { path, config, text }.
 */
export function planInstall({
  client,
  configPath = null,
  env = process.env,
  homedir = osHomedir(),
  platform = process.platform,
  readFile,
  exists,
} = {}) {
  if (!CLIENTS.includes(client)) {
    throw new Error(`Unknown --client ${client}. Use cursor, claude, or windsurf.`);
  }
  const paths = configPath ? [configPath] : defaultConfigPaths(client, { env, homedir, platform });
  const writes = paths.map((path) => {
    const current = readConfigFile(path, { readFile, exists });
    const config = mergeServerEntry(current, client);
    return { path, config, text: formatConfig(config) };
  });
  return { client, writes };
}

export async function runInstall({
  argv = [],
  stdout = process.stdout,
  stderr = process.stderr,
  env = process.env,
  homedir = osHomedir(),
  platform = process.platform,
  readFile,
  exists,
  mkdir,
  writeFile,
  rename,
} = {}) {
  let options;
  try {
    options = parseInstallArgs(argv);
  } catch (error) {
    stderr.write(`phoenix-collective-mcp: ${error.message}\n`);
    stderr.write(`${installHelpText()}\n`);
    return 1;
  }
  if (options.help) {
    stdout.write(`${installHelpText()}\n`);
    return 0;
  }

  let plan;
  try {
    plan = planInstall({
      client: options.client,
      configPath: options.configPath,
      env,
      homedir,
      platform,
      readFile,
      exists,
    });
  } catch (error) {
    stderr.write(`phoenix-collective-mcp: ${error.message}\n`);
    return 1;
  }

  if (options.dryRun) {
    stdout.write(`dry-run: would install ${SERVER_NAME} for ${options.client}\n`);
    for (const write of plan.writes) {
      stdout.write(`\n# ${write.path}\n${write.text}`);
    }
    return 0;
  }

  try {
    for (const write of plan.writes) {
      writeConfigFile(write.path, write.text, { mkdir, writeFile, rename });
    }
  } catch (error) {
    stderr.write(`phoenix-collective-mcp: ${error.message}\n`);
    return 1;
  }

  stdout.write(`Installed ${SERVER_NAME} for ${options.client} at ${MCP_URL}\n`);
  for (const write of plan.writes) {
    stdout.write(`  ${write.path}\n`);
  }
  stdout.write('Reload the client so it picks up the new MCP server.\n');
  return 0;
}
