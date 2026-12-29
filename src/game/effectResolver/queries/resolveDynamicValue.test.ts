import { describe, it, expect } from 'vitest';
import { resolveDynamicValue } from './resolveDynamicValue';
import { createTestCard } from '../../test/factories';

describe('resolveDynamicValue', () => {
  const mockCard = createTestCard({
    gameCardId: 'test-card',
    requiredEnergy: 3,
    power: 3000,
    apCost: 1,
  });

  it('resolves requiredEnergy correctly', () => {
    const result = resolveDynamicValue(mockCard, 'requiredEnergy', 500);
    expect(result).toBe(1500);
  });

  it('resolves power correctly', () => {
    const result = resolveDynamicValue(mockCard, 'power', 0.5);
    expect(result).toBe(1500);
  });

  it('resolves apCost correctly', () => {
    const result = resolveDynamicValue(mockCard, 'apCost', 1000);
    expect(result).toBe(1000);
  });

  it('handles missing requiredEnergy (defaults to 0)', () => {
    const result = resolveDynamicValue(createTestCard({ ...mockCard, requiredEnergy: 0 }), 'requiredEnergy', 500);
    expect(result).toBe(0);
  });

  it('handles missing power (defaults to 0)', () => {
    const result = resolveDynamicValue(createTestCard({ ...mockCard, power: 0 }), 'power', 0.5);
    expect(result).toBe(0);
  });

  it('handles missing apCost (defaults to 0)', () => {
    const result = resolveDynamicValue(createTestCard({ ...mockCard, apCost: 0 }), 'apCost', 1000);
    expect(result).toBe(0);
  });

  it('handles zero multiplier', () => {
    const result = resolveDynamicValue(mockCard, 'requiredEnergy', 0);
    expect(result).toBe(0);
  });

  it('rounds down using Math.floor', () => {
    const result = resolveDynamicValue(mockCard, 'requiredEnergy', 333.333);
    expect(result).toBe(999);
  });
});
