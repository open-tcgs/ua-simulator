import { describe, expect, it } from 'vitest';
import type { GainAbilityAction } from '@core-types';
import { getGrantedAbilities } from '../selectors/cardRuntime';
import { createTestCard, createTestGameState } from '../test/factories';
import { gainAbilityHandler } from './gainAbility';

describe('gainAbilityHandler', () => {
  it('tracks a granted once-per-turn ability separately for each source and recipient', () => {
    const G = createTestGameState();
    const first = createTestCard({ gameCardId: 'first' });
    const second = createTestCard({ gameCardId: 'second' });
    G.playerField.frontLine = [first, second];
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: [first.gameCardId, second.gameCardId],
      grantedAbility: {
        id: 'granted-draw',
        timing: 'onAttack',
        oncePerTurn: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    };

    expect(gainAbilityHandler(G, action, 'source', '0')).toBe(2);
    expect(
      gainAbilityHandler(G, { ...action, chosenTargets: [first.gameCardId] }, 'other-source', '0'),
    ).toBe(1);
    const grants = [...getGrantedAbilities(first, G), ...getGrantedAbilities(second, G)];
    expect(grants).toHaveLength(3);
    expect(new Set(grants.map((ability) => ability.id)).size).toBe(3);
  });
});
