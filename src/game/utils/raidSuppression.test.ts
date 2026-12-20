import { describe, expect, it } from 'vitest';
import { createTestCard } from '../test/factories';
import { isRaidTargetMatch } from './raid';

describe('suppression of granted Raid targets', () => {
  const grant = {
    id: 'grant',
    timing: 'continuous' as const,
    actions: [{ type: 'replacementEffect' as const, effectType: 'raidTarget' as const }],
  };
  const source = createTestCard({ name: 'SampleBE', raidTargets: ['SampleCC'] });

  for (const [label, target] of [
    ['blanket', createTestCard({ abilitiesSuppressed: true })],
    ['continuous timing', createTestCard({ suppressedTimings: ['continuous'] })],
    [
      'lasting effect',
      createTestCard({ suppressionEffects: [{ duration: 'untilStartOfNextTurn', playerId: '0' }] }),
    ],
  ] as const) {
    it(`ignores a ${label}-suppressed grant but preserves printed Raid matches`, () => {
      target.name = 'SampleEB';
      target.abilities = [grant];
      expect(isRaidTargetMatch(source, target)).toBe(false);
      expect(isRaidTargetMatch(createTestCard({ raidTargets: ['SampleEB'] }), target)).toBe(true);
    });
  }

  it('allows the grant when only an unrelated timing is suppressed', () => {
    const target = createTestCard({
      name: 'SampleEB',
      suppressedTimings: ['onPlayed'],
      abilities: [grant],
    });
    expect(isRaidTargetMatch(source, target)).toBe(true);
  });
});
