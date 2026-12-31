import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { CardInstance } from '@core-types';
import { logger } from '@engine/utils';
import { getGameCardId } from '../../../selectors/cardRuntime';

export function logMatchFail(card: CardInstance, reason: string): void {
  logger.debug(`[RESTRICTION] ${resolveCardDefinition(card).name} (${getGameCardId(card)}): Fail - ${reason}`);
}
