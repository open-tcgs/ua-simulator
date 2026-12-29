import { vi } from 'vitest';
import type { Ctx, Events, GameState, RandomAPI } from '@core-types';
export * from './builders';

export type TestMoveFn = (
  context: {
    G: GameState;
    ctx: Ctx;
    events: Events;
    random?: RandomAPI;
    log?: unknown;
    playerID?: string;
  },
  ...args: unknown[]
) => unknown;

export function createTestEvents(overrides?: Partial<Events>): Events {
  return {
    setStage: vi.fn(),
    setActivePlayers: vi.fn(),
    endTurn: vi.fn(),
    endPhase: vi.fn(),
    endStage: vi.fn(),
    pass: vi.fn(),
    endGame: vi.fn(),
    setPhase: vi.fn(),
    ...overrides,
  };
}

export function createTestRandom(): RandomAPI {
  return {
    Die: vi.fn(),
    Number: vi.fn(),
    Shuffle: vi.fn((arr) => arr),
    D4: vi.fn(),
    D6: vi.fn(),
    D10: vi.fn(),
    D12: vi.fn(),
    D20: vi.fn(),
  };
}
