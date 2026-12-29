import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState, PlayCardAction } from '@core-types';
import { isRaidTargetMatch } from '@engine/utils';
import type { CapturedEffectRaid } from '../../../types/actions/effectRaid';
import { getPlayerField } from './getPlayerField';
import { isRaidPrerequisitesMet } from './checkRaidPrerequisites';
import { findCardById } from './findCardById';
import { getEffectiveCardName } from './getEffectiveCardName';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { recordResolvedBp } from '../../attributes/recordResolvedBp';

function raidNameMarker(playerId: string, key: string, name: string): string {
  return `${playerId}:effectRaid:${key}:${name}`;
}

export function isEffectRaidNameAvailable(
  G: GameState,
  card: CardInstance,
  playerId: string,
  key?: string,
): boolean {
  if (!key) return true;
  const { name } = resolveCardDefinition(card);
  if (G.turnHistory.usedNamedAbilities.includes(raidNameMarker(playerId, key, name)))
    return false;
  return !G.turnHistory.events.some(
    (event) =>
      event.type === 'playedCard' &&
      event.playerId === playerId &&
      event.isRaid &&
      event.cardSnapshot?.name === name,
  );
}

export function canUseEffectRaid(
  G: GameState,
  card: CardInstance,
  action: PlayCardAction,
  playerId: string,
  sourceCardId?: string,
): boolean {
  if (!action.raidOptions) return true;
  const field = getPlayerField(G, playerId);
  const savedBaseIds =
    action.raidOptions.baseTarget === 'savedResult'
      ? getSavedActionResult(G, action.raidOptions.baseResultKey)
      : [];
  const savedBaseId = savedBaseIds.length === 1 ? savedBaseIds[0] : undefined;
  const bases = [...field.frontLine, ...field.energyLine].filter(
    (base) =>
      action.raidOptions?.baseTarget === 'choice' ||
      (action.raidOptions?.baseTarget === 'savedResult'
        ? savedBaseId !== undefined && base.gameCardId === savedBaseId
        : base.gameCardId === sourceCardId),
  );
  return (
    bases.some((base) =>
      isRaidTargetMatch(card, base, {
        G,
        playerId,
        effectiveName: (candidate) => getEffectiveCardName(G, candidate, playerId),
      }),
    ) &&
    isRaidPrerequisitesMet(G, card, playerId) &&
    isEffectRaidNameAvailable(G, card, playerId, action.raidOptions.nameLimitKey)
  );
}

/** Only call after the captured-base Raid has completed successfully. */
export function completeEffectRaid(
  G: GameState,
  top: CardInstance,
  playerId: string,
  captured?: CapturedEffectRaid,
): void {
  if (!captured) return;
  const playedTop = findCardById(G, top.gameCardId);
  if (!playedTop?.isRaided || !playedTop.raidedCard) return;
  if ('baseCardId' in captured && playedTop.raidedCard !== captured.baseCardId) return;
  if (captured.nameLimitKey) {
    G.turnHistory.usedNamedAbilities.push(
      raidNameMarker(playerId, captured.nameLimitKey, resolveCardDefinition(top).name),
    );
  }
  if (captured.bpBonus !== undefined) recordEffectRaidBp(G, playedTop, playerId, captured.bpBonus);
}

function recordEffectRaidBp(G: GameState, top: CardInstance, playerId: string, amount: number) {
  const cause = G.pendingPlayCard?.zoneChangeCause;
  recordResolvedBp(G, {
    targetCardId: top.gameCardId,
    sourceCardId: cause?.category === 'ability' ? cause.sourceCardId : undefined,
    playerId,
    amount,
    duration: 'turn',
  });
}
