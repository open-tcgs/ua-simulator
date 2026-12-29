import type { EffectAction } from '@core-types';
import { executeActions } from '../effectResolver/execute';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { createTestCard, createTestGameState } from './factories';

export function setupDelayedObserver() {
  const G = createTestGameState();
  G.playerField.frontLine = ['a', 'b'].map((gameCardId) => createTestCard({ gameCardId }));
  G.playerTwoField.sidelined = ['x', 'y'].map((gameCardId) => createTestCard({ gameCardId }));

  function watch(
    sourceCardId: string,
    chosenTargets: string[],
    {
      abilityId = 'watch',
      before = false,
      oncePerTurn = false,
      next,
      beforeNext,
    }: {
      abilityId?: string;
      before?: boolean;
      oncePerTurn?: boolean;
      next?: string[];
      beforeNext?: () => void;
    } = {},
  ) {
    G.activeResolution = {
      sourceCardId,
      playerId: '0',
      ability: { id: abilityId + '-' + sourceCardId, timing: 'onPlayed', actions: [] },
    };
    const actions = observerActions(chosenTargets, oncePerTurn);
    executeActions(G, before ? actions.reverse() : actions, sourceCardId, '0');
    if (next) {
      beforeNext?.();
      executeActions(
        G,
        [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: next }],
        sourceCardId,
        '0',
      );
    }
    G.activeResolution = undefined;
  }

  function sideline(sourceCardId: string) {
    const previous = new Set(G.pendingAbilities);
    triggerAbilities(G, 'onSidelined', { playerId: '1', sourceCardId });
    return G.pendingAbilities
      .filter((entry) => !previous.has(entry))
      .map((entry) => entry.sourceCardId);
  }
  return { G, watch, sideline };
}

function observerActions(chosenTargets: string[], oncePerTurn: boolean): EffectAction[] {
  return [
    { type: 'chooseTarget', target: 'opponentChoice', chosenTargets },
    {
      type: 'delayedTrigger',
      oncePerTurn,
      triggerRestrictions: { chosenByAbilityThisTurn: { sourceAbilityId: 'watch' } },
      delayedAbility: {
        id: 'reward',
        timing: 'onSidelined',
        optional: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    },
  ];
}
