import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { LifeDamageTakenEventSchema } from '../../../types/gameEvent/lifeDamageTaken';
import { characterDealtDamageHandler } from './historyCheck/characterDealtDamage';

describe('Character dealt damage history', () => {
  it('ignores older unattributed events, self-damage and opposing dealers', () => {
    const G = createTestGameState();
    const event = LifeDamageTakenEventSchema.parse({
      type: 'lifeDamageTaken',
      playerId: '1',
      count: 1,
      cause: 'ability',
    });
    expect(event).not.toHaveProperty('dealer');
    G.turnHistory.events = [
      event,
      { ...event, playerId: '0', dealer: { cardId: 'opposing-dealer', playerId: '1' } },
      { ...event, playerId: '0', dealer: { cardId: 'self-dealer', playerId: '0' } },
    ];
    const condition = { type: 'historyCheck', value: 'characterDealtDamage' } as const;

    expect(characterDealtDamageHandler(G, condition, 'observer', '0')).toBe(false);
    expect(characterDealtDamageHandler(G, condition, 'observer', '1')).toBe(true);
    expect(characterDealtDamageHandler(G, { ...condition, count: 2 }, 'observer', '1')).toBe(false);
    G.turnHistory.events.push({
      ...event,
      count: 2,
      cause: 'impact',
      dealer: { cardId: 'actual-dealer', playerId: '0' },
    });
    expect(characterDealtDamageHandler(G, { ...condition, count: 2 }, 'observer', '0')).toBe(true);
    expect(characterDealtDamageHandler(G, { ...condition, count: 3 }, 'observer', '0')).toBe(false);
  });
});
