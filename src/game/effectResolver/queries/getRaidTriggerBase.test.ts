import { describe, expect, it } from 'vitest';
import { createTestCard } from '../../test/factories';
import { getRaidTriggerBase } from './getRaidTriggerBase';

describe('getRaidTriggerBase', () => {
  it('uses the field character for a normal Raid', () => {
    const base = createTestCard({ gameCardId: 'base' });
    expect(getRaidTriggerBase(base)).toBe(base);
  });

  it('uses the exact original base for stepped Raid, excluding the tucked top and other attachments', () => {
    const base = createTestCard({ gameCardId: 'base', visibility: 'public' });
    const target = createTestCard({
      gameCardId: 'old-top',
      isRaided: true,
      raidedCard: base.gameCardId,
      cardsUnder: [
        createTestCard({ gameCardId: 'soul', visibility: 'private' }),
        base,
        createTestCard({ gameCardId: 'other', visibility: 'public' }),
      ],
    });
    expect(getRaidTriggerBase(target)).toBe(base);
  });

  it('preserves the target when there is no recorded base', () => {
    const target = createTestCard({ gameCardId: 'target', isRaided: true, cardsUnder: [] });
    expect(getRaidTriggerBase(target)).toBe(target);
    expect(getRaidTriggerBase()).toBeUndefined();
  });
});
