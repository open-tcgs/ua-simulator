import { Client } from 'boardgame.io/client';
import { describe, expect, it } from 'vitest';
import { createGame } from '../createGame';
import type { GameState } from '../../types/gameState/state';
import {
  createApLine,
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';

type Scenario = 'pay' | 'decline' | 'blocked' | 'opponent' | 'top';

function startRemovalScenario(scenario: Scenario) {
  const opponent = scenario === 'opponent';
  const response = createTestCard({
    gameCardId: 'response',
    color: 'red',
    type: 'event',
    visibility: 'hidden',
    abilities: [
      createTestAbility({
        id: 'paid-removal-response',
        timing: 'onRemoved',
        optional: true,
        cost: { ap: 1 },
        conditions: [
          { type: 'triggeringCardIsSource' },
          { type: 'triggerReason', value: 'ability' },
          { type: 'causeRestriction', causeRestriction: { targetField: 'self' } },
          ...(opponent ? [] : [{ type: 'duringYourTurn' } as const]),
          { type: 'energyCheck', operator: '>=', value: 3, color: 'red' },
        ],
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            count: 1,
            restrictions: {
              type: 'character',
              targetField: 'opponent',
              zones: ['frontLine'],
              minSelection: 1,
              maxSelection: 1,
              bpMax: 4000,
            },
          },
        ],
      }),
    ],
  });
  const parent = createTestCard({
    gameCardId: 'parent',
    color: 'green',
    apCost: 2,
    requiredEnergy: 4,
    energyGeneration: 0,
    visibility: 'private',
    abilities: [
      createTestAbility({
        id: 'remove-then-ready',
        timing: 'onPlayed',
        actions: [
          {
            type: 'lookAtTopDeck',
            lookId: 'window',
            count: 2,
            visibility: 'look',
            deckOwner: opponent ? 'opponent' : 'self',
          },
          {
            type: 'moveLookedCards',
            lookId: 'window',
            destination: 'hand',
            selectionMin: 0,
            selectionMax: 2,
          },
          {
            type: 'placeRemainingLookedCards',
            lookId: 'window',
            destination: scenario === 'top' ? 'top' : 'removal',
            ...(scenario === 'top' ? {} : { saveResultAs: 'removed' }),
          },
          {
            type: 'restandAp',
            count: 1,
            conditions: [
              { type: 'savedResultCount', resultKey: 'removed', operator: '>=', value: 1 },
            ],
          },
        ],
      }),
    ],
  });
  const deck = [
    createTestCard({ gameCardId: 'bottom', visibility: 'hidden' }),
    response,
    createTestCard({ gameCardId: 'keep', visibility: 'hidden' }),
  ];
  const mover = createTestField({
    hand: [parent],
    energyLine: [createTestCard({ color: 'green', energyGeneration: 4 })],
    life: [createTestCard()],
    deck: [createTestCard()],
    apLine: createApLine(2),
    apAvailable: 2,
    energyAvailable: 4,
  });
  const other = createTestField({
    life: [createTestCard()],
    deck: [createTestCard()],
    apLine: createApLine(1),
    apAvailable: 1,
  });
  const owner = opponent ? other : mover;
  owner.deck = deck;
  owner.energyLine.push(createTestCard({ color: 'red', energyGeneration: 3 }));
  owner.energyAvailable += 3;
  (opponent ? mover : other).frontLine.push(createTestCard({ gameCardId: 'victim', power: 4000 }));
  const state = createTestGameState({
    setupComplete: true,
    phase: 'play',
    stage: 'main',
    turnPlayerId: '0',
    playerField: mover,
    playerTwoField: other,
  });
  if (scenario === 'blocked') {
    state.fieldEffects.push({
      type: 'abilityApReadyRestriction',
      playerId: '0',
      sourceCardId: 'ap-lock',
      duration: 'untilTurnChanges',
    });
  }
  return startPublicMainGame(state);
}

function startPublicMainGame(state: GameState) {
  const game = createGame({ playerOne: () => [], playerTwo: () => [] });
  const play = game.phases!.play;
  game.phases = { play: { ...play, start: true, turn: { ...play.turn, onBegin: undefined } } };
  game.setup = () => state;
  const client = Client({ game, playerID: '0', debug: false });
  client.start();
  return client;
}

function assertPaidResponse(client: ReturnType<typeof startPublicMainGame>) {
  const current = () => client.getState()!.G;
  client.moves.resolveNextAbility(current().activeResolution!.resolutionDecision);
  expect(current().playerField.apAvailable).toBe(0);
  expect(current().activeResolution!.validTargets).toEqual(['victim']);
  client.moves.pickAbilityTarget('victim', current().activeResolution!.resolutionDecision);
  client.moves.confirmAbilityTargets(current().activeResolution!.resolutionDecision);
  expect(current().playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['victim']);
}

