import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
const startupTimeoutMs = 180_000;

function parseJsonToolText(result: Awaited<ReturnType<Client['callTool']>>) {
  expect(result.isError).not.toBe(true);
  const content = result.content as Array<{ type: string; text?: string }>;
  expect(content.length).toBeGreaterThan(0);
  expect(content[0].type).toBe('text');
  return JSON.parse(content[0].text ?? '{}') as Record<string, unknown>;
}

describe('Engine MCP Server (stdio JSON-RPC)', () => {
  const activeClients: Client[] = [];

  async function connectStdioClient(): Promise<Client> {
    const repoRoot = path.resolve(import.meta.dirname, '..');
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['node_modules/vite-node/dist/cli.mjs', 'mcp/index.ts'],
      cwd: repoRoot,
      stderr: 'inherit',
    });
    const client = new Client({ name: 'engine-mcp-test-client', version: '0.1.0' });
    activeClients.push(client);
    await client.connect(transport, { timeout: startupTimeoutMs });
    return client;
  }

  afterEach(async () => {
    for (const client of activeClients) {
      await client.close().catch(() => undefined);
    }
    activeClients.length = 0;
  });

  it(
    'lists all 7 expected tools over stdio and executes analysis + scenario lifecycle cleanly',
    async () => {
      const client = await connectStdioClient();

      const listResult = await client.listTools();
      const toolNames = listResult.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        'close_scenario',
        'get_decision',
        'inspect_capability',
        'inspect_trace',
        'start_scenario',
        'submit_move',
        'validate_candidate',
      ]);

      const capRes = parseJsonToolText(
        await client.callTool({
          name: 'inspect_capability',
          arguments: { query: 'playLookedCards', category: 'action' },
        }),
      );
      expect(capRes.found).toBe(true);
      expect(
        (capRes.runtimeRegistration as { actionHandlerRegistered?: boolean })
          .actionHandlerRegistered,
      ).toBe(true);

      const validCard = {
        type: 'AP',
        cardNumber: 'ap',
        name: 'Test AP',
        rarity: 'C',
        effect: '',
        isAvailable: true,
        isUsed: false,
      };
      const validateRes = parseJsonToolText(
        await client.callTool({
          name: 'validate_candidate',
          arguments: { candidate: validCard as unknown as Record<string, unknown> },
        }),
      );
      expect(validateRes.valid).toBe(true);

      const startRes = parseJsonToolText(
        await client.callTool({
          name: 'start_scenario',
          arguments: {
            playerZero: {
              hand: [
                {
                  id: 'mcp-unit',
                  name: 'MCP Test Unit',
                  power: 2500,
                  apCost: 1,
                  requiredEnergy: 0,
                },
              ],
              deck: [{ id: 'mcp-secret-deck-card', name: 'MCP Secret Deck Card' }],
              apAvailable: 3,
            },
            playerOne: {
              hand: [{ id: 'mcp-secret-p1', name: 'MCP Secret P1' }],
            },
          },
        }),
      );
      const scenarioId = startRes.scenarioId as string;
      expect(typeof scenarioId).toBe('string');

      const decisionBefore = parseJsonToolText(
        await client.callTool({
          name: 'get_decision',
          arguments: { scenarioId, viewer: '0' },
        }),
      );
      const stateId = decisionBefore.stateId as number;

      const oversized = await client.callTool({
        name: 'submit_move',
        arguments: {
          scenarioId,
          playerId: '0',
          move: 'payApDraw',
          args: [{ nested: 'x'.repeat(8192) }],
        },
      });
      expect(oversized.isError).toBe(true);
      expect(oversized.content).toMatchObject([
        { type: 'text', text: expect.stringContaining('8192') },
      ]);

      const moveRes = parseJsonToolText(
        await client.callTool({
          name: 'submit_move',
          arguments: {
            scenarioId,
            playerId: '0',
            move: 'payApDraw',
            args: [],
            expectedStateId: stateId,
          },
        }),
      );
      expect(moveRes.accepted).toBe(true);
      const moveDecision = moveRes.decision as {
        viewer: string;
        boardSummary: { '0': { hand?: Array<{ gameCardId: string }> }; '1': { hand?: unknown } };
      };
      expect(moveDecision.viewer).toBe('0');
      expect(moveDecision.boardSummary['0'].hand?.map((c) => c.gameCardId)).toContain(
        'mcp-secret-deck-card',
      );
      expect(moveDecision.boardSummary['1'].hand).toBeUndefined();

      const oppTraceRes = parseJsonToolText(
        await client.callTool({
          name: 'inspect_trace',
          arguments: { scenarioId, viewer: '1' },
        }),
      );
      expect(JSON.stringify(oppTraceRes.entries)).not.toContain('drawnCards');
      expect(JSON.stringify(oppTraceRes.entries)).not.toContain('MCP Secret Deck Card');
      expect(JSON.stringify(moveRes.traceEntry)).toContain('MCP Secret Deck Card');
      expect(oppTraceRes.viewer).toBe('1');
      expect(JSON.stringify(oppTraceRes.entries)).not.toContain('mcp-secret-deck-card');

      const traceRes = parseJsonToolText(
        await client.callTool({
          name: 'inspect_trace',
          arguments: { scenarioId, viewer: 'developer' },
        }),
      );
      expect(JSON.stringify(traceRes.entries)).toContain('MCP Secret Deck Card');
      expect(traceRes.totalEntries).toBe(1);
      expect(JSON.stringify(traceRes.entries)).toContain('mcp-secret-deck-card');

      const closeRes = parseJsonToolText(
        await client.callTool({
          name: 'close_scenario',
          arguments: { scenarioId },
        }),
      );
      expect(closeRes.closed).toBe(true);
      expect(closeRes.totalMovesRecorded).toBe(1);
    },
    startupTimeoutMs + 30_000,
  );
});
