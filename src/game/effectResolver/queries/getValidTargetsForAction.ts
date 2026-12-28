import { findCopyableAbility } from './findCopyableAbility';
import { filterFieldSelectionByStatSum } from './fieldSelectionStatSum';
import { CardInstance, CardRestrictions, EffectAction, Field, GameState, Zones } from '@core-types';
import { getDepartedPrivateCards } from './departedPrivateCards';
import { getPlayerField } from './getPlayerField';
import { conditionalTargetEffect } from './conditionalTargetEffect';
import { getOpponentField } from './getOpponentField';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { applyCandidateBpRangeModifiers } from '../bpRangeModifiers';
import { isInteractiveAction } from '../logic/interactiveActions';
import { getRaidStackPlayTargets } from './getRaidStackPlayTargets';
import { matchesRestrictions } from './matchesRestrictions';
import { isAbilityApReadyBlocked } from './isAbilityApReadyBlocked';
import { isTargetProtected } from './isTargetProtected';
import { findCardById } from './findCardById';
import { canPlayCard } from './canPlayCard';
import { canPlaySelectedCardsInEmptySlots } from './emptySlotPlay';
import { checkPlayRestrictions } from './checkPlayRestrictions';
import { ActionByType, hasActionField, TargetAction, withActionFields } from './actionLike';
import { getValidPlaceUnderSourceIds } from './getValidPlaceUnderTargetIds';
import { TriggerContext } from '../types';
import { getValidMoveGroupedCardTargets } from './moveGroupedCards';
import { normalizeUnderCardRestrictions } from './underCardVisibility';
import { isImmobileLineMovement } from './isImmobileLineMovement';
import { isMovementRestricted } from './isMovementRestricted';
import { canEnterFieldZone } from './canEnterFieldZone';
import { canMoveAutomaticLineSource } from './canMoveAutomaticLineSource';
import { findCardContainer } from './findCardContainer';
import { resolveOtherLineDestination } from './resolveOtherLineDestination';
import { targetMatchesSelectionRelation } from './selectionRelation';
import {
  getSavedActionResult,
  getSavedActionResultRemainder,
  isExcludedSavedResultCard,
} from '../../actions/saveActionResult';
import { filterSavedLineMoveChoices, getValidLineMoveSourceIds } from './lineMove';
import { canUseEffectRaid } from './effectRaid';
import { canUseEventFromHandByEffect } from './canPlayCard';
import { getPlayTargetPlayerId } from './getPlayTargetPlayerId';
import { getValidRaidTopTransferTargets } from './raidTopTransfer';
import { matchesHandToSidelineRestrictions } from './handToSidelineEnergy';
import { isAreaTarget, resolveTargetIds } from './resolveTargetIds';
import { isOwnerChosenMove } from './isOwnerChosenMove';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getProtectionOperationContext } from './getProtectionOperationContext';
import { filterTargetsByTargetingTax } from './targetingTaxes';
import { getLegalSwapPair, isSinglePartnerSwap } from './swap';
import { canCompleteSwapSelectionRelation } from './swapSelectionRelation';
import type { SwapAction } from '../../../types/actions/swap';

type FieldKeys = Pick<Field, 'frontLine' | 'energyLine' | 'sidelined' | 'removal'>;
type ScanZone = keyof FieldKeys;
type TriggeringCardAction =
  | (ActionByType<'moveToZone'> & { target: 'triggeringCard' })
  | (ActionByType<'switchState'> & { target: 'triggeringCard' })
  | (ActionByType<'modifyBP'> & { target: 'triggeringCard' });

export function isTriggeringCardAction(action: TargetAction): action is TriggeringCardAction {
  return (
    action.target === 'triggeringCard' &&
    (action.type === 'moveToZone' || action.type === 'switchState' || action.type === 'modifyBP')
  );
}
const scanZones: ScanZone[] = ['frontLine', 'energyLine', 'sidelined', 'removal'];

function resolveEarlyTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | undefined {
  return (
    getSpecialCaseTargets(G, action, playerId, sourceCardId, context) ??
    resolveSourceUnderTargets(G, action, playerId, sourceCardId, context) ??
    resolveStaticTargets(G, action, sourceCardId) ??
    resolveTargetGroupTargets(G, action, playerId, sourceCardId, context) ??
    undefined
  );
}

