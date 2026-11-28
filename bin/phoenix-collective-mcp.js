#!/usr/bin/env node
import { runBridge } from '../src/bridge.js';

try {
  const code = await runBridge({
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    argv: process.argv.slice(2),
  });
  process.exitCode = code;
} catch (error) {
  process.stderr.write(`phoenix-collective-mcp: ${error.message || error}\n`);
  process.exitCode = 1;
}
