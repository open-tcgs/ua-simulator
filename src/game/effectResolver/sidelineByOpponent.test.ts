import { CardCondition, GameEvent } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../test/factories';
import { query } from '../effectResolver';

describe('Condition: sidelinedByOpponentAbility', () => {
  it('should return true if the card was sidelined by an opponent ability', () => {
    const G = createTestGameState();
    const myCardId = 'my-card-1';
    const opponentCardId = 'opp-card-1';

    // My card is sidelined
    const event: GameEvent = {
      type: 'sidelined',
      cardId: myCardId,
      playerId: '0',
      sourceCardId: opponentCardId,
    };
    G.turnHistory.events.push(event);

    // Mock opponent card in opponent's field
    const oppCard = createTestCard({ color: 'blue' });
    oppCard.gameCardId = opponentCardId;
    oppCard.name = 'Opponent Card';
    G.playerTwoField.frontLine.push(oppCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'sidelinedByOpponentAbility',
    };

    // Checking condition for my card (playerID '0')
    const result = query.checkCondition(G, condition, myCardId, '0');
    expect(result).toBe(true);
  });

  it('should return false if the card was sidelined by my own ability', () => {
    const G = createTestGameState();
    const myCardId = 'my-card-1';
    const myOtherCardId = 'my-card-2';

    // My card is sidelined by my other card
    const event: GameEvent = {
      type: 'sidelined',
      cardId: myCardId,
      playerId: '0',
      sourceCardId: myOtherCardId,
    };
    G.turnHistory.events.push(event);

    // My other card in my field
    const myOtherCard = createTestCard({ color: 'blue' });
    myOtherCard.gameCardId = myOtherCardId;
    myOtherCard.name = 'My Other Card';
    G.playerField.frontLine.push(myOtherCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'sidelinedByOpponentAbility',
    };

    const result = query.checkCondition(G, condition, myCardId, '0');
    expect(result).toBe(false);
  });

  it('should return false if no sideline event exists for this card', () => {
    const G = createTestGameState();
    const myCardId = 'my-card-1';

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'sidelinedByOpponentAbility',
    };

    const result = query.checkCondition(G, condition, myCardId, '0');
    expect(result).toBe(false);
  });
});
