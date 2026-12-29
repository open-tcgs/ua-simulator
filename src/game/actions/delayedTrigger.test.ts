import { describe, expect, it } from 'vitest';
import { executeActions } from '../effectResolver/execute';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { createTestCard, createTestGameState } from '../test/factories';

function setup() {
  const G = createTestGameState();
  G.playerField.frontLine = ['a', 'b'].map((gameCardId) => createTestCard({ gameCardId }));
  G.playerTwoField.sidelined = ['x', 'y'].map((gameCardId) => createTestCard({ gameCardId }));

  function watch(sourceCardId: string, chosenTargets: string[], abilityId = 'watch') {
    G.activeResolution = {
      sourceCardId,
      playerId: '0',
      ability: { id: abilityId + '-' + sourceCardId, timing: 'onPlayed', actions: [] },
    };
    executeActions(
      G,
      [
        { type: 'chooseTarget', target: 'opponentChoice', chosenTargets },
        {
          type: 'delayedTrigger',
          triggerRestrictions: { chosenByAbilityThisTurn: { sourceAbilityId: 'watch' } },
          delayedAbility: {
            id: 'reward',
            timing: 'onSidelined',
            optional: true,
            actions: [{ type: 'draw', count: 1 }],
          },
        },
      ],
      sourceCardId,
      '0',
    );
    G.activeResolution = undefined;
  }

  function sideline(sourceCardId: string) {
    triggerAbilities(G, 'onSidelined', { playerId: '1', sourceCardId });
    return G.pendingAbilities.map((entry) => entry.sourceCardId);
  }
  return { G, watch, sideline };
}

describe('delayed observers of this effect’s choices', () => {
  it.each(['a', 'b'])('binds separate resolutions even with second source %s', (second) => {
    const { G, watch, sideline } = setup();
    watch('a', ['x']);
    watch(second, ['y']);
    expect(sideline('x')).toEqual(['a']);
    expect(G.fieldEffects).toHaveLength(1);
    expect(sideline('y')).toEqual(['a', second]);
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('resolves both observers for a shared target', () => {
    const { watch, sideline } = setup();
    watch('a', ['x']);
    watch('b', ['x']);
    expect(sideline('x')).toEqual(['a', 'b']);
  });

  it('keeps turn-wide history for references to another ability', () => {
    const { watch, sideline } = setup();
    watch('a', ['x']);
    watch('b', ['y'], 'different');
    expect(sideline('x')).toEqual(['a', 'b']);
  });

  it('does not borrow an earlier choice when selection is declined', () => {
    const { G, watch, sideline } = setup();
    watch('a', ['x']);
    watch('b', []);
    expect(sideline('x')).toEqual(['a']);
    expect(G.fieldEffects).toHaveLength(0);
  });
});
