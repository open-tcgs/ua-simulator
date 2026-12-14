import type { FieldEffect, GameState } from '@core-types';

/** Traverse one resolved record family in its settlement order. */
export function* resolvedFieldEffects<Type extends FieldEffect['type']>(
  G: GameState,
  type: Type,
): Iterable<Extract<FieldEffect, { type: Type }>> {
  const matchesType = (effect: FieldEffect): effect is Extract<FieldEffect, { type: Type }> =>
    effect.type === type;
  for (const effect of G.fieldEffects ?? []) {
    if (matchesType(effect)) yield effect;
  }
}

export function someResolvedFieldEffect<Type extends FieldEffect['type']>(
  G: GameState,
  type: Type,
  matches: (effect: Extract<FieldEffect, { type: Type }>) => boolean,
): boolean {
  for (const effect of resolvedFieldEffects(G, type)) {
    if (matches(effect)) return true;
  }
  return false;
}

/** Remove only records expired by the owning committed boundary. */
export function clearResolvedFieldEffects(
  G: GameState,
  expires: (effect: FieldEffect) => boolean,
): void {
  const firstExpired = G.fieldEffects.findIndex(expires);
  if (firstExpired < 0) return;
  G.fieldEffects = G.fieldEffects.filter(
    (effect, index) => index < firstExpired || (index > firstExpired && !expires(effect)),
  );
}
