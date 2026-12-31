import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { settleTargetedLifeTriggerActivation } from './triggerAbility/lifeTriggerActivationHistory';
import { GameState } from '@core-types';
import type { PlayCardAction } from '../../../types/actions/playCard';
import { logger } from '@engine/utils';
import { canEnterFieldZone } from '../queries/canEnterFieldZone';
import { checkPlayRestrictions } from '../queries/checkPlayRestrictions';
import {
  getEmptySlotSelectionDestinations,
  getPendingEmptySlotPlayDestinations,
} from '../queries/emptySlotPlay';
import { findCardById } from '../queries/findCardById';
import { isFieldMoveReplacement } from '../queries/isFieldMoveReplacement';
import { findCardContainer, resolvePendingPlaySourceZone } from '../queries';
import { getValidTargetsForAction } from '../queries/getValidTargetsForAction';
import { getLegalRaidTargetIds } from './abilityMoves/raid/orchestrateRaidTarget';
import { hasActionField } from '../queries/actionLike';
import { executeActions } from '../execute';
import { playCardLogic } from '../mutators/playCardLogic';
import { ResolutionResult } from '../types';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';
import { settlePendingPlayCardCost } from './settlePendingPlayCardCost';
import {
  canCompletePendingPlacement,
  completePendingPlacement,
  recordPendingPlacement,
  retainPendingPlayOnOverflow,
} from './pendingPlacement';
import {
  saveConfirmedTargetsForAction,
  recordTargetGroupForAction,
  recordTargetHistoryForAction,
} from './confirmAbilityTargets/executeActionStep';

import { placeStagedHandPlay } from './stagedHandPlay';

export type PlayCardSelectionMode = 'play' | 'raid';

const DIRECT_SOURCE_ZONES = new Set([
  'hand',
  'deck',
  'life',
  'sidelined',
  'frontLine',
  'energyLine',
]);

/**
 * Orchestrates selecting a card (usually from hand) and playing it to a line.
 * This is used when an ability allows playing a card as an action.
 */
export function executeSelectAndPlayCard(
  G: GameState,
  playerId: string,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
  mode?: PlayCardSelectionMode,
): number | ResolutionResult {
  const preamble = validatePreamble(G);
  if (shouldReturnInitialPreamble(G, preamble)) return preamble;
  if (!canSelectAndPlayPlacement(G, playerId, cardId, placement, mode)) {
    return { status: 'INVALID', playerId };
  }

  const existingPendingPlayResult = resolveExistingPendingPlaySelection(
    G,
    playerId,
    cardId,
    placement,
    mode,
  );
  if (existingPendingPlayResult) return existingPendingPlayResult;

  if (preamble !== undefined) return preamble;

  const actionResult = validateAndExecuteAction(G, cardId, mode);
  if (typeof actionResult === 'object' && 'status' in actionResult) {
    return actionResult;
  }

  // Increment cursor
  G.activeResolution!.actionIndex = (G.activeResolution!.actionIndex || 0) + 1;

  // Handle any play card effect queued by the action
  const playResult = handlePendingPlayCard(G, playerId, placement);
  if (typeof playResult === 'object' && 'status' in playResult) {
    return playResult;
  }

  return actionResult;
}

function shouldReturnInitialPreamble(
  G: GameState,
  preamble: number | undefined,
): preamble is number {
  return preamble !== undefined && !G.pendingPlayCard;
}

function isSelectablePlayCardAction(G: GameState): boolean {
  const action = G.pendingAbilities[0]?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  return (
    action?.type === 'playCard' &&
    (action.target === 'choice' || action.target === 'opponentChoice')
  );
}

