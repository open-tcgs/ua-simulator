import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { createTestCard } from '../../test/factories';
import { zoneCheckHandler } from './zoneCheck';
import { CardCondition } from '@core-types';

describe('Condition: zoneCheck', () => {
  it.each(['frontLine', 'energyLine'] as const)(
    'recognizes only the direct Raid base on %s',
    (zone) => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'base' });
      const hidden = createTestCard({ gameCardId: 'hidden', visibility: 'private' });
      const host = createTestCard({
        gameCardId: 'top',
        isRaided: true,
        raidedCard: 'base',
        cardsUnder: [hidden, base],
      });
      G.playerField[zone].push(host);
      const condition: CardCondition = { type: 'zoneCheck', value: 'raidBase' };
      expect(zoneCheckHandler(G, condition, 'base', '0')).toBe(true);
      expect(zoneCheckHandler(G, condition, 'hidden', '0')).toBe(false);
      expect(zoneCheckHandler(G, condition, 'top', '0')).toBe(false);
      expect(zoneCheckHandler(G, condition, 'base', '1')).toBe(false);
      expect(zoneCheckHandler(G, { ...condition, targetField: 'opponent' }, 'base', '1')).toBe(
        true,
      );
      host.isRaided = false;
      expect(zoneCheckHandler(G, condition, 'base', '0')).toBe(false);
    },
  );

  it('should pass if the card is in the specified zone', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'blue' });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = { type: 'zoneCheck', value: 'frontLine' };

    const result = zoneCheckHandler(G, condition, card.gameCardId, '0');
    expect(result).toBe(true);
  });

  it('should fail if the card is NOT in the specified zone', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'blue' });
    G.playerField.energyLine.push(card);

    const condition: CardCondition = { type: 'zoneCheck', value: 'frontLine' };

    const result = zoneCheckHandler(G, condition, card.gameCardId, '0');
    expect(result).toBe(false);
  });

  it('should support field as frontLine or energyLine and operator !=', () => {
    const G = createTestGameState();
    const fieldCard = createTestCard({ color: 'purple' });
    const handCard = createTestCard({ color: 'blue' });
    G.playerField.energyLine.push(fieldCard);
    G.playerField.hand.push(handCard);

    const condition: CardCondition = { type: 'zoneCheck', value: 'field', operator: '!=' };

    expect(zoneCheckHandler(G, condition, fieldCard.gameCardId, '0')).toBe(false);
    expect(zoneCheckHandler(G, condition, handCard.gameCardId, '0')).toBe(true);
  });

  it('should pass using previousZone if card has moved (historical context support)', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'blue' });
    // Card is now in sideline
    G.playerField.sidelined.push(card);

    const condition: CardCondition = { type: 'zoneCheck', value: 'frontLine' };

    // Pass context with previousZone
    const context = {
      playerId: '0',
      previousZone: 'frontLine',
      previousPlayerId: '0',
    };

    const result = zoneCheckHandler(G, condition, card.gameCardId, '0', context);
    expect(result).toBe(true); // Should pass because it WAS in frontLine
  });

  it('should still fail if neither current nor previous zone matches', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'blue' });
    G.playerField.sidelined.push(card);

    const condition: CardCondition = { type: 'zoneCheck', value: 'frontLine' };

    const context = {
      playerId: '0',
      previousZone: 'energyLine',
    };

    const result = zoneCheckHandler(G, condition, card.gameCardId, '0', context);
    expect(result).toBe(false);
  });

  it('matches the exact recorded placement instead of another occurrence or the current line', () => {
    const G = createTestGameState();
    const watcher = createTestCard({ gameCardId: 'watcher' });
    const watched = createTestCard({ gameCardId: 'watched' });
    G.playerField.frontLine.push(watcher, watched);
    G.turnHistory.events.push(
      {
        type: 'playedCard',
        playerId: '0',
        cardId: 'watched',
        zone: 'energyLine',
        cardType: 'character',
      },
      {
        type: 'playedCard',
        playerId: '0',
        cardId: 'decoy',
        zone: 'energyLine',
        cardType: 'character',
      },
      {
        type: 'playedCard',
        playerId: '0',
        cardId: 'watched',
        zone: 'frontLine',
        cardType: 'character',
      },
    );
    const condition: CardCondition = {
      type: 'zoneCheck',
      checkProperty: 'destinationZone',
      value: 'otherLine',
    };
    const check = (playedCardOccurrence: number) =>
      zoneCheckHandler(G, condition, 'watcher', '0', {
        playerId: '0',
        triggeringCardId: 'watched',
        playedCardOccurrence,
      });

    expect(check(0)).toBe(true);
    expect(check(1)).toBe(false);
    expect(check(2)).toBe(false);
    expect(check(3)).toBe(false);
    expect(
      zoneCheckHandler(G, condition, 'watcher', '0', {
        playerId: '1',
        triggeringCardId: 'watched',
        playedCardOccurrence: 0,
      }),
    ).toBe(false);
  });

  it('requires a recorded field play for otherLine and preserves explicit absolute destinations', () => {
    const G = createTestGameState();
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'watcher' }));
    const context = { playerId: '0', triggeringCardId: 'watched', destinationZone: 'energyLine' };
    const relative = {
      type: 'zoneCheck',
      checkProperty: 'destinationZone',
      value: 'otherLine',
    } as const;
    expect(zoneCheckHandler(G, relative, 'watcher', '0', context)).toBe(false);
    expect(zoneCheckHandler(G, { ...relative, operator: '!=' }, 'watcher', '0', context)).toBe(
      false,
    );
    expect(zoneCheckHandler(G, { ...relative, value: 'energyLine' }, 'watcher', '0', context)).toBe(
      true,
    );
    G.turnHistory.events.push({
      type: 'playedCard',
      playerId: '0',
      cardId: 'watched',
      zone: 'resolution',
      cardType: 'event',
    });
    expect(
      zoneCheckHandler(G, relative, 'watcher', '0', { ...context, playedCardOccurrence: 0 }),
    ).toBe(false);
  });

  it('uses the configured owners and requires the watcher to be on a field line', () => {
    const G = createTestGameState({ playerId: 'first', playerTwoId: 'second' });
    const watcher = createTestCard({ gameCardId: 'watcher' });
    G.playerTwoField.frontLine.push(watcher);
    G.turnHistory.events.push({
      type: 'playedCard',
      playerId: 'first',
      cardId: 'watched',
      zone: 'energyLine',
      cardType: 'character',
    });
    const condition = {
      type: 'zoneCheck',
      value: 'otherLine',
      checkProperty: 'destinationZone',
      targetField: 'opponent',
    } as const;
    const context = { playerId: 'first', triggeringCardId: 'watched', playedCardOccurrence: 0 };
    expect(zoneCheckHandler(G, condition, 'watcher', 'second', context)).toBe(true);
    expect(
      zoneCheckHandler(G, { ...condition, targetField: 'self' }, 'watcher', 'second', context),
    ).toBe(false);
    G.playerTwoField.sidelined.push(G.playerTwoField.frontLine.pop()!);
    expect(
      zoneCheckHandler(G, { ...condition, operator: '!=' }, 'watcher', 'second', context),
    ).toBe(false);
  });

  describe('Occupancy Check', () => {
    it('should pass if opponent frontLine has fewer than 4 cards', () => {
      const G = createTestGameState();
      // Opponent frontLine is empty (0 cards)

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        targetField: 'opponent',
        operator: '<',
        count: 4,
      };

      const result = zoneCheckHandler(G, condition, '', '0');
      expect(result).toBe(true);
    });

    it('should fail if opponent frontLine has exactly 4 cards', () => {
      const G = createTestGameState();
      G.playerTwoField.frontLine.push(createTestCard({ color: 'blue' }));
      G.playerTwoField.frontLine.push(createTestCard({ color: 'blue' }));
      G.playerTwoField.frontLine.push(createTestCard({ color: 'blue' }));
      G.playerTwoField.frontLine.push(createTestCard({ color: 'blue' }));

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        targetField: 'opponent',
        operator: '<',
        count: 4,
      };

      const result = zoneCheckHandler(G, condition, '', '0');
      expect(result).toBe(false);
    });

    it('should pass if self energyLine has exactly 2 cards', () => {
      const G = createTestGameState();
      G.playerField.energyLine.push(createTestCard({ color: 'blue' }));
      G.playerField.energyLine.push(createTestCard({ color: 'blue' }));

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'energyLine',
        operator: '==',
        count: 2,
      };

      const result = zoneCheckHandler(G, condition, '', '0');
      expect(result).toBe(true);
    });

    it('should count both sides when targetField is any', () => {
      const G = createTestGameState();
      G.playerField.frontLine.push(createTestCard({ color: 'blue' }));
      G.playerTwoField.frontLine.push(createTestCard({ color: 'blue' }));

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        targetField: 'any',
        operator: '==',
        count: 2,
      };

      expect(zoneCheckHandler(G, condition, '', '0')).toBe(true);
    });

    it('uses an expanded front-line capacity when countReference is frontLineLimit', () => {
      const capacityCard = createTestCard({
        gameCardId: 'capacity-plus-one',
        abilities: [
          {
            id: 'capacity-plus-one-ability',
            timing: 'continuous',
            actions: [{ type: 'modifyFrontLineLimit', amount: 1 }],
          },
        ],
      });
      const G = createTestGameState();
      G.playerField.frontLine = [
        capacityCard,
        createTestCard({ gameCardId: 'front-1' }),
        createTestCard({ gameCardId: 'front-2' }),
        createTestCard({ gameCardId: 'front-3' }),
      ];

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        operator: '<',
        countReference: 'frontLineLimit',
      };

      expect(zoneCheckHandler(G, condition, '', '0')).toBe(true);
    });

    it('uses a reduced front-line capacity when countReference is frontLineLimit', () => {
      const capacityCard = createTestCard({
        gameCardId: 'capacity-minus-one',
        abilities: [
          {
            id: 'capacity-minus-one-ability',
            timing: 'continuous',
            actions: [{ type: 'modifyFrontLineLimit', amount: -1 }],
          },
        ],
      });
      const G = createTestGameState();
      G.playerField.frontLine = [
        capacityCard,
        createTestCard({ gameCardId: 'front-1' }),
        createTestCard({ gameCardId: 'front-2' }),
      ];

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        operator: '<',
        countReference: 'frontLineLimit',
      };

      expect(zoneCheckHandler(G, condition, '', '0')).toBe(false);
    });

    it('reads the capacity of the selected opponent field', () => {
      const capacityCard = createTestCard({
        gameCardId: 'opponent-capacity-minus-one',
        abilities: [
          {
            id: 'opponent-capacity-minus-one-ability',
            timing: 'continuous',
            actions: [{ type: 'modifyFrontLineLimit', amount: -1 }],
          },
        ],
      });
      const G = createTestGameState();
      G.playerTwoField.frontLine = [
        capacityCard,
        createTestCard({ gameCardId: 'opponent-front-1' }),
        createTestCard({ gameCardId: 'opponent-front-2' }),
      ];

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        targetField: 'opponent',
        operator: '<',
        countReference: 'frontLineLimit',
      };

      expect(zoneCheckHandler(G, condition, '', '0')).toBe(false);
    });

    it('resolves self and opponent capacity with the configured player IDs', () => {
      const capacityCard = createTestCard({
        gameCardId: 'configured-id-capacity-minus-one',
        abilities: [
          {
            id: 'configured-id-capacity-minus-one-ability',
            timing: 'continuous',
            actions: [{ type: 'modifyFrontLineLimit', amount: -1 }],
          },
        ],
      });
      const G = createTestGameState();
      G.playerId = 'seat-a';
      G.playerTwoId = 'seat-b';
      G.playerField.frontLine = [
        capacityCard,
        createTestCard({ gameCardId: 'configured-id-front-1' }),
        createTestCard({ gameCardId: 'configured-id-front-2' }),
      ];

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'frontLine',
        targetField: 'opponent',
        operator: '<',
        countReference: 'frontLineLimit',
      };

      expect(zoneCheckHandler(G, condition, '', 'seat-b')).toBe(false);
    });
  });

  describe('checkProperty: previousZone', () => {
    it('applies inequality to the historical previous zone', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'historical-removal' });
      G.playerField.removal = [card];

      expect(
        zoneCheckHandler(
          G,
          { type: 'zoneCheck', value: 'removal', checkProperty: 'previousZone', operator: '==' },
          card.gameCardId,
          '0',
          { playerId: '0', previousZone: 'removal', previousPlayerId: '0' },
        ),
      ).toBe(true);
      expect(
        zoneCheckHandler(
          G,
          { type: 'zoneCheck', value: 'removal', checkProperty: 'previousZone', operator: '!=' },
          card.gameCardId,
          '0',
          { playerId: '0', previousZone: 'removal', previousPlayerId: '0' },
        ),
      ).toBe(false);
      expect(
        zoneCheckHandler(
          G,
          { type: 'zoneCheck', value: 'removal', checkProperty: 'previousZone', operator: '!=' },
          card.gameCardId,
          '0',
          { playerId: '0', previousZone: 'hand', previousPlayerId: '0' },
        ),
      ).toBe(true);
    });

    it('should pass if previousZone matches even if current zone also matches (explicit check)', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      // Card is in sidelined
      G.playerField.sidelined.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'deck',
        checkProperty: 'previousZone',
      };

      const context = {
        playerId: '0',
        previousZone: 'deck',
        previousPlayerId: '0',
      };

      const result = zoneCheckHandler(G, condition, card.gameCardId, '0', context);
      expect(result).toBe(true);
    });

    it('should fail if previousZone does not match even if current zone does (explicit check)', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      // Card is in sidelined
      G.playerField.sidelined.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'sidelined',
        checkProperty: 'previousZone',
      };

      const context = {
        playerId: '0',
        previousZone: 'deck',
        previousPlayerId: '0',
      };

      const result = zoneCheckHandler(G, condition, card.gameCardId, '0', context);
      expect(result).toBe(false); // Should fail because previousZone was deck, not sidelined
    });

    it('should handle opponent previousZone', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      // Card is in opponent's sidelined
      G.playerTwoField.sidelined.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'deck',
        checkProperty: 'previousZone',
        targetField: 'opponent',
      };

      const context = {
        playerId: '1', // The card's owner was P2
        previousZone: 'deck',
        previousPlayerId: '1',
      };

      const result = zoneCheckHandler(G, condition, card.gameCardId, '0', context);
      expect(result).toBe(true);
    });

    it('should handle targetField opponent for previousZone matching', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      G.playerTwoField.sidelined.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'deck',
        checkProperty: 'previousZone',
        targetField: 'opponent',
      };

      const context = {
        playerId: '1',
        previousZone: 'deck',
        previousPlayerId: '1',
      };

      expect(zoneCheckHandler(G, condition, card.gameCardId, '0', context)).toBe(true);
    });
  });

  describe('checkProperty: destinationZone', () => {
    it('should pass if destinationZone matches even when current zone does not', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      G.playerField.energyLine.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'hand',
        checkProperty: 'destinationZone',
      };

      const context = {
        playerId: '0',
        previousZone: 'sidelined',
        previousPlayerId: '0',
        destinationZone: 'hand',
      };

      expect(zoneCheckHandler(G, condition, card.gameCardId, '0', context)).toBe(true);
    });

    it('should fail if destinationZone does not match even when current zone does', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'blue' });
      G.playerField.hand.push(card);

      const condition: CardCondition = {
        type: 'zoneCheck',
        value: 'hand',
        checkProperty: 'destinationZone',
      };

      const context = {
        playerId: '0',
        previousZone: 'sidelined',
        previousPlayerId: '0',
        destinationZone: 'energyLine',
      };

      expect(zoneCheckHandler(G, condition, card.gameCardId, '0', context)).toBe(false);
    });
  });
});
