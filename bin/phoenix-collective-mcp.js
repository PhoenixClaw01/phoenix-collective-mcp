#!/usr/bin/env node
import { runBridge } from '../src/bridge.js';
import { runInstall } from '../src/install.js';

const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };

const controller = new AbortController();
let exitCode = 0;
let interrupted = false;

for (const [name, number] of Object.entries(SIGNALS)) {
  process.on(name, () => {
    if (interrupted) return;
    interrupted = true;
    exitCode = 128 + number;
    controller.abort();
  });
}

// A client that has gone away must not crash the bridge with EPIPE.
process.stdout.on('error', () => {});

try {
  const argv = process.argv.slice(2);
  const code = argv[0] === 'install'
    ? await runInstall({
      argv: argv.slice(1),
      stdout: process.stdout,
      stderr: process.stderr,
    })
    : await runBridge({
      stdin: process.stdin,
      stdout: process.stdout,
      stderr: process.stderr,
      argv,
      signal: controller.signal,
    });
  if (!interrupted) exitCode = code;
} catch (error) {
  process.stderr.write(`phoenix-collective-mcp: ${error.message || error}\n`);
  exitCode = 1;
}

// Let buffered stdout reach the client, then leave. Nothing should keep the process alive.
await new Promise((resolve) => {
  const timer = setTimeout(resolve, 500);
  timer.unref?.();
  process.stdout.write('', () => resolve());
});
process.exit(exitCode);
