import { runStdio } from './stdio';

runStdio(async () => (await import('./server')).createEngineMcpServer).catch((error) => {
  process.stderr.write(`Fatal engine MCP error: ${String(error)}\n`);
  process.exit(1);
});
