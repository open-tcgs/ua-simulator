import { describe, test, expect, beforeEach } from 'vitest';
import { GameState, Card } from '@core-types';
import { mainStage } from './stages/main';
import { query } from './effectResolver';
import {
  createTestCtx,
  createTestEvents,
  createTestGameState,
  TestMoveFn,
  createTestCard,
} from './test/factories';
import { moves as main } from './moves/main';
import { moveCard } from './effectResolver/mutators/moveCard';

describe('Play and Movement Restrictions', () => {
  let G: GameState;

  beforeEach(() => {
    G = createTestGameState();
    G.playerField.frontLine = [];
    G.playerField.energyLine = [];
    G.playerField.sidelined = [];
    G.playerField.removal = [];
    G.playerField.apAvailable = 3;
    G.playerField.apLine = [
      {
        isAvailable: true,
        isUsed: false,
        name: 'ap1',
        rarity: 'C' as const,
        effect: '',
        cardNumber: 'AP-1',
      },
      {
        isAvailable: true,
        isUsed: false,
        name: 'ap2',
        rarity: 'C' as const,
        effect: '',
        cardNumber: 'AP-2',
      },
      {
        isAvailable: true,
        isUsed: false,
        name: 'ap3',
        rarity: 'C' as const,
        effect: '',
        cardNumber: 'AP-3',
      },
    ];
    G.playerField.energyAvailable = 10;
  });

  const createRestrictedCard = (id: string, sidelineRequired: number): Card => ({
    ...createTestCard(),
    gameCardId: id,
    name: 'Restricted Hero',
    playRestrictions: [
      {
        zone: 'frontLine',
        conditions: [
          {
            type: 'sidelineCount',
            operator: '>=',
            value: sidelineRequired,
          },
        ],
      },
    ],
  });

  const mockCtx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
  });
  const mockEvents = createTestEvents();

  test('should block playing to front line if sideline count is too low', () => {
    const card = createRestrictedCard('p1', 20);
    G.playerField.hand = [card];
    G.playerField.sidelined = new Array(19).fill(createTestCard());

    const result = (mainStage.moves?.playToFrontLine as TestMoveFn)(
      { G, ctx: mockCtx, events: mockEvents },
      '0',
      'p1',
    );
    expect(result).toBe('INVALID_MOVE');
    expect(G.playerField.frontLine.length).toBe(0);
  });

  test('should allow playing to front line if sideline count is met', () => {
    const card = createRestrictedCard('p1', 20);
    G.playerField.hand = [card];
    G.playerField.sidelined = new Array(20).fill(createTestCard());

    (mainStage.moves?.playToFrontLine as TestMoveFn)(
      { G, ctx: mockCtx, events: mockEvents },
      '0',
      'p1',
    );
    expect(G.playerField.frontLine.length).toBe(1);
    expect(G.playerField.frontLine[0].gameCardId).toBe('p1');
  });

  test('should allow playing to energy line regardless of sideline count', () => {
    const card = createRestrictedCard('p1', 20);
    G.playerField.hand = [card];
    G.playerField.sidelined = [];

    (mainStage.moves?.playToEnergy as TestMoveFn)(
      { G, ctx: mockCtx, events: mockEvents },
      '0',
      'p1',
    );
    expect(G.playerField.energyLine.length).toBe(1);
    expect(G.playerField.energyLine[0].gameCardId).toBe('p1');
  });

  test('should block playing when a play restriction finds the same source card number on field', () => {
    const card = createTestCard({
      gameCardId: 'restricted-copy',
      cardNumber: 'TEST-SAME-NUMBER',
      requiredEnergy: 0,
      apCost: 0,
      playRestrictions: [
        {
          zone: 'any',
          conditions: [
            {
              type: 'cardExists',
              count: 0,
              operator: '==',
              targetField: 'self',
              restrictions: {
                zones: ['frontLine', 'energyLine'],
                matchesSourceCardProperties: ['cardNumber'],
              },
            },
          ],
        },
      ],
    });
    const existingCopy = createTestCard({
      gameCardId: 'existing-copy',
      cardNumber: 'TEST-SAME-NUMBER',
    });

    G.playerField.hand = [card];
    G.playerField.energyLine = [existingCopy];

    const result = main.playToLine(G, '0', 'restricted-copy', 'frontLine');

    expect(result).toBe('INVALID_MOVE');
    expect(G.playerField.hand).toContainEqual(
      expect.objectContaining({ gameCardId: 'restricted-copy' }),
    );
    expect(G.playerField.frontLine).toHaveLength(0);
  });

  test('should block moving to front line if sideline count is too low', () => {
    const card = createRestrictedCard('p1', 20);
    G.playerField.energyLine = [card];
    G.playerField.sidelined = new Array(10).fill(createTestCard());
    G.turnHistory.canMoveCards = true;

    const result = (mainStage.moves?.moveToFrontLine as TestMoveFn)(
      { G, ctx: mockCtx, events: mockEvents },
      'p1',
      '0',
    );
    expect(result).toBe('INVALID_MOVE');
    expect(G.playerField.frontLine.length).toBe(0);
  });

  test('should allow moving to front line if sideline count is met', () => {
    const card = createRestrictedCard('p1', 20);
    G.playerField.energyLine = [card];
    G.playerField.sidelined = new Array(20).fill(createTestCard());
    G.turnHistory.canMoveCards = true;

    const moveToFrontLine = mainStage.moves!.moveToFrontLine as TestMoveFn;

    moveToFrontLine({ G, ctx: mockCtx, events: mockEvents }, 'p1', '0');
    expect(G.playerField.frontLine.length).toBe(1);
    expect(G.playerField.frontLine[0].gameCardId).toBe('p1');
  });

  test('removalCount condition should work correctly', () => {
    G.playerField.removal = new Array(5).fill(createTestCard());

    const conditionMet = query.checkCondition(
      G,
      {
        type: 'removalCount',
        operator: '>=',
        value: 5,
      },
      'source',
      '0',
    );

    const conditionNotMet = query.checkCondition(
      G,
      {
        type: 'removalCount',
        operator: '>=',
        value: 6,
      },
      'source',
      '0',
    );

    expect(conditionMet).toBe(true);
    expect(conditionNotMet).toBe(false);
  });

  describe('alternative_play_conditions (RNK-GAP)', () => {
    test('should play active from an unconditional play-state restriction', () => {
      const cardWithActivePlay = createTestCard({
        gameCardId: 'active-card',
        requiredEnergy: 0,
        apCost: 1,
        playRestrictions: [
          {
            zone: 'any',
            playState: 'active',
            conditions: [{ type: 'always' }],
          },
        ],
      });

      G.playerField.hand = [cardWithActivePlay];

      const result = main.playToLine(G, '0', 'active-card', 'frontLine');

      expect(result).not.toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).toContainEqual(
        expect.objectContaining({ gameCardId: 'active-card', restForDuration: 0 }),
      );
      expect(G.playerField.apAvailable).toBe(2);
    });

    test('should use the default resting state when play-state conditions do not match', () => {
      const cardWithConditionalPlayState = createTestCard({
        gameCardId: 'conditional-card',
        requiredEnergy: 0,
        apCost: 1,
        playRestrictions: [
          {
            zone: 'any',
            playState: 'active',
            conditions: [{ type: 'sidelineCount', operator: '>=', value: 1 }],
          },
        ],
      });

      G.playerField.hand = [cardWithConditionalPlayState];

      const result = main.playToLine(G, '0', 'conditional-card', 'frontLine');

      expect(result).not.toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).toContainEqual(
        expect.objectContaining({ gameCardId: 'conditional-card', restForDuration: 1 }),
      );
    });

    test('should use the default resting state when the play-state zone does not match', () => {
      const cardWithFrontLinePlayState = createTestCard({
        gameCardId: 'front-line-card',
        requiredEnergy: 0,
        apCost: 1,
        playRestrictions: [
          {
            zone: 'frontLine',
            playState: 'active',
            conditions: [{ type: 'always' }],
          },
        ],
      });

      G.playerField.hand = [cardWithFrontLinePlayState];

      const result = main.playToLine(G, '0', 'front-line-card', 'energyLine');

      expect(result).not.toBe('INVALID_MOVE');
      expect(G.playerField.energyLine).toContainEqual(
        expect.objectContaining({ gameCardId: 'front-line-card', restForDuration: 1 }),
      );
    });

    test('should play card active if alternative cost is paid', () => {
      const cardWithAltPlay = createTestCard({
        gameCardId: 'alt-card',
        requiredEnergy: 0,
        apCost: 1,
        playRestrictions: [
          {
            zone: 'any',
            playState: 'active',
            cost: { placeFromHandToSideline: true },
            conditions: [{ type: 'handCount', operator: '>=', value: 1 }],
          },
        ],
      });

      const fodder = createTestCard({ gameCardId: 'fodder' });
      G.playerField.hand = [cardWithAltPlay, fodder];

      // Move: play alt-card to frontLine
      const result = main.playToLine(G, '0', 'alt-card', 'frontLine');

      // Assertions
      expect(result).not.toBe('INVALID_MOVE');

      const playedCard = G.playerField.frontLine.find((c) => c.gameCardId === 'alt-card');
      expect(playedCard).toBeDefined();
      expect(playedCard?.restForDuration).toBe(0); // Active!

      expect(G.playerField.sidelined).toContainEqual(
        expect.objectContaining({ gameCardId: 'fodder' }),
      );
      expect(G.playerField.hand.length).toBe(0);
      expect(G.playerField.apAvailable).toBe(2); // Started with 3
    });

    test('should play card resting if alternative cost is NOT possible', () => {
      const cardWithAltPlay = createTestCard({
        gameCardId: 'alt-card',
        requiredEnergy: 0,
        apCost: 1,
        playRestrictions: [
          {
            zone: 'any',
            playState: 'active',
            cost: { placeFromHandToSideline: true },
            conditions: [{ type: 'handCount', operator: '>=', value: 1 }],
          },
        ],
      });

      // Only the card itself is in hand, no fodder
      G.playerField.hand = [cardWithAltPlay];

      // Move: play alt-card to frontLine
      const result = main.playToLine(G, '0', 'alt-card', 'frontLine');

      // Assertions
      expect(result).not.toBe('INVALID_MOVE');

      const playedCard = G.playerField.frontLine.find((c) => c.gameCardId === 'alt-card');
      expect(playedCard).toBeDefined();
      expect(playedCard?.restForDuration).toBe(1); // Resting (default fallback)

      expect(G.playerField.sidelined.length).toBe(0);
      expect(G.playerField.apAvailable).toBe(2);
    });
  });

  describe('unified_play_restrictions (never/always)', () => {
    test('should block play to forbidden zone (never condition)', () => {
      const restrictedUnit = createTestCard({
        gameCardId: 'restrictedUnit',
        playRestrictions: [
          {
            zone: 'frontLine',
            conditions: [{ type: 'never' }],
          },
        ],
      });
      G.playerField.hand = [restrictedUnit];

      // 1. Attempt to PLAY to frontLine (should be blocked)
      const playResult = main.playToLine(G, '0', 'restrictedUnit', 'frontLine');
      expect(playResult).toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).toHaveLength(0);

      // 2. Attempt to MOVE (manual) to frontLine (should be blocked)
      G.playerField.energyLine = [restrictedUnit];
      G.turnHistory.canMoveCards = true;
      const moveResult = main.moveBetweenLines(G, '0', 'restrictedUnit', 'frontLine');
      expect(moveResult).toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).toHaveLength(0);

      // 3. Move via ability (should be ALLOWED)
      moveCard(G, 'restrictedUnit', 'frontLine', undefined, undefined, 'ability');
      expect(G.playerField.frontLine).toContainEqual(
        expect.objectContaining({ gameCardId: 'restrictedUnit' }),
      );
    });
  });

  describe('default_resting_state', () => {
    test('should enter play resting by default', () => {
      const card = createTestCard({ gameCardId: 'vanilla' });
      G.playerField.hand = [card];

      main.playToLine(G, '0', 'vanilla', 'frontLine');

      const played = G.playerField.frontLine.find((c) => c.gameCardId === 'vanilla');
      expect(played?.restForDuration).toBe(1);
    });
  });
});
