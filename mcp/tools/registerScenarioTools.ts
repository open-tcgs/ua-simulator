import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DecisionRevisionInputSchema,
  MAX_MOVE_BYTES,
  PlayerSeatSchema,
  ScenarioViewerSchema,
  StartScenarioInputSchema,
} from '../scenario/contracts';
import type { ScenarioManager } from '../scenario/scenarioManager';
import { runToolSafely } from './response';

function registerStartScenarioTool(server: McpServer, scenarioManager: ScenarioManager): void {
  server.registerTool(
    'start_scenario',
    {
      title: 'Start Isolated Scenario',
      description:
        'Start an isolated boardgame.io rules scenario directly in play phase without debug moves. Seed synthetic cards with name and power, or supply cardNumber and a matching candidateOverrides definition (validated before starting), seeded zones for playerZero and playerOne, turnHistory flags (main stage defaults canApDraw/canMoveCards to true), and initial viewer perspective (default "developer").',
      inputSchema: StartScenarioInputSchema.shape,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args) => runToolSafely(() => scenarioManager.startScenario(args)),
  );
}

function registerGetDecisionTool(server: McpServer, scenarioManager: ScenarioManager): void {
  server.registerTool(
    'get_decision',
    {
      title: 'Get Scenario Decision Snapshot',
      description:
        'Inspect current stage, decisionOwnerId, expectedDecision token, stateId, legal moves/targets/choices/deck-window options, and boardSummary for an active scenario. Player views ("0" or "1") can omit plays that depend on hidden information. Use the developer view for full inspection.',
      inputSchema: {
        scenarioId: z.string().min(1).describe('Scenario ID returned by start_scenario.'),
        viewer: ScenarioViewerSchema.optional().describe(
          'Perspective to view: "0", "1", or "developer" (default "developer").',
        ),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => runToolSafely(() => scenarioManager.getDecision(args.scenarioId, args.viewer)),
  );
}

function registerSubmitMoveTool(server: McpServer, scenarioManager: ScenarioManager): void {
  server.registerTool(
    'submit_move',
    {
      title: 'Submit Scenario Move',
      description:
        'The complete move input is limited to ' +
        MAX_MOVE_BYTES +
        ' UTF-8 bytes of compact JSON. Execute a public game move on an active scenario as player "0" or "1". Checks expectedStateId and expectedDecision token to reject stale submissions before mutating state. Returns decision and traceEntry redacted for viewer (defaults to acting playerId; pass viewer: "developer" for full inspection).',
      inputSchema: {
        scenarioId: z.string().min(1).describe('Scenario ID returned by start_scenario.'),
        playerId: PlayerSeatSchema.describe('Acting player seat ("0" or "1").'),
        move: z
          .string()
          .min(1)
          .describe(
            'Public boardgame.io move name (e.g. playToFrontLine, raidCard, pickAbilityTarget, confirmAbilityTargets, orderCards, attack, declareBlock).',
          ),
        args: z.array(z.unknown()).optional().describe('Positional arguments passed to the move.'),
        expectedStateId: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Optional optimistic concurrency guard matching decision.stateId.'),
        expectedDecision: DecisionRevisionInputSchema.optional().describe(
          'Optional ResolutionDecisionToken guard matching prompt.expectedDecision.',
        ),
        viewer: ScenarioViewerSchema.optional().describe(
          'Perspective for the returned decision and traceEntry ("0", "1", or "developer"; defaults to acting playerId).',
        ),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args) => runToolSafely(() => scenarioManager.submitMove(args)),
  );
}

function registerInspectTraceTool(server: McpServer, scenarioManager: ScenarioManager): void {
  server.registerTool(
    'inspect_trace',
    {
      title: 'Inspect Scenario Trace',
      description:
        'Read-only trace of moves executed in a scenario, separating directly observed move/stage/TurnHistory.events/activeResolution facts from pre/post state diffs.',
      inputSchema: {
        scenarioId: z.string().min(1).describe('Scenario ID returned by start_scenario.'),
        fromStep: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Zero-based start step index.'),
        toStep: z.number().int().nonnegative().optional().describe('Inclusive end step index.'),
        viewer: ScenarioViewerSchema.optional().describe(
          'Optional redaction viewer ("0", "1", or "developer", default "developer").',
        ),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      runToolSafely(() =>
        scenarioManager.inspectTrace(args.scenarioId, args.fromStep, args.toStep, args.viewer),
      ),
  );
}

function registerCloseScenarioTool(server: McpServer, scenarioManager: ScenarioManager): void {
  server.registerTool(
    'close_scenario',
    {
      title: 'Close Scenario',
      description: 'Stop the boardgame.io client and release resources for an isolated scenario.',
      inputSchema: {
        scenarioId: z.string().min(1).describe('Scenario ID to close.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args) => runToolSafely(() => scenarioManager.closeScenario(args.scenarioId)),
  );
}

export function registerScenarioTools(server: McpServer, scenarioManager: ScenarioManager): void {
  registerStartScenarioTool(server, scenarioManager);
  registerGetDecisionTool(server, scenarioManager);
  registerSubmitMoveTool(server, scenarioManager);
  registerInspectTraceTool(server, scenarioManager);
  registerCloseScenarioTool(server, scenarioManager);
}
