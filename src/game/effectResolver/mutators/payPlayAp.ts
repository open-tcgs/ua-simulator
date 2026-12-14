import type { Field } from '@core-types';
import { payAp } from '../../atoms';

export function payPlayAp(field: Field, amount: number): boolean {
  const available = field.apLine.filter((card) => card.isAvailable && !card.isUsed).length;
  return amount <= available && payAp(field, amount);
}
