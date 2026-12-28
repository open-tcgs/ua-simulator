import { INVALID_MOVE } from 'boardgame.io/core';
import { describe, expect, it, vi } from 'vitest';
import { createGame } from '../createGame';
import { moves as mainMoves } from '../moves/main';
import { drawAtTurnStart } from '../moves/start';
import { executeMovement } from './movement';
import {
  createTestAbility,
  createTestApCard,
  createTestCard,
  createTestCtx,
  createTestField,
  createTestGameState,
} from '../test/factories';
import { instantiateCardDefinition } from '../../types/card/runtime';
import type { CardAbility } from '../../types/actions/publicTypes';
import type { CardDefinition } from '../../types/card/publicTypes';
import {
  createLeanCardState,
  drawLeanCard,
  moveLeanCardBetweenLines,
  moveLeanCardToZone,
  playLeanCardToLine,
  projectLeanPlayerView,
} from './leanCardState';

function wire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

describe('lean engine card moves', () => {
  it('draws, plays and moves the same unit without storing a printed definition', () => {
    const definition = createTestCard({
      cardNumber: 'LEAN-001',
      abilities: [createTestAbility({ id: 'printed', timing: 'onAttack' })],
    });
    const unit = instantiateCardDefinition<CardAbility, CardDefinition>(definition, 'drawn-unit');
    unit.visibility = 'hidden';
    const legacy = createTestGameState();
    const defaultDefinition = legacy.playerField.deck[0];
    const untouched = createTestCard({ cardNumber: 'LEAN-UNTOUCHED', visibility: 'hidden' });
    legacy.playerTwoField.deck = [untouched];
    // The rest of the starting fixture uses a common printed definition.
    const lookup = vi.fn((number: string) =>
      number === definition.cardNumber
        ? definition
        : number === untouched.cardNumber
          ? untouched
          : defaultDefinition,
    );
    legacy.playerField.hand = [];
    legacy.playerField.deck = [unit];
    legacy.playerField.energyLine = [];
    legacy.playerField.frontLine = [];
    legacy.playerField.apLine = [createTestApCard()];
    legacy.playerField.apAvailable = 1;
    legacy.stage = 'main';
    legacy.turnPhase = 'main';
    legacy.turnHistory.canMoveCards = true;

    const game = createGame({ playerOne: () => [], playerTwo: () => [] });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const expectViews = (state: ReturnType<typeof createLeanCardState>) => {
      for (const playerID of ['0', '1', null]) {
        expect(projectLeanPlayerView(state, lookup, ctx, playerID)).toEqual(
          wire(game.playerView?.({ G: legacy, ctx, playerID })),
        );
      }
    };
    const lean = createLeanCardState(legacy, lookup);
    expect(lean.cardsById['drawn-unit'].card).not.toHaveProperty('name');
    expect(lean.cardsById['drawn-unit'].card).not.toHaveProperty('abilities');

    lookup.mockClear();
    drawAtTurnStart(legacy, '0', 3);
    const drawn = drawLeanCard(lean, lookup, '0', 3).state;
    expect(drawn.playerField.deck).toEqual([]);
    expect(drawn.playerField.hand).toEqual(['drawn-unit']);
    expect(lean.playerField.deck).toEqual(['drawn-unit']);
    expect(drawn.cardsById[untouched.gameCardId]).toBe(lean.cardsById[untouched.gameCardId]);
    expect(lookup).not.toHaveBeenCalledWith(untouched.cardNumber);
    expectViews(drawn);

    const legacyPlay = mainMoves.playToLine(legacy, '0', 'drawn-unit', 'energyLine');
    expect(legacyPlay).not.toBe(INVALID_MOVE);
    const play = playLeanCardToLine(drawn, lookup, '0', 'drawn-unit', 'energyLine');
    // On-play trigger rules can inspect definitions outside the active line.
    expect(play.state.cardsById[untouched.gameCardId]).toBe(drawn.cardsById[untouched.gameCardId]);
    expect(play.result).toEqual(legacyPlay);
    expect(play.state.playerField.energyLine).toEqual(['drawn-unit']);
    expect(play.state.cardsById['drawn-unit'].location).toEqual({
      kind: 'field',
      playerId: '0',
      zone: 'energyLine',
    });
    expectViews(play.state);

    legacy.turnPhase = 'movement';
    const legacyMove = mainMoves.moveBetweenLines(legacy, '0', 'drawn-unit', 'frontLine');
    expect(legacyMove).not.toBe(INVALID_MOVE);
    const moved = moveLeanCardBetweenLines(
      { ...play.state, turnPhase: 'movement' },
      lookup,
      '0',
      'drawn-unit',
      'frontLine',
    );
    expect(moved.result).toEqual(legacyMove);
    expect(moved.state.playerField.frontLine).toEqual(['drawn-unit']);
    expect(moved.state.playerField.energyLine).toEqual([]);
    expectViews(moved.state);
    expect(playLeanCardToLine(moved.state, lookup, '0', 'drawn-unit', 'energyLine')).toEqual({
      state: moved.state,
      result: INVALID_MOVE,
    });

    const request = {
      cardId: 'drawn-unit',
      destination: { zone: 'sidelined' },
      cause: { category: 'rule' },
    } as const;
    const legacyTransfer = executeMovement(legacy, request);
    expect(legacyTransfer.kind).toBe('moved');
    const transferred = moveLeanCardToZone(moved.state, lookup, request);
    expect(transferred.result).toEqual(legacyTransfer);
    expect(transferred.state.playerField.frontLine).toEqual([]);
    expect(transferred.state.playerField.sidelined).toEqual(['drawn-unit']);
    expectViews(transferred.state);
  });

  function reviewFixture() {
    const unit = createTestCard({ gameCardId: 'review-unit', visibility: 'public' });
    const hidden = createTestCard({
      gameCardId: 'opponent-deck',
      cardNumber: 'REVIEW-DECK',
      visibility: 'hidden',
    });
    const legacy = createTestGameState({
      playerField: createTestField({ frontLine: [unit] }),
      playerTwoField: createTestField({ deck: [hidden] }),
    });
    const lookup = (cardNumber: string) => (cardNumber === unit.cardNumber ? unit : hidden);
    return { unit, hidden, legacy, lookup };
  }

  it('projects a stored BP modifier with the existing visibility rules', () => {
    const { unit, hidden, legacy, lookup } = reviewFixture();
    legacy.fieldEffects.push({
      type: 'resolvedCardAttribute',
      attribute: 'bp',
      targetCardId: unit.gameCardId,
      sourceCardId: unit.gameCardId,
      sourceAbilityId: 'resolved-bp',
      playerId: '0',
      amount: 1000,
      duration: 'turn',
    });
    const lean = createLeanCardState(legacy, lookup);
    const ctx = createTestCtx({ currentPlayer: '0' });
    const game = createGame({ playerOne: () => [], playerTwo: () => [] });

    for (const playerID of ['0', '1', null]) {
      const projected = projectLeanPlayerView(lean, lookup, ctx, playerID);
      expect(projected).toEqual(wire(game.playerView!({ G: legacy, ctx, playerID })));
      expect(projected.playerField.frontLine[0].tempBP).toBe(1000);
      expect(projected.playerTwoField.deck[0].cardNumber).not.toBe(hidden.cardNumber);
    }
    expect(lean.cardsById[unit.gameCardId].card.tempBP).toBe(0);
  });

  it('keeps the owned card when a move explicitly changes its visibility', () => {
    const { unit, legacy, lookup } = reviewFixture();
    const lean = createLeanCardState(legacy, lookup);
    const request = {
      cardId: unit.gameCardId,
      destination: { zone: 'hand', visibility: 'private' },
      cause: { category: 'rule' },
    } as const;
    const moved = moveLeanCardToZone(lean, lookup, request);
    expect(moved.result).toEqual(executeMovement(legacy, request));
    expect(moved.state.playerField.hand).toEqual([unit.gameCardId]);
    expect(moved.state.cardsById[unit.gameCardId].card.visibility).toBe('private');
    expect(lean.cardsById[unit.gameCardId].card.visibility).toBe('public');
  });

  it('accepts a resolution without a deck window and rejects open deck windows', () => {
    const { unit, legacy, lookup } = reviewFixture();
    legacy.activeResolution = { playerId: '0', deckWindows: undefined };
    const lean = createLeanCardState(legacy, lookup);
    const moved = moveLeanCardToZone(lean, lookup, {
      cardId: unit.gameCardId,
      destination: { zone: 'none' },
      cause: { category: 'rule' },
    });
    expect(moved.result.kind).toBe('noOp');
    expect(moved.state).toBe(lean);

    legacy.activeResolution.deckWindows = {};
    expect(() => createLeanCardState(legacy, lookup)).toThrow(/outside deck windows/);
  });
});
