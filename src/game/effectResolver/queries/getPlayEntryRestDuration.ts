import type { CardInstance, GameState } from '@core-types';
import { matchesAffinity } from '@engine/utils';
import type { PendingPlayCard } from '../../../types/gameState/resolution/pendingPlayCard';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { conditionsMet } from './conditions';
import { getPlayStateOverride } from './matchesPlayCostReduction';

export interface PlayEntryState {
  restForDuration?: number;
  playState?: 'active' | 'resting';
  playStateByLine?: PendingPlayCard['playStateByLine'];
  playMode?: 'normal' | 'effect';
}

export function getPlayEntryRestDuration(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
  sourceZone: string,
  options: PlayEntryState,
): number {
  const state = resolveEffectivePlayState(G, card, playerId, targetZone, sourceZone, options);
  return resolveRestValue(state, options.restForDuration);
}

function resolveEffectivePlayState(
  G: GameState,
  card: CardInstance | null,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
  sourceZone: string,
  options: PlayEntryState,
): 'active' | 'resting' | undefined {
  const fallback = options.playStateByLine?.[targetZone] ?? options.playState;
  if (!card) return fallback;
  return (
    resolveCardPlayStateOverride(G, card, playerId, targetZone) ??
    getPairedPlayStateOverride(G, card, playerId, sourceZone, options.playMode) ??
    fallback
  );
}

function getPairedPlayStateOverride(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string,
  playMode?: 'normal' | 'effect',
): 'active' | undefined {
  if (playMode === 'effect') return undefined;
  return getPlayStateOverride(G, card, playerId, sourceZone);
}

function resolveRestValue(playState?: 'active' | 'resting', restForDuration?: number): number {
  if (playState === 'active') return 0;
  if (playState === 'resting') return 1;
  return restForDuration !== undefined ? restForDuration : 1;
}

function resolveCardPlayStateOverride(
  G: GameState,
  card: CardInstance | null | undefined,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
): 'active' | 'resting' | undefined {
  if (!card || isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G))
    return undefined;

  return resolveCardDefinition(card).playRestrictions?.find(
    (restriction) =>
      restriction.playState &&
      !restriction.cost &&
      (restriction.zone === 'any' || restriction.zone === targetZone) &&
      conditionsMet(G, restriction, card.gameCardId, playerId),
  )?.playState;
}

export function matchesPlayEntryGrant(
  effect: GameState['fieldEffects'][number],
  card: CardInstance,
  playerId: string,
): effect is Extract<GameState['fieldEffects'][number], { type: 'playEntryState' }> {
  return (
    effect.type === 'playEntryState' &&
    effect.playerId === playerId &&
    matchesAffinity(resolveCardDefinition(card).affinities, effect.affinity)
  );
}
