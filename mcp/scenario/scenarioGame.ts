import type { Game } from 'boardgame.io';
import {
  Card,
  CardAbility,
  CardDefinition,
  CardInstance,
  CardsUnder,
  Field,
  GameState,
  instantiateCardDefinition,
} from '@core-types';
import { createGame } from '../../src/game/createGame';
import { CardSchema } from '../../src/types/card/schemas';
import { withoutLocalMoves } from '../../src/game/withoutLocalMoves';
import { playPhase } from '../../src/game/phases/play';
import { updateEnergyAvailable } from '../../src/game/effectResolver';
import { setCardsVisibilityForZone, setCardVisibilityPublic } from '../../src/game/visibility';
import { canonicalJsonHash } from '../meta/provenance';
import { createApLine, createTestCard, createTestGameState } from './factories';
import type {
  CardPlacementSeed,
  PlayerFieldSeed,
  ScenarioPlayerId,
  StartScenarioInput,
} from './contracts';

const baseGame = createGame({ playerOne: () => [], playerTwo: () => [] });

export interface ScenarioCards {
  lookup: (number: string) => CardDefinition;
  canonicalKey: (number: string) => string | null | undefined;
  validate: (candidate: unknown) => CardDefinition;
}

const standaloneCards: ScenarioCards = {
  lookup(number) {
    throw new Error(
      `Unknown card '${number}'. Provide it in candidateOverrides or seed a synthetic card.`,
    );
  },
  canonicalKey: () => null,
  validate: (candidate) => CardSchema.parse(candidate),
};

interface CardSource {
  definitions: Map<string, CardDefinition>;
  cards: ScenarioCards;
}

export interface CandidateOverrideMeta {
  cardNumber: string;
  sha256: string;
}

export interface BuiltScenarioGame {
  game: Game<GameState>;
  initialState: GameState;
  overrideMetadata: CandidateOverrideMeta[];
}

type ScenarioZone = 'frontLine' | 'energyLine' | 'hand' | 'deck' | 'life' | 'sidelined' | 'removal';
type CardSeedObj = Exclude<CardPlacementSeed, string>;
type UnderSeedObj = Exclude<NonNullable<CardSeedObj['cardsUnder']>[number], string>;

function normalizeCardKey(cardNumber: string): string {
  return cardNumber.trim().replace(/^([A-Za-z0-9]+)[-_]([A-Za-z0-9]+)/, '$1/$2');
}

function addOverrideKeyVariants(
  overrideMap: Map<string, CardDefinition>,
  rawKey: string,
  def: CardDefinition,
): void {
  const trimmed = rawKey.trim();
  if (!trimmed) return;
  const normalized = normalizeCardKey(trimmed);
  for (const variant of [trimmed, trimmed.toUpperCase(), normalized, normalized.toUpperCase()]) {
    overrideMap.set(variant, def);
  }
}

function lookupOverrideByKey(
  cardNumber: string,
  overrides: CardSource,
): CardDefinition | undefined {
  const trimmed = cardNumber.trim();
  const normalized = normalizeCardKey(trimmed);
  return (
    overrides.definitions.get(trimmed) ??
    overrides.definitions.get(trimmed.toUpperCase()) ??
    overrides.definitions.get(normalized) ??
    overrides.definitions.get(normalized.toUpperCase())
  );
}

function resolveCardDefinitionFromOverrides(
  cardNumber: string,
  overrides: CardSource,
): CardDefinition {
  const directMatch = lookupOverrideByKey(cardNumber, overrides);
  if (directMatch) {
    return directMatch.cardNumber === cardNumber ? directMatch : { ...directMatch, cardNumber };
  }

  const canonical = overrides.cards.canonicalKey(cardNumber);
  if (canonical) {
    const canonicalMatch = lookupOverrideByKey(canonical, overrides);
    if (canonicalMatch) {
      return canonicalMatch.cardNumber === cardNumber
        ? canonicalMatch
        : { ...canonicalMatch, cardNumber };
    }
  }

  return overrides.cards.lookup(cardNumber);
}

function buildFillerCard(prefix: string, index: number): Card {
  return createTestCard({
    gameCardId: `${prefix}-${index}`,
    name: `Filler ${prefix} ${index}`,
    cardNumber: 'TEST-FILLER',
    color: 'yellow',
    power: 1000,
    requiredEnergy: 0,
    energyGeneration: 1,
    restForDuration: 0,
  });
}

