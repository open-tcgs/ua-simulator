import { setTurnPhase } from '../turnPhase';
import { GameState } from '@core-types';
import { executeDrawForPlayer } from '../actions/draw';
import { getPlayerField, EffectResolver } from '../effectResolver';
import { commitReadyTransition } from '../effectResolver/mutators/commitReadyTransition';
import { consumeMaintenanceReadyStep } from '../effectResolver/automaticReady';
import { getApAmountForTurn } from '../effectResolver/queries/getApAmountForTurn';
import { pruneExpiredStatModifiers } from '../effectResolver/passiveFieldEffects/statModifier';
import { refreshResolvedBp } from '../attributes/resolvedAttributeLifecycle';
import { clearResolvedAbilityGrants } from '../effectResolver/mutators/resolvedAbilityGrants';
import { clearResolvedCardEffects } from '../effectResolver/mutators/resolvedCardEffects';
import { getExtendedKeywordOwners } from '../effectResolver/queries/resolvedKeywords';
import {
  clearResolvedCardSuppression,
  isResolvedCardSuppression,
} from '../effectResolver/mutators/resolvedCardSuppression';

function clearUntilStartOfNextTurnState(G: GameState, playerId: string) {
  G.fieldEffects = G.fieldEffects.filter(
    (e) =>
      e.duration !== 'untilStartOfNextTurn' ||
      e.playerId !== playerId ||
      e.type === 'resolvedAbilityGrant' ||
      e.type === 'resolvedKeywordGrant' ||
      isResolvedCardSuppression(e) ||
      (e.type === 'resolvedCardAttribute' && e.attribute === 'bp'),
  );
}

function clearUntilStartOfNextTurnTempAbilities(
  G: GameState,
  field: ReturnType<typeof getPlayerField>,
) {
  [...field.frontLine, ...field.energyLine].filter(Boolean).forEach((card) => {
    clearResolvedAbilityGrants(
      G,
      card.gameCardId,
      (duration) => duration === 'untilStartOfNextTurn',
    );
    card.tempAbilities = (card.tempAbilities ?? []).filter(
      (ability) => ability.duration !== 'untilStartOfNextTurn',
    );
  });
}

function clearUntilStartOfNextTurnBpEffects(G: GameState, playerId: string) {
  const fields = [G.playerField, G.playerTwoField];

  fields.forEach((field) => {
    [...field.frontLine, ...field.energyLine].filter(Boolean).forEach((card) => {
      refreshResolvedBp(G, card, (effect) => effect.sourcePlayerId !== playerId);
    });
  });
}

function clearUntilStartOfNextTurnTempKeywords(G: GameState, playerId: string) {
  const fields = [G.playerField, G.playerTwoField];
  const cards = fields
    .flatMap((field) => [...field.frontLine, ...field.energyLine])
    .filter(Boolean);
  for (const card of cards) {
    const owners = getExtendedKeywordOwners(card, G);
    if (!owners.size) continue;
    clearResolvedCardEffects(
      G,
      (effect) =>
        effect.type === 'resolvedKeywordGrant' &&
        effect.targetCardId === card.gameCardId &&
        owners.get(effect.keyword) === playerId,
    );
    for (const [keyword, owner] of owners) {
      if (owner === playerId) delete card.tempKeywords?.[keyword];
    }
  }
}

function clearUntilStartOfNextTurnSuppression(G: GameState, playerId: string) {
  const cards = [
    ...G.playerField.frontLine,
    ...G.playerField.energyLine,
    ...G.playerTwoField.frontLine,
    ...G.playerTwoField.energyLine,
  ].filter(Boolean);
  const ids = new Set(cards.map((card) => card.gameCardId));
  clearResolvedCardSuppression(
    G,
    (effect) =>
      effect.duration === 'untilStartOfNextTurn' &&
      effect.playerId === playerId &&
      ids.has(effect.targetCardId),
  );
  cards.forEach((card) => {
    const effects = card.suppressionEffects ?? [];
    const remainingEffects = effects.filter(
      (effect) => effect.duration !== 'untilStartOfNextTurn' || effect.playerId !== playerId,
    );
    card.suppressionEffects = remainingEffects;
  });
}

function resetTurnHistory(G: GameState) {
  G.fieldEffects = G.fieldEffects.filter((effect) => effect.duration !== 'untilTurnChanges');
  G.turnHistory = {
    sidelinedThisTurn: false,
    cardsSidelinedByAbility: [],
    opponentSidelinedThisTurn: false,
    attackCount: {},
    attackCountByPlayer: {},
    blockCount: {},
    events: [],
    usedAbilities: [],
    usedNamedAbilities: [],
    handPlayPreventedPlayers: [],
    canApDraw: true,
    canMoveCards: true,
    cardsMovedBetweenLines: [],
    processedEventCount: 0,
  };
}

