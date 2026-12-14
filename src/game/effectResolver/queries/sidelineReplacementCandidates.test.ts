import { describe, expect, it } from 'vitest';
import type { CardAbility } from '@core-types';
import type { CardRestrictions } from '../../../types/rules/restrictions';
import { getSidelineReplacementCandidate } from './sidelineReplacementCandidates';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';

const cause = {
  category: 'ability' as const,
  kind: 'directSideline' as const,
  sourcePlayerId: '0',
};

function replacementAbility(
  effectType: 'sidelineSourceInstead' | 'sidelineRaidBaseInstead',
  protectedRestrictions: CardRestrictions = {
    targetField: 'self',
    type: 'character',
    excludeName: 'Ace',
  },
) {
  const action = {
    type: 'replacementEffect' as const,
    effectType,
    departureDestinations: ['sidelined'] as const,
    excludeDepartureKinds: ['bpReductionToZero'] as const,
    protectedRestrictions,
    optional: true as const,
    ...(effectType === 'sidelineRaidBaseInstead'
      ? { onSuccess: { actions: [{ type: 'draw' as const, count: 1 as const }] } }
      : {}),
  } as CardAbility['actions'][number];
  return createTestAbility({
    id: `replacement-${effectType}`,
    timing: 'continuous',
    actions: [action],
  });
}

