import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { nanoid } from 'nanoid';
import {
  Card,
  Field,
  GameState,
  LineMoveOutcome,
  ResolutionDecisionToken,
  Stage,
} from '@core-types';
import { testGame } from '../testGame';
import { RaidCardArgs } from '../../moves/raid';
import type { ResolveLookedCardPlayArgs } from '../../moves/deckOrdering/types';
import type { LineMoveAction } from '@core-types';
import { getLocalMatchState, registerIntegrationMatchClients } from './matchLifecycle';
import { createTestCard } from '../builders';

export type PlayerId = '0' | '1';
export type MatchState = ReturnType<ReturnType<typeof Client>['store']['getState']>;
export type IntegrationMoveResult = {
  applied: boolean;
  state: MatchState;
};
export type OrderCardsArgs = {
  selectedIds?: string[];
  order: string[];
  position: 'top' | 'bottom';
  splitOrder?: { top: string[]; bottom: string[] };
  destinationChoice?: string;
};
export type ConfirmLineMoveSelectionArgs = {
  selectedSourceIds: string[];
  outcomes: NonNullable<LineMoveAction['lineMoveOutcomes']>;
};

type IntegrationClients = Record<PlayerId, ReturnType<typeof Client>>;
type IntegrationStateAccess = {
  getStoreState: (playerId?: PlayerId) => MatchState;
  getState: (playerId?: PlayerId) => GameState;
  getCtx: (playerId?: PlayerId) => MatchState['ctx'];
};

function getFieldForPlayer(G: GameState, playerId: PlayerId): Field {
  return playerId === '0' ? G.playerField : G.playerTwoField;
}

function findCardInField(field: Field, cardId: string): Card | undefined {
  const zones: Array<keyof Field> = [
    'frontLine',
    'energyLine',
    'hand',
    'deck',
    'life',
    'sidelined',
    'removal',
  ];

  for (const zone of zones) {
    const cards = field[zone];
    if (!Array.isArray(cards)) continue;
    const card = cards.find(
      (candidate) => 'gameCardId' in candidate && candidate.gameCardId === cardId,
    );
    if (card) return card as Card;
  }

  return undefined;
}

function getCardZone(field: Field, cardId: string): string | null {
  const zones: Array<keyof Field> = [
    'frontLine',
    'energyLine',
    'hand',
    'deck',
    'life',
    'sidelined',
    'removal',
  ];

  for (const zone of zones) {
    const cards = field[zone];
    if (!Array.isArray(cards)) continue;
    if (cards.some((candidate) => 'gameCardId' in candidate && candidate.gameCardId === cardId)) {
      return zone;
    }
  }

  return null;
}

function waitForClientState(
  client: ReturnType<typeof Client>,
  predicate: (state: MatchState) => boolean,
  message: string,
  timeoutMs: number = 1000,
) {
  return new Promise<MatchState>((resolve, reject) => {
    const check = () => {
      const state = client.store.getState();
      if (predicate(state)) {
        cleanup();
        resolve(state);
      }
    };

    const cleanup = () => {
      clearTimeout(timeoutId);
      unsubscribe();
    };

    const unsubscribe = client.store.subscribe(check);
    const timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(message));
    }, timeoutMs);

    check();
  });
}

function createIntegrationClients(
  game: typeof testGame,
  seed?: string,
): { matchID: string; clients: IntegrationClients } {
  const matchID = nanoid();
  const spec = {
    game: seed === undefined ? game : { ...game, seed },
    numPlayers: 2,
    // Local reuses the master (and its player callbacks) when the storage key matches.
    multiplayer: Local({ storageKey: matchID }),
    matchID,
  };

  return {
    matchID,
    clients: {
      '0': Client({ ...spec, playerID: '0' }),
      '1': Client({ ...spec, playerID: '1' }),
    },
  };
}

