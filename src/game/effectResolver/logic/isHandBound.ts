import { EffectAction } from '@core-types';
/**
 * Checks if a set of actions contains a 'hand-bound' movement for the source card itself.
 * Hand-bound actions are:
 * - playCard (target self)
 * - raid (the action target is the character being raided, not the source card)
 * - moveToZone (destination hand, target self)
 */
export function isHandBound(actions: EffectAction[]): boolean {
  return actions.some(
    (a) =>
      (a.type === 'playCard' && a.target === 'self') ||
      a.type === 'raid' ||
      (a.type === 'moveToZone' && a.destinationZone === 'hand' && a.target === 'self'),
  );
}
