import { Operator } from '@core-types';

export function compare(a: number, operator: Operator | string | undefined, b: unknown): boolean {
  const bVal = b as number;
  switch (operator) {
    case '>':
      return a > bVal;
    case '>=':
      return a >= bVal;
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return a < bVal;
    case '<=':
      return a <= bVal;
    default:
      return true;
  }
}
