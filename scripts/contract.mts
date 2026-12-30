import type { GameTestDriver, ICardLoader } from '@ua/engine/testing';
import { encodeCardRegistrySnapshot, createGame, utils, redactPrivateDeckWindowState } from '@ua/engine';
import {
  CardSchema,
  CardAbilitySchema,
  AnyCardSchema,
  ApCardSchema,
  CardDefinitionSchema,
  CardInstanceRuntimeFieldsSchema,
  CardInstanceSchema,
  getAbilityInstanceId,
} from '@ua/engine/types';
import type {
  CardDefinition,
  CardInstance,
  CardInstanceRuntimeFields,
} from '@ua/engine/types/card/publicTypes';
import type { GameState } from '@ua/engine/types/gameState/state';
import type { SetupData, DeckDefaults } from '@ua/engine/game/setupGame';
import { matchesName } from '@ua/engine/utils/cards';
import { cardAccess, logger, setEngineLogger } from '@ua/engine/utils';
import { STANDARD_AP_LINE_SIZE } from '@ua/engine/utils/decks';
import {
  findCardAbilityById,
  findCardContainer,
  getPowerBreakdown,
  getPrintedAbilities,
  hasCombatReplacementRestriction,
  resolveCardDefinition,
  resolveDefinitionAbility,
} from '@ua/engine/queries';

// Compile the Node-only testing API without loading it in the browser contract.
export function checkTestDriver(Driver: typeof GameTestDriver, loader: ICardLoader) {
  const driver = new Driver(loader, { stage: 'main' });
  return driver.addCard('MOCK-1', { zone: 'hand' });
}

export function checkContract() {
  if (typeof encodeCardRegistrySnapshot !== 'function') throw new Error('Missing snapshot encoder');
  const defaults: DeckDefaults = { playerOne: () => [], playerTwo: () => [] };
  const setup: SetupData = { localMode: true };
  const game = createGame(defaults);
  const ap = ApCardSchema.parse({
    type: 'AP',
    name: 'AP',
    rarity: 'C',
    effect: '',
    isAvailable: true,
    isUsed: false,
    cardNumber: 'ap',
  });
  if (!game.setup || !AnyCardSchema.safeParse(ap).success || CardSchema.safeParse({}).success)
    throw new Error('Missing game setup or schema validation');
  if (
    CardDefinitionSchema !== CardSchema ||
    CardInstanceSchema.safeParse({}).success ||
    !CardInstanceRuntimeFieldsSchema.safeParse({
      gameCardId: 'contract-instance',
      cardNumber: 'CONTRACT-001',
      tempKeywords: {},
      tempBP: 0,
      restForDuration: 0,
    }).success ||
    getAbilityInstanceId('contract-instance', 'printed', 0) !== 'printed-contract-instance'
  )
    throw new Error('Missing shared runtime card contract');
  if (
    utils.matchesName !== matchesName ||
    utils.cardAccess !== cardAccess ||
    typeof cardAccess.getCard !== 'function' ||
    typeof cardAccess.getLocation !== 'function' ||
    typeof cardAccess.getCards !== 'function' ||
    utils.setEngineLogger !== setEngineLogger ||
    utils.STANDARD_AP_LINE_SIZE !== STANDARD_AP_LINE_SIZE
  )
    throw new Error('Duplicate utility module');
  if (
    !Object.isFrozen(cardAccess) ||
    Reflect.set(cardAccess, 'getContainer', () => null) ||
    Reflect.set(cardAccess, 'getFieldCards', () => [])
  )
    throw new Error('Card access methods must be immutable');
  if (
    getPrintedAbilities(undefined).length ||
    findCardAbilityById(undefined, 'absent') !== undefined ||
    typeof resolveCardDefinition !== 'function' ||
    typeof resolveDefinitionAbility !== 'function'
  )
    throw new Error('Missing card definition and ability resolver exports');
  const previous = utils.logger;
  try {
    setEngineLogger(console);
    if (utils.logger !== console) throw new Error('Logger state is not shared');
  } finally {
    setEngineLogger(previous);
  }
  return { game, setup, logger };
}

// Compile these assertions against the installed declaration paths only.
export function checkTypes(state: GameState, instance: CardInstance) {
  const card: CardDefinition = CardSchema.parse(instance);
  cardAccess.getCard(state, instance.gameCardId) satisfies CardInstance | null;
  cardAccess.getLocation(state, instance.gameCardId);
  cardAccess.getCards(state, '0', 'deck') satisfies readonly CardInstance[];
  const runtime: CardInstanceRuntimeFields = CardInstanceRuntimeFieldsSchema.parse(instance);
  const hydrated: CardInstance = CardInstanceSchema.parse(instance);
  if (hydrated.gameCardId !== runtime.gameCardId) throw new Error('Runtime identity mismatch');
  const ability = CardAbilitySchema.parse({});
  // @ts-expect-error Unknown actions must stay outside the schema union.
  ability.actions[0].type = 'unknown-ability-action';
  // @ts-expect-error Card names must retain their string type.
  card.name = 42;
  const location = findCardContainer(state, instance.gameCardId);
  const breakdown = getPowerBreakdown(instance, state, location?.playerId ?? '0', '0');
  const blocked = hasCombatReplacementRestriction(state, instance, '0', 'cannotBlock', 'liveField');
  void breakdown;
  void blocked;
  return redactPrivateDeckWindowState(state, null);
}
