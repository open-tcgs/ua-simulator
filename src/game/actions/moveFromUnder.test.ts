import { CardsUnder } from '@core-types';
import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { moveToZoneHandler } from './moveToZone';
import { deRaidHandler } from './deraid';

describe('moveToZone from under a card', () => {
  it('does not automatically detach a card when an optional choice is explicitly empty', () => {
    const G = createTestGameState();
    const tucked = createTestCard({ gameCardId: 'declined', visibility: 'private' });
    const parent = createTestCard({ gameCardId: 'parent', cardsUnder: [tucked] });
    G.playerField.sidelined = [parent];
    G.playerField.hand = [];
    expect(
      moveToZoneHandler(
        G,
        {
          type: 'moveToZone',
          sourceZone: 'under',
          target: 'choice',
          chosenTargets: [],
          count: 1,
          destinationZone: 'hand',
          restrictions: { minSelection: 0, maxSelection: 1 },
        },
        'parent',
        '0',
        0,
      ),
    ).toBe(0);
    expect(parent.cardsUnder).toEqual([tucked]);
    expect(G.playerField.hand).toEqual([]);
  });

  it('should move a card from under to hand and reset isRaided', () => {
    const G = createTestGameState();
    const cardUnder: CardsUnder = {
      ...createTestCard({ gameCardId: 'under' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent', isRaided: true, raidedCard: 'under' }),
      cardsUnder: [cardUnder],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'hand' as const,
      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    expect(parent.cardsUnder.length).toBe(0);
    expect(parent.isRaided).toBe(false);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'under')).toBe(true);
  });

  it('should detach multiple cards when count is greater than one', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'under1' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'under2' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent' }),
      cardsUnder: [cardUnder1, cardUnder2],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'hand' as const,
      count: 2,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(2);
    expect(parent.cardsUnder.length).toBe(0);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'under1')).toBe(true);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'under2')).toBe(true);
  });

  it('should detach chosen cards when target is choice', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'under1' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'under2' }),
      visibility: 'public',
    };
    const cardUnder3: CardsUnder = {
      ...createTestCard({ gameCardId: 'under3' }),
      visibility: 'public',
    };
    const cardUnder4: CardsUnder = {
      ...createTestCard({ gameCardId: 'under4' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent' }),
      cardsUnder: [cardUnder1, cardUnder2, cardUnder3, cardUnder4],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      destinationZone: 'hand' as const,
      count: 2,
      target: 'choice' as const,
      chosenTargets: ['under1', 'under2'],
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(2);
    expect(parent.cardsUnder.map((card) => card.gameCardId)).toEqual(['under3', 'under4']);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining(['under1', 'under2']),
    );
  });

  it('should detach chosen under-cards from their actual parents even when the source has no cards under it', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const parentOne = {
      ...createTestCard({ gameCardId: 'parent-one' }),
      cardsUnder: [
        { ...createTestCard({ gameCardId: 'under1' }), visibility: 'private' } as CardsUnder,
      ],
    };
    const parentTwo = {
      ...createTestCard({ gameCardId: 'parent-two' }),
      cardsUnder: [
        { ...createTestCard({ gameCardId: 'under2' }), visibility: 'private' } as CardsUnder,
      ],
    };
    G.playerField.frontLine = [source, parentOne];
    G.playerField.energyLine = [parentTwo];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      destinationZone: 'sidelined' as const,
      count: 2,
      target: 'choice' as const,
      chosenTargets: ['under1', 'under2'],
      parentRestrictions: {
        zones: ['frontLine' as const, 'energyLine' as const],
        targetField: 'self' as const,
      },
      restrictions: {
        visibility: 'hidden' as const,
      },
    };
    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(parentOne.cardsUnder).toHaveLength(0);
    expect(parentTwo.cardsUnder).toHaveLength(0);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining(['under1', 'under2']),
    );
  });

  it.each(['hand', 'sidelined'] as const)(
    'moves only the eligible selected cards to %s without revealing in place',
    (destinationZone) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source' });
      const first = createTestCard({ gameCardId: 'first-under', visibility: 'private' });
      const second = createTestCard({ gameCardId: 'second-under', visibility: 'private' });
      const unrelated = createTestCard({ gameCardId: 'unrelated-under', visibility: 'private' });
      G.playerField.frontLine = [
        source,
        createTestCard({ gameCardId: 'first-host', name: 'Host', cardsUnder: [first] }),
        createTestCard({ gameCardId: 'decoy-host', name: 'Decoy', cardsUnder: [unrelated] }),
      ];
      G.playerField.energyLine = [
        createTestCard({ gameCardId: 'second-host', name: 'Host', cardsUnder: [second] }),
      ];
      const action = {
        type: 'moveToZone',
        sourceZone: 'under',
        target: 'choice',
        count: 'all',
        destinationZone,
        parentRestrictions: { name: 'Host' },
        restrictions: { visibility: 'private' },
      } as const;

      expect(
        moveToZoneHandler(
          G,
          { ...action, chosenTargets: [unrelated.gameCardId] },
          'source',
          '0',
          0,
        ),
      ).toBe(0);
      expect(G.publicReveals ?? []).toHaveLength(0);
      expect(
        moveToZoneHandler(
          G,
          {
            ...action,
            chosenTargets: [first.gameCardId, second.gameCardId],
          },
          'source',
          '0',
          0,
        ),
      ).toBe(2);
      expect(G.publicReveals).toHaveLength(0);
      expect(G.playerField[destinationZone].map((card) => card.gameCardId)).toEqual(
        expect.arrayContaining([first.gameCardId, second.gameCardId]),
      );
      if (destinationZone === 'sidelined') {
        for (const id of [first.gameCardId, second.gameCardId]) {
          expect(
            G.playerField.sidelined.find(({ gameCardId }) => gameCardId === id)?.visibility,
          ).toBe('public');
        }
      }
    },
  );

  it('should detach all cards under the last chosen parent to their controller sideline', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const parent = {
      ...createTestCard({ gameCardId: 'chosen-parent' }),
      cardsUnder: [
        { ...createTestCard({ gameCardId: 'under1' }), visibility: 'private' },
        { ...createTestCard({ gameCardId: 'under2' }), visibility: 'private' },
      ] as CardsUnder[],
    };
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [parent];
    G.activeResolution = { targets: ['chosen-parent'] };

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      destinationZone: 'sidelined' as const,
      count: 'all' as const,
      target: 'lastChosen' as const,
    };
    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(parent.cardsUnder).toHaveLength(0);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining(['under1', 'under2']),
    );
  });

  it('should not fall back to the source when lastChosen has no selected target', () => {
    const G = createTestGameState();
    const source = {
      ...createTestCard({ gameCardId: 'source' }),
      cardsUnder: [
        { ...createTestCard({ gameCardId: 'under1' }), visibility: 'private' },
      ] as CardsUnder[],
    };
    G.playerField.frontLine = [source];
    G.activeResolution = { targets: [] };

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      destinationZone: 'sidelined' as const,
      count: 'all' as const,
      target: 'lastChosen' as const,
    };
    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(0);
    expect(source.cardsUnder).toHaveLength(1);
    expect(G.playerField.sidelined).toHaveLength(0);
  });

  it('should move a card from under to sidelined and keep isRaided true if more cards remain', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'under1' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'under2' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent', isRaided: true, raidedCard: 'under1' }),
      cardsUnder: [cardUnder1, cardUnder2],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'sidelined' as const,
      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    expect(parent.cardsUnder.length).toBe(1);
    expect(parent.isRaided).toBe(true);
    expect(parent.raidedCard).toBe('under1');
    expect(G.playerField.sidelined.some((c) => c.gameCardId === 'under2')).toBe(true);
  });

  it('should keep isRaided true if we detach a card that is NOT the raidedCard', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'under1' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'under2' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent', isRaided: true, raidedCard: 'under1' }),
      cardsUnder: [cardUnder1, cardUnder2],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'hand' as const,
      count: 1,
    };
    moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(parent.cardsUnder.length).toBe(1);
    expect(parent.isRaided).toBe(true);
    expect(parent.raidedCard).toBe('under1');
  });

  it('moves an active card from under without playing it', () => {
    const G = createTestGameState();
    G.activeResolution = { targets: [] }; // Initialize resolution state
    const cardUnder: CardsUnder = {
      ...createTestCard({ gameCardId: 'under', restForDuration: 0 }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent' }),
      cardsUnder: [cardUnder],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'frontLine' as const,

      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.frontLine.some((c) => c?.gameCardId === 'under')).toBe(true);
    const detachedCard = G.playerField.frontLine.find((c) => c?.gameCardId === 'under');
    expect(detachedCard?.restForDuration).toBe(0);
    expect(G.turnHistory.events.some((event) => event.type === 'playedCard')).toBe(false);
  });

  it('preserves the rest state of a card moved from under', () => {
    const G = createTestGameState();
    const cardUnder: CardsUnder = {
      ...createTestCard({ gameCardId: 'under', restForDuration: 1 }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent' }),
      cardsUnder: [cardUnder],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'frontLine' as const,

      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    const detachedCard = G.playerField.frontLine.find((c) => c?.gameCardId === 'under');
    expect(detachedCard?.restForDuration).toBe(1);
  });

  it('should handle field overflow and return ResolutionResult', () => {
    const G = createTestGameState();
    const cardUnder: CardsUnder = {
      ...createTestCard({ gameCardId: 'under' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent' }),
      cardsUnder: [cardUnder],
    };
    // Fill frontLine
    G.playerField.frontLine = [
      parent,
      createTestCard({ gameCardId: 'c1' }),
      createTestCard({ gameCardId: 'c2' }),
      createTestCard({ gameCardId: 'c3' }),
    ];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'frontLine' as const,
      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(typeof result).toBe('object');
    if (typeof result === 'object' && result !== null) {
      expect(result.status).toBe('WAITING_FOR_INPUT');
      expect(result.stage).toBe('pickFieldReplacement');
    }
  });

  it('rejects a sibling attachment and saves only the selected direct Raid base', () => {
    const G = createTestGameState();
    const base = createTestCard({ gameCardId: 'base', visibility: 'public' });
    const other = createTestCard({ gameCardId: 'other', visibility: 'public' });
    const host = createTestCard({
      gameCardId: 'host',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base, other],
    });
    G.playerField.frontLine = [host, createTestCard({ gameCardId: 'source' })];
    G.activeResolution = { savedActionResults: { detached: ['stale'] } };
    const action = {
      type: 'moveToZone',
      sourceZone: 'under',
      target: 'choice',
      destinationZone: 'removal',
      detachBase: true,
      saveResultAs: 'detached',
      parentRestrictions: { isRaided: true, targetField: 'self' },
    } as const;
    expect(moveToZoneHandler(G, { ...action, chosenTargets: ['other'] }, 'source', '0', 0)).toBe(0);
    expect(G.activeResolution.savedActionResults?.detached).toEqual([]);
    expect(moveToZoneHandler(G, { ...action, chosenTargets: ['base'] }, 'source', '0', 0)).toBe(1);
    expect(G.activeResolution.savedActionResults?.detached).toEqual(['base']);
    expect(host.cardsUnder).toEqual([other]);
    expect(host.isRaided).toBe(false);
  });

  it('should detach specific base card and sync raidedCard when detachBase is true', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'base' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'extra' }),
      visibility: 'public',
    };
    // cardUnder2 is at the top of the stack
    const parent = {
      ...createTestCard({ gameCardId: 'parent', isRaided: true, raidedCard: 'base' }),
      cardsUnder: [cardUnder1, cardUnder2],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'hand' as const,
      count: 1,
      detachBase: true,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    expect(parent.cardsUnder.length).toBe(1);
    expect(parent.cardsUnder[0].gameCardId).toBe('extra');
    expect(parent.isRaided).toBe(false);
    expect(parent.raidedCard).toBeUndefined();
    expect(G.playerField.hand.some((c) => c.gameCardId === 'base')).toBe(true);
  });

  it('should detach base card using returnBaseToHand restriction', () => {
    const G = createTestGameState();
    const cardUnder1: CardsUnder = {
      ...createTestCard({ gameCardId: 'base' }),
      visibility: 'public',
    };
    const cardUnder2: CardsUnder = {
      ...createTestCard({ gameCardId: 'extra' }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({ gameCardId: 'parent', isRaided: true, raidedCard: 'base' }),
      cardsUnder: [cardUnder1, cardUnder2],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'hand' as const,
      count: 1,
      restrictions: { returnBaseToHand: true },
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(1);
    expect(parent.cardsUnder.length).toBe(1);
    expect(parent.cardsUnder[0].gameCardId).toBe('extra');
    expect(G.playerField.hand.some((c) => c.gameCardId === 'base')).toBe(true);
    expect(parent.isRaided).toBe(false);
  });

  it('does not mutate a raid stack or detached card state when Energy Line entry is prohibited', () => {
    const G = createTestGameState();
    const cardUnder: CardsUnder = {
      ...createTestCard({
        gameCardId: 'energy-prohibited-under',
        prohibitedFieldEntryZones: ['energyLine'],
        restForDuration: 0,
      }),
      visibility: 'public',
    };
    const parent = {
      ...createTestCard({
        gameCardId: 'parent',
        isRaided: true,
        raidedCard: 'energy-prohibited-under',
      }),
      cardsUnder: [cardUnder],
    };
    G.playerField.frontLine = [parent];

    const action = {
      type: 'moveToZone' as const,
      sourceZone: 'under' as const,
      target: 'self' as const,
      destinationZone: 'energyLine' as const,

      count: 1,
    };
    const result = moveToZoneHandler(G, action, 'parent', '0', 0);

    expect(result).toBe(0);
    expect(parent.cardsUnder).toEqual([cardUnder]);
    expect(parent.isRaided).toBe(true);
    expect(parent.raidedCard).toBe('energy-prohibited-under');
    expect(cardUnder.restForDuration).toBe(0);
    expect(G.playerField.energyLine).toEqual([]);
  });

  describe('deRaid action', () => {
    it('keeps extra attachments with the promoted base, preserving nested stacks and rest', () => {
      const G = createTestGameState();
      const nested = createTestCard({ gameCardId: 'nested', visibility: 'private' });
      const base = createTestCard({
        gameCardId: 'base',
        cardsUnder: [nested],
        isRaided: true,
        raidedCard: 'nested',
        abilities: [{ id: 'base-play', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
      });
      const extra = createTestCard({ gameCardId: 'extra', visibility: 'private' });
      const top = createTestCard({
        gameCardId: 'top',
        isRaided: true,
        raidedCard: 'base',
        restForDuration: 2,
        cardsUnder: [extra, base],
        abilities: [
          { id: 'top-sidelined', timing: 'onSidelined', actions: [{ type: 'draw', count: 1 }] },
        ],
      });
      G.playerTwoField.frontLine = [top];

      expect(
        deRaidHandler(
          G,
          {
            type: 'deRaid',
            target: 'choice',
            chosenTargets: ['top'],
            destinationZone: 'sidelined',
          },
          'necklace',
          '0',
          0,
        ),
      ).toBe(1);

      expect(G.playerTwoField.frontLine[0]).toMatchObject({
        gameCardId: 'base',
        restForDuration: 2,
        isRaided: true,
        raidedCard: 'nested',
        cardsUnder: [
          { gameCardId: 'nested', visibility: 'private' },
          { gameCardId: 'extra', visibility: 'private' },
        ],
      });
      expect(G.playerTwoField.sidelined).toEqual([
        expect.objectContaining({ gameCardId: 'top', isRaided: false, cardsUnder: [] }),
      ]);
      expect(G.pendingAbilities).toEqual([]);
      expect(G.triggerBuffer).toEqual([]);
    });

    it('preserves the promoted base stack and clears modifiers stored on a legacy base', () => {
      const olderBase = createTestCard({ gameCardId: 'older-base', visibility: 'public' });
      const base = createTestCard({
        gameCardId: 'base',
        isRaided: true,
        raidedCard: 'older-base',
        tempBP: 2000,
        tempKeywords: { impact: { name: 'impact', value: 1 } },
      });
      const attachment = createTestCard({ gameCardId: 'private', visibility: 'private' });
      const top = createTestCard({
        gameCardId: 'top',
        isRaided: true,
        raidedCard: 'base',
        cardsUnder: [base, olderBase, attachment],
      });
      const G = createTestGameState();
      G.playerField.frontLine = [top];

      expect(deRaidHandler(G, { type: 'deRaid', target: 'self' }, 'top', '0', 0)).toBe(1);
      expect(G.playerField.frontLine[0]).toMatchObject({
        gameCardId: 'base',
        raidedCard: 'older-base',
        isRaided: true,
        tempBP: 0,
        tempKeywords: {},
        cardsUnder: [olderBase, attachment],
      });
      expect(G.playerField.sidelined[0]).toMatchObject({
        gameCardId: 'top',
        isRaided: false,
        cardsUnder: [],
      });
    });

    it('should detach base cards from all raided units on the field', () => {
      const G = createTestGameState();
      const playerId = '0';

      const base1 = createTestCard({ gameCardId: 'base1' });
      const p1 = {
        ...createTestCard({ gameCardId: 'p1', isRaided: true, raidedCard: 'base1' }),
        cardsUnder: [base1 as CardsUnder],
      };

      const base2 = createTestCard({ gameCardId: 'base2' });
      const p2 = {
        ...createTestCard({ gameCardId: 'p2', isRaided: true, raidedCard: 'base2' }),
        cardsUnder: [base2 as CardsUnder],
      };

      const p3 = createTestCard({ gameCardId: 'p3', isRaided: false });

      G.playerField.frontLine = [p1, p2];
      G.playerField.energyLine = [p3];

      const action = {
        type: 'deRaid' as const,
        target: 'all' as const,
        destinationZone: 'hand' as const,
        restrictions: { zones: ['frontLine'] as ('frontLine' | 'energyLine')[] },
      };
      const count = deRaidHandler(G, action, 'source', playerId, 0);

      expect(count).toBe(2);

      // Final states: top cards should be in hand (destination), base cards promoted to frontLine
      expect(G.playerField.frontLine[0].gameCardId).toBe('base1');
      expect(G.playerField.frontLine[1].gameCardId).toBe('base2');

      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'p1' }));
      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'p2' }));

      // p1 and p2 should no longer be raided
      const movedP1 = G.playerField.hand.find((c) => c.gameCardId === 'p1');
      expect(movedP1?.isRaided).toBe(false);

      // Boundary assertion: Verify p3 (unaffected card) is not modified
      expect(p3.isRaided).toBe(false);
      expect(G.playerField.energyLine[0].gameCardId).toBe('p3');
    });

    it.each([false, true])('clears a reused deRaid saved-result key (detach %s)', (detachBase) => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'saved-base' });
      const top = {
        ...createTestCard({ gameCardId: 'saved-top', isRaided: true, raidedCard: 'saved-base' }),
        cardsUnder: [base as CardsUnder],
      };
      G.playerField.frontLine = [top];
      const action = {
        type: 'deRaid' as const,
        target: 'self' as const,
        destinationZone: 'hand' as const,
        detachBase,
        saveResultAs: 'restored-base',
      };
      G.activeResolution = { savedActionResults: { 'restored-base': ['stale-base'] } };
      expect(deRaidHandler(G, action, 'saved-top', '0', 0)).toBe(1);
      expect(G.activeResolution.savedActionResults?.['restored-base']).toEqual(['saved-base']);

      G.playerField.frontLine = [];
      expect(deRaidHandler(G, action, 'saved-top', '0', 0)).toBe(0);
      expect(G.activeResolution.savedActionResults?.['restored-base']).toEqual([]);
    });

    it('should detach a raided base to life with public visibility without moving the raid top card', () => {
      const G = createTestGameState();
      const base = {
        ...createTestCard({ gameCardId: 'base-card' }),
        visibility: 'private' as const,
      };
      const raidTop = {
        ...createTestCard({ gameCardId: 'raid-top', isRaided: true, raidedCard: 'base-card' }),
        cardsUnder: [base as CardsUnder],
      };
      G.playerField.frontLine = [raidTop];

      const action = {
        type: 'deRaid' as const,
        target: 'self' as const,
        destinationZone: 'life' as const,
        detachBase: true,
        visibility: 'public' as const,
      };
      const count = deRaidHandler(G, action, 'raid-top', '0', 0);

      expect(count).toBe(1);
      expect(G.playerField.frontLine[0].gameCardId).toBe('raid-top');
      expect(G.playerField.frontLine[0].isRaided).toBe(false);
      expect(G.playerField.frontLine[0].raidedCard).toBeUndefined();
      expect(G.playerField.frontLine[0].cardsUnder).toEqual([]);
      expect(G.playerField.life).toContainEqual(
        expect.objectContaining({ gameCardId: 'base-card', visibility: 'public' }),
      );
    });

    it('moves an opponent raid top card to the opponent destination zone', () => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'opponent-base' });
      const raidTop = {
        ...createTestCard({
          gameCardId: 'opponent-raid-top',
          isRaided: true,
          raidedCard: 'opponent-base',
        }),
        cardsUnder: [base as CardsUnder],
      };
      G.playerTwoField.frontLine = [raidTop];

      const action = {
        type: 'deRaid' as const,
        target: 'opponentChoice' as const,
        destinationZone: 'sidelined' as const,
        restrictions: {
          targetField: 'opponent' as const,
          zones: ['frontLine' as const],
          isRaided: true,
          maxSelection: 1,
        },
        chosenTargets: ['opponent-raid-top'],
      };
      const count = deRaidHandler(G, action, 'source', '0', 0);

      expect(count).toBe(1);
      expect(G.playerTwoField.frontLine[0].gameCardId).toBe('opponent-base');
      expect(G.playerTwoField.frontLine[0].isRaided).toBe(false);
      expect(G.playerTwoField.sidelined).toContainEqual(
        expect.objectContaining({ gameCardId: 'opponent-raid-top', isRaided: false }),
      );
      expect(G.playerField.sidelined).not.toContainEqual(
        expect.objectContaining({ gameCardId: 'opponent-raid-top' }),
      );
    });

    it('moves an opponent detached base card to the opponent destination zone', () => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'opponent-detached-base' });
      const raidTop = {
        ...createTestCard({
          gameCardId: 'opponent-detach-raid-top',
          isRaided: true,
          raidedCard: 'opponent-detached-base',
        }),
        cardsUnder: [base as CardsUnder],
      };
      G.playerTwoField.frontLine = [raidTop];

      const action = {
        type: 'deRaid' as const,
        target: 'opponentChoice' as const,
        destinationZone: 'sidelined' as const,
        detachBase: true,
        restrictions: {
          targetField: 'opponent' as const,
          zones: ['frontLine' as const],
          isRaided: true,
          maxSelection: 1,
        },
        chosenTargets: ['opponent-detach-raid-top'],
      };
      const count = deRaidHandler(G, action, 'source', '0', 0);

      expect(count).toBe(1);
      expect(G.playerTwoField.frontLine[0].gameCardId).toBe('opponent-detach-raid-top');
      expect(G.playerTwoField.frontLine[0].isRaided).toBe(false);
      expect(G.playerTwoField.frontLine[0].raidedCard).toBeUndefined();
      expect(G.playerTwoField.frontLine[0].cardsUnder).toEqual([]);
      expect(G.playerTwoField.sidelined).toContainEqual(
        expect.objectContaining({ gameCardId: 'opponent-detached-base' }),
      );
      expect(G.playerField.sidelined).not.toContainEqual(
        expect.objectContaining({ gameCardId: 'opponent-detached-base' }),
      );
    });

    it('does not deRaid into Energy Line when the moving raid top is prohibited', () => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'raid-base' });
      const raidTop = {
        ...createTestCard({
          gameCardId: 'energy-prohibited-raid-top',
          isRaided: true,
          raidedCard: 'raid-base',
          prohibitedFieldEntryZones: ['energyLine'],
        }),
        cardsUnder: [base as CardsUnder],
      };
      G.playerField.frontLine = [raidTop];

      const action = {
        type: 'deRaid' as const,
        target: 'self' as const,
        destinationZone: 'energyLine' as const,
      };
      const count = deRaidHandler(G, action, 'energy-prohibited-raid-top', '0', 0);

      expect(count).toBe(0);
      expect(G.playerField.frontLine).toEqual([raidTop]);
      expect(raidTop.isRaided).toBe(true);
      expect(raidTop.raidedCard).toBe('raid-base');
      expect(raidTop.cardsUnder).toEqual([base]);
      expect(G.playerField.energyLine).toEqual([]);
    });

    it('preserves the raided unit restForDuration and public visibility on the promoted base card', () => {
      const G = createTestGameState();
      const activeBase = createTestCard({
        gameCardId: 'rested-base',
        restForDuration: 1,
        visibility: 'private',
      });
      const activeTop = {
        ...createTestCard({
          gameCardId: 'active-top',
          isRaided: true,
          raidedCard: 'rested-base',
          restForDuration: 0,
        }),
        cardsUnder: [activeBase as CardsUnder],
      };

      const restedBase = createTestCard({
        gameCardId: 'active-base',
        restForDuration: 0,
        visibility: 'public',
      });
      const restedTop = {
        ...createTestCard({
          gameCardId: 'rested-top',
          isRaided: true,
          raidedCard: 'active-base',
          restForDuration: 1,
        }),
        cardsUnder: [restedBase as CardsUnder],
      };

      G.playerField.frontLine = [activeTop, restedTop];

      const count = deRaidHandler(
        G,
        { type: 'deRaid', target: 'all', destinationZone: 'sidelined' },
        'source',
        '0',
        0,
      );

      expect(count).toBe(2);
      expect(G.playerField.frontLine[0]).toMatchObject({
        gameCardId: 'rested-base',
        restForDuration: 0,
        visibility: 'public',
      });
      expect(G.playerField.frontLine[1]).toMatchObject({
        gameCardId: 'active-base',
        restForDuration: 1,
        visibility: 'public',
      });
    });
  });
});
