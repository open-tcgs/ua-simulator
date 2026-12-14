import { describe, expect, it } from 'vitest';
import { CardConditionSchema } from '..';

describe('zoneCheck countReference schema', () => {
  it('accepts a front-line capacity reference', () => {
    const result = CardConditionSchema.safeParse({
      type: 'zoneCheck',
      value: 'frontLine',
      operator: '<',
      countReference: 'frontLineLimit',
    });

    expect(result.success).toBe(true);
  });

  it('rejects a capacity reference combined with a fixed count', () => {
    const result = CardConditionSchema.safeParse({
      type: 'zoneCheck',
      value: 'frontLine',
      operator: '<',
      count: 4,
      countReference: 'frontLineLimit',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a capacity reference for another zone', () => {
    const result = CardConditionSchema.safeParse({
      type: 'zoneCheck',
      value: 'energyLine',
      operator: '<',
      countReference: 'frontLineLimit',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a capacity reference with a historical zone property', () => {
    const result = CardConditionSchema.safeParse({
      type: 'zoneCheck',
      value: 'frontLine',
      checkProperty: 'previousZone',
      countReference: 'frontLineLimit',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a capacity reference with restrictions', () => {
    const result = CardConditionSchema.safeParse({
      type: 'zoneCheck',
      value: 'frontLine',
      restrictions: { color: ['red'] },
      countReference: 'frontLineLimit',
    });

    expect(result.success).toBe(false);
  });
});
