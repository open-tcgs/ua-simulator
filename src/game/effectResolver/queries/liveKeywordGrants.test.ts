import { Card, GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { getEffectiveMergedKeywordValue } from './cardKeywords';
import { moveCard } from '../mutators/moveCard';
import { createTestCard, createTestGameState } from '../../test/factories';

type TestCardAction = Card['abilities'][number]['actions'][number];

describe('live keyword grants', () => {
  const mockCard: Card = createTestCard({
    gameCardId: 'card-1',
    name: 'Test Card',
    abilities: [
      {
        id: 'ab-1',
        timing: 'duringYourTurn',
        actions: [
          { type: 'gainKeyword', keyword: 'impact', count: 1 } as unknown as TestCardAction,
        ],
      },
    ],
  });

  const createInitialState = (): GameState => createTestGameState();
  it('requires an independent keyword for an aura whose source condition reads that keyword', () => {
    const G = createInitialState();
    const ally = createTestCard({ name: 'Gate character' });
    const provider = createTestCard({
      abilities: [
        {
          id: 'non-circular-step',
          timing: 'continuous',
          conditions: [
            {
              type: 'cardExists',
              restrictions: { name: 'Gate character', hasEffectiveKeyword: 'step' },
            },
          ],
          actions: [{ type: 'gainKeyword', target: 'all', keyword: 'step' }],
        },
      ],
    });
    G.playerField.frontLine.push(ally, provider);

    expect(getEffectiveMergedKeywordValue(provider, 'step', G, '0')).toBe(0);
    expect(getEffectiveMergedKeywordValue(ally, 'step', G, '0')).toBe(0);
    ally.keywords.step = { name: 'step', value: 1 };
    expect(getEffectiveMergedKeywordValue(provider, 'step', G, '0')).toBe(1);
    provider.abilitiesSuppressed = true;
    expect(getEffectiveMergedKeywordValue(provider, 'step', G, '0')).toBe(0);
    expect(getEffectiveMergedKeywordValue(ally, 'step', G, '0')).toBe(1);
  });

  it('should grant keyword if conditions are met', () => {
    const G = createInitialState();
    const card = createTestCard({ ...mockCard });
    G.playerField.frontLine.push(card);

    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(1);
    expect(card.tempKeywords.impact).toBeUndefined();
  });

  it('should remove keyword if conditions are no longer met', () => {
    const G = createInitialState();
    const card = createTestCard({
      ...mockCard,
      power: 4000,
      gameCardId: 'target-card',
      abilities: [
        {
          id: 'ab-1',
          timing: 'duringYourTurn',
          conditions: [{ type: 'bpMin', value: 5000 }],
          actions: [
            { type: 'gainKeyword', keyword: 'impact', count: 1 } as unknown as TestCardAction,
          ],
        },
      ],
      tempBP: 1000, // Base 4000 + 1000 = 5000
    });
    G.playerField.frontLine.push(card);

    // Verify it stays if condition met
    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(1);

    // Drop BP below 5000
    card.tempBP = 0;
    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(0);
  });

  it('should NOT grant keyword if turnPlayerId does not match playerId (duringYourTurn)', () => {
    const G = createInitialState();
    // Mock card has timing: 'duringYourTurn'
    const card = createTestCard({ ...mockCard });
    // Card belongs to player 1 (opponent)
    G.playerTwoField.frontLine.push(card);

    // It is player 0's turn
    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(0);

    // It is player 1's turn
    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '1')).toBe(1);
  });

  it('grants Damage (2) only after a character was ability-played from sideline this turn', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'history-gated-source',
      abilities: [
        {
          id: 'history-gated-damage',
          timing: 'duringYourTurn',
          conditions: [
            {
              type: 'historyCheck',
              value: 'movedToZoneThisTurn',
              targetField: 'self',
              restrictions: { type: 'character' },
              from: 'sidelined',
              cause: 'ability',
            },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const playedCharacter = createTestCard({ gameCardId: 'played-from-sideline' });
    G.playerField.frontLine.push(card, playedCharacter);

    expect(getEffectiveMergedKeywordValue(card, 'damageX', G, '0')).toBe(0);

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: playedCharacter.gameCardId,
      playerId: '0',
      from: 'sidelined',
      to: 'frontLine',
      phase: 'main',
      zoneChangeCause: { category: 'ability', sourceCardId: card.gameCardId },
    });

    expect(getEffectiveMergedKeywordValue(card, 'damageX', G, '0')).toBe(2);
  });

  it('does not grant history-gated Damage (2) for nonmatching movement', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'history-gated-source',
      abilities: [
        {
          id: 'history-gated-damage',
          timing: 'duringYourTurn',
          conditions: [
            {
              type: 'historyCheck',
              value: 'movedToZoneThisTurn',
              targetField: 'self',
              restrictions: { type: 'character' },
              from: 'sidelined',
              cause: 'ability',
            },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const handPlayedCharacter = createTestCard({ gameCardId: 'played-from-hand' });
    G.playerField.frontLine.push(card, handPlayedCharacter);
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: handPlayedCharacter.gameCardId,
      playerId: '0',
      from: 'hand',
      to: 'frontLine',
      phase: 'main',
    });

    expect(getEffectiveMergedKeywordValue(card, 'damageX', G, '0')).toBe(0);
  });

  it('derives a new field keyword after an event resolves into the sideline', () => {
    const G = createInitialState();
    const impactGrantUnit = createTestCard({
      gameCardId: 'impactGrantUnit',
      isRaided: true,
      abilities: [
        {
          id: 'impact-six',
          timing: 'continuous',
          conditions: [
            {
              type: 'sidelineCount',
              operator: '>=',
              value: 6,
              restrictions: { type: 'event' },
            },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'impact', count: 1 }],
        },
      ],
    });
    G.playerField.frontLine.push(impactGrantUnit);
    for (let i = 0; i < 5; i++) {
      G.playerField.sidelined.push(createTestCard({ gameCardId: `event-${i}`, type: 'event' }));
    }
    const resolvingEvent = createTestCard({ gameCardId: 'event-six', type: 'event' });
    G.resolution.push(resolvingEvent);

    expect(getEffectiveMergedKeywordValue(impactGrantUnit, 'impact', G, '0')).toBe(0);

    moveCard(G, resolvingEvent.gameCardId, 'sidelined', undefined, undefined, 'ability');

    expect(getEffectiveMergedKeywordValue(impactGrantUnit, 'impact', G, '0')).toBe(1);
    expect(impactGrantUnit.tempKeywords.impact).toBeUndefined();
  });
});

