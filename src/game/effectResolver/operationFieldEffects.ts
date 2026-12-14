import type { FieldEffect, GameState } from '@core-types';
import { resolvedFieldEffects } from './resolvedFieldEffects';

type OperationEffectKind =
  | 'bpRangeModifier'
  | 'bpReferenceModifier'
  | 'choiceSelectionModeOverride'
  | 'costReplacement';
type OperationEffect<T extends OperationEffectKind> = Extract<FieldEffect, { type: T }>;
type LimitedOperationEffect = OperationEffect<'bpRangeModifier' | 'choiceSelectionModeOverride'>;

export function getOperationFieldEffects<T extends OperationEffectKind>(
  G: GameState,
  type: T,
  playerId: string,
): OperationEffect<T>[] {
  const effects: OperationEffect<T>[] = [];
  for (const effect of resolvedFieldEffects(G, type)) {
    if ('playerId' in effect && effect.playerId === playerId) effects.push(effect);
  }
  return effects;
}

export function hasOperationEffectUses(effect: LimitedOperationEffect): boolean {
  return effect.useLimit === 'unlimited' || (effect.useLimit ?? 1) > 0;
}

export function allocateOperationEffectId(G: GameState, prefix: string): string {
  let sequence = 1;
  const ids = new Set(G.fieldEffects.flatMap((effect) => ('id' in effect ? [effect.id] : [])));
  ids.add(G.activeResolution?.pendingChoiceConversionEffectId);
  for (const id of G.activeResolution?.pendingBpRangeUse?.effectIds ?? []) ids.add(id);
  while (ids.has(`${prefix}:${sequence}`)) sequence++;
  return `${prefix}:${sequence}`;
}

/** Commit a quoted use against the shared field-effect store. Legacy range records
 * implicitly have one use. A modal grant with no limit remains available. */
export function consumeOperationEffectUses(
  G: GameState,
  quotedEffects: readonly LimitedOperationEffect[],
): void {
  if (quotedEffects.length === 0) return;
  const quoted = new Set<FieldEffect>(quotedEffects);
  G.fieldEffects = G.fieldEffects.flatMap<FieldEffect>((effect) => {
    if (effect.type !== 'bpRangeModifier' && effect.type !== 'choiceSelectionModeOverride') {
      return [effect];
    }
    if (!quoted.has(effect) || effect.useLimit === 'unlimited') return [effect];
    const uses = effect.useLimit ?? (effect.type === 'bpRangeModifier' ? 1 : undefined);
    if (uses === undefined) return [effect];
    return uses > 1 ? [{ ...effect, useLimit: uses - 1 }] : [];
  });
}
