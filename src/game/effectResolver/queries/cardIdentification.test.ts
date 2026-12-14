import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { findCardContainer } from './findCardContainer';
import { findCardById } from './findCardById';

describe('Card Finding Queries', () => {
  const mockCard = { gameCardId: 'target-id' };
  const G = {
    playerField: {
      frontLine: [mockCard],
      energyLine: [],
      hand: [],
      deck: [],
      sidelined: [],
      removal: [],
      life: [],
    },
    playerTwoField: {
      frontLine: [],
      energyLine: [],
      hand: [],
      deck: [],
      sidelined: [],
      removal: [],
      life: [],
    },
    playerId: '0',
  } as unknown as GameState;

  it('findCardContainer should find card in frontLine', () => {
    const result = findCardContainer(G, 'target-id');
    expect(result).not.toBeNull();
    expect(result?.zone).toBe('frontLine');
    expect(result?.playerId).toBe('0');
  });

  it('findCardById should return the card object', () => {
    const card = findCardById(G, 'target-id');
    expect(card).toBe(mockCard);
  });

  it('should return null for non-existent card', () => {
    expect(findCardContainer(G, 'missing')).toBeNull();
    expect(findCardById(G, 'missing')).toBeNull();
  });

  it('preserves root-before-under and field-zone precedence for duplicate IDs', () => {
    const root = createTestCard({ gameCardId: 'duplicate-id' });
    const under = createTestCard({ gameCardId: 'duplicate-id' });
    const parent = createTestCard({ gameCardId: 'parent-id', cardsUnder: [under] });
    const state = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [parent, root],
        energyLine: [createTestCard({ gameCardId: 'duplicate-id' })],
      },
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        frontLine: [createTestCard({ gameCardId: 'duplicate-id' })],
      },
    });
    state.activeResolution = {
      playerId: '1',
      revealedCards: [createTestCard({ gameCardId: 'duplicate-id' })],
    };
    state.resolution = [createTestCard({ gameCardId: 'duplicate-id' })];

    const result = findCardContainer(state, 'duplicate-id');

    expect(result).toMatchObject({ playerId: '0', zone: 'frontLine' });
    expect(result?.container).toBe(state.playerField.frontLine);
  });

  it('finds under-cards in live containers, including off-field parents', () => {
    const under = createTestCard({ gameCardId: 'under-id' });
    const parent = createTestCard({ gameCardId: 'parent-id', cardsUnder: [under] });
    const state = createTestGameState({
      playerField: { ...createTestGameState().playerField, sidelined: [parent] },
    });

    const result = findCardContainer(state, 'under-id');

    expect(result).toMatchObject({
      playerId: '0',
      zone: 'under',
      parentCardId: 'parent-id',
    });
    expect(result?.container).toBe(parent.cardsUnder);
    result?.container.push(createTestCard({ gameCardId: 'live-container-card' }));
    expect(parent.cardsUnder).toHaveLength(2);
  });

  it('finds revealed and resolution cards before returning null for missing or sparse cards', () => {
    const revealed = createTestCard({ gameCardId: 'revealed-id' });
    const resolution = createTestCard({ gameCardId: 'resolution-id' });
    const sparseCard = createTestCard({ gameCardId: 'sparse-id' });
    const state = createTestGameState();
    state.activeResolution = { playerId: '1', revealedCards: [revealed] };
    state.resolution = [resolution];
    state.pendingAbilities = [
      {
        sourceCardId: 'resolution-id',
        playerId: '1',
        ability: { id: 'test', timing: 'onPlayed', actions: [] },
      },
    ];
    state.playerField.frontLine = [];
    state.playerField.frontLine[1] = sparseCard;

    expect(findCardContainer(state, 'revealed-id')).toMatchObject({
      container: state.activeResolution.revealedCards,
      playerId: '1',
      zone: 'revealed',
    });
    expect(findCardContainer(state, 'resolution-id')).toMatchObject({
      container: state.resolution,
      playerId: '1',
      zone: 'resolution',
    });
    expect(findCardContainer(state, 'sparse-id')?.container).toBe(state.playerField.frontLine);
    expect(findCardContainer(state, 'missing-id')).toBeNull();
  });
});
