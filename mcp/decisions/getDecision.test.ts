import { redactHandReservation } from '../../src/game/privateHandView';
import { expect, it } from 'vitest';
import { redactPrivateDeckWindowState } from '../../src/game/createGame';
import { createTestAbility, createTestCtx } from '../../src/game/test/factories';
import { createTestCard, createTestGameState } from '../scenario/factories';
import { getDecisionSnapshot } from './getDecision';

it('keeps a private look hidden even when the deck owner chooses its destination', () => {
  const card = createTestCard({ name: 'Secret card', gameCardId: 'private-id' });
  const G = createTestGameState({
    stage: 'orderDeckCards',
    activeResolution: {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'chooseLookedCardsDestination',
            lookId: 'window',
            choices: ['top', 'sidelined'],
            decisionOwner: 'deckOwner',
          },
        ],
      }),
      deckWindows: {
        window: {
          lookId: 'window',
          deckOwnerId: '1',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [card],
          exposedCardIds: [],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [card.gameCardId],
          orderedBucketResults: [],
        },
      },
    },
  });
  const input = {
    scenarioId: 'private',
    authoritativeState: G,
    ctx: createTestCtx(),
    stateId: 0,
    viewerState: redactPrivateDeckWindowState(G, '1'),
  };
  const seat = getDecisionSnapshot({ ...input, viewer: '1' });
  expect(seat.decisionOwnerId).toBe('1');
  expect(seat.prompt.legalMoves).toContain('orderCards');
  expect(JSON.stringify(seat)).not.toContain(card.gameCardId);
  expect(JSON.stringify(seat)).not.toContain(card.name);
  expect(JSON.stringify(getDecisionSnapshot({ ...input, viewer: 'developer' }))).toContain(
    card.gameCardId,
  );
});

it('keeps blind hand reservations out of the resolving seat prompt', () => {
  const card = createTestCard({ gameCardId: 'private-hand-id' });
  const G = createTestGameState({
    playerId: '0',
    playerTwoId: '1',
    stage: 'pickAbilityTarget',
    activeResolution: {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      validTargets: [card.gameCardId],
      ability: createTestAbility({
        actions: [
          {
            type: 'reveal',
            keepHidden: 1,
            sourceZone: 'hand',
            target: 'opponentDecision',
            saveResultAs: 'visible',
            restrictions: {
              targetField: 'opponent',
              zones: ['hand'],
              minSelection: 1,
              maxSelection: 1,
            },
          },
        ],
      }),
    },
  });
  G.playerTwoField.hand = [card];
  const input = {
    scenarioId: 'private',
    authoritativeState: G,
    viewerState: redactHandReservation(G, '0'),
    ctx: createTestCtx(),
    stateId: 0,
  };
  const seat = getDecisionSnapshot({ ...input, viewer: '0' });
  expect(seat.prompt).toMatchObject({ details: { validTargets: [] } });
  expect(JSON.stringify(seat)).not.toContain(card.gameCardId);
  expect(getDecisionSnapshot({ ...input, viewer: 'developer' }).prompt).toMatchObject({
    details: { validTargets: [card.gameCardId] },
  });
});