function runStartOfTurnMaintenance(
  G: GameState,
  field: ReturnType<typeof getPlayerField>,
  playerId: string,
  turn: number,
  isStartingPlayer: boolean,
): void {
  [...field.frontLine, ...field.energyLine].filter(Boolean).forEach((card) => {
    if (consumeMaintenanceReadyStep(G, card, playerId, 'start')) {
      commitReadyTransition(G, card, Math.max(0, card.restForDuration - 1));
    }
  });
  for (const ownerId of [G.playerId, G.playerTwoId].filter(
    (id): id is string => id !== undefined,
  )) {
    const ownerField = getPlayerField(G, ownerId);
    EffectResolver.updateEnergyAvailable(G, ownerField, ownerId);
  }
  const apAmount = getApAmountForTurn(turn, isStartingPlayer);
  field.apLine.forEach((card, index) => {
    card.isUsed = false;
    card.isAvailable = index < apAmount;
  });
  field.apAvailable = apAmount;
}

export function drawAtTurnStart(G: GameState, playerId: string, turn: number): void {
  if (turn > 2) executeDrawForPlayer(G, playerId, 'hand', 1, 'turnStart');
}

function openLegacyMain(G: GameState, playerId: string): boolean {
  G.stage = 'main';
  if (G.pendingAbilities.length || G.triggerBuffer.length) {
    G.postResolutionAction = { type: 'mainPhaseStart', playerId, status: 'pending' };
    return true;
  }
  EffectResolver.triggerAbilities(G, 'onMainPhaseStart', { playerId, turnPlayerId: playerId });
  return G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0;
}

function openRulesDrawWindow(G: GameState, playerId: string): boolean {
  if (G.pendingAbilities.length || G.triggerBuffer.length) {
    G.postResolutionAction = { type: 'openDrawWindow', playerId };
    return true;
  }
  G.stage = 'main';
  setTurnPhase(G, 'draw');
  return false;
}

function beginStartTiming(G: GameState, legacyReplay: boolean): void {
  if (legacyReplay) G.turnPhase = undefined;
  else setTurnPhase(G, 'start');
}

export const orchestration = {
  processStartOfTurn: (G: GameState, playerId: string, turn: number, legacyReplay = false) => {
    const field = getPlayerField(G, playerId);
    const startingPlayerId = G.preGame?.firstPlayer ?? G.playerId;
    const isStartingPlayer = playerId === startingPlayerId;
    const stageBeforeStart = G.stage;
    const phaseBeforeStart = G.turnPhase;
    G.stage = 'start';
    G.turn = turn;
    G.turnPlayerId = playerId;

    // 0. Reset Turn History
    resetTurnHistory(G);
    beginStartTiming(G, legacyReplay);

    clearUntilStartOfNextTurnState(G, playerId);
    clearUntilStartOfNextTurnTempAbilities(G, field);
    pruneExpiredStatModifiers(G);
    clearUntilStartOfNextTurnBpEffects(G, playerId);
    clearUntilStartOfNextTurnTempKeywords(G, playerId);
    clearUntilStartOfNextTurnSuppression(G, playerId);

    // Preserve an already-open trigger/life window. This can occur when the
    // start move is replayed by the lifecycle wrapper while combat ordering is
    // still active; that work is not start-of-turn work and must not acquire a
    // main-phase continuation of its own.
    const hadPreexistingResolutionWork =
      G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0;

    // 1. Resolve "Start of Turn" effects (using buffer for multi-player triggers)
    EffectResolver.triggerAbilities(G, 'onTurnStart', { playerId }, [], true);

    const queuedBeforeReady = G.triggerBuffer.length + G.pendingAbilities.length;
    runStartOfTurnMaintenance(G, field, playerId, turn, isStartingPlayer);
    if (
      !hadPreexistingResolutionWork &&
      G.triggerBuffer.length + G.pendingAbilities.length > queuedBeforeReady
    ) {
      G.postResolutionAction = {
        type: 'startReady',
        playerId,
        ...(legacyReplay && { legacyReplay: true }),
      };
      return true;
    }
    drawAtTurnStart(G, playerId, turn);

    if (hadPreexistingResolutionWork) {
      G.stage = stageBeforeStart;
      G.turnPhase = phaseBeforeStart;
      return true;
    }

    return legacyReplay ? openLegacyMain(G, playerId) : openRulesDrawWindow(G, playerId);
  },
};
