import { z } from 'zod';
import { AbilityActivatedEventSchema } from './abilityActivated';
import { AbilityTargetChosenEventSchema } from './abilityTargetChosen';
import { AttackDeclaredEventSchema } from './attackDeclared';
import { BattleResolvedEventSchema } from './battleResolved';
import { BlockDeclaredEventSchema } from './blockDeclared';
import { BpIncreasedEventSchema } from './bpIncreased';
import { BpDecreasedEventSchema } from './bpDecreased';
import { CardBecameActiveEventSchema } from './cardBecameActive';
import { CardRestedEventSchema } from './cardRested';
import { CardsDrawnEventSchema } from './cardsDrawn';
import { ExtraDrawEventSchema } from './extraDraw';
import { LifeDamageTakenEventSchema } from './lifeDamageTaken';
import { MovedToZoneEventSchema } from './movedToZone';
import { PaidAbilityApEventSchema } from './paidAbilityAp';
import { PlayedCardEventSchema } from './playedCard';
import { RevealEventSchema } from './reveal';
import { SidelinedEventSchema } from './sidelined';

export const GameEventSchema = z.discriminatedUnion('type', [
  SidelinedEventSchema,
  PaidAbilityApEventSchema,
  CardsDrawnEventSchema,
  ExtraDrawEventSchema,
  AbilityActivatedEventSchema,
  AbilityTargetChosenEventSchema,
  AttackDeclaredEventSchema,
  BlockDeclaredEventSchema,
  BattleResolvedEventSchema,
  LifeDamageTakenEventSchema,
  MovedToZoneEventSchema,
  PlayedCardEventSchema,
  CardRestedEventSchema,
  CardBecameActiveEventSchema,
  BpIncreasedEventSchema,
  BpDecreasedEventSchema,
  RevealEventSchema,
]);

export type GameEvent = z.infer<typeof GameEventSchema>;