describe('paid removal responses from public deck-window moves', () => {
  it.each(['pay', 'decline', 'blocked', 'opponent', 'top'] as const)(
    'resolves the %s case after the parent ability',
    (scenario) => {
      const client = startRemovalScenario(scenario);
      try {
        client.moves.playToLine('0', 'parent', 'frontLine');
        const beforeRemoval = client.getState()!;
        expect(beforeRemoval.ctx.activePlayers!['0']).toBe('orderDeckCards');
        expect(beforeRemoval.G.playerField.apAvailable).toBe(0);
        client.moves.orderCards({ selectedIds: ['keep'], order: [], position: 'top' });
        const afterParent = client.getState()!;
        const owner =
          scenario === 'opponent' ? afterParent.G.playerTwoField : afterParent.G.playerField;
        const readyAp = scenario === 'blocked' || scenario === 'top' ? 0 : 1;
        expect(afterParent.G.playerField.apAvailable).toBe(readyAp);
        if (scenario === 'top') {
          const authoritative = client.store.getState().G as GameState;
          expect(authoritative.playerField.deck.at(-1)?.gameCardId).toBe('response');
          expect(owner.deck.at(-1)?.gameCardId).toMatch(/^hidden-/);
        } else {
          expect(owner.removal.map((card) => card.gameCardId)).toContain('response');
        }

        if (scenario === 'pay' || scenario === 'decline') {
          expect(afterParent.ctx.activePlayers!['0']).toBe('resolveAbilities');
          expect(afterParent.G.activeResolution!.ability!.id).toBe('paid-removal-response');
          if (scenario === 'pay') {
            assertPaidResponse(client);
          } else {
            client.moves.skipAbility(afterParent.G.activeResolution!.resolutionDecision);
            const declined = client.getState()!.G;
            expect(declined.playerField.apAvailable).toBe(1);
            expect(declined.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual([
              'victim',
            ]);
          }
        }
        const complete = client.getState()!;
        expect(complete.ctx.activePlayers!['0']).toBe('main');
        expect(complete.G.pendingAbilities).toEqual([]);
        expect(complete.G.triggerBuffer).toEqual([]);
      } finally {
        client.stop();
      }
    },
  );
});

describe('chained removal responses from a public destination choice', () => {
  it.each(['draw', 'recover'] as const)(
    'places the next card and resolves its %s response',
    (followUp) => {
      const ownRemovalConditions = [
        { type: 'triggeringCardIsSource' },
        { type: 'triggerReason', value: 'ability' },
        { type: 'causeRestriction', causeRestriction: { targetField: 'self' } },
      ] as const;
      const parent = createTestCard({
        gameCardId: 'parent',
        abilities: [
          createTestAbility({
            id: 'choose-top-or-removal',
            timing: 'onPlayed',
            actions: [
              { type: 'lookAtTopDeck', lookId: 'window', count: 1, visibility: 'look' },
              {
                type: 'chooseLookedCardsDestination',
                lookId: 'window',
                choices: ['top', 'removal'],
              },
            ],
          }),
        ],
      });
      const first = createTestCard({
        gameCardId: 'first',
        abilities: [
          createTestAbility({
            id: 'place-next',
            timing: 'onRemoved',
            optional: true,
            conditions: [...ownRemovalConditions],
            actions: [{ type: 'placeFromDeck', count: 1, destinationZone: 'removal' }],
          }),
        ],
      });
      const next = createTestCard({
        gameCardId: 'next',
        abilities: [
          createTestAbility({
            id: followUp,
            timing: 'onRemoved',
            optional: followUp === 'draw',
            conditions: [...ownRemovalConditions],
            actions:
              followUp === 'draw'
                ? [{ type: 'draw', count: 1 }]
                : [
                    {
                      type: 'moveToZone',
                      target: 'choice',
                      destinationZone: 'hand',
                      restrictions: {
                        zones: ['sidelined'],
                        targetField: 'self',
                        name: 'Mayoi Hachikuji',
                        energyMax: 2,
                        minSelection: 0,
                        maxSelection: 1,
                      },
                    },
                  ],
          }),
        ],
      });
      const life = () => [createTestCard()];
      const client = startPublicMainGame(
        createTestGameState({
          setupComplete: true,
          phase: 'play',
          stage: 'main',
          turnPlayerId: '0',
          playerField: createTestField({
            life: life(),
            hand: [parent],
            deck: [createTestCard({ gameCardId: 'drawn' }), next, first],
            sidelined: [
              createTestCard({ gameCardId: 'mayoi', name: 'Mayoi Hachikuji', requiredEnergy: 2 }),
            ],
            apAvailable: 1,
          }),
          playerTwoField: createTestField({ life: life() }),
        }),
      );
      const current = () => client.getState()!.G.activeResolution!;
      try {
        client.moves.playToLine('0', 'parent', 'frontLine');
        client.moves.orderCards({
          selectedIds: [],
          order: [],
          position: 'top',
          destinationChoice: 'removal',
        });
        expect(current().ability!.id).toBe('place-next');
        client.moves.resolveNextAbility(current().resolutionDecision);
        expect(client.getState()!.G.playerField.removal.map((card) => card.gameCardId)).toEqual([
          'first',
          'next',
        ]);
        expect(current().ability!.id).toBe(followUp);
        if (followUp === 'draw') {
          client.moves.resolveNextAbility(current().resolutionDecision);
          expect(client.getState()!.G.playerField.hand.map((card) => card.gameCardId)).toEqual([
            'drawn',
          ]);
        } else {
          expect(current().validTargets).toEqual(['mayoi']);
          client.moves.pickAbilityTarget('mayoi', current().resolutionDecision);
          client.moves.confirmAbilityTargets(current().resolutionDecision);
          expect(client.getState()!.G.playerField.hand.map((card) => card.gameCardId)).toEqual([
            'mayoi',
          ]);
        }
        expect(client.getState()!.G.pendingAbilities).toEqual([]);
      } finally {
        client.stop();
      }
    },
  );
});
