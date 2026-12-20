import { z } from 'zod';
import { CardVisibilitySchema } from '@core-types';

export const PlayerSeatSchema = z.enum(['0', '1']);
export type ScenarioPlayerId = z.infer<typeof PlayerSeatSchema>;

export const UnderCardSeedSchema = z.object({
  cardNumber: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  color: z.enum(['red', 'blue', 'green', 'yellow', 'purple']).optional(),
  visibility: CardVisibilitySchema.optional(),
  restForDuration: z.number().int().min(0).optional(),
  overrides: z.record(z.string(), z.unknown()).optional(),
});

export const CardPlacementSeedSchema = z.union([
  z.string().min(1),
  z.object({
    cardNumber: z.string().min(1).optional(),
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    type: z.enum(['character', 'event', 'site']).optional(),
    color: z.enum(['red', 'blue', 'green', 'yellow', 'purple']).optional(),
    power: z.number().int().nullable().optional(),
    requiredEnergy: z.number().int().min(0).optional(),
    apCost: z.number().int().min(0).optional(),
    energyGeneration: z.number().int().min(0).optional(),
    affinities: z.string().optional(),
    restForDuration: z.number().int().min(0).optional(),
    visibility: CardVisibilitySchema.optional(),
    cardsUnder: z.array(z.union([z.string().min(1), UnderCardSeedSchema])).optional(),
    overrides: z.record(z.string(), z.unknown()).optional(),
  }),
]);

export type CardPlacementSeed = z.infer<typeof CardPlacementSeedSchema>;

export const PlayerFieldSeedSchema = z.object({
  frontLine: z.array(CardPlacementSeedSchema).optional(),
  energyLine: z.array(CardPlacementSeedSchema).optional(),
  hand: z.array(CardPlacementSeedSchema).optional(),
  deck: z.array(CardPlacementSeedSchema).optional(),
  life: z.array(CardPlacementSeedSchema).optional(),
  sidelined: z.array(CardPlacementSeedSchema).optional(),
  removal: z.array(CardPlacementSeedSchema).optional(),
  apAvailable: z.number().int().min(0).max(3).optional(),
  fillerDeckCount: z.number().int().min(0).max(60).optional(),
  fillerLifeCount: z.number().int().min(0).max(7).optional(),
});

export type PlayerFieldSeed = z.infer<typeof PlayerFieldSeedSchema>;

export const ScenarioViewerSchema = z.enum(['0', '1', 'developer']);
export type ScenarioViewer = z.infer<typeof ScenarioViewerSchema>;

export const TurnHistorySeedSchema = z.object({
  canApDraw: z.boolean().optional(),
  canMoveCards: z.boolean().optional(),
  sidelinedThisTurn: z.boolean().optional(),
  opponentSidelinedThisTurn: z.boolean().optional(),
});

export type TurnHistorySeed = z.infer<typeof TurnHistorySeedSchema>;

export const StartScenarioInputSchema = z.object({
  candidateOverrides: z.record(z.string(), z.unknown()).optional(),
  turnPlayer: PlayerSeatSchema.optional(),
  turn: z.number().int().min(1).optional(),
  stage: z.enum(['main', 'combat', 'end']).optional(),
  seed: z.union([z.string(), z.number()]).optional(),
  runInitialStartOfTurn: z.boolean().optional(),
  turnHistory: TurnHistorySeedSchema.optional(),
  viewer: ScenarioViewerSchema.optional(),
  playerZero: PlayerFieldSeedSchema.optional(),
  playerOne: PlayerFieldSeedSchema.optional(),
});

export type StartScenarioInput = z.infer<typeof StartScenarioInputSchema>;

export const DecisionRevisionInputSchema = z
  .object({
    decisionId: z.string().min(1),
    revision: z.number().int().nonnegative(),
  })
  .strict();

// Count all caller-controlled fields before even a rejected move can enter the trace.
export const MAX_MOVE_BYTES = 8 * 1024;

export const SubmitMoveInputSchema = z
  .object({
    scenarioId: z.string().min(1),
    playerId: PlayerSeatSchema,
    move: z.string().min(1),
    args: z.array(z.unknown()).optional(),
    expectedStateId: z.number().int().nonnegative().optional(),
    expectedDecision: DecisionRevisionInputSchema.optional(),
    viewer: ScenarioViewerSchema.optional(),
  })
  .refine((input) => Buffer.byteLength(JSON.stringify(input), 'utf8') <= MAX_MOVE_BYTES, {
    message:
      'Move input exceeds ' + MAX_MOVE_BYTES + ' UTF-8 bytes. No move was submitted or recorded.',
  });

export type SubmitMoveInput = z.infer<typeof SubmitMoveInputSchema>;
