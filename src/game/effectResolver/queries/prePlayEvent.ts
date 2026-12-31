import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import {
  AggregateCardRestrictions,
  AggregateCountSource,
  CardInstance,
  CardRestrictions,
  EffectAction,
  Field,
  GameState,
} from '@core-types';
import { compare } from '../compare';
import { combineAttribute } from '../../attributes/evaluation';
import { quotePlayCost, type PlayCostQuote } from './getEffectivePlayCost';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { findCardById } from './findCardById';
import { matchesRestrictions } from './matchesRestrictions';
import {
  resolveSelectedCardAggregateCount,
  SelectedCardCountSource,
} from './resolveSelectedCardAggregateCount';

type SelectedPrePlayCardsCountSource = {
  source: 'selectedPrePlayCards';
  restrictions?: AggregateCardRestrictions;
};

type PrePlayRevealCountSource = SelectedPrePlayCardsCountSource | AggregateCountSource;

export function buildPrePlayTargetAction(card: CardInstance): EffectAction {
  return {
    type: 'chooseTarget',
    target: 'choice',
    count: 1,
    restrictions: resolveCardDefinition(card).prePlayTargetSelection!.restrictions,
  };
}

export function buildPrePlayRevealAction(card: CardInstance): EffectAction {
  const selection = resolveCardDefinition(card).prePlayRevealSelection!;
  return {
    type: 'chooseTarget',
    target: 'choice',
    targetGroups: [
      {
        minCount: selection.minSelection ?? 0,
        maxCount: selection.maxSelection ?? 16,
        restrictions: selection.restrictions,
      },
    ],
  };
}

export function getPrePlayEventApCost(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetId: string,
  sourceZone: 'hand' | 'removal' = 'hand',
): number {
  return quotePrePlayEvent(G, card, playerId, targetId, sourceZone).cost.apCost;
}

export function quotePrePlayEvent(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetId: string,
  sourceZone: 'hand' | 'removal',
): PlayCostQuote {
  const quote = quotePlayCost(G, card, playerId, sourceZone);
  const targetCard = findCardById(G, targetId);
  if (!targetCard) return quote;

  const extraReduction =
    resolveCardDefinition(card).prePlayTargetSelection?.apCostModifiers?.reduce((total, modifier) => {
      return matchesRestrictions(targetCard, modifier.restrictions, {
        G,
        playerId,
        sourceCardId: card.gameCardId,
      })
        ? total + (modifier.reduction.ap ?? 0)
        : total;
    }, 0) ?? 0;

  return applyPrePlayReduction(quote, extraReduction);
}

export function getPrePlayRevealEventApCost(
  G: GameState,
  card: CardInstance,
  playerId: string,
  selectedCardIds: string[],
  sourceZone: 'hand' | 'removal' = 'hand',
): number {
  return quotePrePlayRevealEvent(G, card, playerId, selectedCardIds, sourceZone).cost.apCost;
}

export function quotePrePlayRevealEvent(
  G: GameState,
  card: CardInstance,
  playerId: string,
  selectedCardIds: string[],
  sourceZone: 'hand' | 'removal',
): PlayCostQuote {
  const quote = quotePlayCost(G, card, playerId, sourceZone);
  const extraReduction = getPrePlayRevealApReduction(G, card, playerId, selectedCardIds);
  return applyPrePlayReduction(quote, extraReduction);
}

function applyPrePlayReduction(quote: PlayCostQuote, reduction: number): PlayCostQuote {
  const apCost = combineAttribute('apCost', quote.cost.apCost, [-reduction]);
  return { ...quote, cost: { ...quote.cost, apCost } };
}

export function getPrePlayRevealApReduction(
  G: GameState,
  card: CardInstance,
  playerId: string,
  selectedCardIds: string[],
): number {
  return (
    resolveCardDefinition(card).prePlayRevealSelection?.apCostModifiers?.reduce((total, modifier) => {
      const count = resolvePrePlayRevealCountSources(
        G,
        playerId,
        selectedCardIds,
        modifier.count.sources,
        card.gameCardId,
      );
      return compare(count, modifier.count.operator, modifier.count.value)
        ? total + (modifier.reduction.ap ?? 0)
        : total;
    }, 0) ?? 0
  );
}

