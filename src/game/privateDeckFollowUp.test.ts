import { describe, expect, it } from 'vitest';
import type { EffectAction } from '@core-types';
import { createGame } from './createGame';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { placeRemainingLookedCardsHandler } from './actions/placeRemainingLookedCards';
import { handleMoveLookedCardsStep } from './moves/deckOrdering/selection';
import { selectAbilityTarget } from './effectResolver/logic/abilityMoves/abilityInputHandlers';
import { getValidTargetsForAction } from './effectResolver/queries/getValidTargetsForAction';
import {
  createTestAbility,
  createTestCard,
  createTestCtx,
  createTestGameState,
} from './test/factories';

describe('private deck look follow-up player views', () => {
  it.each(['0', '1'])(
    'keeps the public sideline target legal for resolver %s while hiding the remainder',
    (resolver) => {
      const opponent = resolver === '0' ? '1' : '0';
      const key = resolver === '0' ? 'playerTwoField' : 'playerField';
      const selected = createTestCard({ gameCardId: 'public-selected', visibility: 'private' });
      const remainder = createTestCard({ gameCardId: 'private-remainder', visibility: 'private' });
      const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
      G[key].deck = [remainder, selected];

      const look: EffectAction = {
        type: 'lookAtTopDeck',
        lookId: 'opponent-look',
        count: 2,
        visibility: 'look',
        deckOwner: 'opponent',
        viewer: 'opponent',
      };
      const move: EffectAction = {
        type: 'moveLookedCards',
        lookId: 'opponent-look',
        destination: 'sidelined',
        decisionOwner: 'deckOwner',
        selectionMin: 1,
        selectionMax: 1,
      };
      const place: EffectAction = {
        type: 'placeRemainingLookedCards',
        lookId: 'opponent-look',
        destination: 'bottom',
      };
      const followUp: EffectAction = {
        type: 'moveToZone',
        destinationZone: 'removal',
        target: 'opponentChoice',
        restrictions: { zones: ['sidelined'] },
      };
      G.activeResolution = {
        playerId: resolver,
        sourceCardId: 'source',
        ability: createTestAbility({ actions: [look, move, place, followUp] }),
        actionIndex: 0,
      };

      lookAtTopDeckHandler(G, look, 'source', resolver);
      G.activeResolution.actionIndex = 1;
      expect(
        handleMoveLookedCardsStep(G, resolver, G.activeResolution, move, ['public-selected'], []),
      ).toEqual({ selectionCount: 1 });
      expect(G[key].sidelined).toContainEqual(
        expect.objectContaining({ gameCardId: 'public-selected', visibility: 'public' }),
      );

      G.activeResolution.actionIndex = 2;
      expect(placeRemainingLookedCardsHandler(G, place, 'source', resolver)).toBe(1);
      expect(G[key].deck.map((card) => card.gameCardId)).toEqual(['private-remainder']);
      expect(G.activeResolution?.deckWindows?.['opponent-look']?.isComplete).toBe(true);

      G.activeResolution!.actionIndex = 3;
      G.activeResolution!.validTargets = getValidTargetsForAction(G, followUp, resolver, 'source');

      const game = createGame({ playerOne: () => [], playerTwo: () => [] }, { localMoves: true });
      const view = (playerID: string | null) =>
        game.playerView!({ G, ctx: createTestCtx({ currentPlayer: resolver }), playerID });
      const resolverView = view(resolver);
      const opponentView = view(opponent);
      const spectatorView = view(null);

      expect(resolverView.activeResolution?.validTargets).toEqual(['public-selected']);
      expect(opponentView.activeResolution?.validTargets).toBeUndefined();
      expect(spectatorView.activeResolution?.validTargets).toBeUndefined();
      expect(resolverView[key].deck[0].gameCardId).not.toBe('private-remainder');
      expect(opponentView[key].deck[0].gameCardId).not.toBe('private-remainder');
      expect(spectatorView[key].deck[0].gameCardId).not.toBe('private-remainder');

      expect(selectAbilityTarget(G, 'public-selected')).toBeUndefined();
      expect(G.activeResolution?.targets).toEqual(['public-selected']);
    },
  );
});
