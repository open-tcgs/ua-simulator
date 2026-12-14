import { describe, expect, it } from 'vitest';
import { EffectAction } from '@core-types';
import { executeActions } from '../effectResolver/execute';
import { getGrantedAbilities } from '../selectors/cardRuntime';
import { isTargetProtected } from '../effectResolver/queries';
import { getEffectiveMergedKeywordValue } from '../effectResolver/queries/cardKeywords';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';

describe('causalSource target actions', () => {
  it('forwards explicit trigger context to both gain handlers and treats the cause as an event reference', () => {
    const causalSource = createTestCard({
      gameCardId: 'causal-ichigo',
      name: 'Ichigo Kurosaki',
      abilities: [
        {
          id: 'self-protection',
          timing: 'continuous',
          passive: true,
          protection: [{ actions: ['all'], sourceOwner: 'any', enforcement: { mode: 'block' } }],
          actions: [],
        },
      ],
    });
    const otherIchigo = createTestCard({ gameCardId: 'other-ichigo', name: 'Ichigo Kurosaki' });
    const effectSource = createTestCard({ gameCardId: 'effect-source', type: 'event' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [causalSource, otherIchigo],
        hand: [effectSource],
      }),
      activeResolution: undefined,
    });
    const actions: EffectAction[] = [
      {
        type: 'gainAbility',
        target: 'causalSource',
        chosenTargets: [otherIchigo.gameCardId],
        restrictions: { zones: ['frontLine'] },
        grantedAbility: createTestAbility({
          id: 'causal-granted-ability',
          timing: 'continuous',
          actions: [],
        }),
      },
      {
        type: 'gainKeyword',
        target: 'causalSource',
        chosenTargets: [otherIchigo.gameCardId],
        keyword: 'doubleAttack',
        restrictions: { zones: ['frontLine'] },
      },
    ];

    expect(isTargetProtected(G, causalSource, effectSource.gameCardId, '0')).toBe(true);

    expect(
      executeActions(G, actions, effectSource.gameCardId, '0', 0, {
        playerId: '0',
        causeCardId: causalSource.gameCardId,
      }),
    ).toBe(1);

    expect(getGrantedAbilities(causalSource, G).map((ability) => ability.id)).toContain(
      'causal-granted-ability',
    );
    expect(getEffectiveMergedKeywordValue(causalSource, 'doubleAttack', G, '0')).toBe(1);
    expect(getGrantedAbilities(otherIchigo, G)).toEqual([]);
    expect(getEffectiveMergedKeywordValue(otherIchigo, 'doubleAttack', G, '0')).toBe(0);
  });
});
