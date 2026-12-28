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
});
