import { z } from 'zod';
import { CardTypeSchema } from '../../card/properties';

export const PlayPermissionFieldEffectSchema = z.object({
  type: z.literal('playPermission'),
  originZone: z.literal('removal'),
  cardId: z.string().min(1),
  playerId: z.string(),
  sourceCardId: z.string(),
  duration: z.literal('turn'),
});

export type PlayPermissionFieldEffect = z.infer<typeof PlayPermissionFieldEffectSchema>;

export const PlayRestrictionFieldEffectSchema = z.object({
  type: z.literal('playRestriction'),
  originZone: z.literal('hand'),
  cardType: CardTypeSchema.optional(),
  playerId: z.string(),
  sourceCardId: z.string(),
  sourceAbilityId: z.string().optional(),
  duration: z.literal('untilTurnChanges'),
});
