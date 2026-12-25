import { getPrintedAbilities } from './selectors/cardDefinitionResolver';
import type { Ctx } from 'boardgame.io';
import type { GameState } from '../types/gameState/state';
import { EffectResolver } from './effectResolver';
import { getPlayerField } from './effectResolver/queries/getPlayerField';
import { hasAbleMustAttackIfAbleAttacker } from './effectResolver/logic/combat/queries';

/** Shared read-only admission for offers and the end-of-combat move wrapper. */
export function canActivateEndOfCombatAbility(
  G: GameState,
  ctx: Ctx,
  cardId: string,
  playerId: string,
  abilityId: string,
): boolean {
  if (playerId !== ctx.currentPlayer || hasAbleMustAttackIfAbleAttacker(G, playerId)) return false;
  const field = getPlayerField(G, playerId);
  const card = [...field.frontLine, ...field.energyLine].find((card) => card.gameCardId === cardId);
  const ability = getPrintedAbilities(card).find(
    (ability) => ability.id === abilityId || ability.id.startsWith(`${abilityId}-`),
  );
  if (!ability || (ability.timing !== 'onCombatPhaseEnd' && ability.timing !== 'onAttackEnd'))
    return false;
  return EffectResolver.canActivateAbility(G, ability, cardId, playerId);
}