it('preserves independent temporary grants when a conditional passive is inactive', async () => {
  const { gainKeywordHandler } = await import('../../actions/gainKeyword');
  const card = createTestCard({
    gameCardId: 'independent-impact',
    abilities: [
      {
        id: 'conditional-impact',
        timing: 'continuous',
        conditions: [
          { type: 'sidelineCount', operator: '>=', value: 6, restrictions: { type: 'event' } },
        ],
        actions: [{ type: 'gainKeyword', keyword: 'impact', count: 1 }],
      },
    ],
  });
  const G = createTestGameState();
  G.playerField.frontLine = [card];
  gainKeywordHandler(
    G,
    { type: 'gainKeyword', target: 'self', keyword: 'impact', count: 2, duration: 'turn' },
    card.gameCardId,
    '0',
  );
  const event = createTestCard({ gameCardId: 'unrelated-event', type: 'event' });
  G.resolution.push(event);
  moveCard(G, event.gameCardId, 'sidelined');
  expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(2);
  expect(card.tempKeywords.impact).toBeUndefined();
});

it('uses the actual turn owner when an opponent-owned trigger moves a card', () => {
  const card = createTestCard({
    gameCardId: 'turn-keyword',
    abilities: [
      {
        id: 'my-turn-impact',
        timing: 'duringYourTurn',
        actions: [{ type: 'gainKeyword', keyword: 'impact', count: 1 }],
      },
    ],
  });
  const G = createTestGameState();
  G.turnPlayerId = '0';
  G.playerField.frontLine = [card];
  const event = createTestCard({ gameCardId: 'opponent-event', type: 'event' });
  G.playerTwoField.hand.push(event);
  moveCard(
    G,
    event.gameCardId,
    'sidelined',
    undefined,
    { executeActions: () => 0, triggerContext: { playerId: '1', turnPlayerId: '0' } },
    'ability',
  );
  expect(getEffectiveMergedKeywordValue(card, 'impact', G, G.turnPlayerId)).toBe(1);
  G.turnPlayerId = '1';
  expect(getEffectiveMergedKeywordValue(card, 'impact', G, G.turnPlayerId)).toBe(0);
});
