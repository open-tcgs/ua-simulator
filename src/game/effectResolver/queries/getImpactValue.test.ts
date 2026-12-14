import { describe, expect, it } from 'vitest';
import { createTestCard } from '../../test/factories';
import { getImpactValue } from './getImpactValue';

describe('getImpactValue', () => {
  it('returns 0 when card has no impact or impact+ keywords', () => {
    const card = createTestCard({
      keywords: {},
      tempKeywords: {},
    });
    expect(getImpactValue(card)).toBe(0);
  });

  it('returns impact value when card has base impact keyword', () => {
    const card = createTestCard({
      keywords: {
        impact: { name: 'impact', value: 1 },
      },
      tempKeywords: {},
    });
    expect(getImpactValue(card)).toBe(1);
  });

  it('returns impact value when card has temp impact keyword', () => {
    const card = createTestCard({
      keywords: {},
      tempKeywords: {
        impact: { name: 'impact', value: 1 },
      },
    });
    expect(getImpactValue(card)).toBe(1);
  });

  it('returns impact+ value when card has only temp impact+ keyword', () => {
    const card = createTestCard({
      keywords: {},
      tempKeywords: {
        'impact+': { name: 'impact+', value: 1 },
      },
    });
    expect(getImpactValue(card)).toBe(1);
  });

  it('sums impact and temp impact+ keywords correctly (additive)', () => {
    const card = createTestCard({
      keywords: {
        impact: { name: 'impact', value: 1 },
      },
      tempKeywords: {
        'impact+': { name: 'impact+', value: 1 },
      },
    });
    expect(getImpactValue(card)).toBe(2);
  });

  it('sums multiple impact+ keyword values correctly if accumulated', () => {
    const card = createTestCard({
      keywords: {
        impact: { name: 'impact', value: 1 },
      },
      tempKeywords: {
        'impact+': { name: 'impact+', value: 2 },
      },
    });
    expect(getImpactValue(card)).toBe(3);
  });
});
