import { vi } from 'vitest';
import type {
  Ctx,
  RandomAPI,
  EffectAction,
  DrawAction,
  SidelineAction,
  ModifyBPAction,
  MoveToZoneAction,
  SwitchStateAction,
  PlayCardAction,
  GainKeywordAction,
  GainAbilityAction,
  Field,
  GameState,
  PendingAbility,
  Card,
  CardAbility,
  Events,
  CombatState,
  CardCondition,
  TurnHistory,
  GameEvent,
  ApCard,
} from '@core-types';
import type { TriggerContext } from '../effectResolver/types';
import { createInitialState, getInitialApLine, instantiateDeck } from '../createInitialState';
import { nanoid } from 'nanoid';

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

export function createApLine(apAvailable: number = 0): ApCard[] {
  const initial = getInitialApLine(false);
  return [
    { ...initial[0], isAvailable: apAvailable >= 1, isUsed: false },
    { ...initial[1], isAvailable: apAvailable >= 2, isUsed: false },
    { ...initial[2], isAvailable: apAvailable >= 3, isUsed: false },
  ];
}

export function createTestCtx(overrides?: Partial<Ctx>): Ctx {
  return {
    numPlayers: 2,
    playOrder: ['0', '1'],
    activePlayers: null,
    currentPlayer: '0',
    numMoves: 0,
    turn: 1,
    phase: 'play',
    playOrderPos: 0,
    ...overrides,
  };
}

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

export function createTestCombatState(overrides?: Partial<CombatState>): CombatState {
  return {
    attackerIndex: 0,
    blockerIndex: null,
    targetedLife: [],
    lifeToTarget: 0,
    targetedPlayer: '1',
    snipeTargetIndex: null,
    attackerId: '0',
    attackerZone: 'frontLine',
    attackType: 'life',
    phase: 'ATTACK_DECLARATION',
    ...overrides,
  };
}

export function createTestApCard(overrides?: Partial<ApCard>): ApCard {
  return {
    type: 'AP',
    name: 'AP 1',
    rarity: 'AP',
    effect: 'Gain 1 AP',
    isAvailable: true,
    isUsed: false,
    cardNumber: 'AP-1',
    ...overrides,
  };
}

/** Tests that mutate printed data must use an explicitly embedded fixture. */
export function embeddedTestCard(card: import('../../types/card/publicTypes').CardInstance): Card {
  if (!isEmbeddedFixture(card)) throw new Error('Expected a fixture with printed fields');
  return card;
}

