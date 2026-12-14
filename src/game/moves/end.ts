import { CardAbility, Field, GameState, Keyword } from '@core-types';
import { getOpponentField, getPlayerField, triggerAbilities } from '../effectResolver';
import { DEFAULT_MAX_HAND_SIZE, getPlayerMaxHandSize } from '../effectResolver/queries';
import {
  canOfferOptionalReadyAtEndPhase,
  consumeMaintenanceReadyStep,
} from '../effectResolver/automaticReady';
import { commitReadyTransition } from '../effectResolver/mutators/commitReadyTransition';
import { discardHandToLimit, handLimitSourceId } from '../movement/ruleTransfers';
import { pruneExpiredStatModifiers } from '../effectResolver/passiveFieldEffects/statModifier';
import { refreshResolvedBp } from '../attributes/resolvedAttributeLifecycle';
import { clearResolvedCardEffects } from '../effectResolver/mutators/resolvedCardEffects';
import { isResolvedCardSuppression } from '../effectResolver/mutators/resolvedCardSuppression';
import { getExtendedKeywordOwners } from '../effectResolver/queries/resolvedKeywords';

const END_OF_TURN_TEMP_ABILITY_DURATIONS = new Set([undefined, 'turn', 'attack']);

function shouldPreserveTempEffect(
  effect: { duration?: string; sourcePlayerId?: string },
  preserveUnattributedExtended: boolean,
) {
  if (effect.duration !== 'untilStartOfNextTurn') return false;
  if (effect.sourcePlayerId) return true;
  return preserveUnattributedExtended;
}

function clearTurnScopedStats(
  G: GameState | undefined,
  card: Field['frontLine'][number],
  preserveExtendedBp: boolean,
  preserveKeyword: (keyword: Keyword) => boolean,
) {
  refreshResolvedBp(G, card, (effect) => shouldPreserveTempEffect(effect, preserveExtendedBp));
  const preservedKeywords: NonNullable<Field['frontLine'][number]>['tempKeywords'] = {};
  for (const [keyword, entry] of Object.entries(card.tempKeywords ?? {})) {
    if (entry && preserveKeyword(entry.name)) {
      preservedKeywords[keyword as keyof typeof preservedKeywords] = entry;
    }
  }
  card.tempKeywords = preservedKeywords;
  card.tempEnergyGeneration = 0;
  if (G?.fieldEffects.some((effect) => isTurnGenerationFor(effect, card.gameCardId))) {
    G.fieldEffects = G.fieldEffects.filter(
      (effect) => !isTurnGenerationFor(effect, card.gameCardId),
    );
  }
}

function isTurnGenerationFor(effect: GameState['fieldEffects'][number], cardId: string): boolean {
  return (
    effect.type === 'resolvedCardAttribute' &&
    effect.attribute === 'energyGeneration' &&
    effect.duration === 'turn' &&
    effect.targetCardId === cardId
  );
}

function clearTurnScopedCardEffects(
  G: GameState | undefined,
  card: Field['frontLine'][number],
  preserveExtendedBp: boolean,
) {
  const extendedOwners = getExtendedKeywordOwners(card, G);
  const preserveKeyword = (keyword: Keyword) =>
    extendedOwners.has(keyword) && (Boolean(extendedOwners.get(keyword)) || preserveExtendedBp);
  clearTurnScopedStats(G, card, preserveExtendedBp, preserveKeyword);
  card.tempAbilities = (card.tempAbilities ?? []).filter(
    (ability) => !END_OF_TURN_TEMP_ABILITY_DURATIONS.has(ability.duration),
  );
  // Legacy durationless suppression ends here. Timed suppression stays in
  // suppressionEffects and is evaluated live; never mirror it into legacy flags.
  card.abilitiesSuppressed = false;
  card.suppressedTimings = [];
  card.suppressionEffects = (card.suppressionEffects ?? []).filter(
    (effect) => effect.duration !== 'turn',
  );
  if (G) {
    clearResolvedCardEffects(
      G,
      (effect) =>
        effect.targetCardId === card.gameCardId &&
        (effect.type === 'resolvedAbilityGrant'
          ? END_OF_TURN_TEMP_ABILITY_DURATIONS.has(effect.duration)
          : effect.type === 'resolvedKeywordGrant'
            ? !preserveKeyword(effect.keyword)
            : effect.duration === 'turn'),
    );
  }
}

