import { describe, expect, it } from 'vitest';
import { handleIteratingActions } from '../effectResolver/logic/pendingAbility/phases/iterateActions';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { saveBpReferenceHandler } from './saveBpReference';
import { addBpReferenceModifierHandler } from './addBpReferenceModifier';
import {
  prepareBpReference,
  prepareBpReferenceConditions,
  resolveBpReferenceDecision,
} from '../effectResolver/logic/bpReference';
import { lastMovedCardMatchHandler } from '../effectResolver/conditions/lastMovedCardMatch';

function referenceState(playerId = '0') {
  const card = createTestCard({
    gameCardId: 'event',
    type: 'event',
    power: 0,
    abilities: [
      {
        id: 'identity',
        timing: 'continuous',
        actions: [],
        revealedReference: { sourceZone: 'hand', effectiveType: 'character', baseBp: 4000 },
      },
    ],
  });
  return createTestGameState({
    playerField: createTestField({ hand: [card] }),
    lastPublicReveal: { cardId: 'event', playerId, sourceCardId: 'tree', timestamp: 1 },
    activeResolution: {
      playerId: '0',
      sourceCardId: 'tree',
      lastMovedCardId: 'event',
      actionIndex: 2,
    },
  });
}

describe('contextual BP references', () => {
  it('captures character/4000 only for an own hand reveal and leaves the event unchanged', () => {
    const G = referenceState();
    saveBpReferenceHandler(G, { type: 'saveBpReference', resultKey: 'bp' }, 'tree', '0', 1);
    expect(G.activeResolution?.savedBpReferences?.bp).toMatchObject({
      effectiveType: 'character',
      resolvedBp: 4000,
    });
    expect(
      lastMovedCardMatchHandler(
        G,
        {
          type: 'lastMovedCardMatch',
          savedBpReferenceKey: 'bp',
          restrictions: { type: 'character', bpMin: 4000 },
        },
        'tree',
        '0',
      ),
    ).toBe(true);
    expect(G.playerField.hand[0]).toMatchObject({ type: 'event', power: 0 });
    const wrong = referenceState('1');
    saveBpReferenceHandler(wrong, { type: 'saveBpReference', resultKey: 'bp' }, 'tree', '0', 1);
    expect(wrong.activeResolution?.savedBpReferences?.bp.resolvedBp).toBe(0);
  });

  it('keeps distinct event modifiers, independent decisions and fresh decisions on the next reference', () => {
    const G = referenceState();
    const modifier = {
      type: 'addBpReferenceModifier' as const,
      amount: 1000,
      optional: true,
      duration: 'turn' as const,
      referenceRestrictions: { type: 'character' as const, zones: ['hand' as const] },
    };
    addBpReferenceModifierHandler(G, modifier, 'event-source', '0');
    addBpReferenceModifierHandler(G, modifier, 'event-source', '0');
    addBpReferenceModifierHandler(G, modifier, 'opponent-source', '1');
    const action = {
      type: 'sideline' as const,
      target: 'choice' as const,
      restrictions: { dynamicBpMax: { source: 'savedBpReference' as const, resultKey: 'bp' } },
    };
    const active = G.activeResolution!;
    for (let iteration = 0; iteration < 2; iteration++) {
      saveBpReferenceHandler(G, { type: 'saveBpReference', resultKey: 'bp' }, 'tree', '0', 1);
      expect(prepareBpReference(G, action, '0')?.status).toBe('WAITING_FOR_INPUT');
      const first = active.pendingBpReferenceDecision?.modifierId;
      prepareBpReference(G, action, '0');
      expect(active.pendingBpReferenceDecision?.modifierId).toBe(first);
      expect(resolveBpReferenceDecision(G, '1', true)).toBe(false);
      expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);
      prepareBpReference(G, action, '0');
      expect(active.pendingBpReferenceDecision?.modifierId).not.toBe(first);
      expect(resolveBpReferenceDecision(G, '0', false)).toBe(true);
      expect(prepareBpReference(G, action, '0')).toBeUndefined();
      expect(active.savedBpReferences?.bp).toMatchObject({ complete: true, resolvedBp: 5000 });
    }
  });
  it('does not apply hand-only effects or reference conditions to a field snapshot', () => {
    const card = createTestCard({ gameCardId: 'field-character', type: 'character', power: 3000 });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [card] }),
      activeResolution: { playerId: '0', lastMovedCardId: card.gameCardId, actionIndex: 0 },
    });
    saveBpReferenceHandler(G, { type: 'saveBpReference', resultKey: 'bp' }, 'source', '0', 1);
    addBpReferenceModifierHandler(
      G,
      {
        type: 'addBpReferenceModifier',
        amount: 1000,
        duration: 'turn',
        optional: true,
        referenceRestrictions: { type: 'character', zones: ['hand'] },
      },
      'event',
      '0',
    );
    const action = {
      type: 'sideline' as const,
      target: 'choice' as const,
      restrictions: { dynamicBpMax: { source: 'savedBpReference' as const, resultKey: 'bp' } },
    };
    expect(prepareBpReference(G, action, '0')).toBeUndefined();
    expect(G.activeResolution?.savedBpReferences?.bp.resolvedBp).toBe(3000);
    expect(
      lastMovedCardMatchHandler(
        G,
        {
          type: 'lastMovedCardMatch',
          savedBpReferenceKey: 'bp',
          restrictions: { anyOf: [{ zones: ['hand'], type: 'character' }] },
        },
        'source',
        '0',
      ),
    ).toBe(false);
  });

  it('decides adjustments before a saved-reference lastMovedCardMatch BP comparison', () => {
    const G = referenceState();
    saveBpReferenceHandler(G, { type: 'saveBpReference', resultKey: 'bp' }, 'tree', '0', 1);
    addBpReferenceModifierHandler(
      G,
      {
        type: 'addBpReferenceModifier',
        amount: 1000,
        optional: true,
        duration: 'turn',
        referenceRestrictions: { zones: ['hand'], type: 'character' },
      },
      'event',
      '0',
    );
    const condition = {
      type: 'lastMovedCardMatch' as const,
      savedBpReferenceKey: 'bp',
      restrictions: { bpMin: 5000 },
    };
    const action = { type: 'draw' as const, count: 1, conditions: [condition] };
    expect(prepareBpReferenceConditions(G, action, '0')?.status).toBe('WAITING_FOR_INPUT');
    expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);
    expect(prepareBpReferenceConditions(G, action, '0')).toBeUndefined();
    expect(lastMovedCardMatchHandler(G, condition, 'tree', '0')).toBe(true);
  });
  it('offers the reference adjustment before the full action condition and then executes once', () => {
    const G = referenceState();
    G.playerField.deck = [createTestCard({ gameCardId: 'reward' })];
    saveBpReferenceHandler(G, { type: 'saveBpReference', resultKey: 'bp' }, 'tree', '0', 1);
    addBpReferenceModifierHandler(
      G,
      {
        type: 'addBpReferenceModifier',
        amount: 1000,
        optional: true,
        duration: 'turn',
        referenceRestrictions: { zones: ['hand'], type: 'character' },
      },
      'event',
      '0',
    );
    const ability = {
      id: 'reference-draw',
      timing: 'onPlayed' as const,
      actions: [
        {
          type: 'draw' as const,
          count: 1,
          conditions: [
            {
              type: 'lastMovedCardMatch' as const,
              savedBpReferenceKey: 'bp',
              restrictions: { bpMin: 5000 },
            },
          ],
        },
      ],
    };
    const pending = { ability, playerId: '0', sourceCardId: 'tree' };
    G.pendingAbilities = [pending];
    Object.assign(G.activeResolution!, {
      ability,
      pendingActions: ability.actions,
      actionIndex: 0,
      phase: 'ITERATING_ACTIONS',
    });
    expect(handleIteratingActions(G, pending, '0', 1)?.status).toBe('WAITING_FOR_INPUT');
    expect(G.playerField.deck).toHaveLength(1);
    expect(resolveBpReferenceDecision(G, '0', true)).toBe(true);
    handleIteratingActions(G, pending, '0', 1);
    expect(G.playerField.hand.filter((card) => card.gameCardId === 'reward')).toHaveLength(1);
    expect(G.pendingAbilities).toHaveLength(0);
  });
});
