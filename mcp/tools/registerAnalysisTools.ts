import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { inspectCapability } from '../capabilities/inspectCapability';
import { AnyCardSchema } from '../../src/types/card/schemas';
import { runToolSafely } from './response';

function registerInspectCapabilityTool(server: McpServer, rootDir?: string): void {
  server.registerTool(
    'inspect_capability',
    {
      title: 'Inspect Engine Capability',
      description:
        'Inspect whether an ActionType, ConditionType, execution pattern, enum, or invariant is supported by the engine using live registrations, digest sections and source paths. Read-only.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'ActionType, ConditionType, pattern, enum, or keyword to inspect. Omit to list the capability index.',
          ),
        category: z
          .enum(['all', 'action', 'condition', 'pattern', 'enum', 'invariant'])
          .optional()
          .describe('Optional filter category.'),
        includeDigest: z
          .boolean()
          .optional()
          .describe('Include matching sections from ENGINE_DIGEST.md (default true).'),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => runToolSafely(() => inspectCapability(args, rootDir)),
  );
}

function registerValidateCandidateTool(server: McpServer): void {
  server.registerTool(
    'validate_candidate',
    {
      title: 'Validate Candidate Card JSON',
      description:
        'Check a card definition against the engine AnyCardSchema. Does not perform application-specific semantic checks.',
      inputSchema: {
        candidate: z
          .record(z.string(), z.unknown())
          .describe('Proposed candidate CardDefinition JSON object.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ candidate }) =>
      runToolSafely(() => {
        const result = AnyCardSchema.safeParse(candidate);
        return { valid: result.success, schemaErrors: result.error?.issues ?? [] };
      }),
  );
}

export function registerAnalysisTools(server: McpServer, rootDir?: string): void {
  registerInspectCapabilityTool(server, rootDir);
  registerValidateCandidateTool(server);
}