function applyEndReadyStep(
  G: GameState | undefined,
  card: Field['frontLine'][number],
  ownerId?: string,
) {
  if (G && ownerId && !consumeMaintenanceReadyStep(G, card, ownerId, 'end')) return;
  if (card.restForDuration <= 0) return;

  const next = card.restForDuration - 1;
  const duration = Math.max(0, next);
  if (G) commitReadyTransition(G, card, duration);
  else card.restForDuration = duration;
}

export const processEndOfTurn = (
  currentPlayerField: Field,
  otherPlayerField: Field,
  G?: GameState,
  currentPlayerId?: string,
  otherPlayerId?: string,
  maxHandSize = DEFAULT_MAX_HAND_SIZE,
  deferredReadyCardIds: ReadonlySet<string> = new Set(),
  deferCleanup = false,
) => {
  // 2. Maintenance: Reduce restForDuration
  const lines = [
    {
      line: currentPlayerField.frontLine,
      preserveExtendedBp: false,
      ownerId: currentPlayerId,
      reduceRest: true,
    },
    {
      line: currentPlayerField.energyLine,
      preserveExtendedBp: false,
      ownerId: currentPlayerId,
      reduceRest: true,
    },
    {
      line: otherPlayerField.frontLine,
      preserveExtendedBp: true,
      ownerId: otherPlayerId,
      reduceRest: false,
    },
    {
      line: otherPlayerField.energyLine,
      preserveExtendedBp: true,
      ownerId: otherPlayerId,
      reduceRest: false,
    },
  ];

  lines.forEach(({ line, preserveExtendedBp, ownerId, reduceRest }) => {
    for (const card of line) {
      if (!card) continue;
      if (reduceRest && !deferredReadyCardIds.has(card.gameCardId)) {
        applyEndReadyStep(G, card, ownerId);
      }
      if (!deferCleanup) clearTurnScopedCardEffects(G, card, preserveExtendedBp);
    }
  });

  if (G && !deferCleanup) pruneExpiredStatModifiers(G);
  return currentPlayerField.hand.length <= maxHandSize;
};

/** Cards whose printed optional-ready metadata is live for this end phase. */
export const getOptionalReadyCardIds = (G: GameState, playerId: string): string[] => {
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine]
    .filter((card): card is NonNullable<typeof card> => Boolean(card))
    .filter((card) => canOfferOptionalReadyAtEndPhase(G, card, playerId))
    .map((card) => card.gameCardId);
};

/** Runs end maintenance once, leaving eligible counter-1 cards for choices. */
export const prepareEndTurnMaintenance = (
  G: GameState,
  playerId: string,
  deferredReadyCardIds: ReadonlySet<string>,
) => {
  const currentPlayerField = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const opponentId = playerId === G.playerId ? G.playerTwoId : G.playerId;
  const maxHandSize = getPlayerMaxHandSize(G, playerId);
  processEndOfTurn(
    currentPlayerField,
    opponentField,
    G,
    playerId,
    opponentId,
    maxHandSize,
    deferredReadyCardIds,
    true,
  );
};

/** Completes the post-ready half of end maintenance without repeating it. */
export const finishEndTurnAfterMaintenance = (G: GameState, playerId: string) => {
  const field = getPlayerField(G, playerId);
  const other = getOpponentField(G, playerId);
  for (const [side, preserveExtendedBp] of [
    [field, false],
    [other, true],
  ] as const) {
    for (const card of [...side.frontLine, ...side.energyLine]) {
      if (card) clearTurnScopedCardEffects(G, card, preserveExtendedBp);
    }
  }
  pruneExpiredStatModifiers(G);
  const maxHandSize = getPlayerMaxHandSize(G, playerId);
  G.fieldEffects = G.fieldEffects.filter(
    (effect) =>
      effect.duration !== 'turn' ||
      effect.type === 'resolvedCardAttribute' ||
      effect.type === 'resolvedAbilityGrant' ||
      effect.type === 'resolvedKeywordGrant' ||
      isResolvedCardSuppression(effect),
  );
  const okToEndTurn = field.hand.length <= maxHandSize;
  if (!okToEndTurn) G.stage = 'removeCardsFromHand';
  return { okToEndTurn };
};

