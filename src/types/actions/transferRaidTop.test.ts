import { describe, expect, it } from 'vitest';
import { EffectActionSchema } from './schemas';

describe('direct Raid-top transfer schema', () => {
  it('admits the closed one-host selection action', () => {
    expect(
      EffectActionSchema.safeParse({ type: 'transferRaidTop', target: 'choice', count: 1 }).success,
    ).toBe(true);
  });
  it.each([
    { target: 'self' },
    { target: 'opponentChoice' },
    { target: 'choice', count: 2 },
    { target: 'choice', destinationZone: 'hand' },
    { target: 'choice', markDestinationRaided: true },
  ])('rejects unsupported transfer composition %j', (fields) => {
    expect(EffectActionSchema.safeParse({ type: 'transferRaidTop', ...fields }).success).toBe(
      false,
    );
  });
});