export function getValidTargetsForAction(
  G: GameState,
  action: EffectAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
  taxSelection?: string[],
): string[] {
  action = conditionalTargetEffect(G, action, playerId, sourceCardId, context);
  if (!hasActionField(action, 'target')) return [];
  if (hasBlockedAutomaticLineSource(G, action, playerId, sourceCardId)) return [];
  if (action.type === 'swap' && action.target === 'lastChosen') {
    return getValidPreviouslyChosenSwap(G, action, playerId, sourceCardId, context);
  }
  const candidates = getCandidateTargetsForAction(G, action, playerId, sourceCardId, context);
  const legalCandidates =
    action.type === 'swap'
      ? filterCompletableSwapRelationTargets(
          G,
          action,
          playerId,
          sourceCardId,
          context,
          filterLegalSwapTargets(G, action, playerId, sourceCardId, candidates),
        )
      : filterSavedLineMoveChoices(G, action, playerId, sourceCardId, candidates);
  return filterTargetsByTargetingTax(
    G,
    action,
    filterFieldSelectionByStatSum(
      G,
      action,
      filterMovementRestrictedTargets(G, action, playerId, legalCandidates),
      { sourceCardId: sourceCardId ?? '', playerId, context },
    ),
    { playerId, sourceCardId, context },
    taxSelection ?? action.chosenTargets ?? [],
  );
}

function hasBlockedAutomaticLineSource(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
): boolean {
  return (
    action.type === 'moveToZone' &&
    action.includeSource === true &&
    !canMoveAutomaticLineSource(G, playerId, sourceCardId)
  );
}

function getValidPreviouslyChosenSwap(
  G: GameState,
  action: SwapAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  if (!sourceCardId) return [];
  const targets = resolveTargetIds(G, action, sourceCardId, playerId, context);
  if (targets.length !== 2) return [];
  const [first, second] = targets;
  return getLegalSwapPair(G, first, second, playerId, sourceCardId) ? targets : [];
}

function filterLegalSwapTargets(
  G: GameState,
  action: SwapAction,
  playerId: string,
  sourceCardId: string | undefined,
  candidates: string[],
): string[] {
  if (isSinglePartnerSwap(action)) {
    if (!sourceCardId) return [];
    return candidates.filter((id) => {
      const pair = getLegalSwapPair(G, id, sourceCardId, playerId, sourceCardId);
      if (!pair) return false;
      if (action.restrictions?.sameLine !== false) return true;

      const [partner, source] = pair;
      return (
        (source.zone === 'frontLine' || source.zone === 'energyLine') &&
        resolveOtherLineDestination('otherLine', source.zone) === partner.zone
      );
    });
  }

  const groupLines = action.targetGroups?.flatMap(({ count, restrictions }) =>
    count === 1 && restrictions?.zones?.length === 1 ? restrictions.zones : [],
  );
  if (
    action.targetGroups?.length !== 2 ||
    !groupLines?.includes('frontLine') ||
    !groupLines.includes('energyLine')
  ) {
    return candidates;
  }

  // Once an earlier group pick exists, partners are that pick rather than the
  // remaining candidates (which only hold the later group's cards).
  const partners = action.chosenTargets?.length ? action.chosenTargets : candidates;
  return candidates.filter((id) =>
    partners.some((partnerId) => {
      const pair = getLegalSwapPair(G, id, partnerId, playerId, sourceCardId ?? '');
      return pair !== undefined && pair[0].zone !== pair[1].zone;
    }),
  );
}

/**
 * A `swap` with a selection relation only offers a pick that can still lead to
 * a complete selection whose swapped pair is legal and satisfies the relation.
 * A single-partner swap compares the partner with the implicit source.
 */
function filterCompletableSwapRelationTargets(
  G: GameState,
  action: SwapAction,
  playerId: string,
  sourceCardId: string | undefined,
  context: TriggerContext | undefined,
  candidates: string[],
): string[] {
  if (!action.selectionRelation || action.target === 'lastChosen') return candidates;
  const prefix = action.chosenTargets ?? [];
  return candidates.filter((id) =>
    canCompleteSwapSelectionRelation(
      G,
      action,
      prefix,
      id,
      playerId,
      sourceCardId ?? '',
      context,
      candidates,
    ),
  );
}

function isDirectRaidBase(G: GameState, parentId: string | undefined, cardId: string): boolean {
  if (!parentId) return false;
  const parent = findCardById(G, parentId);
  return !!parent?.isRaided && parent.raidedCard === cardId;
}

function filterMovementRestrictedTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  candidates: string[],
): string[] {
  if (action.type !== 'moveToZone' && action.type !== 'sideline') return candidates;
  const detachBase =
    action.type === 'moveToZone' && action.sourceZone === 'under' && action.detachBase;
  return candidates.filter((cardId) => {
    const card = findCardById(G, cardId);
    const location = card && findCardContainer(G, cardId);
    if (detachBase && !isDirectRaidBase(G, location?.parentCardId, cardId)) return false;
    if (!card || !location) return true;
    const destination =
      action.type === 'sideline'
        ? 'sidelined'
        : resolveOtherLineDestination(action.destinationZone, location.zone);
    return !isMovementRestricted(G, card, location.playerId, destination, {
      category: 'ability',
      sourcePlayerId: playerId,
    });
  });
}

function getCandidateTargetsForAction(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  const earlyTargets = resolveEarlyTargets(G, action, playerId, sourceCardId, context);
  if (earlyTargets) {
    const restrictions = getEffectiveRestrictions(G, action, sourceCardId || '', playerId, context);
    return earlyTargets.filter(
      (cardId) => !isExcludedSavedResultCard(G, restrictions.excludeSavedResultKey, cardId),
    );
  }

  const field = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId || '', playerId, context);
  const targetFields = getTargetFields(action, restrictions.targetField, field, opponentField);
  const zonesToSearch = getZonesToSearch(action);
  const allCards = targetFields.flatMap((targetField) =>
    collectTargetCards(targetField, zonesToSearch),
  );
  const savedResultFilteredCards = filterBySavedResult(G, allCards, restrictions.savedResultKey);

  if (!hasDynamicTargetRules(action)) {
    return unfilteredValidTargets(
      G,
      savedResultFilteredCards,
      action,
      playerId,
      sourceCardId,
      context,
    );
  }
  const apTargets = checkApTargets(G, playerId, restrictions, action);
  if (apTargets) return apTargets;
  return dynamicValidTargets(
    G,
    savedResultFilteredCards,
    restrictions,
    action,
    field,
    playerId,
    sourceCardId,
    context,
  );
}

function dynamicValidTargets(
  G: GameState,
  cards: CardInstance[],
  restrictions: CardRestrictions,
  action: TargetAction,
  field: Field,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  return cards
    .filter((c) =>
      isValidDynamicTarget(G, c, restrictions, action, field, playerId, sourceCardId, context),
    )
    .map((c) => c.gameCardId);
}

function isValidDynamicTarget(
  G: GameState,
  card: CardInstance,
  restrictions: CardRestrictions,
  action: TargetAction,
  field: Field,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): boolean {
  const destinationZone = getEffectiveMoveDestination(G, card, action);
  const selectionRelation = getSelectionRelation(action);
  return (
    matchesDynamicTargetRestrictions(
      G,
      card,
      restrictions,
      action,
      sourceCardId ?? '',
      playerId,
      context,
      destinationZone,
    ) &&
    passesDynamicTargetSafety(
      G,
      card,
      action,
      playerId,
      sourceCardId ?? '',
      destinationZone,
      context,
    ) &&
    passesPlayAndCostAdmission(G, action, card, field, playerId, sourceCardId) &&
    passesSelectionRelation(G, selectionRelation, action.chosenTargets, card, context)
  );
}

function getSelectionRelation(action: TargetAction) {
  return hasActionField(action, 'selectionRelation') ? action.selectionRelation : undefined;
}

function isSidelineSelectionAction(action: TargetAction): boolean {
  return (
    action.type === 'sideline' ||
    (action.type === 'moveToZone' && action.destinationZone === 'sidelined')
  );
}

function getSelectionProtectionContext(
  G: GameState,
  card: CardInstance,
  action: TargetAction,
  sourcePlayerId: string,
) {
  const isArea = isAreaTarget(action.target);
  const ownerChooses = isOwnerChosenMove(G, action, sourcePlayerId, card.gameCardId);
  return {
    // Choosing a character for a sideline effect is distinct from sidelining it:
    // "cannot be sidelined" prevents the sideline during resolution, while
    // "cannot be chosen" still blocks selection here.
    actionType: !isArea && isSidelineSelectionAction(action) ? undefined : action.type,
    isAreaEffect: isArea || ownerChooses,
  };
}

