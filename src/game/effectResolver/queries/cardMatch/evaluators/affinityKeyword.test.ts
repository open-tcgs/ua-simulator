import { describe, expect, it } from 'vitest';
import { createTestCard } from '../../../../test/factories';
import { checkKeywordRestrictions } from './affinityKeyword';

describe('hasEffectiveKeywordValue restrictions', () => {
  it('matches the exact effective keyword value while preserving name-only matching', () => {
    const damageTwo = createTestCard({ keywords: { damageX: { name: 'damageX', value: 2 } } });
    const damageThree = createTestCard({ keywords: { damageX: { name: 'damageX', value: 3 } } });

    expect(
      checkKeywordRestrictions(
        damageTwo,
        { hasEffectiveKeyword: 'damageX', hasEffectiveKeywordValue: 2 },
        {},
      ),
    ).toBe(true);
    expect(
      checkKeywordRestrictions(
        damageThree,
        { hasEffectiveKeyword: 'damageX', hasEffectiveKeywordValue: 2 },
        {},
      ),
    ).toBe(false);
    expect(checkKeywordRestrictions(damageThree, { hasEffectiveKeyword: 'damageX' }, {})).toBe(
      true,
    );
  });

  it('accounts for temporary keyword gains and removals through the live query', () => {
    const card = createTestCard({
      keywords: { damageX: { name: 'damageX', value: 2 } },
      tempKeywords: { damageX: { name: 'damageX', value: 1 } },
    });
    expect(
      checkKeywordRestrictions(
        card,
        { hasEffectiveKeyword: 'damageX', hasEffectiveKeywordValue: 3 },
        {},
      ),
    ).toBe(true);
    card.abilitiesSuppressed = true;
    expect(
      checkKeywordRestrictions(
        card,
        { hasEffectiveKeyword: 'damageX', hasEffectiveKeywordValue: 1 },
        {},
      ),
    ).toBe(false);
  });
});
