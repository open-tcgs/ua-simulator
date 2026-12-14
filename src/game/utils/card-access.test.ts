import { describe, expect, it } from 'vitest';
import {
  getCardDefinitionId,
  getCardInstanceId,
  isSameCardDefinition,
  isSameCardInstance,
} from './card-access';
import { matchesName } from './card-utils';

describe('card access adapters', () => {
  const definitionA = {
    cardNumber: 'UE01BT/ABC-1-001',
    name: 'Hero A',
    aliases: ['Alias A'],
  };

  const definitionB = {
    cardNumber: 'UE01BT/ABC-1-002',
    name: 'Hero B',
    aliases: ['Alias B'],
  };

  const instanceA = { gameCardId: 'instance-a' };
  const instanceB = { gameCardId: 'instance-b' };

  it('returns stable definition and instance identifiers', () => {
    expect(getCardDefinitionId(definitionA)).toBe('UE01BT/ABC-1-001');
    expect(getCardInstanceId(instanceA)).toBe('instance-a');
  });

  it('compares definition identity independently from instance identity', () => {
    expect(isSameCardDefinition(definitionA, definitionA)).toBe(true);
    expect(isSameCardDefinition(definitionA, definitionB)).toBe(false);

    expect(isSameCardInstance(instanceA, instanceA)).toBe(true);
    expect(isSameCardInstance(instanceA, instanceB)).toBe(false);
  });

  it('allows definition-like selectors such as matchesName', () => {
    expect(matchesName(definitionA, 'Hero A')).toBe(true);
    expect(matchesName(definitionA, 'UE01BT/ABC-1-001')).toBe(true);
    expect(matchesName(definitionA, 'Alias A')).toBe(true);
    expect(matchesName(definitionA, 'Not A Match')).toBe(false);
  });
});
