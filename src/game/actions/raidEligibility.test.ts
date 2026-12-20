import { describe, expect, it } from 'vitest';
import { ActiveResolution, PlayLookedCardsAction } from '@core-types';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { raidHandler } from './raid';
import { playCardHandler } from './playCard';
import { playLookedCardsHandler } from './playLookedCards';
import { orchestrateRaidTarget } from '../effectResolver/logic/abilityMoves/raid/orchestrateRaidTarget';

function setup(hasFixtureDC: boolean) {
  const G = createTestGameState();
  const card = createTestCard({
    gameCardId: 'raid-card',
    raidTargets: ['SampleEK'],
    keywords: {
      raid: {
        name: 'raid',
        value: 1,
        raidPrerequisites: [{ type: 'cardExists', targetCardName: 'SampleDO' }],
      },
    },
  });
  G.playerField.frontLine = [createTestCard({ gameCardId: 'base', name: 'SampleEK' })];
  if (hasFixtureDC) G.playerField.frontLine.push(createTestCard({ name: 'SampleDO' }));
  G.playerField.sidelined = [card];
  return { G, card };
}

describe('effect Raid prerequisites before target prompts', () => {
  for (const hasFixtureDC of [false, true]) {
    it(`queues direct Raid only when its prerequisite is met (${hasFixtureDC})`, () => {
      const { G, card } = setup(hasFixtureDC);
      const result = raidHandler(G, { type: 'raid' }, card.gameCardId, '0');
      if (hasFixtureDC) {
        expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickRaidTarget' });
        expect(G.pendingPlayCard?.isRaid).toBe(true);
        expect(G.pendingPlayCard?.zoneChangeCause).toEqual({
          category: 'ability',
          sourceCardId: card.gameCardId,
          sourcePlayerId: '0',
        });
      } else {
        expect(result).toBe(0);
        expect(G.pendingPlayCard).toBeUndefined();
      }
      expect(G.playerField.sidelined).toContain(card);
    });

    it(`preserves ordinary effect play when Raid is unavailable (${hasFixtureDC})`, () => {
      const { G, card } = setup(hasFixtureDC);
      playCardHandler(
        G,
        {
          type: 'playCard',
          target: 'choice',
          chosenTargets: [card.gameCardId],
          zones: ['sidelined'],
          raid: true,
        },
        'effect-source',
        '0',
        0,
      );
      expect(G.pendingPlayCard?.cardId).toBe(card.gameCardId);
      expect(!!G.pendingPlayCard?.isRaid).toBe(hasFixtureDC);
    });

    it(`preserves ordinary deck-window play when Raid is unavailable (${hasFixtureDC})`, () => {
      const { G, card } = setup(hasFixtureDC);
      G.playerField.sidelined = [];
      const action: PlayLookedCardsAction = {
        type: 'playLookedCards',
        lookId: 'window',
        selectionMin: 0,
        selectionMax: 1,
        raid: true,
      };
      const active: ActiveResolution = {
        playerId: '0',
        sourceCardId: 'effect-source',
        ability: createTestAbility({ actions: [action] }),
        validTargets: [card.gameCardId],
        deckWindows: {
          window: {
            lookId: 'window',
            deckOwnerId: '0',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [card],
            exposedCardIds: [card.gameCardId],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [card.gameCardId],
            orderedBucketResults: [],
          },
        },
      };
      G.activeResolution = active;
      expect(playLookedCardsHandler(G, '0', active, action, [card.gameCardId])).toEqual({
        selectionCount: 1,
      });
      expect(!!G.pendingPlayCard?.isRaid).toBe(hasFixtureDC);
    });
  }

  it('rechecks prerequisites before executing an already queued Raid', () => {
    const { G, card } = setup(false);
    G.activeResolution = {
      sourceCardId: card.gameCardId,
      playerId: '0',
      ability: createTestAbility({ timing: 'onTrigger' }),
    };
    expect(orchestrateRaidTarget(G, '0', 'base', '1')).toBe('INVALID_MOVE');
    expect(G.playerField.sidelined).toContain(card);
    expect(G.playerField.frontLine.map((c) => c.gameCardId)).toEqual(['base']);
  });
});