export function canSelectAndPlayPlacement(
  G: GameState,
  playerId: string,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
  mode?: PlayCardSelectionMode,
): boolean {
  const pendingPlayCard = G.pendingPlayCard?.cardId === cardId ? G.pendingPlayCard : undefined;
  const raidOnly = requiresRaidEntry(G, pendingPlayCard);
  if (!hasSelectablePlayCard(G, pendingPlayCard, mode, raidOnly)) return false;
  const raidSelection = raidOnly || isRaidSelection(mode, pendingPlayCard);
  const card = findCardById(G, cardId);
  const targetPlayerId = resolveSelectionPlayer(G, playerId, pendingPlayCard);
  if (!card) return false;
  if (!isRaidEntryAllowed(G, targetPlayerId, cardId, raidSelection, pendingPlayCard)) return false;
  return (
    passesLinePlacement(
      G,
      card,
      targetPlayerId,
      placement,
      raidSelection,
      raidOnly,
      pendingPlayCard,
    ) &&
    isCurrentActionCandidateAllowed(G, targetPlayerId, cardId, placement, mode, pendingPlayCard)
  );
}

function isCurrentActionCandidateAllowed(
  G: GameState,
  playerId: string,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
  mode: PlayCardSelectionMode | undefined,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  if (pendingPlayCard) {
    return getPendingEmptySlotPlayDestinations(G, pendingPlayCard)?.includes(placement) ?? true;
  }
  const action = G.pendingAbilities[0]?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  const destinations = getEmptySlotSelectionDestinations(G, action, playerId, [cardId]);
  return (
    (destinations?.includes(placement) ?? true) && validateCurrentActionCandidate(G, cardId, mode)
  );
}

function validateCurrentActionCandidate(
  G: GameState,
  cardId: string,
  mode: PlayCardSelectionMode | undefined,
): boolean {
  const action = G.pendingAbilities[0]?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  const validationAction = getCandidateValidationAction(G, action, cardId, mode);
  if (!validationAction) return true;

  // The candidate is carried by the action. Reference filters should see the
  // last confirmed choice, before the current placement selection is recorded.
  const active = G.activeResolution;
  const validationState = active?.targets?.length
    ? { ...G, activeResolution: { ...active, targets: [] } }
    : G;
  return getValidTargetsForAction(
    validationState,
    validationAction,
    getValidationPlayerId(G),
    getValidationSourceId(G),
    getValidationContext(G),
  ).includes(cardId);
}

function getValidationPlayerId(G: GameState): string {
  return G.activeResolution?.playerId ?? G.pendingAbilities[0]?.playerId ?? '0';
}

function getValidationSourceId(G: GameState): string | undefined {
  return G.pendingAbilities[0]?.sourceCardId;
}

function getValidationContext(G: GameState) {
  return G.activeResolution?.context;
}

function getCandidateValidationAction(
  G: GameState,
  action:
    | NonNullable<GameState['pendingAbilities']>[number]['ability']['actions'][number]
    | undefined,
  cardId: string,
  mode: PlayCardSelectionMode | undefined,
) {
  if (!requiresCandidateValidation(action)) return undefined;
  return withCandidateSourceZone(G, cardId, addCandidateToAction(action, cardId, mode));
}

function addCandidateToAction(
  action: PlayCardAction,
  cardId: string,
  mode: PlayCardSelectionMode | undefined,
) {
  return { ...action, chosenTargets: [cardId], ...(mode ? { raid: mode === 'raid' } : {}) };
}

function requiresCandidateValidation(
  action:
    | NonNullable<GameState['pendingAbilities']>[number]['ability']['actions'][number]
    | undefined,
): action is PlayCardAction {
  return (
    !!action &&
    action.type === 'playCard' &&
    (!!action.zones?.length || hasActionField(action, 'restrictions'))
  );
}

function withCandidateSourceZone(
  G: GameState,
  cardId: string,
  action: PlayCardAction,
): PlayCardAction {
  const sourceZone = findCardContainer(G, cardId)?.zone;
  const zones: NonNullable<PlayCardAction['zones']> = [getCandidateSourceZone(sourceZone)];
  return action.zones?.length ? action : { ...action, zones };
}

function getCandidateSourceZone(
  zone: string | undefined,
): NonNullable<PlayCardAction['zones']>[number] {
  switch (zone) {
    case 'frontLine':
    case 'energyLine':
    case 'removal':
    case 'hand':
    case 'deck':
    case 'sidelined':
    case 'life':
    case 'under':
      return zone;
    default:
      return 'hand';
  }
}

