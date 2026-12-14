import type { CardAbility, CardInstance, GameState } from '@core-types';
import type { TriggerContext } from '../types';
import { fieldEffectSources, liveEffectProviders } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';

// A printed self-grant belongs to the character that meets its passive
// condition. Only the resulting attack ability can change source when borrowed.
export function printedSelfAttackGrants(
  G: GameState,
  card: CardInstance,
  playerId: string,
  context: TriggerContext,
): CardAbility[] {
  const grants: CardAbility[] = [];
  const providers = liveEffectProviders(
    G,
    card,
    { playerId, turnPlayerId: context.turnPlayerId },
    {
      route: 'self',
      printedOnly: true,
      conditionContext: context,
      selectAction: (a) =>
        a.type === 'gainAbility' &&
        a.target === 'self' &&
        !a.duration &&
        a.grantedAbility?.timing === 'onAttack',
    },
  );
  for (const { action } of providers) {
    if (action.type !== 'gainAbility' || !Array.isArray(action.grantedAbility?.actions)) continue;
    grants.push({
      ...action.grantedAbility,
      timing: 'onAttack',
      actions: action.grantedAbility.actions,
    });
  }
  return grants;
}

// Evaluate the field at attack declaration. Queue the result as an ability of
// the attacker, without copying a lasting grant onto the character.
export function passiveAttackGrants(
  G: GameState,
  attacker: CardInstance,
  context: TriggerContext,
): CardAbility[] {
  const { playerId, turnPlayerId, triggeringCardId } = context;
  if (!playerId || triggeringCardId !== attacker.gameCardId) return [];
  const grants = printedSelfAttackGrants(G, attacker, playerId, context);
  for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    const providers = liveEffectProviders(
      G,
      source,
      { playerId, turnPlayerId },
      {
        route: 'crossCard',
        conditionContext: context,
        selectAction: (a) =>
          a.type === 'gainAbility' &&
          a.target === 'all' &&
          !a.duration &&
          a.grantedAbility?.timing === 'onAttack',
      },
    );
    for (const { action, sourceCardId } of providers) {
      if (action.type !== 'gainAbility' || !Array.isArray(action.grantedAbility?.actions)) continue;
      if (
        !matchesRestrictions(attacker, action.restrictions, {
          G,
          playerId,
          turnPlayerId,
          sourceCardId,
          cardOwnerId: playerId,
          actionType: 'gainAbility',
          isAreaEffect: true,
        })
      )
        continue;
      const ability = action.grantedAbility;
      grants.push({
        ...ability,
        timing: 'onAttack',
        actions: action.grantedAbility.actions,
        id: `${ability.id}-from-${sourceCardId}-to-${attacker.gameCardId}`,
      });
    }
  }
  return grants;
}
