import { describe, expect, it } from 'vitest';
import { FieldEffect } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { matchesFieldEffectTarget } from './matchesFieldEffectTarget';

function restrictionEffect(
  overrides: Partial<
    Extract<FieldEffect, { type: 'keywordRemoval'; targetMode: 'restriction' }>
  > = {},
) {
  return {
    type: 'keywordRemoval',
    targetMode: 'restriction',
    keyword: 'nullifyImpact',
    targetRestrictions: { targetField: 'opponent', zones: ['frontLine'] },
    sourceCardId: 'event-source',
    playerId: '0',
    duration: 'turn',
    ...overrides,
  } satisfies Extract<FieldEffect, { type: 'keywordRemoval'; targetMode: 'restriction' }>;
}

describe('matchesFieldEffectTarget', () => {
  it('matches restriction-mode effects relative to the effect creator', () => {
    const G = createTestGameState();
    const opponent = createTestCard({ gameCardId: 'opponent-card' });
    const self = createTestCard({ gameCardId: 'self-card' });
    G.playerField.frontLine = [self];
    G.playerTwoField.frontLine = [opponent];

    const effect = restrictionEffect();

    expect(matchesFieldEffectTarget(G, opponent, effect)).toBe(true);
    expect(matchesFieldEffectTarget(G, self, effect)).toBe(false);
  });

  it('honors current zone for restriction-mode effects', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target-card' });
    G.playerTwoField.energyLine = [target];

    expect(matchesFieldEffectTarget(G, target, restrictionEffect())).toBe(false);
    expect(
      matchesFieldEffectTarget(
        G,
        target,
        restrictionEffect({
          targetRestrictions: { targetField: 'opponent', zones: ['energyLine'] },
        }),
      ),
    ).toBe(true);
  });

  it('applies restriction-mode effects to cards that enter matching zones later', () => {
    const G = createTestGameState();
    const entering = createTestCard({ gameCardId: 'entering-card' });
    const effect = restrictionEffect();

    expect(matchesFieldEffectTarget(G, entering, effect)).toBe(false);

    G.playerTwoField.frontLine = [entering];
    expect(matchesFieldEffectTarget(G, entering, effect)).toBe(true);
  });

  it('limits snapshot-mode effects to listed card ids', () => {
    const G = createTestGameState();
    const listed = createTestCard({ gameCardId: 'listed-card' });
    const unlisted = createTestCard({ gameCardId: 'unlisted-card' });
    G.playerTwoField.frontLine = [listed, unlisted];
    const effect = {
      type: 'keywordRemoval',
      targetMode: 'snapshot',
      keyword: 'nullifyImpact',
      targetCardIds: ['listed-card'],
      targetRestrictions: { targetField: 'opponent', zones: ['frontLine'] },
      sourceCardId: 'event-source',
      playerId: '0',
      duration: 'turn',
    } satisfies Extract<FieldEffect, { type: 'keywordRemoval'; targetMode: 'snapshot' }>;

    expect(matchesFieldEffectTarget(G, listed, effect)).toBe(true);
    expect(matchesFieldEffectTarget(G, unlisted, effect)).toBe(false);
  });
});
