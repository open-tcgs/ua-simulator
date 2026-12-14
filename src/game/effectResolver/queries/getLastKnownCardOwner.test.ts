import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { getLastKnownCardOwner } from './getLastKnownCardOwner';

describe('getLastKnownCardOwner', () => {
  it('returns the most recent matching owner from turn history', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(
      { type: 'playedCard', cardId: 'c1', playerId: '0', zone: 'frontLine', cardType: 'character' },
      { type: 'reveal', cardId: 'c2', playerId: '0', reason: 'trigger', timing: 'onTrigger' },
      { type: 'reveal', cardId: 'c1', playerId: '1', reason: 'revealEffect', timing: 'onPlayed' },
    );

    expect(getLastKnownCardOwner(G, 'c1')).toBe('1');
  });

  it('returns undefined when no matching history exists', () => {
    const G = createTestGameState();

    expect(getLastKnownCardOwner(G, 'missing')).toBeUndefined();
  });
});