function hasSelectablePlayCard(
  G: GameState,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
  mode: PlayCardSelectionMode | undefined,
  raidOnly: boolean,
): boolean {
  return (
    !isFieldMoveReplacement(pendingPlayCard) &&
    !(raidOnly && mode === 'play') &&
    (isSelectablePlayCardAction(G) || !!pendingPlayCard)
  );
}

function isRaidEntryAllowed(
  G: GameState,
  playerId: string,
  cardId: string,
  raidSelection: boolean,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  if (!raidSelection) return true;
  return (
    canUseRaidEntry(G, pendingPlayCard) && getLegalRaidTargetIds(G, playerId, cardId).length > 0
  );
}

function resolveSelectionPlayer(
  G: GameState,
  playerId: string,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): string {
  return pendingPlayCard?.playerId || G.activeResolution?.playerId || playerId;
}

function isRaidSelection(
  mode: PlayCardSelectionMode | undefined,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  return mode === 'raid' || pendingPlayCard?.isRaid === true;
}

function requiresRaidEntry(
  G: GameState,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  if (pendingPlayCard) return !!pendingPlayCard.effectRaid;
  const action = G.pendingAbilities[0]?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  return action?.type === 'playCard' && !!action.raidOptions;
}

function canUseRaidEntry(
  G: GameState,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  if (
    pendingPlayCard &&
    (pendingPlayCard.effectRaid || pendingPlayCard.entryMode === 'playOrRaid')
  ) {
    return true;
  }
  const action = G.pendingAbilities[0]?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  return action?.type === 'playCard' && (action.raid === true || action.entryMode === 'playOrRaid');
}

function passesLinePlacement(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
  playAsRaid: boolean,
  raidOnly: boolean,
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  if (raidOnly) return true;
  if (resolveCardDefinition(card).type === 'site' && placement === 'frontLine') return false;
  if (pendingPlayCard?.emptySlotsOnly && !playAsRaid) return true;
  if (!canEnterFieldZone(G, card, playerId, placement)) return false;
  return checkPlayRestrictions(G, card, playerId, placement, {
    playAsRaid,
    playMode: pendingPlayCard?.playMode ?? 'effect',
    forMovement: isFieldMoveReplacement(pendingPlayCard),
  });
}

function resolveExistingPendingPlaySelection(
  G: GameState,
  playerId: string,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
  mode?: PlayCardSelectionMode,
): ResolutionResult | undefined {
  if (G.pendingPlayCard?.cardId !== cardId) return;
  if (mode === 'raid') {
    if (
      !canUseRaidEntry(G, G.pendingPlayCard) ||
      getLegalRaidTargetIds(G, G.pendingPlayCard.playerId, cardId).length === 0
    ) {
      return { status: 'INVALID', playerId };
    }
    G.pendingPlayCard.isRaid = true;
  }

  const targetPlayerId = G.pendingPlayCard.playerId || G.activeResolution?.playerId || playerId;
  const playResult = handlePendingPlayCard(G, targetPlayerId, placement);
  return playResult || resolvePendingAbilityQueue(G, targetPlayerId);
}

function validatePreamble(G: GameState): number | undefined {
  if (!G.activeResolution || !G.activeResolution.ability) return 0;
  if (!G.pendingAbilities[0]) return 0;
  return undefined;
}

function validateAndExecuteAction(
  G: GameState,
  cardId: string,
  mode?: PlayCardSelectionMode,
): number | ResolutionResult {
  const pending = G.pendingAbilities[0]!;
  const currentAction = pending.ability.actions[G.activeResolution!.actionIndex || 0];

  if (
    !currentAction?.type ||
    !hasActionField(currentAction, 'target') ||
    (currentAction.target !== 'choice' && currentAction.target !== 'opponentChoice')
  ) {
    logger.warn(`executeSelectAndPlayCard: invalid currentAction or missing type`, currentAction);
    return 0;
  }

  const selectedAction = {
    ...currentAction,
    chosenTargets: [cardId],
    ...(currentAction.type === 'playCard' && mode ? { raid: mode === 'raid' } : {}),
  };

  settleTargetedLifeTriggerActivation(G, pending, G.activeResolution!.actionIndex ?? 0, true);
  G.activeResolution!.targets = [cardId];

  saveConfirmedTargetsForAction(G, selectedAction, [cardId]);
  recordTargetGroupForAction(G, selectedAction, [cardId]);
  recordTargetHistoryForAction(G, selectedAction, [cardId]);

  return executeActions(
    G,
    [selectedAction],
    pending.sourceCardId,
    pending.playerId,
    G.activeResolution!.lastActionResultCount,
    G.activeResolution!.context,
  );
}

