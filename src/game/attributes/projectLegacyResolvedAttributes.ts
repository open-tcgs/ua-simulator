import type { FieldEffect, GameState } from '@core-types';
import type { ResolvedAbilityGrant } from '../../types/gameState/fieldEffects/resolvedAbilityGrant';
import type { ResolvedCardAttribute } from '../../types/gameState/fieldEffects/resolvedCardAttribute';
import type { ResolvedKeywordGrant } from '../../types/gameState/fieldEffects/resolvedKeywordGrant';
import type { CardInstance } from '../atoms/runtimeCard';
import { findCardById } from '../effectResolver/queries/findCardById';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { projectGrantedAbility } from '../selectors/cardRuntime';
import { isResolvedCardSuppression } from '../effectResolver/mutators/resolvedCardSuppression';
import { mergeResolvedKeywordGrant } from '../effectResolver/queries/resolvedKeywords';
import { getLivePassiveKeywords } from '../effectResolver/queries/cardKeywords';
import {
  fieldEffectSources,
  liveFieldEffectDeclarations,
} from '../effectResolver/queries/liveEffectProviders';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import { isSuppressionSourceOnField } from '../effectResolver/queries/isAbilitySuppressed';
import { normalizeLegacyLiveKeywords } from './legacyKeywordState';
import { liveBpAuraDescriptors } from '../effectResolver/passiveFieldEffects/statModifier';
import {
  isDerivedSuppressionDescriptor,
  liveSuppressionDescriptors,
} from '../effectResolver/passiveFieldEffects/abilitySuppression';
import {
  hasEquivalentLiveKeywordRemoval,
  liveKeywordRemovalEffects,
} from '../effectResolver/passiveFieldEffects/keywordRemoval';

function projectCardDelta(card: CardInstance, effect: ResolvedCardAttribute): void {
  if (effect.attribute === 'bp') {
    if (!effect.clearedOnMove) card.tempBP = (card.tempBP ?? 0) + effect.amount;
    if (effect.duration === 'untilStartOfNextTurn') {
      card.tempBPEffects = [
        ...(card.tempBPEffects ?? []),
        { amount: effect.amount, duration: effect.duration, sourcePlayerId: effect.playerId },
      ];
    }
  } else {
    projectEnergyDelta(card, effect);
  }
}

function projectEnergyDelta(card: CardInstance, effect: ResolvedCardAttribute): void {
  if (effect.duration === 'turn') {
    card.tempEnergyGeneration = (card.tempEnergyGeneration ?? 0) + effect.amount;
  } else if (!('energyGeneration' in card)) {
    card.projectedPermanentEnergy = (card.projectedPermanentEnergy ?? 0) + effect.amount;
  } else {
    // Only legacy projections have an embedded base value to adjust.
    if (typeof card.energyGeneration === 'number') card.energyGeneration += effect.amount;
  }
}

/** Add the card-local compatibility fields to a copy without exposing modifier provenance. */
export function projectResolvedCardAttributes(G: GameState, copy: CardInstance): CardInstance {
  let projected = copy;
  for (const effect of G.fieldEffects) {
    if (effect.type !== 'resolvedCardAttribute' || effect.targetCardId !== copy.gameCardId)
      continue;
    if (effect.attribute === 'energyGeneration' && effect.duration === 'untilStartOfNextTurn')
      continue;
    if (projected === copy) projected = { ...copy };
    projectCardDelta(projected, effect);
  }
  return projected;
}

type CardSuppression = Extract<FieldEffect, { type: 'abilitySuppression'; targetMode: 'card' }>;
type ProjectedResolvedEffect =
  | ResolvedAbilityGrant
  | ResolvedKeywordGrant
  | CardSuppression
  | Extract<FieldEffect, { type: 'playRestriction' }>;

function isProjectedResolvedEffect(effect: FieldEffect): effect is ProjectedResolvedEffect {
  return (
    effect.type === 'resolvedAbilityGrant' ||
    effect.type === 'resolvedKeywordGrant' ||
    effect.type === 'playRestriction' ||
    (effect.type === 'abilitySuppression' && effect.targetMode === 'card')
  );
}

function projectHandPlayRestriction(
  G: GameState,
  effect: Extract<FieldEffect, { type: 'playRestriction' }>,
  fieldEffects: FieldEffect[],
): void {
  if (effect.cardType) {
    const scopedRestriction = { ...effect, sourceCardId: '' };
    delete scopedRestriction.sourceAbilityId;
    fieldEffects.push(scopedRestriction);
    return;
  }
  const players = (G.turnHistory.handPlayPreventedPlayers ??= []);
  if (!players.includes(effect.playerId)) players.push(effect.playerId);
}

