import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { causeRestrictionHandler } from './causeRestriction';
import { CardCondition } from '@core-types';

describe('causeRestrictionHandler', () => {
  it('should return true if causeCardId matches restrictions', () => {
    const G = createTestGameState();
    const causeCard = createTestCard({ gameCardId: 'cause-id', name: 'SampleAK SampleAL' });
    G.playerField.frontLine = [causeCard]; // Put it somewhere findCardById can find it

    const condition: CardCondition = {
      type: 'causeRestriction',
      causeRestriction: { name: 'SampleAK SampleAL' },
    };

    const result = causeRestrictionHandler(G, condition, 'source-id', '0', {
      playerId: '0',
      causeCardId: 'cause-id',
    });

    expect(result).toBe(true);
  });

  it('should return false if causeCardId does not match restrictions', () => {
    const G = createTestGameState();
    const causeCard = createTestCard({ gameCardId: 'cause-id', name: 'Other Card' });
    G.playerField.frontLine = [causeCard];

    const condition: CardCondition = {
      type: 'causeRestriction',
      causeRestriction: { name: 'SampleAK SampleAL' },
    };

    const result = causeRestrictionHandler(G, condition, 'source-id', '0', {
      playerId: '0',
      causeCardId: 'cause-id',
    });

    expect(result).toBe(false);
  });

  it('should return false if causeCardId is missing from context', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'causeRestriction',
      causeRestriction: { name: 'SampleAK SampleAL' },
    };

    const result = causeRestrictionHandler(G, condition, 'source-id', '0', {
      playerId: '0',
    });

    expect(result).toBe(false);
  });
  it.each([true, false])(
    'compares cause identity with the ability source (same source: %s)',
    (same) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source' });
      const other = createTestCard({ gameCardId: 'other' });
      G.playerField.removal = [source, other];
      const condition: CardCondition = {
        type: 'causeRestriction',
        causeRestriction: { isSource: true, targetField: 'self' },
      };

      expect(
        causeRestrictionHandler(G, condition, 'source', '0', {
          playerId: '0',
          causeCardId: same ? 'source' : 'other',
        }),
      ).toBe(same);
    },
  );
});