function resolvePlaySourceZone(G: GameState, playCardId: string, fromZone?: string): string {
  if (fromZone && DIRECT_SOURCE_ZONES.has(fromZone)) {
    return fromZone;
  }

  const currentZone = findCardContainer(G, playCardId)?.zone || fromZone;
  return currentZone || resolvePendingPlaySourceZone(G, playCardId, fromZone) || 'resolution';
}

function playPendingCard(
  G: GameState,
  targetPlayerId: string,
  playCardId: string,
  placement: 'frontLine' | 'energyLine',
  sourceZone: string,
  resting: boolean,
  triggerOnPlayed = true,
  zoneChangeCause?: NonNullable<GameState['pendingPlayCard']>['zoneChangeCause'],
): boolean | ResolutionResult {
  return playCardLogic(
    G,
    targetPlayerId,
    playCardId,
    placement,
    sourceZone as 'hand' | 'deck' | 'life' | 'sidelined' | 'resolution' | 'revealed',
    {
      restForDuration: resting ? 1 : 0,
      triggerOnPlayed,
      ...(zoneChangeCause ? { zoneChangeCause } : {}),
    },
  );
}

function canCompleteSelectedPlacement(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  placement: 'frontLine' | 'energyLine',
): boolean {
  return (
    canCompletePendingPlacement(G, pending) &&
    (getPendingEmptySlotPlayDestinations(G, pending)?.includes(placement) ?? true)
  );
}

function resolvePendingRaidEntry(
  G: GameState,
  playerId: string,
  pending: NonNullable<GameState['pendingPlayCard']>,
): ResolutionResult {
  if (pending.effectRaid && 'baseCardId' in pending.effectRaid) {
    return resolvePendingAbilityQueue(G, playerId);
  }
  return { status: 'WAITING_FOR_INPUT', stage: 'pickRaidTarget', playerId };
}

/**
 * Internal helper to handle the side effect of playing a card if one was queued.
 */
function handlePendingPlayCard(
  G: GameState,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): ResolutionResult | void {
  if (!G.pendingPlayCard) return;
  const pendingPlayCard = G.pendingPlayCard;
  if (!canCompleteSelectedPlacement(G, pendingPlayCard, placement)) {
    return { status: 'INVALID', playerId };
  }

  const {
    cardId: playCardId,
    resting,
    fromZone,
    triggerOnPlayed,
    zoneChangeCause,
  } = G.pendingPlayCard;
  const targetPlayerId = resolveSelectionPlayer(G, playerId, pendingPlayCard);

  if (pendingPlayCard.isRaid) return resolvePendingRaidEntry(G, targetPlayerId, pendingPlayCard);
  const stagedPlay = placeStagedHandPlay(G, pendingPlayCard, placement);
  if (stagedPlay) return stagedPlay;

  const sourceZone = resolvePlaySourceZone(G, playCardId, fromZone);

  if (!settlePendingPlayCardCost(G, targetPlayerId)) {
    return (
      completePendingPlacement(G, pendingPlayCard, 'aborted', 0) ??
      resolvePendingAbilityQueue(G, targetPlayerId)
    );
  }

  const eventCountBefore = G.turnHistory.events.length;
  const result = playPendingCard(
    G,
    targetPlayerId,
    playCardId,
    placement,
    sourceZone,
    resting,
    triggerOnPlayed,
    zoneChangeCause,
  );

  if (typeof result === 'object' && 'status' in result) {
    retainPendingPlayOnOverflow(G, pendingPlayCard, result);
    return result;
  }

  const count = recordPendingPlacement(G, pendingPlayCard, placement, eventCountBefore);
  return (
    completePendingPlacement(G, pendingPlayCard, 'placed', count) ??
    resolvePendingAbilityQueue(G, targetPlayerId)
  );
}
