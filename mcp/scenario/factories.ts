import type { ApCard, Card, GameState } from '@core-types';
import { nanoid } from 'nanoid';
import { createInitialState, getInitialApLine } from '../../src/game/createInitialState';

export function createApLine(apAvailable: number = 0): ApCard[] {
  const initial = getInitialApLine(false);
  return [
    { ...initial[0], isAvailable: apAvailable >= 1, isUsed: false },
    { ...initial[1], isAvailable: apAvailable >= 2, isUsed: false },
    { ...initial[2], isAvailable: apAvailable >= 3, isUsed: false },
  ];
}

export function createTestCard(overrides?: Partial<Card>): Card {
  const gameCardId = overrides?.gameCardId || nanoid();
  return {
    gameCardId,
    name: 'Test Card',
    requiredEnergy: 0,
    apCost: 1,
    power: 1000,
    damage: 1,
    energyGeneration: 1,
    tempEnergyGeneration: 0,
    restForDuration: 1,
    type: 'character',
    affinities: '',
    rarity: 'C',
    color: 'yellow',
    canMoveToFrontLine: true,
    abilities: [],
    keywords: {},
    tempKeywords: {},
    tempBP: 0,
    tempBPEffects: [],
    tempAbilities: [],
    isRaided: false,
    raidTargets: [],
    raidTargetRestrictions: [],
    raidedCard: undefined,
    cardNumber: 'TEST-001',
    cardsUnder: [],
    aliases: [],
    abilitiesSuppressed: false,
    suppressedTimings: [],
    series: 'TEST',
    verified: true,
    parsingSource: 'manual',
    auditLog: [],
    ...overrides,
    visibility: overrides?.visibility ?? 'public',
  };
}

export function createTestGameState(overrides?: Partial<GameState>): GameState {
  return {
    ...createInitialState([], [], { p1DeckSubmitted: true, p2DeckSubmitted: true }),
    ...overrides,
  };
}
