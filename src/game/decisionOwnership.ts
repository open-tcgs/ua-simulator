import type { Ctx } from 'boardgame.io';
import type { GameState } from '../types';
import { getDeckWindowDecisionOwnerId } from './effectResolver/deckWindow/ownership';

export type DecisionOwner =
  | { status: 'owned'; playerID: string }
  | { status: 'ambiguous'; reason: string }
  | { status: 'none'; reason: string };

type ResolverOwnerState = Pick<
  GameState,
  'activeResolution' | 'pendingPlayCard' | 'pendingAbilities' | 'triggerBufferPlayerId'
>;

/** Resolver ownership is a continuation concern, not decision precedence. */
export function getResolverOwnerId(G: ResolverOwnerState): string | undefined {
  return (
    G.activeResolution?.playerId ??
    G.pendingPlayCard?.playerId ??
    G.pendingAbilities[0]?.playerId ??
    G.triggerBufferPlayerId ??
    undefined
  );
}

function getActiveStageOwners(ctx: Ctx, stage: string): string[] {
  return Object.entries(ctx.activePlayers ?? {})
    .filter(([, activeStage]) => activeStage === stage)
    .map(([playerID]) => playerID)
    .sort();
}

function resolveActiveOwner(
  ctx: Ctx,
  stage: string,
): { owner?: string; reason?: string; hasAssignment: boolean } {
  const hasAssignment = Object.values(ctx.activePlayers ?? {}).some(
    (activeStage) => typeof activeStage === 'string',
  );
  const owners = getActiveStageOwners(ctx, stage);
  if (owners.length > 1) {
    return {
      reason: `multiple players are active in ${stage}: ${owners.join(', ')}`,
      hasAssignment,
    };
  }
  return { owner: owners[0], hasAssignment };
}

function resolvePromptOwner(
  ctx: Ctx,
  stage: string,
  explicitOwner: string | undefined,
  fallbackOwner: string | undefined,
): DecisionOwner {
  const active = resolveActiveOwner(ctx, stage);
  if (active.reason) return { status: 'ambiguous', reason: active.reason };
  // The active boardgame.io stage is the current prompt's authority. The
  // resolver may still belong to the player whose ability created an
  // opponentDecision prompt, so treating that durable continuation owner as
  // a conflict would leave the actual prompt owner unable to act.
  if (active.owner) return { status: 'owned', playerID: active.owner };
  if (explicitOwner) return { status: 'owned', playerID: explicitOwner };
  if (fallbackOwner) return { status: 'owned', playerID: fallbackOwner };
  return { status: 'none', reason: `${stage} has no decision owner` };
}

function resolveChoiceOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  const active = resolveActiveOwner(ctx, stage);
  if (active.reason) return { status: 'ambiguous', reason: active.reason };

  // Choice prompts can deliberately belong to the opponent while the active
  // resolution remains owned by the resolving player.
  if (active.owner) return { status: 'owned', playerID: active.owner };
  if (!active.hasAssignment) {
    return { status: 'owned', playerID: G.activeResolution?.playerId ?? ctx.currentPlayer };
  }
  return { status: 'none', reason: 'pickAbilityChoice has no active-stage owner' };
}

function resolveDrawChoiceOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  return resolvePromptOwner(
    ctx,
    stage,
    G.activeResolution?.drawChoice?.decisionOwnerId,
    getResolverOwnerId(G),
  );
}

export function scalarChoiceOwner(
  active: NonNullable<GameState['activeResolution']>,
): string | undefined {
  return active.scalarChoice?.energyComparison?.ownerId ?? active.playerId;
}

function resolveActiveResolutionOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  return resolvePromptOwner(ctx, stage, G.activeResolution?.playerId, getResolverOwnerId(G));
}

function resolveFieldReplacementOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  return resolvePromptOwner(ctx, stage, G.pendingPlayCard?.playerId, getResolverOwnerId(G));
}

function resolveResolverOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  return resolvePromptOwner(ctx, stage, undefined, getResolverOwnerId(G));
}

function resolveDeckWindowOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  const resolverOwner = getResolverOwnerId(G) ?? ctx.currentPlayer;
  return resolvePromptOwner(
    ctx,
    stage,
    getDeckWindowDecisionOwnerId(G, resolverOwner),
    resolverOwner,
  );
}

function resolveTurnStageOwner(_G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  const active = resolveActiveOwner(ctx, stage);
  if (active.reason) return { status: 'ambiguous', reason: active.reason };
  return { status: 'owned', playerID: active.owner ?? ctx.currentPlayer };
}

function resolveSetupOwner(_G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  const active = resolveActiveOwner(ctx, stage);
  if (active.reason) return { status: 'ambiguous', reason: active.reason };
  if (active.owner) return { status: 'owned', playerID: active.owner };
  return { status: 'none', reason: 'setup owner is supplied by the boardgame.io move context' };
}

type StageOwnerResolver = (G: GameState, ctx: Ctx, stage: string) => DecisionOwner;

const stageOwnerResolvers: Record<string, StageOwnerResolver> = {
  pickAbilityChoice: resolveChoiceOwner,
  drawChoice: resolveDrawChoiceOwner,
  pickAbilityTarget: resolveActiveResolutionOwner,
  pickRaidTarget: resolveActiveResolutionOwner,
  chooseScalar: (G, ctx, stage) =>
    resolvePromptOwner(
      ctx,
      stage,
      G.activeResolution && scalarChoiceOwner(G.activeResolution),
      getResolverOwnerId(G),
    ),
  pickApTarget: resolveActiveResolutionOwner,
  pickFieldReplacement: resolveFieldReplacementOwner,
  pickMoveReplacement: resolveActiveResolutionOwner,
  orderTriggers: resolveActiveResolutionOwner,
  orderDeckCards: resolveDeckWindowOwner,
  removeCardsFromHand: resolveTurnStageOwner,
  resolveAbilities: resolveResolverOwner,
  main: resolveTurnStageOwner,
  combat: resolveTurnStageOwner,
  block: resolveTurnStageOwner,
  end: resolveTurnStageOwner,
  setup: resolveSetupOwner,
};

/**
 * Resolves the player entitled to submit the current decision. The stage is
 * deliberately an explicit input so callers cannot accidentally let resolver
 * ownership or `ctx.currentPlayer` mask an active opponent prompt.
 */
export function getDecisionOwner(G: GameState, ctx: Ctx, stage: string): DecisionOwner {
  const resolveOwner = stageOwnerResolvers[stage];
  return resolveOwner
    ? resolveOwner(G, ctx, stage)
    : { status: 'none', reason: `unsupported stage ${stage}` };
}
