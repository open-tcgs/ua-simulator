import { format } from 'node:util';

let stdioGuarded = false;

function writeToStderr(...args: unknown[]): void {
  process.stderr.write(`${format(...args)}\n`);
}

/**
 * Ensures non-protocol console output never contaminates stdout while running
 * the MCP stdio transport. Must be invoked before importing engine modules.
 */
export function installStdioGuard(): void {
  if (stdioGuarded) return;
  stdioGuarded = true;

  console.log = writeToStderr;
  console.info = writeToStderr;
  console.debug = writeToStderr;
  console.warn = writeToStderr;
  console.trace = writeToStderr;
}
