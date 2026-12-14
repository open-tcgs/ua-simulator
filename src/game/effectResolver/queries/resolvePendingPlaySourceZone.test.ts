import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { resolvePendingPlaySourceZone } from './resolvePendingPlaySourceZone';

describe('resolvePendingPlaySourceZone', () => {
  it('keeps direct field zones unchanged', () => {
    const G = createTestGameState();

    expect(resolvePendingPlaySourceZone(G, 'c1', 'hand')).toBe('hand');
    expect(resolvePendingPlaySourceZone(G, 'c1', 'life')).toBe('life');
  });

  it('uses the last temporary-zone movement when available', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'c1',
      playerId: '1',
      from: 'life',
      to: 'resolution',
      phase: 'main',
    });

    expect(resolvePendingPlaySourceZone(G, 'c1', 'resolution')).toBe('life');
  });

  it('falls back to reveal history for trigger cards in resolution', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: 'c1',
      playerId: '1',
      reason: 'lifeDamage',
      timing: 'onTrigger',
    });

    expect(resolvePendingPlaySourceZone(G, 'c1', 'resolution')).toBe('life');
  });
});
