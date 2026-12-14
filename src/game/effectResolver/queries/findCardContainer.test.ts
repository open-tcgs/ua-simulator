import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { findCardContainer } from './findCardContainer';

describe('findCardContainer', () => {
  it('returns a live draft container after same-produce moves and additions', () => {
    const moved = createTestCard({ gameCardId: 'moved' });
    const added = createTestCard({ gameCardId: 'added' });
    const under = createTestCard({ gameCardId: 'under' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: [under] });
    const state = createTestGameState({
      playerField: createTestField({ frontLine: [moved, host] }),
      playerTwoField: createTestField(),
    });

    const next = produce(state, (draft) => {
      draft.playerField.frontLine.splice(0, 1);
      draft.playerField.energyLine.push(moved, added);

      const energy = findCardContainer(draft, 'moved');
      expect(energy?.zone).toBe('energyLine');
      energy?.container.push(createTestCard({ gameCardId: 'container-write' }));

      const nested = findCardContainer(draft, 'under');
      expect(nested?.zone).toBe('under');
      nested?.container.splice(0, 1);
    });

    expect(next.playerField.energyLine.map((card) => card.gameCardId)).toEqual([
      'moved',
      'added',
      'container-write',
    ]);
    expect(next.playerField.frontLine[0].cardsUnder).toEqual([]);
  });

  it('reads frozen plain state without changing lookup behavior', () => {
    const card = createTestCard({ gameCardId: 'frozen' });
    const state = createTestGameState({
      playerField: createTestField({ hand: [card] }),
      playerTwoField: createTestField(),
    });
    Object.freeze(state.playerField.hand);
    Object.freeze(state.playerField);
    Object.freeze(state);

    const result = findCardContainer(state, 'frozen');
    expect(result?.container).toBe(state.playerField.hand);
    expect(result?.zone).toBe('hand');
  });

  it('preserves sparse array indexes while resolving an under-card container', () => {
    const under = createTestCard({ gameCardId: 'sparse-under' });
    const host = createTestCard({ gameCardId: 'sparse-host', cardsUnder: [under] });
    const frontLine = [] as ReturnType<typeof createTestCard>[];
    frontLine[1] = host;
    const state = createTestGameState({
      playerField: createTestField({ frontLine }),
      playerTwoField: createTestField(),
    });

    const result = findCardContainer(state, 'sparse-under');
    expect(result?.container).toBe(state.playerField.frontLine[1].cardsUnder);
    expect(result?.parentCardId).toBe('sparse-host');
  });

  it('uses the frozen topology index while returning the live zone container', () => {
    const card = createTestCard({ gameCardId: 'indexed' });
    Object.freeze(card.cardsUnder);
    Object.freeze(card);
    const hand = [card];
    Object.freeze(hand);
    const state = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    const result = findCardContainer(state, 'indexed');
    expect(result?.container).toBe(hand);
    expect(result?.zone).toBe('hand');
    expect(findCardContainer(state, 'missing')).toBeNull();
  });

  it('does not use under-card topology for zones that cannot contain under-cards', () => {
    const child = createTestCard({ gameCardId: 'invalid-under' });
    Object.freeze(child);
    const cardsUnder = [child];
    Object.freeze(cardsUnder);
    const parent = createTestCard({
      gameCardId: 'hand-parent',
      cardsUnder,
    });
    Object.freeze(parent);
    const hand = [parent];
    Object.freeze(hand);
    const state = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    expect(findCardContainer(state, 'invalid-under')).toBeNull();
  });

  it('falls back from frozen topology when a required card field is an accessor', () => {
    let cardId = 'accessor-one';
    const card = createTestCard({ gameCardId: cardId });
    Object.defineProperty(card, 'gameCardId', { get: () => cardId, enumerable: true });
    Object.freeze(card.cardsUnder);
    Object.freeze(card);
    const hand = [card];
    Object.freeze(hand);
    const state = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    expect(findCardContainer(state, 'accessor-one')?.zone).toBe('hand');
    cardId = 'accessor-two';
    expect(findCardContainer(state, 'accessor-two')?.zone).toBe('hand');
  });

  it('keeps a frozen zone with mutable cards on the live fallback path', () => {
    const card = createTestCard({ gameCardId: 'mutable-one' });
    const hand = [card];
    Object.freeze(hand);
    const state = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    expect(findCardContainer(state, 'mutable-one')?.zone).toBe('hand');
    card.gameCardId = 'mutable-two';
    expect(findCardContainer(state, 'mutable-two')?.zone).toBe('hand');
    expect(findCardContainer(state, 'mutable-one')).toBeNull();
  });

  it('throws instead of returning a detached container if the live under-card array disappears', () => {
    const under = createTestCard({ gameCardId: 'changing-under' });
    const host = createTestCard({ gameCardId: 'changing-host' });
    const state = createTestGameState({
      playerField: createTestField({ frontLine: [host] }),
      playerTwoField: createTestField(),
    });
    const liveHost = state.playerField.frontLine[0];
    if (!liveHost) throw new Error('Expected the host card in frontLine');

    let cardsUnderReads = 0;
    Object.defineProperty(liveHost, 'cardsUnder', {
      configurable: true,
      get: () => {
        cardsUnderReads += 1;
        return cardsUnderReads === 1 ? [under] : undefined;
      },
    });

    expect(() => findCardContainer(state, 'changing-under')).toThrow(
      'Found changing-under under frontLine[0], but its live cardsUnder container is missing',
    );
    expect(cardsUnderReads).toBe(2);
  });

  it('attributes card in resolution to pending ability owner even when activeResolution is for opponent', () => {
    const card = createTestCard({ gameCardId: 'res-card' });
    const state = createTestGameState();
    state.resolution = [card];
    state.pendingAbilities.push({
      ability: { id: 'pending-ability', timing: 'onTrigger', actions: [] },
      playerId: '1',
      sourceCardId: 'res-card',
    });
    state.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'attacker-card',
    };

    const container = findCardContainer(state, 'res-card');
    expect(container?.zone).toBe('resolution');
    expect(container?.playerId).toBe('1');
  });

  it('does not attribute card in resolution to activeResolution when sourceCardId does not match', () => {
    const card = createTestCard({ gameCardId: 'res-card-2' });
    const state = createTestGameState();
    state.resolution = [card];
    state.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'unrelated-card',
    };
    state.turnHistory.events.push({
      type: 'reveal',
      cardId: 'res-card-2',
      playerId: '1',
      reason: 'lifeDamage',
      timing: 'onTrigger',
    });

    const container = findCardContainer(state, 'res-card-2');
    expect(container?.zone).toBe('resolution');
    expect(container?.playerId).toBe('1');
  });

  it('attributes card in resolution to activeResolution when sourceCardId matches', () => {
    const card = createTestCard({ gameCardId: 'res-card-3' });
    const state = createTestGameState();
    state.resolution = [card];
    state.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '1',
      sourceCardId: 'res-card-3',
    };

    const container = findCardContainer(state, 'res-card-3');
    expect(container?.zone).toBe('resolution');
    expect(container?.playerId).toBe('1');
  });
});
