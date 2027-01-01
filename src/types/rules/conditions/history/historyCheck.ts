import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  AbilityCostIncludesSchema,
  AbilityTimingSchema,
  ApPaymentSourceSchema,
  CardRestrictionsSchema,
  ConditionSourceScopeSchema,
  ConditionTargetFieldSchema,
  OperatorSchema,
  TurnPhaseSchema,
  ZonesSchema,
} from '../shared';
import { ZoneChangeCauseCategorySchema } from '../../../primitives';
import { FieldLineZoneSchema } from '../../../primitives/concepts';

export const HistoryCheckValueSchema = z.enum([
  'sidelinedThisTurn',
  'noSidelinedThisTurn',
  'opponentSidelinedThisTurn',
  'noOpponentSidelinedThisTurn',
  'sidelinedByThisCardThisTurn',
  'sidelinedByOpponentAbility',
  'sidelinedByCardName',
  'playedThisTurn',
  'previousHandUse',
  'restedThisTurn',
  'paidApCostThisTurn',
  'abilityActivatedThisTurn',
  'performedExtraDrawThisTurn',
  'triggerAbilityActivatedThisTurn',
  'chosenByAbilityThisTurn',
  'movedToZoneThisTurn',
  'sourceLineMovesThisTurn',
  'movedOutsideMovementPhaseThisTurn',
  'abilityPlayedOrRaidedCharacterThisTurn',
  'abilityPlayedExactInstanceThisTurn',
  'completedRaidThisTurn',
  'revealedThisTurn',
  'revealedFromDeckThisTurn',
  'attackedThisTurn',
  'cardsDrawnThisTurn',
  'lostBattleThisTurn',
  'characterDealtDamage',
]);
export type HistoryCheckValue = z.infer<typeof HistoryCheckValueSchema>;

const ATTACK_HISTORY_ALLOWED_RESTRICTION_KEYS = new Set([
  'name',
  'type',
  'anyOf',
  'uniqueProperty',
  'excludeSource',
]);

function attackHistoryRestrictionsAreSupported(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const restriction = value as Record<string, unknown>;
  if (Object.keys(restriction).some((key) => !ATTACK_HISTORY_ALLOWED_RESTRICTION_KEYS.has(key))) {
    return false;
  }
  if (restriction.uniqueProperty !== undefined && restriction.uniqueProperty !== 'name') {
    return false;
  }
  if (restriction.anyOf === undefined) return true;
  return (
    Array.isArray(restriction.anyOf) &&
    restriction.anyOf.every((branch) => attackHistoryRestrictionsAreSupported(branch))
  );
}

function completedRaidSourceRestrictionsAreSupported(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.keys(value as Record<string, unknown>).every(
    (key) => key === 'name' || key === 'type' || key === 'excludeSource',
  );
}

// Historical predicates may only inspect attributes captured at departure.
export function sidelinedHistoryRestrictionsAreSupported(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const restriction = value as Record<string, unknown>;
  const keys = new Set(['name', 'excludeName', 'type', 'zones', 'targetField', 'anyOf']);
  if (Object.keys(restriction).some((key) => !keys.has(key))) return false;
  return (
    restriction.anyOf === undefined ||
    (Array.isArray(restriction.anyOf) &&
      restriction.anyOf.every(sidelinedHistoryRestrictionsAreSupported))
  );
}

function validateCharacterDamageHistory(
  condition: { sourceOwner?: string; targetField?: string; count?: number },
  ctx: z.RefinementCtx,
): void {
  const allowedKeys = new Set(['type', 'value', 'sourceOwner', 'targetField', 'count']);
  for (const key of Object.keys(condition)) {
    if (!allowedKeys.has(key)) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: `historyCheck characterDealtDamage does not support '${key}'`,
      });
    }
  }
  if (condition.sourceOwner !== undefined && condition.sourceOwner !== 'self') {
    ctx.addIssue({
      code: 'custom',
      path: ['sourceOwner'],
      message: 'characterDealtDamage requires sourceOwner:self',
    });
  }
  if (condition.targetField !== undefined && condition.targetField !== 'opponent') {
    ctx.addIssue({
      code: 'custom',
      path: ['targetField'],
      message: 'characterDealtDamage requires targetField:opponent',
    });
  }
  if (
    condition.count !== undefined &&
    (!Number.isInteger(condition.count) || condition.count < 1)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['count'],
      message: 'characterDealtDamage counts at least one Life damage',
    });
  }
}

