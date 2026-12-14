import { vi, describe, beforeEach, test, expect } from 'vitest';
import { GameState, Ctx, Events, RandomAPI } from '@core-types';
import { mainStage } from './stages/main';
import { createApRestand, createSidelineAbility } from './abilities';
import {
  createTestCtx,
  createTestEvents,
  createTestCard,
  createTestRandom,
  TestMoveFn,
  createTestGameState,
  createTestField,
} from './test/factories';

describe('Event Card Logic', () => {
  let G: GameState;
  let events: Events;
  let ctx: Ctx;
  let log: { setMetadata: (data: unknown) => void };
  let random: RandomAPI;

  beforeEach(() => {
    G = createTestGameState({
      playerField: createTestField({
        apAvailable: 3,
        energyAvailable: 3,
      }),
    });

    events = createTestEvents();
    log = { setMetadata: vi.fn() };
    random = createTestRandom();

    ctx = createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
      phase: 'play',
    });
  });

  test('restandAp event (2 AP)', () => {
    // Setup AP
    const ap1 = G.playerField.apLine[0]; // AP 1
    const ap2 = G.playerField.apLine[1]; // AP 2
    ap1.isUsed = true;
    ap1.isAvailable = true;
    ap2.isUsed = true;
    ap2.isAvailable = true;
    // Force them available initially so we can consume them
    G.playerField.apLine.forEach((c) => (c.isAvailable = false));
    ap1.isAvailable = true;
    ap2.isAvailable = true;

    // Current state: 2 AP available total, 2 used.
    // We need 1 unused AP to play.
    // Let's untap one (= 1 available)
    ap2.isUsed = false;
    G.playerField.apAvailable = 1;

    // Create Event Card with AP Restand 2 logic
    const ability = createApRestand('event-1', 2);
    const eventCard = createTestCard({
      gameCardId: 'event-1',
      type: 'event',
      name: 'Restand Event',
      apCost: 1,
      requiredEnergy: 0,
      abilities: [ability],
    });

    G.playerField.hand = [eventCard];

    // Play the card
    const move = mainStage.moves?.playToFrontLine;
    if (typeof move !== 'function') throw new Error('Move not found or not a function');

    // Execute move
    (move as TestMoveFn)({ G, ctx, events, log, random, playerID: '0' }, '0', eventCard.gameCardId);

    // Check AP
    // AP 1 should be unused (restood).
    // AP 2 should be unused (restood).
    expect(G.playerField.apLine[0].isUsed).toBe(false);
    expect(G.playerField.apLine[1].isUsed).toBe(false);

    // Check Card location (Sidelined)
    const sidelineRaw = G.playerField.sidelined.find((c) => c.gameCardId === 'event-1');
    expect(sidelineRaw).toBeDefined();
  });

  test('sideline target event (< 3000 BP)', () => {
    // Setup Opponent Field
    const weakUnit = createTestCard({
      gameCardId: 'weak-1',
      power: 3000,
      type: 'character',
      name: 'Weak',
      abilities: [],
    });
    const strongUnit = createTestCard({
      gameCardId: 'strong-1',
      power: 4000,
      type: 'character',
      name: 'Strong',
      abilities: [],
    });
    G.playerTwoField.frontLine = [weakUnit, strongUnit];

    // Create Event Card
    const ability = createSidelineAbility('event-2');
    const eventCard = createTestCard({
      gameCardId: 'event-2',
      type: 'event',
      name: 'Snipe Event',
      apCost: 1,
      requiredEnergy: 0,
      abilities: [ability],
    });

    G.playerField.hand = [eventCard];

    // Setup AP
    const ap1 = G.playerField.apLine[0];
    ap1.isAvailable = true;
    ap1.isUsed = false;
    G.playerField.apAvailable = 1;

    const move = mainStage.moves?.playToFrontLine;
    if (typeof move !== 'function') throw new Error('Move not found or not a function');
    move({ G, ctx, events, log, random, playerID: '0' }, '0', 'event-2');

    expect(events.setActivePlayers).toHaveBeenCalledWith({
      value: { '0': 'pickAbilityTarget' },
    });
    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution).toBeDefined();

    if (G.activeResolution && G.activeResolution.validTargets) {
      expect(G.activeResolution.validTargets).toContain('weak-1');
      expect(G.activeResolution.validTargets).not.toContain('strong-1');
    } else {
      throw new Error('No active resolution or valid targets');
    }
  });

  test('event card with no abilities sidelines immediately', () => {
    // Create Event Card
    const eventCard = createTestCard({
      gameCardId: 'event-3',
      type: 'event',
      name: 'Blank Event',
      apCost: 1,
      requiredEnergy: 0,
      abilities: [],
    });

    G.playerField.hand = [eventCard];

    // Setup AP
    const ap1 = G.playerField.apLine[0];
    ap1.isAvailable = true;
    ap1.isUsed = false;
    G.playerField.apAvailable = 1;

    const move = mainStage.moves?.playToFrontLine;
    if (typeof move !== 'function') throw new Error('Move not found or not a function');
    move({ G, ctx, events, log, random, playerID: '0' }, '0', 'event-3');

    // Should NOT go to resolveAbilities or anything
    expect(G.stage).not.toBe('resolveAbilities');

    // Should be in sideline
    const sidelineRaw = G.playerField.sidelined.find((c) => c.gameCardId === 'event-3');
    expect(sidelineRaw).toBeDefined();
  });

  test('event cards resolve from resolution zone and then sideline', () => {
    const ability = createSidelineAbility('event-4');
    const eventCard = createTestCard({
      gameCardId: 'event-4',
      type: 'event',
      name: 'Resolution Event',
      apCost: 1,
      requiredEnergy: 0,
      abilities: [ability],
    });

    const opponentUnit = createTestCard({
      gameCardId: 'opp-1',
      type: 'character',
      name: 'Opponent Unit',
      power: 2000,
    });
    G.playerTwoField.frontLine = [opponentUnit];

    G.playerField.hand = [eventCard];

    // Setup AP
    const ap1 = G.playerField.apLine[0];
    ap1.isAvailable = true;
    ap1.isUsed = false;
    G.playerField.apAvailable = 1;

    const move = mainStage.moves?.playToFrontLine;
    if (typeof move !== 'function') throw new Error('Move not found or not a function');
    move({ G, ctx, events, log, random, playerID: '0' }, '0', 'event-4');

    // Should be staged in resolution (not front line)
    expect(G.playerField.frontLine.some((c) => c.gameCardId === 'event-4')).toBe(false);
    expect(G.resolution.some((c) => c.gameCardId === 'event-4')).toBe(true);

    // Should be resolving ability (interactive)
    expect(G.stage).toBe('pickAbilityTarget');
  });
});