function matchesDynamicTargetRestrictions(
  G: GameState,
  card: CardInstance,
  restrictions: CardRestrictions,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context: TriggerContext | undefined,
  destinationZone: string | undefined,
): boolean {
  if (
    action.type === 'moveToZone' &&
    destinationZone === 'sidelined' &&
    findCardContainer(G, card.gameCardId)?.zone === 'hand'
  ) {
    return matchesHandToSidelineRestrictions(G, card, restrictions, sourceCardId, playerId, {
      isAreaEffect:
        isAreaTarget(action.target) || isOwnerChosenMove(G, action, playerId, card.gameCardId),
    });
  }
  const candidateRestrictions = isInteractiveAction(action)
    ? applyCandidateBpRangeModifiers(G, restrictions, playerId, sourceCardId, card)
    : restrictions;
  return matchesRestrictions(card, candidateRestrictions, {
    G,
    sourceCardId,
    playerId,
    ...getSelectionProtectionContext(G, card, action, playerId),
    modifierAmount: (() => {
      if (action.type !== 'modifyBP') return undefined;
      const value = getEffectiveActionValue(G, action, sourceCardId, playerId, context);
      return typeof value === 'number' ? value : undefined;
    })(),
    operationContext: getProtectionOperationContext(G, action, sourceCardId, playerId, context),
    chosenTargets: action.chosenTargets,
    ...getTargetTurnContext(context),
  });
}

function passesDynamicTargetSafety(
  G: GameState,
  card: CardInstance,
  action: TargetAction,
  playerId: string,
  sourceCardId: string,
  destinationZone: string | undefined,
  context: TriggerContext | undefined,
): boolean {
  if (isBlockedImmobileMoveTarget(G, card, action, playerId, sourceCardId)) return false;
  const modifierAmount =
    action.type === 'modifyBP' && sourceCardId
      ? getEffectiveActionValue(G, action, sourceCardId, playerId, context)
      : undefined;
  const { actionType, isAreaEffect } = getSelectionProtectionContext(G, card, action, playerId);
  return !isTargetProtected(
    G,
    card,
    sourceCardId,
    playerId,
    actionType,
    destinationZone,
    'ability',
    context?.turnPlayerId,
    isAreaEffect,
    typeof modifierAmount === 'number' ? modifierAmount : undefined,
    getProtectionOperationContext(G, action, sourceCardId, playerId, context),
  );
}

function passesSelectionRelation(
  G: GameState,
  relation: Parameters<typeof targetMatchesSelectionRelation>[1],
  chosenTargets: string[] | undefined,
  card: CardInstance,
  context?: TriggerContext,
): boolean {
  return targetMatchesSelectionRelation(G, relation, chosenTargets, card, context?.turnPlayerId);
}

function getTargetTurnContext(context?: TriggerContext): { turnPlayerId?: string } {
  return { turnPlayerId: context?.turnPlayerId };
}

function passesPlayAndCostAdmission(
  G: GameState,
  action: TargetAction,
  card: CardInstance,
  field: Field,
  playerId: string,
  sourceCardId?: string,
): boolean {
  if (action.type !== 'playCard') return true;
  if (!canPlaySelectedCardsInEmptySlots(G, action, playerId, [card.gameCardId])) return false;
  const playPlayerId = getPlayTargetPlayerId(G, action, playerId);
  const playField = playPlayerId === playerId ? field : getPlayerField(G, playPlayerId);
  if (!matchesSelectedCardCostRule(G, action, card, playField, playPlayerId, sourceCardId)) {
    return false;
  }
  if (card.type === 'event') {
    if (action.playStateByLine) return false;
    if (playField.hand.some((candidate) => candidate.gameCardId === card.gameCardId)) {
      return canUseEventFromHandByEffect(
        G,
        playField,
        card,
        playPlayerId,
        action.restrictions?.ignoreEnergy,
      );
    }
  }
  return (
    passesEffectPlayRestrictions(G, action, card, playPlayerId) &&
    canUseEffectRaid(G, card, action, playPlayerId, sourceCardId)
  );
}

