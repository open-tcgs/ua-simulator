import { describe, expect, it } from 'vitest';
import { createTestCard } from '../../test/factories';
import { getEffectiveCardColors } from './getEffectiveCardColors';

describe('getEffectiveCardColors', () => {
  it('returns the printed color for ordinary cards', () => {
    expect(getEffectiveCardColors(createTestCard({ color: 'green' }))).toEqual(['green']);
  });

  it('returns every canonical color for intrinsic all-color cards', () => {
    expect(
      getEffectiveCardColors(
        createTestCard({
          color: 'yellow',
          intrinsicColorIdentity: { colors: 'all', requiredEnergyColors: 'all' },
        }),
      ),
    ).toEqual(['yellow', 'green', 'purple', 'red', 'blue']);
  });
});
