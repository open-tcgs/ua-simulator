import { describe, it, expect, vi } from 'vitest';
import {
  createTestGameState,
  createTestCard,
  createTestField,
  createTestAbility,
} from '../../../test/factories';
import { handleOnTriggerFallback } from './onTriggerFallback';
import * as queries from '../../queries';
import * as revealMutator from '../../mutators/recordPublicReveal';

vi.mock('../../queries');
vi.mock('../../mutators/recordPublicReveal');

describe('handleOnTriggerFallback', () => {
  it('should do nothing if card already in a container', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });

    vi.spyOn(queries, 'findCardContainer').mockReturnValue({
      container: [],
      playerId: '0',
      zone: 'hand',
    });

    handleOnTriggerFallback(G, card, '0', []);

    expect(revealMutator.recordPublicReveal).not.toHaveBeenCalled();
  });

  it('returns a revealed Life card to private visibility when it enters hand', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1', visibility: 'public' });
    const field = createTestField({ hand: [] });
    const ability = createTestAbility({ actions: [{ type: 'playCard', target: 'self' }] });
    G.resolution = [card];

    vi.spyOn(queries, 'findCardContainer').mockReturnValue({
      container: G.resolution,
      playerId: '0',
      zone: 'resolution',
    });
    vi.spyOn(queries, 'getPlayerField').mockReturnValue(field);

    handleOnTriggerFallback(G, card, '0', [ability]);

    expect(G.resolution).toHaveLength(0);
    expect(field.hand).toMatchObject([{ gameCardId: 'c1', visibility: 'private' }]);
    expect(revealMutator.recordPublicReveal).toHaveBeenCalledWith(
      G,
      'c1',
      '0',
      'lifeDamage',
      'onTrigger',
    );
  });

  it('should move to sidelined if no hand-bound actions', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });
    const field = createTestField({ sidelined: [] });
    const ability = createTestAbility({ actions: [{ type: 'draw' }] });

    vi.spyOn(queries, 'findCardContainer').mockReturnValue(null);
    vi.spyOn(queries, 'getPlayerField').mockReturnValue(field);

    handleOnTriggerFallback(G, card, '0', [ability]);

    expect(field.sidelined).toContain(card);
    expect(G.turnHistory.sidelinedThisTurn).toBe(true);
    expect(revealMutator.recordPublicReveal).toHaveBeenCalledWith(
      G,
      'c1',
      '0',
      'lifeDamage',
      'onTrigger',
    );
  });
});