describe('sideline replacement candidate discovery', () => {
  it('finds a Front Line Ace source for another own field character', () => {
    const ace = createTestCard({
      gameCardId: 'ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead')],
    });
    const target = createTestCard({ gameCardId: 'target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });

    const candidate = getSidelineReplacementCandidate(
      G,
      target,
      { playerId: '0', zone: 'frontLine' },
      'sidelined',
      cause,
    );

    expect(candidate).toMatchObject({
      sourceCardId: 'ace',
      validReplacementCardIds: ['ace'],
      effectType: 'sidelineSourceInstead',
    });
  });

  it('uses the provider zone separately from the protected target zone', () => {
    const ace = createTestCard({
      gameCardId: 'ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead')],
    });
    const target = createTestCard({ gameCardId: 'energy-target', name: 'Other Character' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [ace], energyLine: [target] }),
    });

    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'energyLine' },
        'sidelined',
        cause,
      ),
    ).toMatchObject({ effectType: 'sidelineSourceInstead', sourceCardId: 'ace' });

    const energyAce = createTestCard({
      gameCardId: 'energy-ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead')],
    });
    G.playerField.frontLine = [target];
    G.playerField.energyLine = [energyAce];
    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toBeUndefined();
  });

  it('enforces protected zones and recursively accepts an anyOf own-field match', () => {
    const ace = createTestCard({
      gameCardId: 'zoned-ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead', { zones: ['energyLine'] })],
    });
    const frontTarget = createTestCard({ gameCardId: 'front-target', name: 'Other Character' });
    const energyTarget = createTestCard({ gameCardId: 'energy-target', name: 'Other Character' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [ace, frontTarget], energyLine: [energyTarget] }),
    });

    expect(
      getSidelineReplacementCandidate(
        G,
        frontTarget,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toBeUndefined();
    expect(
      getSidelineReplacementCandidate(
        G,
        energyTarget,
        { playerId: '0', zone: 'energyLine' },
        'sidelined',
        cause,
      ),
    ).toMatchObject({ sourceCardId: 'zoned-ace' });

    ace.abilities = [
      replacementAbility('sidelineSourceInstead', {
        anyOf: [{ zones: ['energyLine'] }, { zones: ['frontLine'], type: 'character' }],
      }),
    ];
    expect(
      getSidelineReplacementCandidate(
        G,
        frontTarget,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toMatchObject({ sourceCardId: 'zoned-ace' });
  });

  it('rejects a stale protected target that is no longer in the own field', () => {
    const ace = createTestCard({
      gameCardId: 'stale-ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead')],
    });
    const target = createTestCard({ gameCardId: 'stale-target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });
    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toBeDefined();
    G.playerField.frontLine = [ace];
    G.playerField.sidelined = [target];
    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toBeUndefined();
  });

  it('requires an active provider timing and an unprotected payment card', () => {
    const timedAbility = createTestAbility({
      id: 'timed-replacement',
      timing: 'duringYourTurn',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'sidelineSourceInstead',
          departureDestinations: ['sidelined'],
          excludeDepartureKinds: ['bpReductionToZero'],
          protectedRestrictions: { targetField: 'self', type: 'character', excludeName: 'Ace' },
          optional: true,
        },
      ],
    });
    const ace = createTestCard({
      gameCardId: 'timed-ace',
      name: 'Ace',
      abilities: [timedAbility],
      tempAbilities: [
        {
          id: 'payment-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['sideline'],
              sourceOwner: 'self',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    const target = createTestCard({ gameCardId: 'target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });

    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
        '1',
      ),
    ).toBeUndefined();
    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
        '0',
      ),
    ).toBeUndefined();
  });

  it('does not offer a source payment that its own mandatory departure prevention would replace', () => {
    const ace = createTestCard({
      gameCardId: 'preventing-ace',
      name: 'Ace',
      abilities: [
        replacementAbility('sidelineSourceInstead'),
        createTestAbility({
          id: 'does-not-leave',
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'doesNotLeaveInstead',
              departureCauses: ['ability'],
            },
          ],
        }),
      ],
    });
    const target = createTestCard({ gameCardId: 'prevented-target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });

    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toBeUndefined();
    expect(G.turnHistory.usedAbilities).not.toContain('does-not-leave');
  });

  it('does not let opponent-only prevention block an own replacement payment', () => {
    const ace = createTestCard({
      gameCardId: 'opponent-only-ace',
      name: 'Ace',
      abilities: [
        replacementAbility('sidelineSourceInstead'),
        createTestAbility({
          id: 'opponent-only-does-not-leave',
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'doesNotLeaveInstead',
              departureCauses: ['opponentAbility'],
            },
          ],
        }),
      ],
    });
    const target = createTestCard({ gameCardId: 'opponent-target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });

    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'frontLine' },
        'sidelined',
        cause,
      ),
    ).toMatchObject({ sourceCardId: ace.gameCardId });
  });

  it('rejects cost, BP-zero, Ace-target, and non-sideline departures', () => {
    const ace = createTestCard({
      gameCardId: 'ace',
      name: 'Ace',
      abilities: [replacementAbility('sidelineSourceInstead')],
    });
    const target = createTestCard({ gameCardId: 'target', name: 'Other Character' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [ace, target] }) });
    const source = { playerId: '0', zone: 'frontLine' };

    expect(
      getSidelineReplacementCandidate(G, target, source, 'sidelined', {
        ...cause,
        category: 'cost',
      }),
    ).toBeUndefined();
    expect(
      getSidelineReplacementCandidate(G, target, source, 'sidelined', {
        category: 'rule',
        kind: 'bpReductionToZero',
      }),
    ).toBeUndefined();
    expect(getSidelineReplacementCandidate(G, ace, source, 'sidelined', cause)).toBeUndefined();
    expect(getSidelineReplacementCandidate(G, target, source, 'hand', cause)).toBeUndefined();
  });

  it('returns the exact direct Raid base and rejects an absent base', () => {
    const base = createTestCard({ gameCardId: 'base' });
    const attachment = createTestCard({ gameCardId: 'attachment' });
    const blaze = createTestCard({
      gameCardId: 'blaze',
      name: 'Blaze',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base, attachment],
      abilities: [replacementAbility('sidelineRaidBaseInstead')],
    });
    const target = createTestCard({ gameCardId: 'target' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [blaze], energyLine: [target] }),
    });

    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'energyLine' },
        'sidelined',
        cause,
      ),
    ).toMatchObject({
      effectType: 'sidelineRaidBaseInstead',
      directRaidBaseCardId: 'base',
      validReplacementCardIds: ['base'],
    });

    blaze.isRaided = false;
    expect(
      getSidelineReplacementCandidate(
        G,
        target,
        { playerId: '0', zone: 'energyLine' },
        'sidelined',
        cause,
      ),
    ).toBeUndefined();
  });
});
