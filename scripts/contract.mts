import { createGame, utils, redactPrivateDeckWindowState } from '@ua/engine';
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
import { logger, setEngineLogger } from '@ua/engine/utils';
import { STANDARD_AP_LINE_SIZE } from '@ua/engine/utils/decks';
import { findCardContainer, getPowerBreakdown, hasCombatReplacementRestriction } from '@ua/engine/queries';

export function checkContract() {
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
    utils.setEngineLogger !== setEngineLogger ||
    utils.STANDARD_AP_LINE_SIZE !== STANDARD_AP_LINE_SIZE
  )
    throw new Error('Duplicate utility module');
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