/** Queues one native Ready/Keep branch for the current end-phase cursor. */
export const queueOptionalReadyChoice = (G: GameState, playerId: string, cardId: string) => {
  const ability: CardAbility = {
    id: `system-optional-ready-${cardId}`,
    timing: 'onTurnEnd',
    description: 'Choose whether to switch this character to active.',
    actions: [],
    choices: [
      {
        id: `${cardId}:ready`,
        description: 'Ready',
        actions: [],
      },
      {
        id: `${cardId}:keep`,
        description: 'Keep resting',
        actions: [],
      },
    ],
  };
  G.pendingAbilities.push({ ability, sourceCardId: cardId, playerId });
};

/** Records the native branch without turning the choice into an ability action. */
export const recordOptionalReadyChoice = (G: GameState, cardId: string, choiceId: string) => {
  const action = G.postResolutionAction;
  if (action?.type !== 'endTurn' || action.resolvingReadyChoices?.activeCardId !== cardId) return;
  if (choiceId === `${cardId}:ready`) action.resolvingReadyChoices.decision = 'ready';
  if (choiceId === `${cardId}:keep`) action.resolvingReadyChoices.decision = 'keep';
};

export const removeCardsFromHand = (field: Field, maxHandSize = DEFAULT_MAX_HAND_SIZE) => {
  discardHandToLimit(field, maxHandSize);
};

export const finalizeEndTurn = (G: GameState, playerId: string) => {
  const currentPlayerField = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const opponentId = playerId === G.playerId ? G.playerTwoId : G.playerId;
  const maxHandSize = getPlayerMaxHandSize(G, playerId);
  const okToEndTurn = processEndOfTurn(
    currentPlayerField,
    opponentField,
    G,
    playerId,
    opponentId,
    maxHandSize,
  );

  // Clear turn-scoped field effects
  G.fieldEffects = G.fieldEffects.filter(
    (effect) =>
      effect.duration !== 'turn' ||
      effect.type === 'resolvedCardAttribute' ||
      effect.type === 'resolvedAbilityGrant' ||
      effect.type === 'resolvedKeywordGrant' ||
      isResolvedCardSuppression(effect),
  );

  if (!okToEndTurn) {
    G.stage = 'removeCardsFromHand';
  }

  return { okToEndTurn };
};

/**
 * The hand limit is a mandatory system resolution rather than a special UI stage.
 * Keeping it in the normal pending queue gives players the same multi-select,
 * reviewable experience used by card abilities.
 */
export const queueHandLimitResolution = (G: GameState, playerId: string): boolean => {
  const field = getPlayerField(G, playerId);
  const excessCards = field.hand.length - getPlayerMaxHandSize(G, playerId);
  if (excessCards <= 0) return false;

  const ability: CardAbility = {
    id: `system-hand-limit-${playerId}`,
    timing: 'onTurnEnd',
    description: `Your hand exceeds its limit. Discard exactly ${excessCards} card${excessCards === 1 ? '' : 's'} from your hand.`,
    actions: [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'removal',
        count: excessCards,
        minSelection: excessCards,
        maxSelection: excessCards,
        restrictions: { zones: ['hand'] },
      },
    ],
  };

  G.pendingAbilities.push({
    ability,
    sourceCardId: handLimitSourceId(playerId),
    playerId,
  });
  return true;
};

export const orchestration = {
  performEndTurn: (G: GameState, playerId: string) => {
    // Trigger onTurnEnd abilities
    const pendingAbilities = triggerAbilities(G, 'onTurnEnd', { playerId });
    if (pendingAbilities) {
      return { pendingAbilities: true };
    }

    return finalizeEndTurn(G, playerId);
  },
};
