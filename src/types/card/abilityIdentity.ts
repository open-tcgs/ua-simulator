/**
 * Derive the existing printed ability instance ID from its owning card and
 * definition. The index preserves the legacy fallback for an unnamed ability.
 */
export function getAbilityInstanceId(
  gameCardId: string,
  abilityId: string | undefined,
  abilityIndex: number,
): string {
  return `${abilityId || `ability-${abilityIndex}`}-${gameCardId}`;
}
