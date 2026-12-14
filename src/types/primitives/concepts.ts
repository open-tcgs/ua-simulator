import { z } from 'zod';

export const OperatorSchema = z.enum(['>', '>=', '==', '!=', '<', '<=']);

export const ZonesSchema = z.enum([
  'frontLine',
  'energyLine',
  'removal',
  'hand',
  'deck',
  'sidelined',
  'life',
  'under',
]);
export const FieldLineZoneSchema = ZonesSchema.extract(['frontLine', 'energyLine']);
export type FieldLineZone = z.infer<typeof FieldLineZoneSchema>;

export const ActionZonesSchema = z.union([ZonesSchema, z.literal('otherLine'), z.literal('none')]);

export const PhaseSchema = z.enum(['setup', 'play']);

export const TurnPhaseSchema = z.enum(['setup', 'start', 'movement', 'main', 'attack', 'end']);
export const GameTurnPhaseSchema = z.union([TurnPhaseSchema, z.literal('draw')]);
export type GameTurnPhase = z.infer<typeof GameTurnPhaseSchema>;
export const ApPaymentSourceSchema = z.enum(['abilityCost', 'playCost']);

export const StageSchema = z.enum([
  'setup',
  'start',
  'movement',
  'main',
  'combat',
  'end',
  'block',
  'resolveAbilities',
  'pickAbilityTarget',
  'pickApTarget',
  'drawChoice',
  'chooseScalar',
  'pickAbilityChoice',
  'pickFieldReplacement',
  'pickMoveReplacement',
  'removeCardsFromHand',
  'orderDeckCards',
  'pickRaidTarget',
  'orderTriggers',
]);

type Zones = z.infer<typeof ZonesSchema>;
type ActionZones = z.infer<typeof ActionZonesSchema>;
type Phase = z.infer<typeof PhaseSchema>;
type TurnPhase = z.infer<typeof TurnPhaseSchema>;
type ApPaymentSource = z.infer<typeof ApPaymentSourceSchema>;
type Operator = z.infer<typeof OperatorSchema>;
type Stage = z.infer<typeof StageSchema>;

export type { Zones, ActionZones, Operator, Phase, TurnPhase, ApPaymentSource, Stage };
