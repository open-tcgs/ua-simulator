import type { CardInstance, GameState } from '@core-types';
import type { TransferRaidTopAction } from '../../../types/actions/transferRaidTop';
import { isRaidTargetMatch } from '@engine/utils';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getPlayerField } from './getPlayerField';
import { canEnterFieldZone } from './canEnterFieldZone';
import { checkPlayRestrictions } from './checkPlayRestrictions';
import { isRaidPrerequisitesMet } from './checkRaidPrerequisites';
import { matchesRestrictions } from './matchesRestrictions';
import { isTargetProtected } from './isTargetProtected';
import { getEffectiveCardName } from './getEffectiveCardName';

export function getValidRaidTopTransferTargets(
  G: GameState,
  action: TransferRaidTopAction,
  sourceCardId: string,
  playerId: string,
): string[] {
  const source = findCardById(G, sourceCardId);
  const origin = findCardContainer(G, sourceCardId);
  if (!source || !hasRestorableBase(source) || !isOwnFieldOrigin(origin, playerId)) return [];
  if (!hasRaidTransferAdmission(G, source, playerId)) return [];
  return getPlayerField(G, playerId)
    .frontLine.filter((target) =>
      isValidTransferTarget(G, source, target, action, sourceCardId, playerId),
    )
    .map((target) => target.gameCardId);
}

function hasRestorableBase(source: CardInstance): boolean {
  return (
    !!source.isRaided && !!source.cardsUnder?.some((card) => card.gameCardId === source.raidedCard)
  );
}

function isOwnFieldOrigin(origin: ReturnType<typeof findCardContainer>, playerId: string): boolean {
  return (
    !!origin && origin.playerId === playerId && ['frontLine', 'energyLine'].includes(origin.zone)
  );
}

function hasRaidTransferAdmission(G: GameState, source: CardInstance, playerId: string): boolean {
  return (
    isRaidPrerequisitesMet(G, source, playerId) &&
    canEnterFieldZone(G, source, playerId, 'frontLine') &&
    checkPlayRestrictions(G, source, playerId, 'frontLine', { playAsRaid: true })
  );
}

function isValidTransferTarget(
  G: GameState,
  source: CardInstance,
  target: CardInstance,
  action: TransferRaidTopAction,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (target.gameCardId === sourceCardId) return false;
  // An unattacked base can be resting. Explicit posture restrictions still apply below.
  if (target.restForDuration !== 0 && action.restrictions?.hasAttackedThisTurn !== false)
    return false;
  if (
    !isRaidTargetMatch(source, target, {
      G,
      playerId,
      effectiveName: (card) => getEffectiveCardName(G, card, playerId),
    })
  )
    return false;
  if (!matchesRestrictions(target, action.restrictions, { G, sourceCardId, playerId }))
    return false;
  return !isTargetProtected(
    G,
    target,
    sourceCardId,
    playerId,
    'transferRaidTop',
    'frontLine',
    'ability',
    G.activeResolution?.turnPlayerId,
  );
}