function createBaseUnderCard(spec: UnderSeedObj, instanceId: string, overrides: CardSource): Card {
  if (spec.cardNumber) {
    return instantiateCardDefinition<CardAbility, CardDefinition>(
      resolveCardDefinitionFromOverrides(spec.cardNumber, overrides),
      instanceId,
    );
  }
  return createTestCard({
    gameCardId: instanceId,
    name: spec.name ?? instanceId,
    color: spec.color ?? 'yellow',
    restForDuration: spec.restForDuration ?? 0,
  });
}

function instantiateUnderCard(
  seed: string | UnderSeedObj,
  fallbackId: string,
  overrides: CardSource,
): CardsUnder {
  const spec: UnderSeedObj = typeof seed === 'string' ? { cardNumber: seed } : seed;
  const overrideId = (spec.overrides as Partial<CardInstance> | undefined)?.gameCardId;
  const instanceId = spec.id ?? overrideId ?? fallbackId;
  const base = createBaseUnderCard(spec, instanceId, overrides);
  const result: CardsUnder = {
    ...base,
    ...(spec.overrides as Partial<CardInstance> | undefined),
    gameCardId: instanceId,
  };
  if (spec.name) result.name = spec.name;
  if (spec.color) result.color = spec.color;
  if (spec.restForDuration !== undefined) result.restForDuration = spec.restForDuration;
  result.visibility = spec.visibility ?? 'hidden';
  return result;
}

function createBasePlacedCard(spec: CardSeedObj, instanceId: string, overrides: CardSource): Card {
  if (spec.cardNumber) {
    return instantiateCardDefinition<CardAbility, CardDefinition>(
      resolveCardDefinitionFromOverrides(spec.cardNumber, overrides),
      instanceId,
    );
  }
  return createTestCard({
    gameCardId: instanceId,
    name: spec.name ?? instanceId,
    type: spec.type ?? 'character',
    color: spec.color ?? 'yellow',
    power: spec.power === undefined ? 2000 : spec.power,
    restForDuration: spec.restForDuration ?? 0,
  });
}

function applyPlacedCardSeedOverrides(built: Card, spec: CardSeedObj): void {
  if (spec.name !== undefined) built.name = spec.name;
  if (spec.type !== undefined) built.type = spec.type;
  if (spec.color !== undefined) built.color = spec.color;
  if (spec.power !== undefined) built.power = spec.power;
  if (spec.requiredEnergy !== undefined) built.requiredEnergy = spec.requiredEnergy;
  if (spec.apCost !== undefined) built.apCost = spec.apCost;
  if (spec.energyGeneration !== undefined) built.energyGeneration = spec.energyGeneration;
  if (spec.affinities !== undefined) built.affinities = spec.affinities;
  if (spec.restForDuration !== undefined) built.restForDuration = spec.restForDuration;
}

function applyZoneVisibility(
  card: Card,
  zone: ScenarioZone,
  explicitVisibility?: Card['visibility'],
): void {
  if (explicitVisibility) {
    card.visibility = explicitVisibility;
    return;
  }
  if (zone === 'deck' || zone === 'hand' || zone === 'life') {
    setCardsVisibilityForZone([card], zone);
    return;
  }
  setCardVisibilityPublic(card);
}

function instantiatePlacedCard(
  seed: CardPlacementSeed,
  zone: ScenarioZone,
  fallbackId: string,
  overrides: CardSource,
): Card {
  const spec: CardSeedObj = typeof seed === 'string' ? { cardNumber: seed } : seed;
  const overrideId = (spec.overrides as Partial<Card> | undefined)?.gameCardId;
  const instanceId = spec.id ?? overrideId ?? fallbackId;
  const base = createBasePlacedCard(spec, instanceId, overrides);
  const cardsUnder = (spec.cardsUnder ?? []).map((underSeed, idx) =>
    instantiateUnderCard(underSeed, `${instanceId}-under-${idx}`, overrides),
  );
  const built: Card = {
    ...base,
    ...(spec.overrides as Partial<Card> | undefined),
    gameCardId: instanceId,
    cardsUnder,
  };
  applyPlacedCardSeedOverrides(built, spec);
  applyZoneVisibility(built, zone, spec.visibility);
  return built;
}

