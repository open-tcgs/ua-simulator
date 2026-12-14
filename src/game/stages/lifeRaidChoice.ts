import { INVALID_MOVE } from 'boardgame.io/core';
import type { Ctx, Events, GameState, ResolutionDecisionToken } from '@core-types';
import { orchestration } from '../moves/ability';
import { getLegalRaidTargetIds } from '../effectResolver/logic/abilityMoves/raid/orchestrateRaidTarget';
import { isAwaitingLifeRaidUse } from '../effectResolver/logic/abilityMoves/raid/raidDecision';
import { isMandatoryRaidTrigger } from '../effectResolver/logic/abilityMoves/raid/mandatoryRaidTrigger';
import { handleResolutionResult } from './ability.utils';

type MoveContext = { G: GameState; events: Events; ctx: Ctx; playerID: string };
type LifeRaidChoice = { kind: 'hand' } | { kind: 'raid'; baseId: string };

function ownsLifeRaid({ G, ctx, playerID }: MoveContext): boolean {
  return (
    G.stage === 'resolveAbilities' &&
    ctx.activePlayers?.[playerID] === 'resolveAbilities' &&
    G.activeResolution?.playerId === playerID &&
    isAwaitingLifeRaidUse(G)
  );
}

function parseChoice(input: unknown): LifeRaidChoice | undefined {
  if (typeof input !== 'object' || input === null || !('kind' in input)) return;
  if (input.kind === 'hand') return { kind: 'hand' };
  if (input.kind === 'raid' && 'baseId' in input && typeof input.baseId === 'string') {
    return { kind: 'raid', baseId: input.baseId };
  }
}

function validateChoice(G: GameState, playerId: string, input: unknown) {
  const choice = parseChoice(input);
  if (!choice) return;
  const bases = getLegalRaidTargetIds(G, playerId);
  const allowed =
    choice.kind === 'raid'
      ? bases.includes(choice.baseId)
      : !bases.length || !isMandatoryRaidTrigger(G.pendingAbilities[0]);
  return allowed ? choice : undefined;
}

function finishRaidChoice({ G, events, ctx, playerID }: MoveContext, choice: LifeRaidChoice) {
  const decision = G.activeResolution?.resolutionDecision;
  if (!decision) return INVALID_MOVE;
  G.stage = 'pickAbilityTarget';
  const result =
    choice.kind === 'raid'
      ? orchestration.raidTarget(G, playerID, choice.baseId, decision)
      : orchestration.skipAbility(G, playerID, decision);
  if (result === INVALID_MOVE || !result) return INVALID_MOVE;
  if (result === 'NEEDS_REPLACEMENT') {
    G.stage = 'pickFieldReplacement';
    events.setStage('pickFieldReplacement');
    return;
  }
  handleResolutionResult({ G, events, ctx, result });
}

/** Commit a Life Raid choice in one move while retaining the older move for replays. */
export function chooseLifeRaid(
  context: MoveContext,
  input: unknown,
  expectedDecision?: ResolutionDecisionToken,
) {
  const { G, events, ctx, playerID } = context;
  if (!ownsLifeRaid(context)) return INVALID_MOVE;
  const choice = validateChoice(G, playerID, input);
  const original = G.pendingAbilities[0];
  if (!choice || !original) return INVALID_MOVE;

  const accepted = orchestration.resolveNextAbility(G, playerID, expectedDecision);
  if (accepted === INVALID_MOVE) return INVALID_MOVE;
  // Standard acceptance already sends a Raid with no eligible base to hand.
  if (G.pendingAbilities[0] !== original) {
    if (choice.kind !== 'hand') return INVALID_MOVE;
    handleResolutionResult({ G, events, ctx, result: accepted });
    return;
  }
  if (accepted.status !== 'WAITING_FOR_INPUT' || accepted.stage !== 'pickAbilityTarget')
    return INVALID_MOVE;
  return finishRaidChoice(context, choice);
}
