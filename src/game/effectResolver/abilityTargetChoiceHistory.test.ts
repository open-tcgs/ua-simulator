import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { CardAbility, CardRestrictions } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { executeActions } from './execute';
import { resolveEffect } from './logic/resolveEffect';
import { matchesRestrictions } from './queries/matchesRestrictions';

describe('ability target-choice history', () => {
  it('revalidates against earlier actions without hiding the current choice from the event bus', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'choice-source' });
    const earlier = createTestCard({ gameCardId: 'earlier-pick' });
    const current = createTestCard({ gameCardId: 'current-pick' });
    G.playerField.frontLine = [source, earlier, current];

    executeActions(
      G,
      [
        { type: 'chooseTarget', target: 'choice', chosenTargets: [earlier.gameCardId] },
        {
          type: 'modifyBP',
          target: 'choice',
          chosenTargets: [earlier.gameCardId, current.gameCardId],
          amount: 500,
          duration: 'turn',
          restrictions: { chosenByAbilityThisTurn: { expected: false } },
        },
      ],
      source.gameCardId,
      '0',
    );

    expect(resolvedBpDelta(G, earlier)).toBe(0);
    expect(resolvedBpDelta(G, current)).toBe(500);
    const targetEvents = G.turnHistory.events.filter(
      (event) =>
        (event.type === 'abilityTargetChosen' && event.targetCardId === current.gameCardId) ||
        (event.type === 'bpIncreased' && event.cardId === current.gameCardId),
    );
    expect(targetEvents.map((event) => event.type)).toEqual(['abilityTargetChosen', 'bpIncreased']);
  });

  it('fires onChosenByAbility for a target chosen by a matching source ability', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'sampleBlade-source',
      affinities: 'Sample Blade',
    });
    const target = createTestCard({
      gameCardId: 'fixtureFN-target',
      abilities: [
        {
          id: 'chosen-by-sampleBlade',
          timing: 'onChosenByAbility',
          conditions: [
            {
              type: 'causeRestriction',
              causeRestriction: { affinity: 'Sample Blade', targetField: 'self' },
            },
          ],
          actions: [{ type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' }],
        },
      ],
    });

    G.playerField.frontLine = [source, target];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [target.gameCardId] }],
      source.gameCardId,
      '0',
    );

    expect(resolvedBpDelta(G, target)).toBe(500);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'abilityTargetChosen',
        targetCardId: target.gameCardId,
        sourceCardId: source.gameCardId,
        sourcePlayerId: '0',
      }),
    );
  });

  it('does not satisfy SampleBlade source restrictions for a non-matching source', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'ordinary-source',
      affinities: 'GuardRank',
    });
    const target = createTestCard({
      gameCardId: 'fixtureFN-target',
      abilities: [
        {
          id: 'chosen-by-sampleBlade',
          timing: 'onChosenByAbility',
          conditions: [
            {
              type: 'causeRestriction',
              causeRestriction: { affinity: 'Sample Blade', targetField: 'self' },
            },
          ],
          actions: [{ type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' }],
        },
      ],
    });

    G.playerField.frontLine = [source, target];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [target.gameCardId] }],
      source.gameCardId,
      '0',
    );

    expect(resolvedBpDelta(G, target)).toBe(0);
  });

  it('uses chosenByAbilityThisTurn as an activation gate for the source card', () => {
    const G = createTestGameState();
    const sampleBlade = createTestCard({
      gameCardId: 'sampleBlade-source',
      affinities: 'Sample Blade',
    });
    const target = createTestCard({ gameCardId: 'chosenBladeTarget-target' });
    const gatedAbility: CardAbility = {
      id: 'requires-chosen-this-turn',
      timing: 'activateMain',
      conditions: [
        {
          type: 'historyCheck',
          value: 'chosenByAbilityThisTurn',
          sourceRestrictions: { affinity: 'Sample Blade', targetField: 'self' },
        },
      ],
      actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
    };

    G.playerField.frontLine = [sampleBlade, target];

    resolveEffect(G, gatedAbility, target.gameCardId, '0');
    expect(resolvedBpDelta(G, target)).toBe(0);

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [target.gameCardId] }],
      sampleBlade.gameCardId,
      '0',
    );
    resolveEffect(G, gatedAbility, target.gameCardId, '0');

    expect(resolvedBpDelta(G, target)).toBe(1000);
  });

  it('filters targets by whether they were chosen by a matching source this turn', () => {
    const G = createTestGameState();
    const sampleBlade = createTestCard({
      gameCardId: 'sampleBlade-source',
      affinities: 'Sample Blade',
    });
    const ordinary = createTestCard({
      gameCardId: 'ordinary-source',
      affinities: 'GuardRank',
    });
    const chosenBySampleBlade = createTestCard({ gameCardId: 'chosen-by-sampleBlade' });
    const chosenByOrdinary = createTestCard({ gameCardId: 'chosen-by-ordinary' });
    const unchosen = createTestCard({ gameCardId: 'unchosen' });

    G.playerField.frontLine = [sampleBlade, ordinary, chosenBySampleBlade, chosenByOrdinary, unchosen];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [chosenBySampleBlade.gameCardId] }],
      sampleBlade.gameCardId,
      '0',
    );
    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [chosenByOrdinary.gameCardId] }],
      ordinary.gameCardId,
      '0',
    );

    const lockRestriction: CardRestrictions = {
      chosenByAbilityThisTurn: {
        expected: false,
        sourceRestrictions: { affinity: 'Sample Blade', targetField: 'self' },
      },
    };

    expect(
      matchesRestrictions(chosenBySampleBlade, lockRestriction, {
        G,
        playerId: '0',
        sourceCardId: sampleBlade.gameCardId,
      }),
    ).toBe(false);
    expect(
      matchesRestrictions(chosenByOrdinary, lockRestriction, {
        G,
        playerId: '0',
        sourceCardId: sampleBlade.gameCardId,
      }),
    ).toBe(true);
    expect(
      matchesRestrictions(unchosen, lockRestriction, {
        G,
        playerId: '0',
        sourceCardId: sampleBlade.gameCardId,
      }),
    ).toBe(true);
  });
});
