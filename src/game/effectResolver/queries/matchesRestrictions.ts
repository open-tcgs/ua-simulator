import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions } from '@core-types';
import { logger } from '@engine/utils';
import { CardMatchContext } from './cardMatch/types';
import { isTargetProtected } from './isTargetProtected';
import { checkCardMatch } from './checkCardMatch';

/**
 * The primary entry point for checking if a card matches a set of restrictions.
 * Automatically checks targeting protection unless skipProtectionCheck is true.
 */
export function matchesRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions | undefined,
  context: CardMatchContext & {
    skipProtectionCheck?: boolean;
  } = {},
): boolean {
  if (!restrictions) return true;

  // 1. Core CardInstance Attribute Checks (Power, Color, etc.)
  if (!checkCardMatch(card, restrictions, context)) return false;

  // 2. Targeting Protection (if applicable)
  if (!checkTargetingProtection(card, context)) return false;

  return true;
}

function checkTargetingProtection(
  card: CardInstance,
  context: CardMatchContext & {
    skipProtectionCheck?: boolean;
  },
): boolean {
  if (context.skipProtectionCheck) return true;
  if (context.G && context.sourceCardId && context.playerId) {
    if (
      isTargetProtected(
        context.G,
        card,
        context.sourceCardId,
        context.playerId,
        context.actionType,
        undefined,
        'ability',
        undefined,
        context.isAreaEffect,
        typeof context.modifierAmount === 'number' ? context.modifierAmount : undefined,
        context.operationContext,
      )
    ) {
      logger.debug(`[RESTRICTION] ${resolveCardDefinition(card).name} (${card.gameCardId}): Fail - targetingProtection`);
      return false;
    }
  }
  return true;
}