function projectResolvedEffect(
  G: GameState,
  effect: ProjectedResolvedEffect,
  fieldEffects: FieldEffect[],
  viewerId?: string | null,
): void {
  if (effect.type === 'playRestriction') {
    projectHandPlayRestriction(G, effect, fieldEffects);
    return;
  }
  const card = findProjectedRecipient(G, effect.targetCardId, viewerId);
  if (!card) return;
  switch (effect.type) {
    case 'resolvedAbilityGrant':
      card.tempAbilities = [...(card.tempAbilities ?? []), projectGrantedAbility(effect)];
      break;
    case 'resolvedKeywordGrant':
      card.tempKeywords = {
        ...card.tempKeywords,
        [effect.keyword]: mergeResolvedKeywordGrant(card.tempKeywords?.[effect.keyword], effect),
      };
      break;
    case 'abilitySuppression':
      projectSuppression(G, card, effect, viewerId);
      break;
  }
}

function findProjectedRecipient(G: GameState, cardId: string, viewerId?: string | null) {
  const recipient = findCardContainer(G, cardId);
  if (!recipient) return undefined;
  const { container, playerId, zone } = recipient;
  const card = container.find((candidate) => candidate?.gameCardId === cardId);
  if (!card || viewerId === undefined) return card;
  return canViewCardEffect(G, card, zone, playerId, viewerId) ? card : undefined;
}

function projectSuppression(
  G: GameState,
  card: CardInstance,
  effect: CardSuppression,
  viewerId?: string | null,
): void {
  const { duration, scope, suppressedTimings, sourceCardId, playerId, targetOwner } = effect;
  const sourceBound = duration === 'whileSourceOnField';
  if (sourceBound && !isSuppressionSourceOnField(G, sourceCardId)) return;
  if (effect.legacyMarker && !sourceBound) {
    if (suppressedTimings) {
      card.suppressedTimings = [...(card.suppressedTimings ?? []), ...suppressedTimings];
    } else {
      card.abilitiesSuppressed = true;
    }
    return;
  }
  const includeSource = sourceBound || viewerId === undefined;
  card.suppressionEffects = [
    ...(card.suppressionEffects ?? []),
    {
      duration,
      scope,
      suppressedTimings,
      playerId,
      targetOwner,
      ...(includeSource ? { sourceCardId } : {}),
    },
  ];
}

export function projectResolvedCardSuppression(
  G: GameState,
  copy: CardInstance,
  viewerId?: string | null,
): CardInstance {
  let projected = copy;
  for (const effect of G.fieldEffects) {
    if (!isResolvedCardSuppression(effect) || effect.targetCardId !== copy.gameCardId) continue;
    if (projected === copy) projected = { ...copy };
    projectSuppression(G, projected, effect, viewerId);
  }
  return projected;
}

export function projectResolvedCardKeywords(
  G: GameState,
  copy: CardInstance,
  source: CardInstance,
  turnPlayerId?: string,
): CardInstance {
  let projected = copy;
  for (const effect of G.fieldEffects) {
    if (effect.type !== 'resolvedKeywordGrant' || effect.targetCardId !== copy.gameCardId) {
      continue;
    }
    if (projected === copy) projected = { ...copy, tempKeywords: { ...copy.tempKeywords } };
    projected.tempKeywords[effect.keyword] = mergeResolvedKeywordGrant(
      projected.tempKeywords[effect.keyword],
      effect,
    );
  }
  const live = getLivePassiveKeywords(source, G, turnPlayerId);
  return live.length
    ? { ...projected, tempKeywords: projectKeywordEntries(projected, live) }
    : projected;
}

function canViewCardEffect(
  G: GameState,
  card: CardInstance,
  zone: string,
  ownerId: string,
  viewerId: string | null,
): boolean {
  if (zone === 'hand') return ownerId === viewerId;
  if (zone === 'deckWindow' || zone === 'revealed')
    return G.activeResolution?.playerId === viewerId;
  if (zone === 'frontLine' || zone === 'energyLine') return true;
  if (zone === 'under') return isPublicAttachment(G, card.gameCardId);
  return card.visibility === 'public';
}

function isPublicAttachment(G: GameState, cardId: string): boolean {
  function hasPublicChild(card: CardInstance): boolean {
    return (card.cardsUnder ?? []).some(
      (child) =>
        child.visibility === 'public' && (child.gameCardId === cardId || hasPublicChild(child)),
    );
  }
  return [G.playerField, G.playerTwoField].some((field) =>
    [...field.frontLine, ...field.energyLine, ...field.sidelined, ...field.removal].some(
      (card) =>
        !!card &&
        card.visibility !== 'private' &&
        card.visibility !== 'hidden' &&
        hasPublicChild(card),
    ),
  );
}

function isReplacedLiveDescriptor(effect: FieldEffect): boolean {
  return effect.type === 'statModifier' || isDerivedSuppressionDescriptor(effect);
}

