import { installStdioGuard } from './stdioGuard';

type ServerFactory = () => ReturnType<typeof import('./server').createEngineMcpServer>;

export async function runStdio(load: () => Promise<ServerFactory>): Promise<void> {
  // Install before loading any game modules so logs cannot corrupt JSON-RPC.
  installStdioGuard();
  const [{ StdioServerTransport }, createServer] = await Promise.all([
    import('@modelcontextprotocol/sdk/server/stdio.js'),
    load(),
  ]);
  const { server, scenarioManager } = createServer();
  const transport = new StdioServerTransport();

  const shutdown = async () => {
    scenarioManager.closeAll();
    await server.close().catch(() => undefined);
  };

  process.once('SIGINT', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void shutdown().finally(() => process.exit(0));
  });

  await server.connect(transport);
}
