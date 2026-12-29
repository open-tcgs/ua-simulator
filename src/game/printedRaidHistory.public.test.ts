import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import type { CardInstance } from '../types/card/publicTypes';

function createRevealDriver(revealed: CardInstance, isPublic = true): GameTestDriver {
  const driver = new GameTestDriver(undefined, {
    stage: 'main',
    turn: 3,
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);

  const revealer = createTestCard({
    gameCardId: 'public-reveal-source',
    name: 'Public Reveal Source',
    apCost: 1,
    requiredEnergy: 0,
    restForDuration: 0,
    abilities: [
      {
        id: 'public-reveal-source-on-play',
        timing: 'onPlayed',
        actions: [
          {
            type: 'reveal',
            count: 1,
            sourceZone: 'deck',
            destinationZone: 'hand',
            isPublic,
          },
        ],
      },
    ],
  });
  driver.addCard(revealer, { id: revealer.gameCardId, zone: 'hand' });
  driver.addCard(createTestCard({ gameCardId: 'draw-filler' }), {
    id: 'draw-filler',
    zone: 'deck',
  });
  // Deck draws pop from the end, so the revealed card is added last.
  driver.addCard(revealed, { id: revealed.gameCardId, zone: 'deck' });
  driver.updateAvailableAp('0', 3);
  return driver;
}

function historyGatedRaid(overrides: Partial<CardInstance> = {}): CardInstance {
  return createTestCard({
    gameCardId: 'revealed-raid',
    name: 'Revealed Raider',
    raidTargets: ['Printed Base'],
    abilities: [
      {
        id: 'revealed-raid-history-gate',
        timing: 'onRevealed',
        conditions: [
          {
            type: 'historyCheck',
            value: 'revealedThisTurn',
            from: 'deck',
            to: 'hand',
            restrictions: { hasRaid: true },
          },
        ],
        actions: [{ type: 'draw', count: 1 }],
      },
    ],
    ...overrides,
  });
}

describe('printed Raid reveal history through GameTestDriver', () => {
  it('preserves exact printed Raid identity after public deck-to-hand reveal', async () => {
    const driver = createRevealDriver(historyGatedRaid());

    await driver.playCard('public-reveal-source', 'frontLine');

    expect(driver.G.playerField.hand.map((card) => card.gameCardId)).toContain('revealed-raid');
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'reveal',
        cardId: 'revealed-raid',
        cardSnapshot: expect.objectContaining({ raidTargets: ['Printed Base'] }),
      }),
    );
    expect(driver.G.playerField.deck).toHaveLength(0);
    expect(driver.G.playerField.hand.map((card) => card.gameCardId)).toContain('draw-filler');
  });

  it('matches structured printed Raid restrictions and rejects a non-Raid snapshot', async () => {
    const structured = historyGatedRaid({
      raidTargets: [],
      raidTargetRestrictions: [{ anyOf: [{ name: 'Printed Base' }] }],
    });
    const driver = createRevealDriver(structured);

    await driver.playCard('public-reveal-source', 'frontLine');

    expect(driver.G.playerField.hand.map((card) => card.gameCardId)).toContain('draw-filler');

    const nonRaid = historyGatedRaid({
      raidTargets: [],
      raidTargetRestrictions: [],
      keywords: {},
      abilities: [
        {
          id: 'non-raid-history-gate',
          timing: 'onRevealed',
          conditions: [
            {
              type: 'historyCheck',
              value: 'revealedThisTurn',
              from: 'deck',
              to: 'hand',
              restrictions: { hasRaid: true },
            },
          ],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const negative = createRevealDriver(nonRaid);
    await negative.playCard('public-reveal-source', 'frontLine');
    expect(negative.isInZone('revealed-raid', 'hand', '0')).toBe(true);
    expect(negative.G.playerField.hand.map((card) => card.gameCardId)).not.toContain('draw-filler');
  });

  it('does not create a historical Raid gate from a private deck look', async () => {
    const driver = createRevealDriver(historyGatedRaid(), false);

    await driver.playCard('public-reveal-source', 'frontLine');

    expect(driver.G.playerField.hand.map((card) => card.gameCardId)).toContain('revealed-raid');
    expect(driver.G.playerField.hand.map((card) => card.gameCardId)).not.toContain('draw-filler');
  });
});
