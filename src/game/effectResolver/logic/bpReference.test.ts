import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { SavedBpReference } from '../../../types/gameState/resolution/bpReference';
import { describe, expect, it } from 'vitest';
import type { Card, CardInstance, EffectAction } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { resolveDynamicBp } from '../queries/resolveDynamicBp';
import { prepareBpReference, resolveBpReferenceDecision } from './bpReference';

const REFERENCE_KEY = 'revealed-bp';

function reference(overrides: Partial<SavedBpReference> = {}): SavedBpReference {
  return {
    cardId: 'revealed-card',
    ownerId: '0',
    originalZone: 'hand',
    unmodifiedBp: 3000,
    resolvedBp: 3000,
    decidedModifierIds: [],
    complete: false,
    ...overrides,
  };
}

function targetAction(resultKey = REFERENCE_KEY): EffectAction {
  return {
    type: 'sideline',
    target: 'opponentChoice',
    restrictions: {
      dynamicBpMax: { source: 'savedBpReference', resultKey },
    },
  };
}

function modifierCard(
  gameCardId: string,
  abilityId: string,
  modifier: { amount: number; optional?: boolean },
  conditions?: Card['abilities'][number]['conditions'],
) {
  return createTestCard({
    gameCardId,
    abilities: [
      {
        id: abilityId,
        timing: 'continuous',
        conditions,
        actions: [],
        bpReferenceModifier: {
          ...modifier,
          referenceRestrictions: { type: 'character' },
        },
      },
    ],
  });
}

function stateWith(
  sources: CardInstance[],
  savedReference: SavedBpReference = reference(),
  cardOverrides: Partial<Card> = {},
) {
  const card = createTestCard({
    gameCardId: savedReference.cardId,
    type: 'character',
    power: 3000,
    ...cardOverrides,
  });
  return createTestGameState({
    playerField: createTestField({ frontLine: sources, hand: [card] }),
    activeResolution: {
      playerId: '0',
      actionIndex: 4,
      savedBpReferences: { [REFERENCE_KEY]: savedReference },
      resolutionDecision: { decisionId: 'decision-1', revision: 0 },
    },
  });
}

describe('bp reference resolution', () => {
  it('offers an optional modifier and applies it only when accepted', () => {
    const G = stateWith([
      modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true }),
    ]);
    const active = G.activeResolution!;

    expect(prepareBpReference(G, targetAction(), '0')).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(active.pendingBpReferenceDecision).toMatchObject({
      resultKey: REFERENCE_KEY,
      actionIndex: 4,
      modifierId: 'crusch:crusch-reference',
      amount: 1000,
      playerId: '0',
    });
    expect(active.savedBpReferences?.[REFERENCE_KEY]?.resolvedBp).toBe(3000);

    expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);
    expect(active.savedBpReferences?.[REFERENCE_KEY]).toMatchObject({
      resolvedBp: 4000,
      decidedModifierIds: ['crusch:crusch-reference'],
      complete: false,
    });
    expect(active.pendingBpReferenceDecision).toBeUndefined();
    expect(active.resolutionDecision?.revision).toBe(2);
    expect(resolveCardDefinition(G.playerField.hand[0]!).power).toBe(3000);
  });

  it('keeps the unadjusted threshold when the optional modifier is declined', () => {
    const G = stateWith([
      modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true }),
    ]);

    prepareBpReference(G, targetAction(), '0');
    expect(resolveBpReferenceDecision(G, '0', false)).toBe(true);
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]).toMatchObject({
      resolvedBp: 3000,
      decidedModifierIds: ['crusch:crusch-reference'],
      complete: false,
    });
  });

  it('refuses a decision from the wrong owner or for a stale action index', () => {
    const G = stateWith([
      modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true }),
    ]);
    prepareBpReference(G, targetAction(), '0');

    expect(resolveBpReferenceDecision(G, '1', true)).toBe(false);
    expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);

    const stale = stateWith([
      modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true }),
    ]);
    prepareBpReference(stale, targetAction(), '0');
    stale.activeResolution!.actionIndex = 5;
    expect(resolveBpReferenceDecision(stale, '0', true)).toBe(false);
    expect(stale.activeResolution?.pendingBpReferenceDecision).toBeDefined();
  });

  it('refuses to modify a reference owned by another player', () => {
    const G = stateWith(
      [modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true })],
      reference({ ownerId: '1' }),
    );

    expect(prepareBpReference(G, targetAction(), '0')).toBeUndefined();
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]?.complete).toBe(true);
    expect(G.activeResolution?.pendingBpReferenceDecision).toBeUndefined();
  });

  it('ignores suppressed and condition-failing modifiers', () => {
    const suppressed = modifierCard('suppressed', 'suppressed-reference', { amount: 1000 });
    suppressed.abilitiesSuppressed = true;
    const wrongZone = modifierCard('wrong-zone', 'wrong-zone-reference', { amount: 1000 }, [
      { type: 'zoneCheck', value: 'energyLine' },
    ]);
    const G = stateWith([suppressed, wrongZone]);

    expect(prepareBpReference(G, targetAction(), '0')).toBeUndefined();
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]).toMatchObject({
      resolvedBp: 3000,
      decidedModifierIds: [],
      complete: true,
    });
  });

  it('decides each applicable modifier once, including across repeated preparation passes', () => {
    const G = stateWith([
      modifierCard('crusch-a', 'reference-a', { amount: 500 }),
      modifierCard('crusch-b', 'reference-b', { amount: 1000, optional: true }),
    ]);

    expect(prepareBpReference(G, targetAction(), '0')).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]).toMatchObject({
      resolvedBp: 3500,
      decidedModifierIds: ['crusch-a:reference-a'],
      complete: false,
    });
    expect(G.activeResolution?.pendingBpReferenceDecision?.modifierId).toBe('crusch-b:reference-b');

    expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);
    expect(prepareBpReference(G, targetAction(), '0')).toBeUndefined();
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]).toMatchObject({
      resolvedBp: 4500,
      decidedModifierIds: ['crusch-a:reference-a', 'crusch-b:reference-b'],
      complete: true,
    });
  });

  it('keeps dynamic BP lookup pure and does not create a prompt', () => {
    const G = stateWith([
      modifierCard('crusch', 'crusch-reference', { amount: 1000, optional: true }),
    ]);

    expect(resolveDynamicBp(G, '0', { source: 'savedBpReference', resultKey: REFERENCE_KEY })).toBe(
      3000,
    );
    expect(G.activeResolution?.pendingBpReferenceDecision).toBeUndefined();
    expect(G.activeResolution?.savedBpReferences?.[REFERENCE_KEY]?.complete).toBe(false);
  });
});
