import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { canEnterFieldZone } from './canEnterFieldZone';
import { commitMoveCard } from '../mutators/moveCard';

describe('canEnterFieldZone', () => {
  it.each(['frontLine', 'otherLine'])(
    'blocks a direct move to %s before committing field changes',
    (destination) => {
      const G = createTestGameState();
      const card = createTestCard({
        playRestrictions: [
          { zone: 'frontLine', appliesToEffectMovement: true, conditions: [{ type: 'never' }] },
        ],
      });
      G.playerField.energyLine = [card];

      expect(canEnterFieldZone(G, card, '0', 'frontLine')).toBe(false);
      commitMoveCard(G, card.gameCardId, destination);
      expect(G.playerField.energyLine).toEqual([card]);
      expect(G.playerField.frontLine.filter(Boolean)).toEqual([]);
      expect(G.turnHistory.events).toEqual([]);
    },
  );

  it('blocks only prohibited field-line destinations', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'no-energy',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    G.playerField.hand = [card];

    expect(canEnterFieldZone(G, card, '0', 'energyLine')).toBe(false);
    expect(canEnterFieldZone(G, card, '0', 'frontLine')).toBe(true);
    expect(canEnterFieldZone(G, card, '0', 'sidelined')).toBe(true);
  });

  it('allows cards without a prohibited destination list', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'ordinary-card' });
    G.playerField.frontLine = [card];

    expect(canEnterFieldZone(G, card, '0', 'energyLine')).toBe(true);
  });

  it('honors suppression only while the suppressed card is on its owner field', () => {
    const G = createTestGameState();
    const suppressedOnField = createTestCard({
      gameCardId: 'suppressed-field-card',
      abilitiesSuppressed: true,
      prohibitedFieldEntryZones: ['energyLine'],
    });
    G.playerField.frontLine = [suppressedOnField];

    expect(canEnterFieldZone(G, suppressedOnField, '0', 'energyLine')).toBe(true);

    const staleSuppression = createTestCard({
      gameCardId: 'stale-suppression-card',
      abilitiesSuppressed: true,
      prohibitedFieldEntryZones: ['energyLine'],
    });
    G.playerField.hand = [staleSuppression];

    expect(canEnterFieldZone(G, staleSuppression, '0', 'energyLine')).toBe(false);
  });
});
