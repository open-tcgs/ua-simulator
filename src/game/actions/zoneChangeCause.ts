import { ActionZones, MoveGroupedCardsAction, ZoneChangeCause } from '@core-types';
import { ResolverContext } from '../effectResolver/types';

function isNormalPlayCleanup(
  ctx: ResolverContext | undefined,
  targetCardId: string | undefined,
  sourceCardId: string,
): boolean {
  if (!ctx || targetCardId !== sourceCardId) return false;
  return ctx.triggerContext?.zoneChangeCause?.kind === 'normalPlayCleanup';
}

function resolveSourceAbilityId(ctx?: ResolverContext): string | undefined {
  if (!ctx) return undefined;
  return ctx.sourceAbilityId || ctx.triggerContext?.specificAbilityId;
}

export function buildAbilityMoveCause(
  targetZone: ActionZones | MoveGroupedCardsAction['destinationZone'],
  sourceCardId: string,
  movementBatchId: string,
  ctx?: ResolverContext,
  targetCardId?: string,
): ZoneChangeCause {
  if (isNormalPlayCleanup(ctx, targetCardId, sourceCardId)) {
    return ctx!.triggerContext!.zoneChangeCause!;
  }
  return {
    category: 'ability',
    kind: targetZone === 'sidelined' ? 'directSideline' : undefined,
    timing: ctx ? ctx.sourceTiming : undefined,
    sourceCardId,
    sourcePlayerId: ctx ? ctx.resolvingPlayerId : undefined,
    sourceAbilityId: resolveSourceAbilityId(ctx),
    movementBatchId,
  };
}