function resolvePrePlayRevealCountSources(
  G: GameState,
  playerId: string,
  selectedCardIds: string[],
  sources: PrePlayRevealCountSource[],
  sourceCardId?: string,
): number {
  const selectedSources = sources.filter(isSelectedPrePlayCardsCountSource);
  const aggregateSources = sources.filter(
    (source): source is AggregateCountSource => !isSelectedPrePlayCardsCountSource(source),
  );
  return resolveSelectedCardAggregateCount(
    G,
    playerId,
    {
      selectedSources: selectedSources.map(
        (source): SelectedCardCountSource => ({
          source: 'selectedCards',
          cardIds: selectedCardIds,
          restrictions: source.restrictions,
        }),
      ),
      aggregateSources,
    },
    sourceCardId,
  );
}

function isSelectedPrePlayCardsCountSource(
  source: PrePlayRevealCountSource,
): source is SelectedPrePlayCardsCountSource {
  return source.source === 'selectedPrePlayCards';
}

export function getAffordablePrePlayTargets(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  action: EffectAction,
  sourceZone: 'hand' | 'removal' = 'hand',
): string[] {
  return getValidTargetsForAction(G, action, playerId, card.gameCardId).filter(
    (targetId) =>
      getPrePlayEventApCost(G, card, playerId, targetId, sourceZone) <= field.apAvailable,
  );
}

export function canAffordPrePlayRevealEvent(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  candidateIds: string[],
  sourceZone: 'hand' | 'removal' = 'hand',
): boolean {
  const maxSelection = resolveCardDefinition(card).prePlayRevealSelection?.maxSelection ?? 16;
  const relevantCandidateIds = rankPrePlayRevealCandidates(G, card, playerId, candidateIds).slice(
    0,
    maxSelection,
  );
  const subsetCount = 1 << relevantCandidateIds.length;
  for (let mask = 0; mask < subsetCount; mask += 1) {
    const selectedCardIds = relevantCandidateIds.filter((_, index) => (mask & (1 << index)) !== 0);
    if (selectedCardIds.length > maxSelection) continue;
    if (
      getPrePlayRevealEventApCost(G, card, playerId, selectedCardIds, sourceZone) <=
      field.apAvailable
    )
      return true;
  }
  return false;
}

function rankPrePlayRevealCandidates(
  G: GameState,
  card: CardInstance,
  playerId: string,
  candidateIds: string[],
): string[] {
  const selectedSources =
    resolveCardDefinition(card).prePlayRevealSelection?.apCostModifiers
      ?.flatMap((modifier) => modifier.count.sources)
      .filter(isSelectedPrePlayCardsCountSource) ?? [];

  return [...candidateIds].sort((leftId, rightId) => {
    const rightScore = getPrePlayRevealCandidateScore(
      G,
      playerId,
      rightId,
      selectedSources,
      card.gameCardId,
    );
    const leftScore = getPrePlayRevealCandidateScore(
      G,
      playerId,
      leftId,
      selectedSources,
      card.gameCardId,
    );
    return rightScore - leftScore;
  });
}

function getPrePlayRevealCandidateScore(
  G: GameState,
  playerId: string,
  cardId: string,
  sources: SelectedPrePlayCardsCountSource[],
  sourceCardId: string,
): number {
  const card = findCardById(G, cardId);
  if (!card) return 0;
  return sources.filter((source) => {
    const restrictions = source.restrictions as CardRestrictions | undefined;
    return restrictions
      ? matchesRestrictions(card, restrictions, { G, playerId, sourceCardId })
      : true;
  }).length;
}

export function getValidPrePlayRevealTargets(
  G: GameState,
  card: CardInstance,
  playerId: string,
  action: EffectAction,
): string[] {
  const targets = getValidTargetsForAction(G, action, playerId, card.gameCardId);
  if (!resolveCardDefinition(card).prePlayRevealSelection?.excludeSource) return targets;
  return targets.filter((targetId) => targetId !== card.gameCardId);
}