export const HistoryCheckConditionSchema = shapedObject({
  type: z.literal('historyCheck'),
  value: HistoryCheckValueSchema,
  from: ZonesSchema.optional(),
  to: ZonesSchema.optional(),
  cause: ZoneChangeCauseCategorySchema.optional(),
  sourceOwner: ConditionTargetFieldSchema.optional(),
  targetField: ConditionTargetFieldSchema.optional(),
  targetCardName: z.string().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  sourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  source: ConditionSourceScopeSchema.optional(),
  operator: OperatorSchema.optional(),
  count: z.number().optional(),
  phase: TurnPhaseSchema.optional(),
  paymentSource: ApPaymentSourceSchema.optional(),
  timing: AbilityTimingSchema.optional(),
  originalCostIncludes: AbilityCostIncludesSchema.optional(),
  apCostPaid: z.number().optional(),
  countMode: z
    .enum(['occurrences', 'handUses', 'handUsesBeforeSourcePlay', 'sourcePlay'])
    .optional(),
  handUseMatch: z
    .strictObject({
      name: z.string().min(1),
      requiredEnergyMin: z.number().nonnegative().optional(),
      raid: z.boolean().optional(),
      beforeSourcePlay: z.literal(true).optional(),
    })
    .optional(),
}).superRefine((condition, ctx) => {
  if (condition.value === 'characterDealtDamage') {
    validateCharacterDamageHistory(condition, ctx);
    return;
  }
  if (condition.value === 'lostBattleThisTurn') {
    const allowedKeys = new Set(['type', 'value', 'targetField', 'restrictions']);
    for (const key of Object.keys(condition)) {
      if (!allowedKeys.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `historyCheck lostBattleThisTurn does not support '${key}'`,
        });
      }
    }
    if (condition.targetField !== undefined && condition.targetField !== 'self') {
      ctx.addIssue({
        code: 'custom',
        path: ['targetField'],
        message: 'lostBattleThisTurn only supports targetField:self',
      });
    }
    if (Object.keys(condition.restrictions ?? {}).some((key) => key !== 'excludeSource')) {
      ctx.addIssue({
        code: 'custom',
        path: ['restrictions'],
        message: 'lostBattleThisTurn supports only excludeSource',
      });
    }
    return;
  }
  if (condition.value === 'sourceLineMovesThisTurn') {
    for (const key of Object.keys(condition)) {
      if (key !== 'type' && key !== 'value') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'This history check only matches the source in its current field stay.',
        });
      }
    }
    return;
  }
  if (condition.value === 'previousHandUse') {
    if (!condition.handUseMatch) {
      ctx.addIssue({
        code: 'custom',
        path: ['handUseMatch'],
        message: 'Supply the exact hand-use match.',
      });
    }
    for (const key of Object.keys(condition)) {
      if (key !== 'type' && key !== 'value' && key !== 'handUseMatch') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'Use handUseMatch for the previous hand use.',
        });
      }
    }
    return;
  }
  if (condition.handUseMatch !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['handUseMatch'], message: 'Requires previousHandUse.' });
  }
  const supportsCountMode =
    condition.countMode === 'occurrences'
      ? condition.value === 'movedToZoneThisTurn'
      : condition.value === 'playedThisTurn';
  if (condition.countMode !== undefined && !supportsCountMode) {
    ctx.addIssue({
      code: 'custom',
      path: ['countMode'],
      message: 'Use occurrences for movedToZoneThisTurn or a play mode for playedThisTurn',
    });
  }
  if (condition.value === 'sidelinedThisTurn' || condition.value === 'noSidelinedThisTurn') {
    const allowedKeys = new Set([
      'type',
      'value',
      'from',
      'targetField',
      'restrictions',
      'count',
      'operator',
    ]);
    for (const key of Object.keys(condition)) {
      if (!allowedKeys.has(key))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `historyCheck ${condition.value} does not support '${key}'`,
        });
    }
    if (
      condition.restrictions &&
      !sidelinedHistoryRestrictionsAreSupported(condition.restrictions)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['restrictions'],
        message:
          'Sidelined history supports only name, excludeName, type, zones (departure zone), targetField, and anyOf restrictions',
      });
    }
    return;
  }
  if (
    condition.value === 'abilityPlayedExactInstanceThisTurn' ||
    condition.value === 'cardsDrawnThisTurn'
  ) {
    const allowedKeys = new Set(['type', 'value', 'count', 'operator']);
    if (condition.value === 'cardsDrawnThisTurn') allowedKeys.add('targetField');
    for (const key of Object.keys(condition)) {
      if (!allowedKeys.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `historyCheck ${condition.value} does not support '${key}'`,
        });
      }
    }
    return;
  }
  if (condition.value === 'completedRaidThisTurn') {
    if (
      condition.apCostPaid !== undefined &&
      (!Number.isInteger(condition.apCostPaid) || condition.apCostPaid < 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['apCostPaid'],
        message: 'Raid AP paid must be a nonnegative integer',
      });
    }
    const allowedKeys = new Set([
      'apCostPaid',
      'type',
      'value',
      'sourceRestrictions',
      'phase',
      'count',
      'operator',
      'targetField',
    ]);
    for (const key of Object.keys(condition)) {
      if (!allowedKeys.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `historyCheck completedRaidThisTurn does not support '${key}'`,
        });
      }
    }
    if (condition.targetField !== undefined && condition.targetField !== 'self') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetField'],
        message: 'completedRaidThisTurn only supports targetField:self',
      });
    }
    if (
      condition.sourceRestrictions !== undefined &&
      !completedRaidSourceRestrictionsAreSupported(condition.sourceRestrictions)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sourceRestrictions'],
        message:
          'completedRaidThisTurn sourceRestrictions support only name, type and excludeSource',
      });
    }
    return;
  }
  if (condition.value !== 'attackedThisTurn') return;

  const allowedKeys = new Set([
    'type',
    'value',
    'from',
    'targetField',
    'targetCardName',
    'restrictions',
    'count',
    'operator',
  ]);
  for (const key of Object.keys(condition)) {
    if (!allowedKeys.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `historyCheck attackedThisTurn does not support '${key}'`,
      });
    }
  }
  if (condition.from !== undefined && !FieldLineZoneSchema.safeParse(condition.from).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['from'],
      message: 'attackedThisTurn from must be frontLine or energyLine',
    });
  }
  if (
    condition.restrictions !== undefined &&
    !attackHistoryRestrictionsAreSupported(condition.restrictions)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['restrictions'],
      message:
        'attackedThisTurn supports only name, type, excludeSource, anyOf, and uniqueProperty:name restrictions',
    });
  }
});
