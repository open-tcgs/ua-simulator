import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';

export function getNormalPlayOrigin(
  G: GameState,
  playerId: string,
  cardId: string,
): 'hand' | 'removal' | undefined {
  const field = getPlayerField(G, playerId);
  if (field.hand.some((card) => card.gameCardId === cardId)) return 'hand';
  const card = field.removal.find((candidate) => candidate.gameCardId === cardId);
  return card && hasRemovalPlayPermission(G, playerId, card) ? 'removal' : undefined;
}

function hasRemovalPlayPermission(G: GameState, playerId: string, card: CardInstance): boolean {
  if (
    G.fieldEffects.some(
      (effect) =>
        effect.type === 'playPermission' &&
        effect.playerId === playerId &&
        effect.originZone === 'removal' &&
        effect.cardId === card.gameCardId,
    )
  )
    return true;

  for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    const providers = liveEffectAbilities(
      G,
      source,
      { playerId },
      {
        route: 'self',
        selectAbility: (ability) =>
          ability.timing === 'continuous' && ability.playPermission?.originZone === 'removal',
      },
    );
    for (const ability of providers) {
      const permission = ability.playPermission;
      if (!permission || (permission.restrictions.excludeRaid && hasPrintedRaid(card))) continue;
      if (
        matchesRestrictions(card, permission.restrictions, {
          G,
          playerId,
          sourceCardId: source.gameCardId,
          skipProtectionCheck: true,
        })
      )
        return true;
    }
  }
  return false;
}

function hasPrintedRaid(card: CardInstance): boolean {
  if (resolveCardDefinition(card).keywords?.raid) return true;
  return (resolveCardDefinition(card).raidTargets?.length ?? 0) > 0 || (resolveCardDefinition(card).raidTargetRestrictions?.length ?? 0) > 0;
}
