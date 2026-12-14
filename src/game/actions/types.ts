import { GameState, EffectAction, CanonicalEffectAction, ActionType } from '@core-types';
import { ResolverContext, ResolutionResult } from '../effectResolver/types';

export type ActionHandler = (
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  context?: ResolverContext,
) => number | ResolutionResult;

type CanonicalActionType = CanonicalEffectAction['type'];

export type ActionForType<K extends ActionType> = K extends CanonicalActionType
  ? Extract<CanonicalEffectAction, { type: K }>
  : EffectAction;

export type TypedActionHandler<T> = (
  G: GameState,
  action: T,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  context?: ResolverContext,
) => number | ResolutionResult;

export type ActionHandlerRegistry = Partial<{
  [K in ActionType]: TypedActionHandler<ActionForType<K>>;
}>;