async function startIntegrationClients(clients: IntegrationClients) {
  clients['0'].start();
  clients['1'].start();

  await Promise.all([
    waitForClientState(
      clients['0'],
      (state) => !!state?.G && !!state?.ctx,
      'Player 0 client never initialized',
    ),
    waitForClientState(
      clients['1'],
      (state) => !!state?.G && !!state?.ctx,
      'Player 1 client never initialized',
    ),
  ]);
}

function createIntegrationStateAccess(clients: IntegrationClients): IntegrationStateAccess {
  const getStoreState = (playerId: PlayerId = '0') => clients[playerId].store.getState();
  const getState = (playerId: PlayerId = '0') => getStoreState(playerId).G as GameState;
  const getCtx = (playerId: PlayerId = '0') => getStoreState(playerId).ctx;

  return { getStoreState, getState, getCtx };
}

function createMoveInvoker(
  matchID: string,
  clients: IntegrationClients,
  getStoreState: IntegrationStateAccess['getStoreState'],
  onMoveAttempt?: () => void,
) {
  return async (
    playerId: PlayerId,
    label: string,
    move: () => void,
  ): Promise<IntegrationMoveResult> => {
    const beforeStateId = getStoreState(playerId)._stateID;

    onMoveAttempt?.();
    move();

    // Local() uses synchronous in-memory storage and delivers updates before
    // dispatch returns. A rejected move keeps the same ID and may never notify
    // subscribers. Check the master too so a stale client cannot look rejected.
    const state = getStoreState(playerId);
    const authoritative = getLocalMatchState(clients[playerId], matchID);
    if (state._stateID !== authoritative._stateID) {
      throw new Error(`${label}: player ${playerId} is out of sync with the local match`);
    }
    return { applied: state._stateID > beforeStateId, state };
  };
}

async function ensurePlayPhase(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
  access: IntegrationStateAccess,
) {
  if (access.getStoreState('0')?.ctx?.phase === 'play') return;

  await invokeMove('0', 'forcePlayPhase', () => {
    clients['0'].moves.forcePlayPhase();
  });
  if (access.getStoreState('0')?.ctx?.phase !== 'play') {
    throw new Error('forcePlayPhase failed while seeding integration match');
  }
}

async function setSeedState(
  clients: IntegrationClients,
  state: Partial<GameState>,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  const injected = await invokeMove('0', 'setGameState', () => {
    clients['0'].moves.setGameState({ ...state, stage: 'main' });
  });
  if (!injected.applied) {
    throw new Error('setGameState failed while seeding integration match');
  }
}

async function alignSeedTurn(
  clients: IntegrationClients,
  turnPlayer: PlayerId,
  invokeMove: ReturnType<typeof createMoveInvoker>,
  access: IntegrationStateAccess,
) {
  const current = access.getCtx().currentPlayer as PlayerId;
  if (current === turnPlayer) return;

  const endedTurn = await invokeMove(current, 'debugForceEndTurn', () => {
    clients[current].moves.debugForceEndTurn();
  });
  if (!endedTurn.applied || access.getCtx().currentPlayer !== turnPlayer) {
    throw new Error(
      `debugForceEndTurn failed while seeding integration match for player ${turnPlayer}`,
    );
  }
}

async function alignSeedStage(
  clients: IntegrationClients,
  state: Partial<GameState>,
  turnPlayer: PlayerId,
  invokeMove: ReturnType<typeof createMoveInvoker>,
  access: IntegrationStateAccess,
) {
  const stage = state.stage ?? 'main';
  const aligned = () =>
    access.getState(turnPlayer).stage === stage &&
    access.getCtx(turnPlayer).activePlayers?.[turnPlayer] === stage;
  if (aligned()) return;

  await invokeMove(turnPlayer, 'forceStage', () => {
    clients[turnPlayer].moves.forceStage(stage);
  });
  if (!aligned()) {
    throw new Error(`forceStage('${stage}') failed while seeding integration match`);
  }
}

