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

/** A printed passive attack-win grant belongs to the card that receives it. */
export function getSelfAttackWinGrantInstanceId(gameCardId: string, abilityId: string): string {
  return `${abilityId}-self-attack-win-${gameCardId}`;
}