function passesEffectPlayRestrictions(
  G: GameState,
  action: ActionByType<'playCard'>,
  card: CardInstance,
  playPlayerId: string,
): boolean {
  const playZone = action.destinationZone;
  const zone = playZone === 'frontLine' || playZone === 'energyLine' ? playZone : 'any';
  return action.entryMode === 'playOrRaid'
    ? checkPlayRestrictions(G, card, playPlayerId, zone, {
        playAsRaid: false,
        playMode: 'effect',
      }) ||
        checkPlayRestrictions(G, card, playPlayerId, zone, { playAsRaid: true, playMode: 'effect' })
    : checkPlayRestrictions(G, card, playPlayerId, zone, {
        playAsRaid: !!action.raid,
        playMode: 'effect',
      });
}

function filterBySavedResult(
  G: GameState,
  cards: CardInstance[],
  resultKey?: string,
): CardInstance[] {
  if (!resultKey) return cards;
  const allowedIds = new Set(getSavedActionResult(G, resultKey));
  return cards.filter((card) => allowedIds.has(card.gameCardId));
}

function isHandReservation(action: TargetAction) {
  return action.type === 'reveal' && action.keepHidden === 1;
}

function getSpecialCaseTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | undefined {
  if (isHandReservation(action)) {
    const hand = getOpponentField(G, playerId).hand;
    return hand.length > 1 ? hand.map((c) => c.gameCardId) : [];
  }
  if (action.type === 'transferRaidTop')
    return getValidRaidTopTransferTargets(G, action, sourceCardId ?? '', playerId);
  if (isTriggeringCardAction(action)) {
    return getValidTriggeringCardTargets(G, action, playerId, sourceCardId, context);
  }
  if (action.type === 'moveGroupedCards') {
    return getValidMoveGroupedCardTargets(G, action, playerId, sourceCardId || '');
  }
  if (action.type === 'lineMove') {
    return getValidLineMoveSourceIds(G, action, playerId, sourceCardId);
  }
  return (
    getUnderActionTargets(G, action, playerId, sourceCardId, context) ??
    getDerivedSpecialTargets(G, action, playerId, sourceCardId, context)
  );
}

function getUnderActionTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | undefined {
  if (action.type === 'reveal' && action.source === 'triggeringDeparture') {
    return sourceCardId
      ? getDepartedPrivateCards(G, playerId, sourceCardId, context).map((card) => card.gameCardId)
      : [];
  }
  switch (action.type) {
    case 'placeUnder':
      return getValidPlaceUnderSourceIds(G, action, playerId, sourceCardId);
    case 'reveal':
    case 'moveToZone':
      if (action.parentRestrictions)
        return getValidParentScopedUnderTargets(G, action, playerId, sourceCardId, context);
  }
}

/**
 * Resolve the event card as an exact identity while retaining the normal
 * restriction, destination, protection, and controller checks. A submitted
 * chosenTargets list is deliberately ignored: this target is supplied by the
 * trigger context, never by a card id chosen by the player.
 */
export function getValidTriggeringCardTargets(
  G: GameState,
  action: TriggeringCardAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  const triggeringCardId = context?.triggeringCardId;
  if (!isTriggeringCardPresent(G, triggeringCardId)) return [];
  const triggeringContainer = findCardContainer(G, triggeringCardId);
  if (!triggeringContainer) return [];

  // An omitted selection means an automatic exact reference. Once a caller
  // supplies a selection (including an explicit empty selection), preserve it
  // instead of silently filling the event card back in.
  if (!isTriggeringSelectionValid(action.chosenTargets, triggeringCardId)) return [];

  const candidateAction = {
    ...action,
    target: 'choice' as const,
    chosenTargets: undefined,
    restrictions: {
      ...(action.restrictions ?? {}),
      cardId: triggeringCardId,
      zones: action.restrictions?.zones ?? [triggeringContainer.zone],
    },
  } as TargetAction;

  return getValidTargetsForAction(G, candidateAction, playerId, sourceCardId, context).filter(
    (cardId) => cardId === triggeringCardId,
  );
}

function isTriggeringCardPresent(G: GameState, cardId: string | undefined): cardId is string {
  return Boolean(cardId && findCardById(G, cardId) && findCardContainer(G, cardId));
}

function isTriggeringSelectionValid(chosenTargets: string[] | undefined, cardId: string): boolean {
  return chosenTargets === undefined || (chosenTargets.length === 1 && chosenTargets[0] === cardId);
}

function getDerivedSpecialTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | undefined {
  if (action.type === 'gainAbility' && action.deriveFromSource) {
    return getValidDerivedAbilitySourceTargets(G, action, playerId, sourceCardId, context);
  }
  if (action.type === 'playCard' && action.target === 'savedResult') {
    return getValidSavedResultPlayTargets(G, action, playerId, sourceCardId, context);
  }
  if (action.type === 'playCard' && action.target === 'directReturnedRaidBase') {
    return getValidDirectReturnedRaidBasePlayTargets(G, action, playerId, sourceCardId, context);
  }
  return action.type === 'playCard' && sourceCardId
    ? getRaidStackPlayTargets(G, action, sourceCardId, playerId, context)
    : undefined;
}

/**
 * Preserve the event-captured direct base identity while still applying the
 * normal interactive play validations. Converting only this fixed identity to
 * a choice action lets the public target prompt reject every other sideline
 * card without introducing a generic saved-card lookup.
 */
function getValidDirectReturnedRaidBasePlayTargets(
  G: GameState,
  action: ActionByType<'playCard'>,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  if (!context?.wasRaidTopReturnReplacement || !context.directBaseId) return [];
  if (context.directBaseResultingZone !== 'sidelined') return [];
  const directBaseContainer = findCardContainer(G, context.directBaseId);
  if (directBaseContainer?.zone !== 'sidelined' || directBaseContainer.playerId !== playerId)
    return [];

  return getValidTargetsForAction(
    G,
    {
      ...action,
      target: 'choice',
      restrictions: { ...(action.restrictions ?? {}), cardId: context.directBaseId },
    },
    playerId,
    sourceCardId,
    context,
  );
}

function getValidSavedResultPlayTargets(
  G: GameState,
  action: ActionByType<'playCard'>,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  const savedIds = getSavedActionResultRemainder(G, action.resultKey);
  if (savedIds.length === 0) return [];

  const candidateAction: TargetAction = {
    ...action,
    target: 'choice',
    zones: action.zones,
    restrictions: {
      ...(action.restrictions ?? {}),
      cardId: savedIds,
    },
  };

  return getValidTargetsForAction(G, candidateAction, playerId, sourceCardId, context);
}

function getValidParentScopedUnderTargets(
  G: GameState,
  action: ActionByType<'reveal' | 'moveToZone'>,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  if (!sourceCardId || !action.parentRestrictions) return [];
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);

  const parentRestrictions = resolveSourceParentRestrictions(
    action.parentRestrictions,
    sourceCardId,
  );
  const parentZones = getParentScanZones(parentRestrictions);
  const field = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const targetFields = getTargetFields(
    action,
    parentRestrictions.targetField,
    field,
    opponentField,
  );

  return targetFields
    .flatMap((targetField) => collectParents(targetField, parentZones))
    .filter((parent) =>
      matchesRestrictions(parent, parentRestrictions, {
        G,
        sourceCardId,
        playerId,
      }),
    )
    .flatMap((parent) => parent.cardsUnder || [])
    .filter((card) =>
      matchesUnderCardTarget(G, card, restrictions, sourceCardId, playerId, action.chosenTargets),
    )
    .map((card) => card.gameCardId);
}

function resolveSourceParentRestrictions(
  restrictions: CardRestrictions,
  sourceCardId: string,
): CardRestrictions {
  const resolveCardId = (cardId: string | string[] | undefined) => {
    if (Array.isArray(cardId)) {
      return cardId.map((id) => (id === 'source' ? sourceCardId : id));
    }
    return cardId === 'source' ? sourceCardId : cardId;
  };

  return {
    ...restrictions,
    cardId: resolveCardId(restrictions.cardId),
    anyOf: restrictions.anyOf?.map((entry) => ({
      ...entry,
      cardId: resolveCardId(entry.cardId),
    })),
  };
}

function getParentScanZones(restrictions: CardRestrictions): ScanZone[] {
  const restrictedZones = restrictions.zones?.filter((zone): zone is ScanZone =>
    scanZones.includes(zone as ScanZone),
  );
  return restrictedZones?.length ? restrictedZones : scanZones;
}

function collectParents(field: Field, parentZones: ScanZone[]): CardInstance[] {
  return parentZones.flatMap((zone) => {
    const cards = field[zone];
    if (!Array.isArray(cards)) return [];
    return cards.filter((card): card is CardInstance => !!card);
  });
}

function resolveTargetGroupTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | null {
  if (!hasActionField(action, 'targetGroups') || !action.targetGroups?.length) return null;

  const seen = new Set<string>();
  for (const group of action.targetGroups) {
    const groupAction = withActionFields(action, {
      targetGroups: undefined,
      restrictions: group.restrictions,
      // Swap relation completion is checked on the grouped action as a whole.
      ...(action.type === 'swap' ? { selectionRelation: undefined } : {}),
    });
    for (const targetId of getValidTargetsForAction(
      G,
      groupAction,
      playerId,
      sourceCardId,
      context,
    )) {
      seen.add(targetId);
    }
  }

  return [...seen];
}

function getValidDerivedAbilitySourceTargets(
  G: GameState,
  action: ActionByType<'gainAbility'>,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  const filter = action.deriveFromSource;
  if (!filter) return [];
  const sourceAction = {
    ...action,
    target: filter.target,
    deriveFromSource: undefined,
  };
  return getValidTargetsForAction(G, sourceAction, playerId, sourceCardId, context).filter(
    (cardId) => {
      const card = findCardById(G, cardId);
      return !!card && findCopyableAbility(G, card, filter) !== undefined;
    },
  );
}

function requiresSelectedCardCost(action: TargetAction): boolean {
  return action.type === 'playCard' && !!action.paySelectedCardCost;
}

function hasDynamicTargetRules(action: TargetAction): boolean {
  return (
    action.type === 'playCard' ||
    (hasActionField(action, 'restrictions') && !!action.restrictions) ||
    (hasActionField(action, 'conditionalRestrictions') && !!action.conditionalRestrictions) ||
    (hasActionField(action, 'selectionRelation') && !!action.selectionRelation) ||
    requiresSelectedCardCost(action)
  );
}

function unfilteredValidTargets(
  G: GameState,
  allCards: CardInstance[],
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] {
  const selectionRelation = hasActionField(action, 'selectionRelation')
    ? action.selectionRelation
    : undefined;
  return allCards
    .filter(
      (card) =>
        passesDynamicTargetSafety(
          G,
          card,
          action,
          playerId,
          sourceCardId ?? '',
          getEffectiveMoveDestination(G, card, action),
          context,
        ) &&
        targetMatchesSelectionRelation(
          G,
          selectionRelation,
          action.chosenTargets,
          card,
          context?.turnPlayerId,
        ),
    )
    .map((card) => card.gameCardId);
}

function isBlockedImmobileMoveTarget(
  G: GameState,
  card: CardInstance,
  action: TargetAction,
  playerId: string,
  sourceCardId: string,
): boolean {
  if (action.type !== 'moveToZone') return false;
  const effectiveDestination = getEffectiveMoveDestination(G, card, action);
  if (
    isImmobileLineMovement(G, card, effectiveDestination, {
      category: 'ability',
      sourceCardId,
      sourcePlayerId: playerId,
    })
  )
    return true;

  const source = findCardContainer(G, card.gameCardId);
  return !!source && !canEnterFieldZone(G, card, source.playerId, effectiveDestination ?? 'none');
}

function getEffectiveMoveDestination(
  G: GameState,
  card: CardInstance,
  action: TargetAction,
): string | undefined {
  if (action.type === 'sideline') return 'sidelined';
  if (action.type !== 'moveToZone') return undefined;
  const sourceZone = findCardContainer(G, card.gameCardId)?.zone;
  return sourceZone
    ? resolveOtherLineDestination(action.destinationZone, sourceZone)
    : action.destinationZone;
}

function matchesSelectedCardCostRule(
  G: GameState,
  action: TargetAction,
  card: CardInstance,
  field: Field,
  playerId: string,
  sourceCardId?: string,
): boolean {
  if (!requiresSelectedCardCost(action)) {
    return true;
  }

  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  const ignoredCosts = {
    ignoreAp: restrictions?.ignoreAp,
    ignoreEnergy: restrictions?.ignoreEnergy,
  };
  if (action.type !== 'playCard' || (!action.raid && action.entryMode !== 'playOrRaid')) {
    return canPlayCard(G, field, card, playerId, ignoredCosts);
  }
  if (action.entryMode === 'playOrRaid' || !action.raidOptions) {
    return canPlayNormallyOrRaid(G, field, card, playerId, ignoredCosts);
  }
  return canPlayCard(G, field, card, playerId, {
    ...ignoredCosts,
    playAsRaid: true,
    raidBaseCardId: sourceCardId,
  });
}

