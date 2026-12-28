import { getSelfAttackWinGrantInstanceId } from '../../../types/card/abilityIdentity';
import { getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { CardAbility, CardInstance, GameState } from '@core-types';

/**
 * Mutator to record that an ability has been used.
 * Handles both per-card 'oncePerTurn' and global 'namedOPT' limits.
 */
export function markAbilityUsed(G: GameState, ability: CardAbility, playerId: string): void {
  if (ability.oncePerTurn) {
    G.turnHistory.usedAbilities.push(ability.id);
  }
  const key = ability.namedTurnLimit?.key ?? ability.namedOPT;
  if (key) {
    G.turnHistory.usedNamedAbilities.push(`${playerId}:${key}`);
  }
}

/**
 * Clears per-card 'oncePerTurn' usage records for a card instance (e.g. when tucked
 * under a Raid or promoted back onto the field via de-Raid). Does NOT clear
 * player-wide 'namedOPT' records in `usedNamedAbilities`.
 */
export function clearCardUsedAbilities(
  G: GameState,
  card: Pick<CardInstance, 'gameCardId' | 'abilities' | 'tempAbilities'>,
): void {
  const used = G.turnHistory?.usedAbilities;
  if (!used?.length) return;
  const abilityIds = getPrintedUsageIds(card);
  for (const ability of card.tempAbilities ?? []) abilityIds.add(ability.id);
  if (abilityIds.size === 0) return;
  G.turnHistory.usedAbilities = used.filter((id) => !abilityIds.has(id));
}

function getPrintedUsageIds(card: Pick<CardInstance, 'gameCardId' | 'abilities'>): Set<string> {
  const abilityIds = new Set<string>();
  for (const ability of getPrintedAbilities(card)) {
    abilityIds.add(ability.id);
    for (const action of ability.actions ?? []) {
      if (
        action.type === 'gainAbility' &&
        action.target === 'self' &&
        !action.duration &&
        action.grantedAbility?.timing === 'onAttackWin'
      ) {
        abilityIds.add(getSelfAttackWinGrantInstanceId(card.gameCardId, action.grantedAbility.id));
      }
    }
  }
  return abilityIds;
}
