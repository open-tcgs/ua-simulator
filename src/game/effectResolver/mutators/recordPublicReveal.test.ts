import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { recordPublicReveal, recordPublicRevealBatch } from './recordPublicReveal';

describe('recordPublicReveal', () => {
  it('should set lastPublicReveal and append to publicReveals', () => {
    const G = createTestGameState();
    const cardId = 'c1';
    const playerId = '0';

    recordPublicReveal(G, cardId, playerId);

    expect(G.lastPublicReveal).toBeDefined();
    expect(G.lastPublicReveal?.cardId).toBe(cardId);
    expect(G.lastPublicReveal?.playerId).toBe(playerId);
    expect(G.publicReveals).toHaveLength(1);
    expect(G.publicReveals![0].cardId).toBe(cardId);
  });

  it('should initialize publicReveals if missing', () => {
    const G = createTestGameState();
    G.publicReveals = [];

    recordPublicReveal(G, 'c1', '0');

    expect(G.publicReveals).toBeDefined();
    expect(G.publicReveals).toHaveLength(1);
  });

  it('should record a reveal event in turnHistory', () => {
    const G = createTestGameState();

    recordPublicReveal(G, 'c1', '1');

    const revealEvent = G.turnHistory.events.find((e) => e.type === 'reveal');
    expect(revealEvent).toBeDefined();
    expect(revealEvent?.cardId).toBe('c1');
    expect(revealEvent?.playerId).toBe('1');
  });

  it('should record reason and timing if provided', () => {
    const G = createTestGameState();
    const cardId = 'c1';
    const playerId = '0';
    const reason = 'lifeDamage';
    const timing = 'onTrigger';

    recordPublicReveal(G, cardId, playerId, reason, timing);

    expect(G.lastPublicReveal?.reason).toBe(reason);
    expect(G.lastPublicReveal?.timing).toBe(timing);

    const revealEvent = G.turnHistory.events.find((e) => e.type === 'reveal');
    expect(revealEvent).toBeDefined();
    expect(revealEvent?.reason).toBe(reason);
    expect(revealEvent?.timing).toBe(timing);
  });

  it('records the printed Life trigger on publicly revealed cards', () => {
    const G = createTestGameState();
    G.resolution.push(
      createTestCard({
        gameCardId: 'life',
        abilities: [{ id: 'draw-trigger', timing: 'onTrigger', triggerType: 'draw', actions: [] }],
      }),
    );

    recordPublicReveal(G, 'life', '1', 'trigger', 'onTrigger');

    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'reveal',
        playerId: '1',
        cardId: 'life',
        lifeTriggerTypes: ['draw'],
      }),
    );
  });

  it('should deduplicate reveals within a 100ms window', () => {
    const G = createTestGameState();
    const cardId = 'c1';
    const playerId = '0';

    recordPublicReveal(G, cardId, playerId);
    const firstTimestamp = G.lastPublicReveal?.timestamp;
    expect(G.publicReveals).toHaveLength(1);

    // Try recording again immediately
    recordPublicReveal(G, cardId, playerId);
    expect(G.publicReveals).toHaveLength(1); // Still 1
    expect(G.lastPublicReveal?.timestamp).toBe(firstTimestamp);
  });

  it('records every card in one source-attributed lifecycle batch', () => {
    const G = createTestGameState();

    recordPublicRevealBatch(G, ['c1', 'c2'], '0', {
      sourceCardId: 'source-card',
      reason: 'revealEffect',
    });

    expect(G.publicReveals).toMatchObject([
      { cardId: 'c1', playerId: '0', sourceCardId: 'source-card', reason: 'revealEffect' },
      { cardId: 'c2', playerId: '0', sourceCardId: 'source-card', reason: 'revealEffect' },
    ]);
    expect(G.publicReveals?.[0]?.batchId).toBe(G.publicReveals?.[1]?.batchId);
    expect(G.lastPublicReveal?.cardId).toBe('c2');
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toHaveLength(2);
  });

  it('does not allocate a batch or history record for an empty selection', () => {
    const G = createTestGameState();

    recordPublicRevealBatch(G, [], '0', { sourceCardId: 'source-card' });

    expect(G.publicReveals).toEqual([]);
    expect(G.lastPublicReveal).toBeUndefined();
    expect(G.turnHistory.events).toEqual([]);
  });

  it('queues exact deck-origin reveal abilities with captured turn context', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'revealed-card',
      abilities: [
        {
          id: 'revealed-ability',
          timing: 'onRevealed',
          triggerZones: ['deck'],
          namedOPT: 'Revealed card',
          conditions: [
            { type: 'isSource' },
            { type: 'duringYourTurn' },
            { type: 'zoneCheck', value: 'deck', checkProperty: 'previousZone' },
          ],
          actions: [],
        },
      ],
    });

    recordPublicRevealBatch(G, [card.gameCardId], '0', {
      from: 'deck',
      turnPlayerId: '0',
      deckWindow: { lookId: 'reveal', cards: [card] },
    });

    expect(G.triggerBuffer).toHaveLength(1);
    expect(G.triggerBuffer[0]?.sourceCardId).toBe(card.gameCardId);
    expect(G.triggerBuffer[0]?.context).toMatchObject({
      previousZone: 'deck',
      turnPlayerId: '0',
      triggeringCardId: card.gameCardId,
    });
  });
});
