import { getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import {
  GameState,
  Events,
  Ctx,
  INVALID_MOVE,
  CardAbility,
  AbilityTiming,
  ResolutionDecisionToken,
} from '@core-types';
import { orchestration as sharedOrchestration } from '../moves/shared';
import { orchestration as abilityOrchestration } from '../moves/ability';
import { getPlayerField } from '../effectResolver';

import { beginAttackPhaseEnd } from '../moves/attackPhaseEnd';
import { debugMoves } from './debugMoves';
import { getResolverPlayerId } from './resolverOwner';
import { executeAndResolve } from './ability.utils';
import { moves as mainMoves } from '../moves/main';
import { canActivateEndOfCombatAbility } from '../canActivateEndOfCombatAbility';
import { hasAbleMustAttackIfAbleAttacker } from '../effectResolver/logic/combat/queries';

const END_OF_COMBAT_TIMINGS: AbilityTiming[] = ['onCombatPhaseEnd', 'onAttackEnd'];

const matchesAbilityId = (ability: CardAbility, abilityId: string): boolean =>
  ability.id === abilityId || ability.id.startsWith(`${abilityId}-`);

const resolveEndOfCombatTiming = (
  ability: CardAbility,
): Extract<AbilityTiming, 'onCombatPhaseEnd' | 'onAttackEnd'> => {
  if (END_OF_COMBAT_TIMINGS.includes(ability.timing)) {
    return ability.timing as Extract<AbilityTiming, 'onCombatPhaseEnd' | 'onAttackEnd'>;
  }
  return 'onCombatPhaseEnd';
};

export const sharedMoves = {
  flipTable: {
    client: false,
    noLimit: true,
    move: ({ G }: { G: GameState }) => {
      G.tableFlipToken = (G.tableFlipToken ?? 0) + 1;
    },
  },
  concede: ({
    ctx,
    events,
    playerID,
  }: {
    G: GameState;
    ctx: Ctx;
    events: Events;
    playerID?: string;
  }) => {
    if (!playerID || !ctx.playOrder.includes(playerID)) {
      return INVALID_MOVE;
    }

    const winner = ctx.playOrder.find((id) => id !== playerID);
    if (!winner) {
      return INVALID_MOVE;
    }

    events.endGame({ winner, reason: 'concession' });
  },
  payApDraw: {
    client: false,
    move: ({ G, ctx, playerID }: { G: GameState; ctx: Ctx; playerID: string }) => {
      if (
        playerID !== ctx.currentPlayer ||
        G.stage !== 'main' ||
        G.pendingPlayCard ||
        G.activeResolution
      ) {
        return INVALID_MOVE;
      }
      return sharedOrchestration.payApDraw(G, ctx.currentPlayer);
    },
  },
  debugKillPlayer: ({ G, ctx }: { G: GameState; ctx: Ctx }, playerId: string) => {
    sharedOrchestration.debugKillPlayer(G, playerId || ctx.currentPlayer);
  },
  forceEndTurn: (
    { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
    playerId: string,
  ) => {
    const activePlayerId = playerId || ctx.currentPlayer;

    // Ownership validation: You can only end your own turn
    if (activePlayerId !== ctx.currentPlayer) {
      return INVALID_MOVE;
    }

    if (hasAbleMustAttackIfAbleAttacker(G, activePlayerId)) {
      return INVALID_MOVE;
    }

    // Trigger onMainPhaseEnd to catch abilities like Kaworu's self-sideline
    const endTurn = { type: 'endTurn', timing: 'onCombatPhaseEnd' } as const;
    return executeAndResolve(
      { G, ctx, events },
      () => {
        if (G.stage === 'main') {
          return mainMoves.endMain(G, activePlayerId, endTurn);
        }
        beginAttackPhaseEnd(G, activePlayerId, endTurn);

        return { pendingAbilities: true };
      },
      'end',
    );
  },
  activateEndOfCombatAbility: (
    { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
    cardId: string,
    playerId: string,
    abilityId: string,
  ) => {
    if (!canActivateEndOfCombatAbility(G, ctx, cardId, playerId, abilityId)) return INVALID_MOVE;

    const field = getPlayerField(G, playerId);
    const card = [...field.frontLine, ...field.energyLine].find((c) => c.gameCardId === cardId);
    const ability = getPrintedAbilities(card).find((a: CardAbility) =>
      matchesAbilityId(a, abilityId),
    );
    if (!ability) return INVALID_MOVE;
    const timing = resolveEndOfCombatTiming(ability);
    const endTurn = {
      type: 'endTurn',
      timing,
      activation: { sourceCardId: cardId, specificAbilityId: ability.id },
    } as const;

    return executeAndResolve(
      { G, ctx, events },
      () => {
        if (G.stage === 'main') {
          return mainMoves.endMain(G, playerId, endTurn);
        }

        beginAttackPhaseEnd(G, playerId, endTurn);

        // Force the standard resolution pipeline to run so queued abilities resolve here.
        return { pendingAbilities: true };
      },
      'end',
    );
  },
  selectAndPlayCard: (
    { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
    cardId: string,
    placement: 'frontLine' | 'energyLine',
    mode?: 'play' | 'raid',
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const resolverPlayerId = getResolverPlayerId(G, ctx);

    return executeAndResolve({ G, ctx, events }, () =>
      mode
        ? abilityOrchestration.selectAndPlayCard(
            G,
            resolverPlayerId,
            cardId,
            placement,
            mode,
            expectedDecision,
          )
        : abilityOrchestration.selectAndPlayCard(
            G,
            resolverPlayerId,
            cardId,
            placement,
            undefined,
            expectedDecision,
          ),
    );
  },
  // Multiplayer game configurations exclude these offline sandbox moves.
  ...debugMoves,
};
