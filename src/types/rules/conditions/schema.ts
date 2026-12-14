import { z } from 'zod';
import { CardRestrictionsSchema } from '../restrictions';
import { shapedObject } from '../../primitives';
import { createAnyOfConditionSchema } from './context/anyOf';
import {
  COUNT_CONDITION_TYPES,
  HISTORY_CONDITION_TYPES,
  LITERAL_CONDITION_TYPES,
  NonRecursiveCardConditionSchemaOptions,
  PRESENCE_CONDITION_TYPES,
  RESULT_CONDITION_TYPES,
  SOURCE_CONDITION_TYPES,
  TURN_WINDOW_CONDITION_TYPES,
} from './registry';

const NonRecursiveCardConditionSchema = z.discriminatedUnion(
  'type',
  NonRecursiveCardConditionSchemaOptions,
);
type NonRecursiveCardCondition = z.infer<typeof NonRecursiveCardConditionSchema>;

export type CardCondition =
  | NonRecursiveCardCondition
  | { type: 'anyOf'; conditions: CardCondition[] };

export const CardConditionSchema: z.ZodType<CardCondition> = z.lazy(() =>
  z
    .discriminatedUnion('type', [
      ...NonRecursiveCardConditionSchema.options,
      createAnyOfConditionSchema(CardConditionSchema),
    ])
    .superRefine((condition, context) => {
      if (condition.type !== 'zoneCheck' || condition.countReference === undefined) return;

      if (condition.value !== 'frontLine') {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['value'],
          message: 'countReference requires value frontLine',
        });
      }

      if (condition.count !== undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['count'],
          message: 'count cannot be combined with countReference',
        });
      }

      if (condition.checkProperty !== undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['checkProperty'],
          message: 'countReference cannot be combined with checkProperty',
        });
      }

      if (condition.restrictions !== undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['restrictions'],
          message: 'countReference compares total front-line occupancy',
        });
      }
    }),
);

export const ConditionalRestrictionsSchema = z.array(
  shapedObject({
    conditions: z.array(CardConditionSchema).optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema),
  }),
);
export type ConditionalRestrictions = z.infer<typeof ConditionalRestrictionsSchema>;

export type CardConditionCountFamily = Extract<
  CardCondition,
  {
    type: (typeof COUNT_CONDITION_TYPES)[number];
  }
>;
export type CardConditionPresenceFamily = Extract<
  CardCondition,
  {
    type: (typeof PRESENCE_CONDITION_TYPES)[number];
  }
>;
export type CardConditionHistoryFamily = Extract<
  CardCondition,
  {
    type: (typeof HISTORY_CONDITION_TYPES)[number];
  }
>;
export type CardConditionResultFamily = Extract<
  CardCondition,
  {
    type: (typeof RESULT_CONDITION_TYPES)[number];
  }
>;
export type CardConditionSourceFamily = Extract<
  CardCondition,
  {
    type: (typeof SOURCE_CONDITION_TYPES)[number];
  }
>;
export type CardConditionTurnWindowFamily = Extract<
  CardCondition,
  {
    type: (typeof TURN_WINDOW_CONDITION_TYPES)[number];
  }
>;
export type CardConditionLiteralFamily = Extract<
  CardCondition,
  {
    type: (typeof LITERAL_CONDITION_TYPES)[number];
  }
>;

export const CardConditionCountFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionCountFamily =>
    COUNT_CONDITION_TYPES.includes(condition.type as (typeof COUNT_CONDITION_TYPES)[number]),
);
export const CardConditionPresenceFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionPresenceFamily =>
    PRESENCE_CONDITION_TYPES.includes(condition.type as (typeof PRESENCE_CONDITION_TYPES)[number]),
);
export const CardConditionHistoryFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionHistoryFamily =>
    HISTORY_CONDITION_TYPES.includes(condition.type as (typeof HISTORY_CONDITION_TYPES)[number]),
);
export const CardConditionResultFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionResultFamily =>
    RESULT_CONDITION_TYPES.includes(condition.type as (typeof RESULT_CONDITION_TYPES)[number]),
);
export const CardConditionSourceFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionSourceFamily =>
    SOURCE_CONDITION_TYPES.includes(condition.type as (typeof SOURCE_CONDITION_TYPES)[number]),
);
export const CardConditionTurnWindowFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionTurnWindowFamily =>
    TURN_WINDOW_CONDITION_TYPES.includes(
      condition.type as (typeof TURN_WINDOW_CONDITION_TYPES)[number],
    ),
);
export const CardConditionLiteralFamilySchema = CardConditionSchema.refine(
  (condition): condition is CardConditionLiteralFamily =>
    LITERAL_CONDITION_TYPES.includes(condition.type as (typeof LITERAL_CONDITION_TYPES)[number]),
);
