import { CardAbility, GameState } from '@core-types';
import { ResolverContext, TriggerContext } from '../types';
import { logger } from '@engine/utils';
import { checkAbilityPreamble } from './checkAbilityPreamble';
import { executeActions } from '../execute';

import { queueAbilityInstance } from '../mutators/queueAbilityInstance';
import { abilityMayPauseOnDamage } from './abilityMayPause';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';

/**
 * High-level function to resolve a card ability.
 * Coordinates between preamble checks, cost payment, and action execution.
 */
// eslint-disable-next-line complexity
export function resolveEffect(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  skipPreamble = false,
  ctx?: ResolverContext,
  context?: TriggerContext,
): boolean {
  if (!skipPreamble && !checkAbilityPreamble(G, ability, sourceCardId, playerId, false, context)) {
    return false;
  }

  logger.debug(
    `[RESOLVE] Starting resolution for ability ${ability.id} (Source: ${sourceCardId}, Player: ${playerId})`,
  );

  // Preamble handles cost payment for all non-dry runs.
  // Redundant payCost call removed to avoid double payment.

  if (abilityMayPauseOnDamage(ability)) {
    const alreadyResolving = !!G.activeResolution;
    // dealDamage is usually non-interactive, but a replacement provider can
    // suspend it. Keep the source ability in the native queue so a waiting
    // packet can resume the same action and its following actions.
    queueAbilityInstance(G, {
      ability,
      sourceCardId,
      playerId,
      context: context || { playerId, sourceCardId },
      costPaid: true,
      preambleChecked: true,
    });
    if (!alreadyResolving) resolvePendingAbilityQueue(G, playerId);
  } else if (ctx?.executeActions) {
    ctx.executeActions(G, ability.actions, sourceCardId, playerId, 0, context);
  } else if (G.activeResolution) {
    // If we are already in a resolution, queue this one instead of nested execution.
    queueAbilityInstance(G, {
      ability,
      sourceCardId,
      playerId,
      context: context || { playerId },
      costPaid: true,
    });
  } else {
    // Fallback for Move context (should only happen if engine wrapper allows it)
    executeActions(G, ability.actions, sourceCardId, playerId, 0, context);
  }
  return true;
}