function projectStoredEffects(
  projected: GameState,
  liveKeywordRemovals: ReturnType<typeof liveKeywordRemovalEffects>,
  viewerId?: string | null,
): FieldEffect[] {
  const fieldEffects: FieldEffect[] = [];
  for (const effect of projected.fieldEffects) {
    if (isReplacedLiveDescriptor(effect)) continue;
    if (
      effect.type === 'keywordRemoval' &&
      hasEquivalentLiveKeywordRemoval(effect, liveKeywordRemovals)
    ) {
      continue;
    }
    if (isProjectedResolvedEffect(effect)) {
      projectResolvedEffect(projected, effect, fieldEffects, viewerId);
      continue;
    }
    if (effect.type !== 'resolvedCardAttribute') {
      fieldEffects.push(effect);
      continue;
    }
    if (effect.attribute === 'energyGeneration' && effect.duration === 'untilStartOfNextTurn') {
      fieldEffects.push({
        type: 'modifyEnergyGeneration',
        value: effect.amount,
        targetRestrictions: { cardId: [effect.targetCardId] },
        sourceCardId: effect.sourceCardId,
        playerId: effect.playerId,
        duration: effect.duration,
      });
      continue;
    }
    const card = findCardById(projected, effect.targetCardId);
    if (card) projectCardDelta(card, effect);
  }
  return fieldEffects;
}

function hasProjectedStoredEffects(G: GameState): boolean {
  return G.fieldEffects.some(
    (effect) =>
      effect.type === 'resolvedCardAttribute' ||
      isProjectedResolvedEffect(effect) ||
      isReplacedLiveDescriptor(effect),
  );
}

function collectLiveKeywordGrants(G: GameState, turnPlayerId?: string) {
  const recipients = new Map<string, CardInstance>();
  let grantsToField = false;
  for (const { source, action } of liveFieldEffectDeclarations(G, 'gainKeyword')) {
    recipients.set(source.gameCardId, source);
    if (action.type === 'gainKeyword' && action.target === 'all') grantsToField = true;
  }
  if (grantsToField) {
    for (const playerId of [G.playerId, G.playerTwoId]) {
      if (!playerId) continue;
      for (const card of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
        recipients.set(card.gameCardId, card);
      }
    }
  }
  const grantsByCard = [...recipients].map(
    ([cardId, card]) => [cardId, getLivePassiveKeywords(card, G, turnPlayerId)] as const,
  );
  return grantsByCard.filter(([, grants]) => grants.length > 0);
}

function projectKeywordEntries(
  card: CardInstance,
  grants: ReturnType<typeof getLivePassiveKeywords>,
): CardInstance['tempKeywords'] {
  const keywords = { ...card.tempKeywords };
  for (const { keyword, value } of grants) {
    const stored = keywords[keyword];
    keywords[keyword] = { ...stored, name: keyword, value: Math.max(stored?.value ?? 0, value) };
  }
  return keywords;
}

function projectLiveKeywordGrants(
  G: GameState,
  entries: ReturnType<typeof collectLiveKeywordGrants>,
  viewerId?: string | null,
) {
  for (const [cardId, grants] of entries) {
    const card = findProjectedRecipient(G, cardId, viewerId);
    if (!card) continue;
    card.tempKeywords = projectKeywordEntries(card, grants);
  }
}

/** An omitted viewer projects the complete state for offline rollback conversion. */
export function projectLegacyResolvedEffects(
  source: GameState,
  viewerId?: string | null,
  turnPlayerId?: string,
): GameState {
  const G = normalizeLegacyLiveKeywords(source);
  const derivedSuppression = [...liveSuppressionDescriptors(G)];
  const liveKeywordRemovals = liveKeywordRemovalEffects(G);
  const liveBpAuras = [...liveBpAuraDescriptors(G)]
    .map(({ effect }) => effect)
    .filter((effect) => findProjectedRecipient(G, effect.sourceCardId, viewerId));
  const liveKeywordGrants = collectLiveKeywordGrants(
    G,
    turnPlayerId ?? G.turnPlayerId ?? getTurnPlayerId(G),
  );
  if (
    !derivedSuppression.length &&
    !liveKeywordRemovals.length &&
    !liveBpAuras.length &&
    !liveKeywordGrants.length &&
    !hasProjectedStoredEffects(G)
  ) {
    return G;
  }

  const projected = structuredClone(G);
  const fieldEffects = projectStoredEffects(projected, liveKeywordRemovals, viewerId);
  projectLiveKeywordGrants(projected, liveKeywordGrants, viewerId);
  projected.fieldEffects = [
    ...fieldEffects,
    ...liveBpAuras,
    ...derivedSuppression,
    ...liveKeywordRemovals,
  ];
  return projected;
}

export const projectLegacyResolvedAttributes = projectLegacyResolvedEffects;
