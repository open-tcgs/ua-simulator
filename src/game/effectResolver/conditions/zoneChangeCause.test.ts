import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { CardCondition } from '@core-types';
import { TriggerContext } from '../types';
import { zoneChangeCauseHandler } from './zoneChangeCause';

describe('Condition: zoneChangeCause', () => {
  it('matches the exact category', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'zoneChangeCause', value: { category: 'battle' } };
    const context: TriggerContext = {
      playerId: '0',
      zoneChangeCause: { category: 'battle', kind: 'battleDefeat' },
    };

    expect(zoneChangeCauseHandler(G, condition, 'source-id', '0', context)).toBe(true);
  });

  it('matches category and kind together', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'zoneChangeCause',
      value: { category: 'ability', kind: 'directSideline' },
    };
    const context: TriggerContext = {
      playerId: '0',
      zoneChangeCause: { category: 'ability', kind: 'directSideline' },
    };

    expect(zoneChangeCauseHandler(G, condition, 'source-id', '0', context)).toBe(true);
  });

  it('supports anyOf matching branches', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'zoneChangeCause',
      value: {
        anyOf: [{ category: 'battle' }, { category: 'ability', kind: 'directSideline' }],
      },
    };
    const context: TriggerContext = {
      playerId: '0',
      zoneChangeCause: { category: 'ability', kind: 'directSideline' },
    };

    expect(zoneChangeCauseHandler(G, condition, 'source-id', '0', context)).toBe(true);
  });

  it('does not match a different cause kind', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'zoneChangeCause',
      value: { category: 'ability', kind: 'directSideline' },
    };
    const context: TriggerContext = {
      playerId: '0',
      zoneChangeCause: { category: 'rule', kind: 'bpReductionToZero' },
    };

    expect(zoneChangeCauseHandler(G, condition, 'source-id', '0', context)).toBe(false);
  });
});
