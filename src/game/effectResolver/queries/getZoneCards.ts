import { CardInstance, Field, FieldZone } from '@core-types';
/**
 * Safely access cards in a specific field zone without 'as any' casting.
 */
const zoneMap: Record<FieldZone, (f: Field) => CardInstance[]> = {
  frontLine: (f) => f.frontLine,
  energyLine: (f) => f.energyLine,
  sidelined: (f) => f.sidelined,
  hand: (f) => f.hand,
  life: (f) => f.life,
  deck: (f) => f.deck,
  removal: (f) => f.removal,
};

function isFieldZone(zone: string): zone is FieldZone {
  return zone in zoneMap;
}

export function getZoneCards(field: Field, zone: string): CardInstance[] {
  if (!isFieldZone(zone)) return [];
  return zoneMap[zone](field) || [];
}