function buildZoneCards(
  seeds: CardPlacementSeed[] | undefined,
  zone: ScenarioZone,
  playerPrefix: string,
  overrides: CardSource,
): Card[] {
  return (seeds ?? []).map((seed, index) =>
    instantiatePlacedCard(seed, zone, `${playerPrefix}-${zone}-${index}`, overrides),
  );
}

function prependHiddenZoneFillers(
  cards: Card[],
  prefix: string,
  zone: 'deck' | 'life',
  count: number,
): void {
  const fillers: Card[] = [];
  for (let i = 0; i < count; i++) {
    const card = buildFillerCard(`${prefix}-${zone}-filler`, i);
    setCardsVisibilityForZone([card], zone);
    fillers.push(card);
  }
  cards.unshift(...fillers);
}

function buildSeededField(
  seedInput: PlayerFieldSeed | undefined,
  playerId: ScenarioPlayerId,
  overrides: CardSource,
): Field {
  const seed = seedInput ?? {};
  const prefix = `p${playerId}`;
  const apAvailable = seed.apAvailable ?? 3;
  const deck = buildZoneCards(seed.deck, 'deck', prefix, overrides);
  const life = buildZoneCards(seed.life, 'life', prefix, overrides);
  prependHiddenZoneFillers(deck, prefix, 'deck', seed.fillerDeckCount ?? (seed.deck ? 0 : 10));
  prependHiddenZoneFillers(life, prefix, 'life', seed.fillerLifeCount ?? (seed.life ? 0 : 1));

  return {
    frontLine: buildZoneCards(seed.frontLine, 'frontLine', prefix, overrides),
    energyLine: buildZoneCards(seed.energyLine, 'energyLine', prefix, overrides),
    hand: buildZoneCards(seed.hand, 'hand', prefix, overrides),
    deck,
    life,
    sidelined: buildZoneCards(seed.sidelined, 'sidelined', prefix, overrides),
    removal: buildZoneCards(seed.removal, 'removal', prefix, overrides),
    apLine: createApLine(apAvailable),
    apAvailable,
    energyAvailable: 0,
  };
}

function collectCardAliases(def: CardDefinition | undefined): string[] {
  if (!def) return [];
  return [...(def.aliases ?? []), ...(def.alternateCardNumbers ?? [])];
}

function indexCandidateAliases(
  overrideMap: Map<string, CardDefinition>,
  key: string,
  typed: CardDefinition,
  cards: ScenarioCards,
): void {
  const candidates = new Set<string>([key, ...collectCardAliases(typed)]);
  if (typed.cardNumber) candidates.add(typed.cardNumber);

  const canonical =
    cards.canonicalKey(key) ?? (typed.cardNumber ? cards.canonicalKey(typed.cardNumber) : null);
  if (canonical) {
    candidates.add(canonical);
    for (const alias of collectCardAliases(cards.lookup(canonical))) {
      candidates.add(alias);
    }
  }

  for (const variant of candidates) {
    addOverrideKeyVariants(overrideMap, variant, typed);
  }
}

export function validateAndIndexCandidateOverrides(
  rawOverrides: Record<string, unknown> | undefined,
  cards: ScenarioCards = standaloneCards,
): { overrideMap: Map<string, CardDefinition>; metadata: CandidateOverrideMeta[] } {
  const overrideMap = new Map<string, CardDefinition>();
  const metadata: CandidateOverrideMeta[] = [];
  if (!rawOverrides) return { overrideMap, metadata };

  for (const [key, candidate] of Object.entries(rawOverrides)) {
    let typed: CardDefinition;
    try {
      typed = cards.validate(candidate);
    } catch (error) {
      throw new Error(
        `Invalid candidate override '${key}': ${error instanceof Error ? error.message : error}`,
      );
    }
    indexCandidateAliases(overrideMap, key, typed, cards);
    metadata.push({ cardNumber: typed.cardNumber ?? key, sha256: canonicalJsonHash(candidate) });
  }

  return { overrideMap, metadata };
}

