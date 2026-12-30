import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { finishLethalCombatDamage } from '../finishLethalCombatDamage';

export function handleResolvingLifeTriggers(
  G: GameState,
  _triggerPlayerId: string,
  _ctx?: ResolverContext,
): void {
  if (finishLethalCombatDamage(G)) return;

  // Life/impact triggers are drained by the top-of-loop interrupt check
  // in resolveCombatState. By the time we reach this handler, they have
  // all resolved. Advance to RESOLVING_END_TRIGGERS where onAttackEnd
  // abilities will be queued.
  G.combatState.impactFollowUp = undefined;
  G.combatState.phase = 'RESOLVING_END_TRIGGERS';
}