async function applyIntegrationState(
  clients: IntegrationClients,
  state: Partial<GameState>,
  turnPlayer: PlayerId,
  invokeMove: ReturnType<typeof createMoveInvoker>,
  access: IntegrationStateAccess,
) {
  await ensurePlayPhase(clients, invokeMove, access);
  await setSeedState(
    clients,
    {
      ...state,
      playerId: '0',
      playerTwoId: '1',
    },
    invokeMove,
  );
  await alignSeedTurn(clients, turnPlayer, invokeMove, access);
  await alignSeedStage(clients, state, turnPlayer, invokeMove, access);
}

function createStageWaiters(clients: IntegrationClients) {
  return {
    waitForStage: (playerId: PlayerId, stage: Stage, timeoutMs: number = 1000) =>
      waitForClientState(
        clients[playerId],
        (state) => state?.G?.stage === stage,
        `Timed out waiting for G.stage='${stage}' on player ${playerId}`,
        timeoutMs,
      ),
    waitForActivePlayerStage: (playerId: PlayerId, stage: Stage, timeoutMs: number = 1000) =>
      waitForClientState(
        clients[playerId],
        (state) => state?.ctx?.activePlayers?.[playerId] === stage,
        `Timed out waiting for activePlayers['${playerId}']='${stage}'`,
        timeoutMs,
      ),
  };
}

function createMainStageActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    payApDraw: (playerId: PlayerId = '0') =>
      invokeMove(playerId, 'payApDraw', () => {
        clients[playerId].moves.payApDraw();
      }),
    playToFrontLine: (gameCardId: string, playerId: PlayerId = '0') =>
      invokeMove(playerId, `playToFrontLine(${gameCardId})`, () => {
        clients[playerId].moves.playToFrontLine(playerId, gameCardId);
      }),
    playToEnergy: (gameCardId: string, playerId: PlayerId = '0') =>
      invokeMove(playerId, `playToEnergy(${gameCardId})`, () => {
        clients[playerId].moves.playToEnergy(playerId, gameCardId);
      }),
    raidCard: (args: RaidCardArgs, playerId: PlayerId = '0') =>
      invokeMove(playerId, `raidCard(${args.handCardId})`, () => {
        clients[playerId].moves.raidCard(args);
      }),
    activateMainAbility: (cardId: string, actingPlayerId: PlayerId = '0', abilityId?: string) =>
      invokeMove(actingPlayerId, `activateMainAbility(${cardId})`, () => {
        clients[actingPlayerId].moves.activateMainAbility(cardId, actingPlayerId, abilityId);
      }),
    moveBetweenLines: (cardId: string, to: 'frontLine' | 'energyLine', playerId: PlayerId = '0') =>
      invokeMove(playerId, `moveBetweenLines(${cardId}, ${to})`, () => {
        if (to === 'frontLine') {
          clients[playerId].moves.moveToFrontLine(cardId, playerId);
        } else {
          clients[playerId].moves.moveToEnergyLine(cardId, playerId);
        }
      }),
    endMain: (playerId: PlayerId = '0') =>
      invokeMove(playerId, 'endMain', () => {
        clients[playerId].moves.endMain();
      }),
  };
}

function createTurnBoundaryActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    endCombat: (playerId: PlayerId = '0') =>
      invokeMove(playerId, 'endCombat', () => {
        clients[playerId].moves.endCombat();
      }),
    endTurn: (playerId: PlayerId = '0') =>
      invokeMove(playerId, 'endTurn', () => {
        clients[playerId].moves.endTurn(playerId);
      }),
  };
}

function createAbilityActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    cancelPlay: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'cancelPlay', () =>
        clients[playerId].moves.cancelPlay(expectedDecision),
      ),
    pickAbilityTarget: (
      targetId: string,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `pickAbilityTarget(${targetId})`, () => {
        clients[playerId].moves.pickAbilityTarget(targetId, expectedDecision);
      }),
    clearAbilityTargets: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'clearAbilityTargets', () => {
        clients[playerId].moves.clearAbilityTargets(expectedDecision);
      }),
    pickChoice: (
      choiceId: string,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `pickChoice(${choiceId})`, () => {
        clients[playerId].moves.pickChoice(choiceId, expectedDecision);
      }),
    ...createChoiceSubmissionActions(clients, invokeMove),
    confirmAbilityTargets: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'confirmAbilityTargets', () => {
        clients[playerId].moves.confirmAbilityTargets(expectedDecision);
      }),
    ...createLineMoveActions(clients, invokeMove),
    skipAbility: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'skipAbility', () => {
        clients[playerId].moves.skipAbility(expectedDecision);
      }),
    declineRaidTrigger: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'declineRaidTrigger', () => {
        clients[playerId].moves.declineRaidTrigger(expectedDecision);
      }),
    resolveNextAbility: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'resolveNextAbility', () => {
        clients[playerId].moves.resolveNextAbility(expectedDecision);
      }),
    ...createMoveReplacementActions(clients, invokeMove),
  };
}

function createMoveReplacementActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    acceptMoveReplacement: (
      cardId: string,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `acceptMoveReplacement(${cardId})`, () => {
        clients[playerId].moves.acceptMoveReplacement(cardId, expectedDecision);
      }),
    declineMoveReplacement: (
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, 'declineMoveReplacement', () => {
        clients[playerId].moves.declineMoveReplacement(expectedDecision);
      }),
  };
}

function createLineMoveActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    confirmLineMoveSelection: (
      args: ConfirmLineMoveSelectionArgs,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, 'confirmLineMoveSelection', () => {
        clients[playerId].moves.confirmLineMoveSelection(args, expectedDecision);
      }),
    setLineMoveOutcome: (
      outcome: LineMoveOutcome,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, 'setLineMoveOutcome', () => {
        clients[playerId].moves.setLineMoveOutcome(outcome, expectedDecision);
      }),
  };
}

function createChoiceSubmissionActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    submitScalarChoice: (
      value: number,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `submitScalarChoice(${value})`, () => {
        clients[playerId].moves.submitScalarChoice(value, expectedDecision);
      }),
    submitDrawChoice: (
      count: number,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `submitDrawChoice(${count})`, () => {
        clients[playerId].moves.submitDrawChoice(count, expectedDecision);
      }),
    submitApSelection: (
      indices: number[],
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `submitApSelection(${indices.join(',')})`, () => {
        clients[playerId].moves.submitApSelection(indices, expectedDecision);
      }),
    confirmApRestand: (
      accept: boolean,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `confirmApRestand(${accept})`, () => {
        clients[playerId].moves.confirmApRestand(accept, expectedDecision);
      }),
  };
}

function createCancelReplacementAction(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    cancelReplacement: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'cancelReplacement', () =>
        clients[playerId].moves.cancelReplacement(expectedDecision),
      ),
  };
}

function createPlacementAndOrderingActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    ...createSelectAndPlayCardAction(clients, invokeMove),
    choosePlacement: (
      placement: 'frontLine' | 'energyLine',
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `choosePlacement(${placement})`, () => {
        clients[playerId].moves.choosePlacement(placement, expectedDecision);
      }),
    orderCards: (args: OrderCardsArgs, playerId: PlayerId = '0') =>
      invokeMove(playerId, 'orderCards', () => {
        clients[playerId].moves.orderCards(args);
      }),
    ...createChooseTriggerOrderAction(clients, invokeMove),
    resolveLookedCardPlay: (args: ResolveLookedCardPlayArgs, playerId: PlayerId = '0') =>
      invokeMove(playerId, 'resolveLookedCardPlay', () => {
        clients[playerId].moves.resolveLookedCardPlay(args);
      }),
    ...createCancelReplacementAction(clients, invokeMove),
    replaceCard: (
      targetId: string,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `replaceCard(${targetId})`, () => {
        clients[playerId].moves.replaceCard(targetId, expectedDecision);
      }),
    cancelReplacement: (playerId: PlayerId = '0', expectedDecision?: ResolutionDecisionToken) =>
      invokeMove(playerId, 'cancelReplacement', () => {
        clients[playerId].moves.cancelReplacement(expectedDecision);
      }),
  };
}