function validateScenarioCards(G: GameState): void {
  const seen = new Set<string>();
  function visit(card: Card | CardsUnder) {
    if (typeof card.gameCardId !== 'string' || !card.gameCardId.trim()) {
      throw new Error('Each scenario card must have a non-empty gameCardId.');
    }
    if (seen.has(card.gameCardId))
      throw new Error('Duplicate scenario gameCardId: ' + card.gameCardId);
    for (const key of ['abilities', 'tempAbilities'] as const) {
      const entries = (card as Partial<Card>)[key];
      if (
        entries !== undefined &&
        (!Array.isArray(entries) ||
          entries.some((a) => !a || typeof a !== 'object' || Array.isArray(a)))
      ) {
        throw new Error(
          'Expected an array of ability objects for ' + key + ' on ' + card.gameCardId,
        );
      }
    }
    seen.add(card.gameCardId);
    card.cardsUnder?.forEach(visit);
  }
  for (const field of [G.playerField, G.playerTwoField]) {
    for (const zone of [
      'frontLine',
      'energyLine',
      'hand',
      'deck',
      'life',
      'sidelined',
      'removal',
    ] as const) {
      field[zone].forEach(visit);
    }
  }
}

function refreshInitialFieldDerivedState(G: GameState): void {
  for (const pid of ['0', '1'] as const) {
    const field = pid === '0' ? G.playerField : G.playerTwoField;
    updateEnergyAvailable(G, field, pid);
  }
}

function createScenarioPhases(
  turnPlayer: ScenarioPlayerId,
  stage: GameState['stage'],
  runInitialStartOfTurn: boolean,
): Game<GameState>['phases'] {
  let turnOffset: number | undefined;
  return {
    ...baseGame.phases,
    setup: { ...baseGame.phases!.setup!, start: false },
    play: {
      ...playPhase,
      start: true,
      turn: {
        ...playPhase.turn,
        order: {
          first: () => (turnPlayer === '1' ? 1 : 0),
          next: ({ ctx }) => (ctx.playOrderPos + 1) % ctx.numPlayers,
        },
        onBegin: (hookArgs) => {
          if (turnOffset === undefined) {
            turnOffset = hookArgs.G.turn - hookArgs.ctx.turn;
            if (!runInitialStartOfTurn) {
              // setStage is forbidden in turn.onBegin. Only override the first turn.
              if (stage && stage !== 'main') {
                hookArgs.events.setActivePlayers({ currentPlayer: stage, others: 'idle' });
              }
              return;
            }
          }
          playPhase.turn?.onBegin?.({
            ...hookArgs,
            ctx: { ...hookArgs.ctx, turn: hookArgs.ctx.turn + turnOffset },
          });
        },
      },
    },
  };
}

export function buildScenarioGame(
  scenarioId: string,
  input: StartScenarioInput,
  cards: ScenarioCards = standaloneCards,
): BuiltScenarioGame {
  const { overrideMap, metadata } = validateAndIndexCandidateOverrides(
    input.candidateOverrides,
    cards,
  );
  const source = { definitions: overrideMap, cards };
  const turnPlayer: ScenarioPlayerId = input.turnPlayer ?? '0';
  const stage = input.stage ?? 'main';
  if (stage !== 'main' && input.runInitialStartOfTurn) {
    throw new Error('runInitialStartOfTurn requires the main stage.');
  }
  const stageDefaults =
    stage === 'main'
      ? { canApDraw: true, canMoveCards: true }
      : { canApDraw: false, canMoveCards: false };

  const defaults = createTestGameState();
  const initialState: GameState = {
    ...defaults,
    playerField: buildSeededField(input.playerZero, '0', source),
    playerTwoField: buildSeededField(input.playerOne, '1', source),
    turn: input.turn ?? 1,
    phase: 'play',
    stage,
    setupComplete: true,
    p0Ready: true,
    p1Ready: true,
    p1DeckSubmitted: true,
    p2DeckSubmitted: true,
    playerId: '0',
    playerTwoId: '1',
    turnPlayerId: turnPlayer,
    preGame: { p1HighLow: 'high', firstPlayer: turnPlayer },
    turnHistory: {
      ...defaults.turnHistory,
      ...stageDefaults,
      ...(input.turnHistory ?? {}),
    },
  };
  validateScenarioCards(initialState);
  refreshInitialFieldDerivedState(initialState);

  const game = withoutLocalMoves({
    ...baseGame,
    name: 'ua-scenario-' + scenarioId,
    ...(input.seed !== undefined ? { seed: String(input.seed) } : {}),
    setup: () => structuredClone(initialState),
    phases: createScenarioPhases(turnPlayer, stage, input.runInitialStartOfTurn ?? false),
  });
  return { game, initialState, overrideMetadata: metadata };
}
