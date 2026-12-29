import { testGame } from '../testGame';
import { GameState, LineMoveOutcome, ResolutionDecisionToken, Stage } from '@core-types';
import {
  createIntegrationMatch,
  IntegrationMatch,
  IntegrationMoveResult,
  ConfirmLineMoveSelectionArgs,
  MatchState,
  OrderCardsArgs,
  PlayerId,
} from './integrationMatch';
import { RaidCardArgs } from '../../moves/raid';
import type { ResolveLookedCardPlayArgs } from '../../moves/deckOrdering/types';

export interface DeckTestRuntimeAdapter {
  dispose(): void;
  getStoreState(playerId?: PlayerId): MatchState;
  getState(playerId?: PlayerId): GameState;
  getDeck(playerId: PlayerId): GameState['playerField']['deck'];
  getCtx(playerId?: PlayerId): MatchState['ctx'];
  applyState(state: Partial<GameState>, turnPlayer?: PlayerId): Promise<void>;
  /**
   * Keeps synthetic card tests focused on their stated behavior when they
   * advance an otherwise empty test deck into an ordinary turn draw.
   */
  primeDeckForNextTurn(playerId?: PlayerId): Promise<void>;
  waitForStage(playerId: PlayerId, stage: Stage, timeoutMs?: number): Promise<MatchState>;
  waitForActivePlayerStage(
    playerId: PlayerId,
    stage: Stage,
    timeoutMs?: number,
  ): Promise<MatchState>;
  payApDraw(playerId?: PlayerId): Promise<IntegrationMoveResult>;
  playToFrontLine(gameCardId: string, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  playToEnergy(gameCardId: string, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  raidCard(args: RaidCardArgs, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  activateMainAbility(
    cardId: string,
    actingPlayerId?: PlayerId,
    abilityId?: string,
  ): Promise<IntegrationMoveResult>;
  endMain(playerId?: PlayerId): Promise<IntegrationMoveResult>;
  moveBetweenLines(
    cardId: string,
    to: 'frontLine' | 'energyLine',
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult>;
  endCombat(playerId?: PlayerId): Promise<IntegrationMoveResult>;
  endTurn(playerId?: PlayerId): Promise<IntegrationMoveResult>;
  attack(
    attackerIndex: number,
    playerId?: PlayerId,
    zone?: 'frontLine' | 'energyLine',
  ): Promise<IntegrationMoveResult>;
  snipeAttack(
    attackerIndex: number,
    playerId?: PlayerId,
    zone?: 'frontLine' | 'energyLine',
  ): Promise<IntegrationMoveResult>;
  pickAbilityTarget(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  clearAbilityTargets(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  cancelPlay(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  raidTarget(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  pickChoice(
    choiceId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  submitScalarChoice(
    value: number,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  submitDrawChoice(
    count: number,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  submitApSelection(
    indices: number[],
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  confirmApRestand(
    accept: boolean,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  confirmAbilityTargets(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  confirmLineMoveSelection(
    args: ConfirmLineMoveSelectionArgs,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  setLineMoveOutcome(
    outcome: LineMoveOutcome,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  skipAbility(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  declineRaidTrigger(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  resolveNextAbility(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  acceptMoveReplacement(
    cardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  declineMoveReplacement(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  choosePlacement(
    placement: 'frontLine' | 'energyLine',
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  selectAndPlayCard(
    cardId: string,
    placement: 'frontLine' | 'energyLine',
    mode?: 'play' | 'raid',
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  orderCards(args: OrderCardsArgs, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  chooseTriggerOrder(
    args: { order: number[] } | { batchId: string; groupId: string },
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult>;
  resolveLookedCardPlay(
    args: ResolveLookedCardPlayArgs,
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult>;
  replaceCard(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  cancelReplacement(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult>;
  activateEndOfCombatAbility(
    cardId: string,
    playerId: PlayerId | undefined,
    abilityId: string,
  ): Promise<IntegrationMoveResult>;
  declareBlock(blockerIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  skipBlock(playerId?: PlayerId): Promise<IntegrationMoveResult>;
  targetLife(lifeIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult>;
  selectSnipeTarget(targetUnitIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult>;
}

export class BoardgameIoDeckTestAdapter implements DeckTestRuntimeAdapter {
  constructor(private readonly runtime: IntegrationMatch) {}

  dispose(): void {
    this.runtime.dispose();
  }

  getStoreState(playerId: PlayerId = '0'): MatchState {
    return this.runtime.getStoreState(playerId);
  }

  getState(playerId: PlayerId = '0'): GameState {
    return this.runtime.getState(playerId);
  }

  getDeck(playerId: PlayerId): GameState['playerField']['deck'] {
    return this.runtime.getDeck(playerId);
  }

  getCtx(playerId: PlayerId = '0'): MatchState['ctx'] {
    return this.runtime.getCtx(playerId);
  }

  applyState(state: Partial<GameState>, turnPlayer?: PlayerId): Promise<void> {
    return this.runtime.applyState(state, turnPlayer);
  }

  primeDeckForNextTurn(playerId?: PlayerId): Promise<void> {
    return this.runtime.primeDeckForNextTurn(playerId);
  }

  waitForStage(playerId: PlayerId, stage: Stage, timeoutMs?: number): Promise<MatchState> {
    return this.runtime.waitForStage(playerId, stage, timeoutMs);
  }

  waitForActivePlayerStage(
    playerId: PlayerId,
    stage: Stage,
    timeoutMs?: number,
  ): Promise<MatchState> {
    return this.runtime.waitForActivePlayerStage(playerId, stage, timeoutMs);
  }

  playToFrontLine(gameCardId: string, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.playToFrontLine(gameCardId, playerId);
  }

  payApDraw(playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.payApDraw(playerId);
  }

  playToEnergy(gameCardId: string, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.playToEnergy(gameCardId, playerId);
  }

  raidCard(args: RaidCardArgs, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.raidCard(args, playerId);
  }

  activateMainAbility(
    cardId: string,
    actingPlayerId?: PlayerId,
    abilityId?: string,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.activateMainAbility(cardId, actingPlayerId, abilityId);
  }

  endMain(playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.endMain(playerId);
  }

  moveBetweenLines(
    cardId: string,
    to: 'frontLine' | 'energyLine',
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.moveBetweenLines(cardId, to, playerId);
  }

  endCombat(playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.endCombat(playerId);
  }

  endTurn(playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.endTurn(playerId);
  }

  attack(
    attackerIndex: number,
    playerId?: PlayerId,
    zone?: 'frontLine' | 'energyLine',
  ): Promise<IntegrationMoveResult> {
    return this.runtime.attack(attackerIndex, playerId, zone);
  }

  snipeAttack(
    attackerIndex: number,
    playerId?: PlayerId,
    zone?: 'frontLine' | 'energyLine',
  ): Promise<IntegrationMoveResult> {
    return this.runtime.snipeAttack(attackerIndex, playerId, zone);
  }

  pickAbilityTarget(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.pickAbilityTarget(targetCardId, playerId, expectedDecision);
  }

  clearAbilityTargets(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.clearAbilityTargets(playerId, expectedDecision);
  }

  cancelPlay(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.cancelPlay(playerId, expectedDecision);
  }

  raidTarget(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.raidTarget(targetCardId, playerId, expectedDecision);
  }

  pickChoice(
    choiceId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.pickChoice(choiceId, playerId, expectedDecision);
  }

  submitScalarChoice(
    value: number,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.submitScalarChoice(value, playerId, expectedDecision);
  }

  submitDrawChoice(
    count: number,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.submitDrawChoice(count, playerId, expectedDecision);
  }

  submitApSelection(
    indices: number[],
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.submitApSelection(indices, playerId, expectedDecision);
  }

  confirmApRestand(
    accept: boolean,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.confirmApRestand(accept, playerId, expectedDecision);
  }

  confirmAbilityTargets(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.confirmAbilityTargets(playerId, expectedDecision);
  }

  confirmLineMoveSelection(
    args: ConfirmLineMoveSelectionArgs,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.confirmLineMoveSelection(args, playerId, expectedDecision);
  }

  setLineMoveOutcome(
    outcome: LineMoveOutcome,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.setLineMoveOutcome(outcome, playerId, expectedDecision);
  }

  skipAbility(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.skipAbility(playerId, expectedDecision);
  }

  declineRaidTrigger(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.declineRaidTrigger(playerId, expectedDecision);
  }

  resolveNextAbility(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.resolveNextAbility(playerId, expectedDecision);
  }

  acceptMoveReplacement(
    cardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.acceptMoveReplacement(cardId, playerId, expectedDecision);
  }

  declineMoveReplacement(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.declineMoveReplacement(playerId, expectedDecision);
  }

  choosePlacement(
    placement: 'frontLine' | 'energyLine',
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.choosePlacement(placement, playerId, expectedDecision);
  }

  selectAndPlayCard(
    cardId: string,
    placement: 'frontLine' | 'energyLine',
    mode?: 'play' | 'raid',
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.selectAndPlayCard(cardId, placement, mode, playerId, expectedDecision);
  }

  orderCards(args: OrderCardsArgs, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.orderCards(args, playerId);
  }

  chooseTriggerOrder(
    args: { order: number[] } | { batchId: string; groupId: string },
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.chooseTriggerOrder(args, playerId);
  }

  resolveLookedCardPlay(
    args: ResolveLookedCardPlayArgs,
    playerId?: PlayerId,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.resolveLookedCardPlay(args, playerId);
  }

  replaceCard(
    targetCardId: string,
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.replaceCard(targetCardId, playerId, expectedDecision);
  }

  cancelReplacement(
    playerId?: PlayerId,
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.cancelReplacement(playerId, expectedDecision);
  }

  activateEndOfCombatAbility(
    cardId: string,
    playerId: PlayerId | undefined,
    abilityId: string,
  ): Promise<IntegrationMoveResult> {
    return this.runtime.activateEndOfCombatAbility(cardId, playerId, abilityId);
  }

  declareBlock(blockerIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.declareBlock(blockerIndex, playerId);
  }

  skipBlock(playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.skipBlock(playerId);
  }

  targetLife(lifeIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.targetLife(lifeIndex, playerId);
  }

  selectSnipeTarget(targetUnitIndex: number, playerId?: PlayerId): Promise<IntegrationMoveResult> {
    return this.runtime.selectSnipeTarget(targetUnitIndex, playerId);
  }
}

export async function createBoardgameIoDeckTestAdapter(
  initialState?: Partial<GameState>,
  initialTurnPlayer: PlayerId = '0',
  game = testGame,
): Promise<DeckTestRuntimeAdapter> {
  const runtime = await createIntegrationMatch(initialState, initialTurnPlayer, undefined, game);
  return new BoardgameIoDeckTestAdapter(runtime);
}
