import { describe, expect, it } from 'vitest';
import type { MovedToZoneEvent } from '../../../types/gameEvent/movedToZone';
import { CardRestrictionsSchema } from '../../../types/rules/restrictions/schema';
import { createTestCard, createTestGameState } from '../../test/factories';
import { checkCardMatch } from './cardMatch/pipeline';

const restriction = CardRestrictionsSchema.parse({
  movedThisTurn: { betweenLines: true, excludePhase: 'movement' },
});

describe('movedThisTurn restriction', () => {
  it.each([
    [{}, true, true],
    [{ from: 'frontLine', to: 'energyLine' }, true, true],
    [{ cardId: 'other' }, false, false],
    [{ from: 'hand' }, false, false],
    [{ from: 'frontLine' }, false, false],
    [{ phase: 'movement' }, false, true],
    [{ zoneChangeCause: { category: 'rule' } }, false, true],
  ] satisfies [Partial<MovedToZoneEvent>, boolean, boolean][])(
    'evaluates %j with and without excluding movement phase',
    (overrides, outsideMovement, anyPhase) => {
      const G = createTestGameState();
      G.turnHistory.events.push({
        type: 'movedToZone',
        cardId: 'target',
        playerId: '0',
        from: 'energyLine',
        to: 'frontLine',
        phase: 'main',
        ...overrides,
      });
      const target = createTestCard({ gameCardId: 'target' });
      expect(checkCardMatch(target, restriction, { G })).toBe(outsideMovement);
      expect(checkCardMatch(target, { movedThisTurn: { betweenLines: true } }, { G })).toBe(
        anyPhase,
      );
      expect(checkCardMatch(target, restriction)).toBe(false);
    },
  );

  it('rejects unsupported movement shapes', () => {
    expect(CardRestrictionsSchema.safeParse({ movedThisTurn: true }).success).toBe(false);
    expect(
      CardRestrictionsSchema.safeParse({
        movedThisTurn: { betweenLines: true, excludePhase: 'main' },
      }).success,
    ).toBe(false);
  });
});
