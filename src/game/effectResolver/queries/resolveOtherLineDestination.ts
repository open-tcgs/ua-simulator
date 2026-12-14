import type { ActionZones } from '@core-types';

export function resolveOtherLineDestination(
  destinationZone: ActionZones,
  sourceZone: string,
): ActionZones {
  if (destinationZone !== 'otherLine') return destinationZone;
  if (sourceZone === 'frontLine') return 'energyLine';
  if (sourceZone === 'energyLine') return 'frontLine';
  return 'sidelined';
}