function createSelectAndPlayCardAction(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    selectAndPlayCard: (
      cardId: string,
      placement: 'frontLine' | 'energyLine',
      mode?: 'play' | 'raid',
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `selectAndPlayCard(${cardId}, ${placement})`, () => {
        clients[playerId].moves.selectAndPlayCard(cardId, placement, mode, expectedDecision);
      }),
  };
}

function createChooseTriggerOrderAction(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    chooseTriggerOrder: (
      args: { order: number[] } | { batchId: string; groupId: string },
      playerId: PlayerId = '0',
    ) =>
      invokeMove(playerId, 'chooseTriggerOrder', () => {
        clients[playerId].moves.chooseTriggerOrder(args);
      }),
  };
}

function createRaidAndCombatFollowUpActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    raidTarget: (
      targetId: string,
      playerId: PlayerId = '0',
      expectedDecision?: ResolutionDecisionToken,
    ) =>
      invokeMove(playerId, `raidTarget(${targetId})`, () => {
        clients[playerId].moves.raidTarget(targetId, expectedDecision);
      }),
    activateEndOfCombatAbility: (cardId: string, playerId: PlayerId = '0', abilityId: string) =>
      invokeMove(playerId, `activateEndOfCombatAbility(${cardId})`, () => {
        clients[playerId].moves.activateEndOfCombatAbility(cardId, playerId, abilityId);
      }),
  };
}

function createAbilityResolutionActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    ...createPlacementAndOrderingActions(clients, invokeMove),
    ...createRaidAndCombatFollowUpActions(clients, invokeMove),
  };
}

function isCombatStage(state: MatchState, playerId: PlayerId): boolean {
  return state?.G?.stage === 'combat' || state?.ctx?.activePlayers?.[playerId] === 'combat';
}

function createCombatActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    attack: (
      attackerIndex: number,
      playerId: PlayerId = '0',
      zone: 'frontLine' | 'energyLine' = 'frontLine',
    ) =>
      invokeMove(playerId, `attack(${attackerIndex}, ${zone})`, () => {
        const state = clients[playerId].store.getState();
        if (isCombatStage(state, playerId)) {
          clients[playerId].moves.startAttack(attackerIndex, playerId, zone);
          return;
        }
        clients[playerId].moves.attack(attackerIndex, playerId, zone);
      }),
    snipeAttack: (
      attackerIndex: number,
      playerId: PlayerId = '0',
      zone: 'frontLine' | 'energyLine' = 'frontLine',
    ) =>
      invokeMove(playerId, `snipeAttack(${attackerIndex}, ${zone})`, () => {
        const state = clients[playerId].store.getState();
        if (isCombatStage(state, playerId)) {
          clients[playerId].moves.startSnipeAttack(attackerIndex, playerId, zone);
          return;
        }
        clients[playerId].moves.snipeAttack(attackerIndex, playerId, zone);
      }),
    declareBlock: (blockerIndex: number, playerId: PlayerId = '1') =>
      invokeMove(playerId, `declareBlock(${blockerIndex})`, () => {
        clients[playerId].moves.declareBlock(blockerIndex);
      }),
    skipBlock: (playerId: PlayerId = '1') =>
      invokeMove(playerId, 'skipBlock', () => {
        clients[playerId].moves.skipBlock();
      }),
    targetLife: (lifeIndex: number, playerId: PlayerId = '0') =>
      invokeMove(playerId, `targetLife(${lifeIndex})`, () => {
        clients[playerId].moves.targetLife(lifeIndex);
      }),
    selectSnipeTarget: (targetUnitIndex: number, playerId: PlayerId = '0') =>
      invokeMove(playerId, `selectSnipeTarget(${targetUnitIndex})`, () => {
        clients[playerId].moves.selectSnipeTarget(targetUnitIndex);
      }),
  };
}