function isEmbeddedFixture(card: import('../../types/card/publicTypes').CardInstance): card is Card {
  return 'name' in card && 'abilities' in card && 'keywords' in card;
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

export function createEnergyCards(
  count: number,
  color: Card['color'] = 'yellow',
  energyGeneration: number = 1,
): Card[] {
  return Array.from({ length: count }, (_, index) =>
    createTestCard({
      gameCardId: `energy-${index}`,
      name: `Energy ${index}`,
      color,
      energyGeneration,
    }),
  );
}

export function createTestGameState(overrides?: Partial<GameState>): GameState {
  const makeDeck = () => Array.from({ length: 50 }, () => createTestCard());
  const playerOne = makeDeck();
  const playerTwo = makeDeck();
  const initialState = createInitialState(instantiateDeck(playerOne), instantiateDeck(playerTwo), {
    p1DeckSubmitted: true,
    p2DeckSubmitted: true,
  });
  return {
    ...initialState,
    ...overrides,
  };
}

export function createTestTurnHistory(overrides?: Partial<TurnHistory>): TurnHistory {
  return {
    canApDraw: true,
    canMoveCards: true,
    cardsMovedBetweenLines: [],
    sidelinedThisTurn: false,
    cardsSidelinedByAbility: [],
    opponentSidelinedThisTurn: false,
    attackCount: {}, // cardInstanceId -> count
    attackCountByPlayer: {},
    blockCount: {}, // cardInstanceId -> count
    events: [],
    usedAbilities: [], // ability.id tracking for OPT
    usedNamedAbilities: [], // named OPT tracking per turn
    handPlayPreventedPlayers: [],
    processedEventCount: 0,
    ...overrides,
  };
}

export function createTestTriggerBuffer(overrides?: Partial<PendingAbility>): PendingAbility {
  return {
    ability: createTestAbility(),
    sourceCardId: 'test-card-id',
    playerId: 'test-player-id',
    ...overrides,
  };
}

export function createTestAbility(overrides?: Partial<CardAbility>): CardAbility {
  return {
    id: 'test-ability-id',
    actions: [],
    timing: 'activateMain',
    ...overrides,
  };
}

export function createTestCardCondition(overrides?: Partial<CardCondition>): CardCondition {
  return {
    type: 'battleResult',
    value: 'win',
    ...overrides,
  } as CardCondition;
}

export function createTestTriggerContext(overrides?: Partial<TriggerContext>): TriggerContext {
  return {
    playerId: '0',
    ...overrides,
  };
}

export function createTestGameEvent(overrides?: Partial<GameEvent>): GameEvent {
  return {
    type: 'battleResolved',
    result: 'win',
    attackerId: 'attacker',
    playerId: '0',
    ...overrides,
  } as GameEvent;
}

export function createTestField(overrides?: Partial<Field>): Field {
  const apAvailable = overrides?.apAvailable ?? 0;
  const apLine = overrides?.apLine || getInitialApLine(apAvailable >= 2);

  // Ensure apLine matches apAvailable state for simple cases
  apLine.forEach((ap, i) => {
    if (i < apAvailable) ap.isAvailable = true;
  });

  return {
    energyAvailable: 0,
    hand: [],
    frontLine: [],
    sidelined: [],
    energyLine: [],
    life: [],
    apLine,
    deck: [],
    removal: [],
    apAvailable,
    ...overrides,
  };
}

export function createTestDrawAction(overrides?: Partial<DrawAction>): DrawAction {
  return {
    type: 'draw',
    count: 1,
    ...overrides,
  };
}

export function createTestSidelineAction(overrides?: Partial<SidelineAction>): SidelineAction {
  return {
    type: 'sideline',
    target: 'self',
    ...overrides,
  };
}

export function createTestModifyBPAction(overrides?: Partial<ModifyBPAction>): ModifyBPAction {
  return {
    type: 'modifyBP',
    target: 'self',
    amount: 1000,
    ...overrides,
  };
}

export function createTestMoveToZoneAction(
  overrides?: Partial<MoveToZoneAction>,
): MoveToZoneAction {
  return {
    type: 'moveToZone',
    target: 'self',
    destinationZone: 'hand',
    ...overrides,
  };
}

export function createTestSwitchStateAction(
  overrides?: Partial<SwitchStateAction>,
): SwitchStateAction {
  return {
    type: 'switchState',
    target: 'self',
    state: 'active',
    ...overrides,
  };
}

export function createTestPlayCardAction(overrides?: Partial<PlayCardAction>): PlayCardAction {
  return {
    type: 'playCard',
    target: 'choice',
    zones: ['hand'],
    ...overrides,
  };
}

export function createTestGainKeywordAction(
  overrides?: Partial<GainKeywordAction>,
): GainKeywordAction {
  return {
    type: 'gainKeyword',
    target: 'self',
    keyword: 'impact',
    ...overrides,
  };
}

export function createTestGainAbilityAction(
  overrides?: Partial<GainAbilityAction>,
): GainAbilityAction {
  return {
    type: 'gainAbility',
    target: 'self',
    grantedAbility: {
      id: 'granted-test-ability',
      timing: 'onPlayed',
      actions: [createTestDrawAction()],
    },
    ...overrides,
  };
}

export function createTestEffectAction(action: EffectAction): EffectAction {
  return action;
}
