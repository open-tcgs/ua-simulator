import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getDamageValue } from './getDamageValue';

describe('getDamageValue', () => {
  it('combines legacy printed damage with a bonus and falls back to one when both are removed', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      damage: 2,
      tempKeywords: { 'damage+': { name: 'damage+', value: 1 } },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    expect(getDamageValue(attacker, G, '0')).toBe(3);

    for (const keyword of ['damageX', 'damage+'] as const) {
      G.fieldEffects.push({
        type: 'keywordRemoval',
        targetMode: 'snapshot',
        targetCardIds: [attacker.gameCardId],
        sourceCardId: 'source',
        playerId: '1',
        duration: 'turn',
        keyword,
      });
    }

    expect(getDamageValue(attacker, G, '0')).toBe(1);
  });
});