function createIntegrationActions(
  clients: IntegrationClients,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return {
    ...createMainStageActions(clients, invokeMove),
    ...createTurnBoundaryActions(clients, invokeMove),
    ...createAbilityActions(clients, invokeMove),
    ...createAbilityResolutionActions(clients, invokeMove),
    ...createCombatActions(clients, invokeMove),
  };
}

function createTestDeckPrimer(
  clients: IntegrationClients,
  access: IntegrationStateAccess,
  invokeMove: ReturnType<typeof createMoveInvoker>,
) {
  return async (playerId: PlayerId = '0'): Promise<void> => {
    const nextPlayer = playerId === '0' ? '1' : '0';
    if (getFieldForPlayer(access.getState(playerId), nextPlayer).deck.length > 0) return;

    const card = createTestCard({ gameCardId: `test-driver-turn-draw-${nanoid()}` });
    const result = await invokeMove(playerId, 'primeDeckForNextTurn', () => {
      clients[playerId].moves.spawnCard({ card, zone: 'deck', playerId: nextPlayer });
    });
    if (!result.applied) {
      throw new Error(`primeDeckForNextTurn failed for player ${nextPlayer}`);
    }
  };
}

function createIntegrationZoneAccess(access: IntegrationStateAccess) {
  return {
    findCard: (playerId: PlayerId, cardId: string) => {
      const field = getFieldForPlayer(access.getState(playerId), playerId);
      return findCardInField(field, cardId);
    },
    isInZone: (playerId: PlayerId, cardId: string, zone: string) => {
      const field = getFieldForPlayer(access.getState(playerId), playerId);
      return getCardZone(field, cardId) === zone;
    },
  };
}

export type IntegrationMatch = Awaited<ReturnType<typeof createIntegrationMatch>>;

export async function createIntegrationMatch(
  initialState?: Partial<GameState>,
  initialTurnPlayer: PlayerId = '0',
  seed?: string,
  game = testGame,
) {
  const { matchID, clients } = createIntegrationClients(game, seed);
  const dispose = registerIntegrationMatchClients(matchID, [clients['0'], clients['1']]);
  const access = createIntegrationStateAccess(clients);
  // Seeding moves must never trip the one-way behavioral lock.
  const seedMove = createMoveInvoker(matchID, clients, access.getStoreState);
  try {
    await startIntegrationClients(clients);
    if (initialState || initialTurnPlayer === '1') {
      await applyIntegrationState(clients, initialState ?? {}, initialTurnPlayer, seedMove, access);
    }
  } catch (error) {
    dispose();
    throw error;
  }

  let hasExecutedBehavioralMove = false;
  const invokeMove = createMoveInvoker(matchID, clients, access.getStoreState, () => {
    hasExecutedBehavioralMove = true;
  });
  const stageWaiters = createStageWaiters(clients);

  return {
    getMoveLog: (playerId: PlayerId) => clients[playerId].getState()?.log ?? [],
    getStoreState: access.getStoreState,
    getState: access.getState,
    getCtx: access.getCtx,
    getDeck: (playerId: PlayerId): Field['deck'] =>
      structuredClone(
        getFieldForPlayer(getLocalMatchState(clients['0'], matchID).G, playerId).deck,
      ),
    applyState: async (state: Partial<GameState>, turnPlayer: PlayerId = '0') => {
      if (hasExecutedBehavioralMove) {
        throw new Error(
          'createIntegrationMatch.applyState is setup-only and cannot be called after a behavioral move has executed',
        );
      }
      await applyIntegrationState(clients, state, turnPlayer, seedMove, access);
    },
    primeDeckForNextTurn: createTestDeckPrimer(clients, access, invokeMove),
    waitForStage: stageWaiters.waitForStage,
    waitForActivePlayerStage: stageWaiters.waitForActivePlayerStage,
    ...createIntegrationActions(clients, invokeMove),
    ...createIntegrationZoneAccess(access),
    dispose,
  };
}
