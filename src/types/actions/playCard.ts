import { z } from 'zod';
import { ActionZonesSchema, ZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CardConditionSchema } from '../rules/conditions';
import { DirectReturnedRaidBaseTargetSchema, NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';
import { EffectRaidOptionsSchema } from './effectRaid';

const DirectReturnedRaidBaseRestrictionsSchema = z
  .object({
    zones: z.tuple([z.literal('sidelined')]),
    energyMax: z.number().nonnegative(),
  })
  .strict();

const RaidStackPlayTargetSchema = z.enum(['sourceRaidBase', 'departedRaidBase']);

const PlayStateSchema = z.enum(['active', 'resting']);
const PlayStateByLineSchema = shapedObject({
  frontLine: PlayStateSchema.optional(),
  energyLine: PlayStateSchema.optional(),
}).refine(
  (state) => state.frontLine !== undefined || state.energyLine !== undefined,
  'playStateByLine requires at least one field line',
);

export function isRaidStackPlayTarget(
  value: unknown,
): value is z.infer<typeof RaidStackPlayTargetSchema> {
  return RaidStackPlayTargetSchema.options.some((target) => target === value);
}

/**
 * `directReturnedRaidBase` is deliberately accepted only by this action. It
 * names the concrete base captured by the immediately preceding Raid-top
 * return, rather than adding a reusable target to the general vocabulary.
 */
export const PlayCardActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('playCard'),
  target: z.union([
    NonCausalEffectTargetSchema,
    DirectReturnedRaidBaseTargetSchema,
    RaidStackPlayTargetSchema,
  ]),
  minSelection: z.number().int().nonnegative().optional(),
  maxSelection: z.number().int().nonnegative().optional(),
  emptySlotsOnly: z.literal(true).optional(),
  playState: z.enum(['active', 'resting']).optional(),
  conditionalValue: z
    .array(
      shapedObject({
        conditions: z.array(CardConditionSchema).optional(),
        value: z.enum(['active', 'resting']),
      }),
    )
    .optional(),
  destinationZone: ActionZonesSchema.optional(),
  destinationZoneAfterPlay: ActionZonesSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  zones: z.array(ZonesSchema).optional(),
  raid: z.boolean().optional(),
  entryMode: z.literal('playOrRaid').optional(),
  raidOptions: EffectRaidOptionsSchema.optional(),
  paySelectedCardCost: z.boolean().optional(),
  triggerOnPlayed: z.boolean().optional(),
  saveResultAs: z.string().trim().min(1).optional(),
  playStateByLine: PlayStateByLineSchema.optional(),
}).superRefine((action, context) => {
  validateLineDependentPlayState(action, context);
  if (
    action.emptySlotsOnly &&
    (action.target !== 'choice' ||
      action.raid ||
      action.entryMode ||
      (action.destinationZone && !['frontLine', 'energyLine'].includes(action.destinationZone)))
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['emptySlotsOnly'],
      message: 'emptySlotsOnly requires ordinary selected field placement',
    });
  }
  if (action.raidOptions && !action.raid) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['raidOptions'],
      message: 'raidOptions requires raid: true',
    });
  }
  if (action.entryMode === 'playOrRaid' && action.raid) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['raid'],
      message: 'entryMode playOrRaid is mutually exclusive with legacy raid: true',
    });
  }
  if (isRaidStackPlayTarget(action.target) && action.isInteractive === true) {
    context.addIssue({
      code: 'custom',
      path: ['isInteractive'],
      message: 'Raid stack targets use the exact card identified by the effect',
    });
  }
  if (action.target !== 'directReturnedRaidBase') return;

  const reject = (path: (string | number)[], message: string) =>
    context.addIssue({ code: z.ZodIssueCode.custom, path, message });

  if (action.playState !== 'resting') {
    reject(['playState'], 'directReturnedRaidBase must replay resting');
  }
  if (action.zones?.length !== 1 || action.zones[0] !== 'sidelined') {
    reject(['zones'], 'directReturnedRaidBase must be selected from sidelined');
  }
  if (!DirectReturnedRaidBaseRestrictionsSchema.safeParse(action.restrictions).success) {
    reject(
      ['restrictions'],
      'directReturnedRaidBase must use exact sideline energyMax restrictions',
    );
  }

  const forbidden: Array<[string, unknown]> = [
    ['conditions', action.conditions],
    ['executeIfCount', action.executeIfCount],
    ['isInteractive', action.isInteractive],
    ['chosenTargets', action.chosenTargets],
    ['validTargets', action.validTargets],
    ['targetReplacementEffectId', action.targetReplacementEffectId],
    ['resultKey', action.resultKey],
    ['minSelection', action.minSelection],
    ['maxSelection', action.maxSelection],
    ['conditionalValue', action.conditionalValue],
    ['destinationZone', action.destinationZone],
    ['destinationZoneAfterPlay', action.destinationZoneAfterPlay],
    ['raid', action.raid],
    ['entryMode', action.entryMode],
    ['raidOptions', action.raidOptions],
    ['paySelectedCardCost', action.paySelectedCardCost],
    ['triggerOnPlayed', action.triggerOnPlayed],
    ['saveResultAs', action.saveResultAs],
  ];
  for (const [key, value] of forbidden) {
    if (value !== undefined) reject([key], `directReturnedRaidBase cannot use ${key}`);
  }
});

export type PlayCardAction = z.infer<typeof PlayCardActionSchema>;

function validateLineDependentPlayState(action: PlayCardAction, context: z.RefinementCtx): void {
  if (
    action.playStateByLine &&
    (action.playState !== undefined ||
      action.conditionalValue !== undefined ||
      action.raid ||
      action.entryMode ||
      action.target === 'directReturnedRaidBase' ||
      isRaidStackPlayTarget(action.target) ||
      (action.destinationZone && !['frontLine', 'energyLine'].includes(action.destinationZone)))
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['playStateByLine'],
      message:
        'playStateByLine requires ordinary field placement without another play-state option',
    });
  }
}
