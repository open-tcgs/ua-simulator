import { Field } from '@core-types';
export function getUnitFromLine(index: number, line: 'frontLine' | 'energyLine', field: Field) {
  return field[line][index];
}
