import { getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { executeActions } from '../effectResolver/execute';
import { resolvePendingAbilityQueue } from '../effectResolver/logic/pendingAbility/resolvePendingAbilityQueue';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { collectTriggerCandidates } from '../effectResolver/logic/triggerAbility/collectTriggerCandidates';
import { commitTriggers } from '../effectResolver/logic/commitTriggers';
import { moveCard as moveCardInGameState } from '../effectResolver/mutators/moveCard';

describe('scheduleDelayedAbility', () => {
  it('captures the selected result and resolves it once at the designated opponent start', () => {
    const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
    const selectedTarget = createTestCard({ gameCardId: 'selected-target', power: 3500 });
    const unselectedTarget = createTestCard({ gameCardId: 'unselected-target', power: 3500 });
    const G = createTestGameState();
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [selectedTarget, unselectedTarget];
    G.activeResolution = {
      savedActionResults: { selected: [selectedTarget.gameCardId] },
    };

    executeActions(
      G,
      [
        {
          type: 'scheduleDelayedAbility',
          triggerPlayer: 'opponent',
          resultKey: 'selected',
          duration: 'untilStartOfNextTurn',
          delayedAbility: {
            id: 'scheduled-sideline-and-move',
            timing: 'onTurnStart',
            actions: [
              { type: 'sideline', target: 'savedResult', resultKey: 'selected' },
              { type: 'switchState', target: 'self', state: 'resting' },
              { type: 'moveToZone', target: 'self', destinationZone: 'energyLine' },
            ],
          },
        },
      ],
      source.gameCardId,
      '0',
    );

    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'delayedAbility',
        sourceCardId: source.gameCardId,
        triggerPlayerId: '1',
        carriedActionResults: { selected: [selectedTarget.gameCardId] },
      }),
    );
    expect(G.playerTwoField.frontLine).toContain(selectedTarget);
    expect(source.restForDuration).toBe(0);

    triggerAbilities(G, 'onTurnStart', { playerId: '0' });
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.fieldEffects.filter((effect) => effect.type === 'delayedAbility')).toHaveLength(1);

    expect(
      collectTriggerCandidates(G, 'onTurnStart', { playerId: '1' })
        .filter((candidate) => candidate.delayedAbilityEffect)
        .map((candidate) => getPrintedAbilities(candidate.card).map((ability) => ability.id)),
    ).toEqual([['scheduled-sideline-and-move']]);
    triggerAbilities(G, 'onTurnStart', { playerId: '1' });
    expect(G.fieldEffects.filter((effect) => effect.type === 'delayedAbility')).toHaveLength(0);
    expect(G.triggerBuffer).toHaveLength(1);
    expect(G.triggerBuffer[0]?.context?.carriedActionResults).toEqual({
      selected: [selectedTarget.gameCardId],
    });

    commitTriggers(G, '1');
    expect(G.pendingAbilities).toHaveLength(1);

    resolvePendingAbilityQueue(G, '1');
    expect(G.playerTwoField.sidelined).toContainEqual(
      expect.objectContaining({ gameCardId: selectedTarget.gameCardId }),
    );
    expect(G.playerTwoField.frontLine).toContain(unselectedTarget);
    expect(source.restForDuration).toBeGreaterThan(0);
    expect(G.playerField.energyLine).toContain(source);

    triggerAbilities(G, 'onTurnStart', { playerId: '1' });
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it.each(['onMainPhaseEnd', 'onAttackPhaseStart'] as const)(
    'resolves %s once after its source leaves the field',
    (timing) => {
      const source = createTestCard({ gameCardId: 'source-main-end' });
      const G = createTestGameState();
      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'scheduleDelayedAbility',
            triggerPlayer: 'self',
            duration: 'turn',
            delayedAbility: {
              id: 'scheduled-main-end-draw',
              timing,
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        source.gameCardId,
        '0',
      );

      moveCardInGameState(G, source.gameCardId, 'sidelined');
      expect(G.playerField.sidelined).toContain(source);
      const handBefore = G.playerField.hand.length;

      triggerAbilities(G, timing, { playerId: '0' });
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedAbility')).toHaveLength(0);
      expect(G.triggerBuffer).toHaveLength(1);

      commitTriggers(G, '0');
      resolvePendingAbilityQueue(G, '0');
      expect(G.playerField.hand).toHaveLength(handBefore + 1);

      triggerAbilities(G, timing, { playerId: '0' });
      expect(G.playerField.hand).toHaveLength(handBefore + 1);
    },
  );
});
