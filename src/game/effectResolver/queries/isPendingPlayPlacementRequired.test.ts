import { describe, expect, it } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createTestCard, createTestGameState } from '../../test/factories';
import { isPendingPlayPlacementRequired } from './isPendingPlayPlacementRequired';
import { orchestration } from '../../moves/ability';

describe('isPendingPlayPlacementRequired', () => {
  it('requires a concrete destination for an ordinary pending unit play', () => {
    const card = createTestCard({ gameCardId: 'pending-unit' });
    const G = createTestGameState({
      stage: 'resolveAbilities',
      playerField: { ...createTestGameState().playerField, hand: [card] },
      pendingPlayCard: { cardId: card.gameCardId, playerId: '0', resting: false, fromZone: 'hand' },
    });

    expect(isPendingPlayPlacementRequired(G, '0')).toBe(true);
  });

  it('does not block continuation for automatic, replacement, event, or Raid routing', () => {
    const unit = createTestCard({ gameCardId: 'unit' });
    const event = createTestCard({ gameCardId: 'event', type: 'event' });
    const base = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [unit, event] },
    });

    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'resolveAbilities',
          pendingPlayCard: {
            cardId: unit.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
            autoPlacement: 'frontLine',
          },
        },
        '0',
      ),
    ).toBe(false);
    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'resolveAbilities',
          pendingPlayCard: {
            cardId: unit.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
            targetZone: 'frontLine',
          },
        },
        '0',
      ),
    ).toBe(false);
    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'pickFieldReplacement',
          pendingPlayCard: {
            cardId: unit.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
            targetZone: 'frontLine',
          },
        },
        '0',
      ),
    ).toBe(true);
    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'resolveAbilities',
          pendingPlayCard: {
            cardId: event.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
          },
        },
        '0',
      ),
    ).toBe(false);
    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'resolveAbilities',
          pendingPlayCard: {
            cardId: unit.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
            isRaid: true,
          },
        },
        '0',
      ),
    ).toBe(false);
    expect(
      isPendingPlayPlacementRequired(
        {
          ...base,
          stage: 'pickRaidTarget',
          pendingPlayCard: {
            cardId: unit.gameCardId,
            playerId: '0',
            resting: false,
            fromZone: 'hand',
            isRaid: true,
          },
        },
        '0',
      ),
    ).toBe(true);
  });

  it('blocks stale pending plays instead of accepting a no-op continuation', () => {
    const G = createTestGameState({
      pendingPlayCard: {
        cardId: 'missing-card',
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      },
    });
    expect(isPendingPlayPlacementRequired(G, '0')).toBe(true);
    expect(orchestration.resolveNextAbility(G, '0')).toBe(INVALID_MOVE);
  });

  it('lets pending game end take precedence over placement waiting', () => {
    const card = createTestCard({ gameCardId: 'ending-unit' });
    const G = createTestGameState({
      stage: 'resolveAbilities',
      pendingGameEnd: { winner: '0', reason: 'cardEffect' },
      playerField: { ...createTestGameState().playerField, hand: [card] },
      pendingPlayCard: { cardId: card.gameCardId, playerId: '0', resting: false, fromZone: 'hand' },
    });
    expect(isPendingPlayPlacementRequired(G, '0')).toBe(false);
  });
});
