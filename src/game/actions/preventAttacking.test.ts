import { describe, expect, it } from 'vitest';
import { EffectAction } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { preventAttackingHandler } from './preventAttacking';

describe('preventAttackingHandler', () => {
  it('resolves non-interactive targets before creating the attack restriction', () => {
    const source = createTestCard({ gameCardId: 'source-card' });
    const other = createTestCard({ gameCardId: 'other-card' });
    const G = createTestGameState();
    G.playerField.frontLine = [source, other];

    const action: EffectAction = {
      type: 'preventAttacking',
      target: 'self',
      duration: 'turn',
    };

    const result = preventAttackingHandler(G, action, source.gameCardId, '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'attackingRestriction',
        targetCardIds: ['source-card'],
      }),
    );
  });

  it('keeps targetless restrictions global for restriction-only effects', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventAttacking',
      restrictions: { color: ['blue'] },
    };

    const result = preventAttackingHandler(G, action, 'source-card', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'attackingRestriction',
        targetCardIds: undefined,
        restrictions: { color: ['blue'] },
      }),
    );
  });

  it('records a player-wide attack limit without target snapshots', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventAttacking',
      playerAttackLimit: 4,
      duration: 'turn',
    };

    preventAttackingHandler(G, action, 'source-card', '0');

    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'attackingRestriction',
        playerAttackLimit: 4,
        playerId: '0',
        targetCardIds: undefined,
      }),
    );
  });
});