function canPlayNormallyOrRaid(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  ignoredCosts: { ignoreAp?: boolean; ignoreEnergy?: boolean },
): boolean {
  return (
    canPlayCard(G, field, card, playerId, ignoredCosts) ||
    canPlayCard(G, field, card, playerId, { ...ignoredCosts, playAsRaid: true })
  );
}

function resolveSourceUnderTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): string[] | null {
  if (
    action.type !== 'moveToZone' ||
    action.sourceZone !== 'under' ||
    (action.target !== 'choice' && action.target !== 'opponentChoice') ||
    !sourceCardId
  ) {
    return null;
  }

  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);

  const sourceCard = findCardById(G, sourceCardId);
  if (!sourceCard?.cardsUnder?.length) {
    return [];
  }

  return sourceCard.cardsUnder
    .filter((card) =>
      matchesUnderCardTarget(G, card, restrictions, sourceCardId, playerId, action.chosenTargets),
    )
    .map((card) => card.gameCardId);
}

function matchesUnderCardTarget(
  G: GameState,
  card: CardInstance,
  restrictions: CardRestrictions,
  sourceCardId: string,
  playerId: string,
  chosenTargets?: string[],
): boolean {
  const normalized = normalizeUnderCardRestrictions(restrictions);
  const context = {
    G,
    sourceCardId,
    playerId,
    chosenTargets,
  };
  return (
    matchesRestrictions(card, normalized, context) ||
    matchesRestrictions(card, restrictions, context)
  );
}

function resolveStaticTargets(
  G: GameState,
  action: TargetAction,
  sourceCardId?: string,
): string[] | null {
  if (action.target === 'self' && sourceCardId) {
    return [sourceCardId];
  }
  if (action.target === 'lastChosen' && G.activeResolution?.targets) {
    return G.activeResolution.targets;
  }
  return null;
}

function checkApTargets(
  G: GameState,
  playerId: string,
  r: CardRestrictions,
  action: TargetAction,
): string[] | null {
  if (r.name === 'AP') {
    const isRecover = action.type === 'switchState' && action.state === 'active';
    if (isRecover && isAbilityApReadyBlocked(G, playerId)) return [];
    const field = getPlayerField(G, playerId);
    const hasValidAp = field.apLine.some((ap) => ap.isAvailable && ap.isUsed === isRecover);
    return hasValidAp ? ['AP'] : [];
  }
  return null;
}

function isOpponentSide(target?: string): boolean {
  return [
    'opponentChoice',
    'opponentDecision',
    'opponentFrontLine',
    'opponentEnergyLine',
    'opponentAll',
  ].includes(target || '');
}

function getTargetFields(
  action: TargetAction,
  targetField: CardRestrictions['targetField'] | undefined,
  field: Field,
  opponentField: Field,
): Field[] {
  if (targetField === 'any') {
    return [field, opponentField];
  }
  if (targetField === 'opponent') {
    return [opponentField];
  }
  if (targetField === 'self') {
    return [field];
  }
  return [isOpponentSide(action.target) ? opponentField : field];
}

function getZonesToSearch(action: TargetAction): Zones[] {
  const effectZones = getEffectPlayZones(action);
  if (effectZones) return effectZones;

  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  if (restrictions?.returnBaseToHand) {
    return ['sidelined'];
  }

  return restrictions?.zones || ['frontLine', 'energyLine'];
}

function getEffectPlayZones(action: TargetAction): Zones[] | undefined {
  return action.type === 'playCard' && action.zones?.length ? action.zones : undefined;
}

function collectTargetCards(field: unknown, zones: Zones[]): CardInstance[] {
  const f = field as Record<string, (CardInstance | null)[] | undefined>;
  let allCards: CardInstance[] = [];
  for (const zone of zones) {
    if (zone === 'under') {
      allCards = [...allCards, ...collectCardsUnderUnits(field as unknown as FieldKeys)];
    } else {
      const zoneCards = f[zone];
      if (Array.isArray(zoneCards)) {
        allCards = [...allCards, ...(zoneCards.filter(Boolean) as CardInstance[])];
      }
    }
  }
  return allCards;
}

function collectCardsUnderUnits(field: FieldKeys): CardInstance[] {
  return scanZones.flatMap((sz) => {
    const fieldCards = field[sz];
    if (!Array.isArray(fieldCards)) return [];
    return fieldCards
      .filter((p): p is CardInstance => !!p)
      .flatMap((parent) => parent.cardsUnder || []);
  });
}
