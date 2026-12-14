/** True for source-local modifiers, not already-materialized saved Raid triggers. */
export function isSourceRaidPolicy(ability: unknown): boolean {
  if (!ability || typeof ability !== 'object' || !('timing' in ability)) return false;
  return (
    ability.timing === 'continuous' &&
    'raidPolicy' in ability &&
    ability.raidPolicy === 'mandatoryIfAble' &&
    (!('triggerType' in ability) || ability.triggerType === undefined)
  );
}
