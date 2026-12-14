import { Field } from '../../types';
import { updateApAvailable } from './ap';

export function payAp(field: Field, amount: number = 1): boolean {
  if (amount <= 0) return true;
  let paid = 0;
  for (const card of field.apLine) {
    if (card.isAvailable && !card.isUsed) {
      card.isUsed = true;
      paid++;
      if (paid >= amount) {
        break;
      }
    }
  }

  // Update available AP count
  updateApAvailable(field);

  return paid >= amount;
}
