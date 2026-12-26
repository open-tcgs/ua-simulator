import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { grantCostReplacementHandler } from './grantCostReplacement';
import { applyAbilityReplacements } from '../effectResolver/logic/triggerAbility/applyAbilityReplacements';
import { checkAbilityPreamble } from '../effectResolver/logic/checkAbilityPreamble';
import { moveCard } from '../effectResolver/mutators/moveCard';

describe('grantCostReplacementHandler and fieldEffect cost replacement', () => {
  it('records a turn-duration costReplacement fieldEffect for chosen targets and allows activation with 0 AP', () => {
    const source = createTestCard({
      gameCardId: 'fixtureAB-1',
      name: 'SampleAB SampleAC',
      affinities: 'RGS／SampleAC Squad',
      type: 'character',
    });
    const targetAbility = {
      id: 'fixtureAC-main',
      timing: 'activateMain' as const,
      cost: { ap: 1 },
      actions: [{ type: 'draw' as const, count: 1 }],
    };
    const target = createTestCard({
      gameCardId: 'target-1',
      name: 'SampleEU SampleEV',
      affinities: 'RGS／SampleAC Squad',
      type: 'character',
      abilities: [targetAbility],
    });

    const G = createTestGameState({
      setupComplete: true,
      stage: 'main',
      playerId: '0',
      playerField: createTestField({
        apAvailable: 0,
        frontLine: [target],
        energyLine: [source],
      }),
    });

    expect(checkAbilityPreamble(G, targetAbility, target.gameCardId, '0', true)).toBe(false);

    const count = grantCostReplacementHandler(
      G,
      {
        type: 'grantCostReplacement',
        target: 'lastChosen',
        timing: 'activateMain',
        replace: { ap: 1 },
        with: {},
        optional: true,
        chosenTargets: [target.gameCardId],
      },
      source.gameCardId,
      '0',
    );

    expect(count).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    expect(G.fieldEffects[0]).toMatchObject({
      type: 'costReplacement',
      targetCardId: target.gameCardId,
      timing: 'activateMain',
      replace: { ap: 1 },
      with: {},
      duration: 'turn',
    });

    expect(checkAbilityPreamble(G, targetAbility, target.gameCardId, '0', true)).toBe(true);

    const replaced = applyAbilityReplacements(G, target, targetAbility, '0', 'activateMain');
    expect(replaced.requiresQueue).toBe(true);
    expect(replaced.ability.choices).toHaveLength(2);
    expect(replaced.ability.choices?.[1].cost?.ap).toBeUndefined();

    moveCard(G, source.gameCardId, 'sidelined');
    expect(checkAbilityPreamble(G, targetAbility, target.gameCardId, '0', true)).toBe(true);

    moveCard(G, target.gameCardId, 'sidelined');
    moveCard(G, target.gameCardId, 'frontLine');
    expect(checkAbilityPreamble(G, targetAbility, target.gameCardId, '0', true)).toBe(false);
  });
});
