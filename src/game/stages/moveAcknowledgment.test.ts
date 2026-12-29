import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { nanoid } from 'nanoid';
import { expect, it, vi } from 'vitest';
import type { GameState } from '@core-types';
import { testGame } from '../test/testGame';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';

const decision = { decisionId: 'line-move', revision: 0 };
const outcome = { sourceId: 'source', kind: 'move' };
const lineMove: GameState['activeResolution'] = {
  playerId: '0',
  actionIndex: 0,
  targets: ['source'],
  resolutionDecision: decision,
  ability: {
    id: 'line-move',
    timing: 'onPlayed',
    actions: [{ type: 'lineMove', target: 'choice', mode: 'moveOrSwap' }],
  },
};

it.each([
  {
    move: 'setLineMoveOutcome',
    stage: 'pickAbilityTarget',
    args: [outcome, decision],
    activeResolution: lineMove,
    applied: (G: GameState) => G.activeResolution?.lineMoveOutcomes?.[0],
    expected: outcome,
  },
  {
    move: 'payApDraw',
    stage: 'main',
    args: [],
    applied: (G: GameState) => ({
      ap: G.playerField.apAvailable,
      hand: G.playerField.hand.map((card) => card.gameCardId),
    }),
    expected: { ap: 0, hand: ['draw'] },
  },
  {
    move: 'flipTable',
    stage: 'main',
    args: [],
    applied: (G: GameState) => G.tableFlipToken,
    expected: 1,
  },
] as const)('retries $move after a dropped multiplayer submission', async (testCase) => {
  const multiplayer = Local();
  const drop = vi.fn();
  const match = { game: testGame, numPlayers: 2, matchID: nanoid(), debug: false };
  const acting = Client({
    ...match,
    playerID: '0',
    multiplayer: (options) => {
      const transport = multiplayer(options);
      const send = transport.sendAction.bind(transport);
      transport.sendAction = (state, action) => {
        if (!drop(action)) send(state, action);
      };
      return transport;
    },
  });
  const observing = Client({ ...match, playerID: '1', multiplayer });
  const sync = async (send: () => void) => {
    const before = observing.getState()!._stateID;
    send();
    await vi.waitFor(() => {
      const observed = observing.getState()!._stateID;
      expect(observed).toBeGreaterThan(before);
      expect(acting.getState()?._stateID).toBe(observed);
    });
  };

  try {
    acting.start();
    observing.start();
    await vi.waitFor(() => expect(observing.getState()?.isConnected).toBe(true));
    await sync(() => acting.moves.forcePlayPhase());
    const fixture = createTestGameState({
      phase: 'play',
      setupComplete: true,
      stage: 'main',
      activeResolution: 'activeResolution' in testCase ? testCase.activeResolution : undefined,
      playerField: createTestField({
        life: [createTestCard()],
        deck: [createTestCard({ gameCardId: 'draw' })],
        apAvailable: 1,
        frontLine: [createTestCard({ gameCardId: 'source' })],
      }),
      playerTwoField: createTestField({ life: [createTestCard()] }),
    });
    fixture.turnHistory.canApDraw = true;
    await sync(() => acting.moves.setGameState(fixture));
    if (testCase.stage !== 'main') await sync(() => acting.moves.forceStage(testCase.stage));

    const before = acting.getState()!;
    const submit = () => acting.moves[testCase.move](...testCase.args);
    drop.mockReturnValueOnce(true);
    submit();
    expect(drop).toHaveBeenLastCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ type: testCase.move }) }),
    );
    expect(acting.getState()?._stateID).toBe(before._stateID);
    expect(testCase.applied(acting.getState()!.G)).toEqual(testCase.applied(before.G));

    await sync(submit);
    expect(testCase.applied(acting.getState()!.G)).toEqual(testCase.expected);
  } finally {
    acting.stop();
    observing.stop();
  }
});
