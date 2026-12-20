import { describe, expect, it } from 'vitest';
import { SuppressAbilitiesActionSchema } from '../../types/actions/suppressAbilities';
import {
  removePassiveFieldEffectsForSource,
  syncPassiveStatModifierFieldEffects,
} from '../effectResolver/passiveFieldEffects/sync';
import { getActiveBpStatModifierAmount } from '../effectResolver/passiveFieldEffects/statModifier';
import { getFrontLineLimit } from '../effectResolver/queries/getFrontLineLimit';
import { isAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import { createTestCard, createTestGameState } from '../test/factories';
import { suppressAbilitiesHandler } from './suppressAbilities';

const liveSuppression = SuppressAbilitiesActionSchema.parse({
  type: 'suppressAbilities',
  target: 'all',
  targetMode: 'liveField',
  duration: 'turn',
  suppressedTimings: ['duringYourTurn'],
  restrictions: { name: 'SampleCI SampleCJ', type: 'character' },
});

describe('turn-long live field ability suppression', () => {
  it('rejects target, duration, owner and zone combinations outside the live field contract', () => {
    for (const options of [
      { target: 'choice' },
      { duration: 'permanent' },
      { suppressedTimings: ['onAttack'] },
      { suppressedTimings: [] },
      { restrictions: { targetField: 'opponent' } },
      { restrictions: { zones: ['hand'] } },
    ]) {
      expect(
        SuppressAbilitiesActionSchema.safeParse({ ...liveSuppression, ...options }).success,
      ).toBe(false);
    }
  });

  it.each([
    { hasEffectiveKeyword: 'impact' },
    { bpMin: 3000 },
    { anyOf: [{ name: 'SampleCI SampleCJ' }, { bpMax: 3000 }] },
  ])(
    'rejects unsupported live selectors while accepting instance selectors (%j)',
    (restrictions) => {
      expect(
        SuppressAbilitiesActionSchema.safeParse({ ...liveSuppression, restrictions }).success,
      ).toBe(false);
      expect(
        SuppressAbilitiesActionSchema.safeParse({
          ...liveSuppression,
          targetMode: undefined,
          restrictions,
        }).success,
      ).toBe(true);
    },
  );

  it('stops gained front-line and BP effects but leaves continuous effects active', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      name: 'SampleCI SampleCJ',
      tempAbilities: [
        {
          id: 'gained-during-your-turn',
          timing: 'duringYourTurn',
          actions: [
            { type: 'modifyFrontLineLimit', amount: 1 },
            { type: 'modifyBP', target: 'all', amount: 1000 },
          ],
        },
        {
          id: 'gained-continuous',
          timing: 'continuous',
          actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
        },
      ],
    });
    const ally = createTestCard({ gameCardId: 'ally' });
    G.playerField.frontLine = [source, ally];
    syncPassiveStatModifierFieldEffects(G, source, '0');

    expect(getFrontLineLimit(G, '0')).toBe(5);
    expect(getActiveBpStatModifierAmount(G, ally, '0')).toBe(1500);

    suppressAbilitiesHandler(G, liveSuppression, 'source', '0', 0);

    expect(getFrontLineLimit(G, '0')).toBe(4);
    expect(getActiveBpStatModifierAmount(G, ally, '0')).toBe(500);
  });

  it('turns off a suppression aura on a matching source without disabling the resolved turn effect', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      name: 'SampleCI SampleCJ',
      abilities: [
        {
          id: 'suppress-opponents',
          timing: 'duringYourTurn',
          actions: [{ type: 'suppressAbilities', target: 'opponentAll' }],
        },
      ],
    });
    const opponent = createTestCard({ gameCardId: 'opponent' });
    G.playerField.frontLine = [source];
    G.playerTwoField!.frontLine = [opponent];
    syncPassiveStatModifierFieldEffects(G, source, '0');

    expect(isAbilitySuppressed(opponent, 'continuous', G)).toBe(true);

    suppressAbilitiesHandler(G, liveSuppression, 'source', '0', 0);

    expect(isAbilitySuppressed(source, source.abilities[0]!, G)).toBe(true);
    expect(isAbilitySuppressed(opponent, 'continuous', G)).toBe(false);
  });

  it('follows matching field entries and name changes for one owner and survives source cleanup', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', name: 'SampleCI SampleCJ' });
    const existing = createTestCard({ gameCardId: 'existing', name: 'SampleCI SampleCJ' });
    const later = createTestCard({ gameCardId: 'later', name: 'SampleCI SampleCJ' });
    const mimic = createTestCard({ gameCardId: 'mimic', name: 'Other character' });
    const opponent = createTestCard({ gameCardId: 'opponent', name: 'SampleCI SampleCJ' });
    G.playerField.frontLine = [source, existing];
    G.playerField.hand = [later];
    G.playerField.energyLine = [mimic];
    G.playerTwoField!.frontLine = [opponent];

    suppressAbilitiesHandler(G, liveSuppression, 'source', '0', 0);

    expect(isAbilitySuppressed(existing, 'duringYourTurn', G)).toBe(true);
    expect(isAbilitySuppressed(existing, 'onAttack', G)).toBe(false);
    expect(isAbilitySuppressed(later, 'duringYourTurn', G)).toBe(false);
    expect(isAbilitySuppressed(opponent, 'duringYourTurn', G)).toBe(false);
    expect(isAbilitySuppressed(mimic, 'duringYourTurn', G)).toBe(false);

    mimic.abilities = [
      {
        id: 'change-name',
        timing: 'continuous',
        actions: [],
        nameReplacement: { name: 'SampleCI SampleCJ' },
      },
    ];
    expect(isAbilitySuppressed(mimic, 'duringYourTurn', G)).toBe(true);
    mimic.abilities = [];
    expect(isAbilitySuppressed(mimic, 'duringYourTurn', G)).toBe(false);

    syncPassiveStatModifierFieldEffects(G, source, '0');
    G.playerField.frontLine = [existing];
    removePassiveFieldEffectsForSource(G, 'source');
    G.playerField.hand = [];
    G.playerField.energyLine = [later];

    expect(isAbilitySuppressed(existing, 'duringYourTurn', G)).toBe(true);
    expect(isAbilitySuppressed(later, 'duringYourTurn', G)).toBe(true);
  });

  it('preserves instance-scoped suppression when the live field mode is omitted', () => {
    const G = createTestGameState();
    const existing = createTestCard({ gameCardId: 'existing', name: 'SampleCI SampleCJ' });
    const later = createTestCard({ gameCardId: 'later', name: 'SampleCI SampleCJ' });
    G.playerField.frontLine = [existing];
    suppressAbilitiesHandler(G, { ...liveSuppression, targetMode: undefined }, 'existing', '0', 0);
    G.playerField.frontLine.push(later);
    expect(isAbilitySuppressed(existing, 'duringYourTurn', G)).toBe(true);
    expect(isAbilitySuppressed(later, 'duringYourTurn', G)).toBe(false);
  });
});
