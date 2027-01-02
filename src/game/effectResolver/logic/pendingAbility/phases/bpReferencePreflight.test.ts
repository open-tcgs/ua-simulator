import { describe, expect, it } from 'vitest';
import type { CardAbility, CardCondition, PendingAbility } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../../../test/factories';
import { handleIteratingActions } from './iterateActions';

describe('conditional BP reference preflight', () => {
  it.each([
    { type: 'handCount', operator: '>=', value: 2 },
    { type: 'revealedEnergyComparison', lookId: 'mine', otherLookId: 'theirs', operator: '>' },
  ] as const)('does not offer a BP modifier after $type fails', (guard) => {
    const { G, pending } = setup(guard, false, [1]);
    const reference = G.activeResolution!.savedBpReferences!.hand;
    expect(handleIteratingActions(G, pending, '0', 1)).toBeUndefined();
    expect(G.activeResolution).toBeUndefined();
    expect(G.playerField.hand).toHaveLength(1);
    expect(reference.decidedModifierIds).toEqual([]);
    expect(reference.resolvedBp).toBe(3000);
  });

  it.each([3000, 4000])(
    'only asks for energy if the completed %i BP reference passes',
    (resolvedBp) => {
      const { G, pending } = setup(
        { type: 'revealedEnergyComparison', lookId: 'mine', otherLookId: 'theirs', operator: '>' },
        true,
        [1, 5],
      );
      G.activeResolution!.savedBpReferences!.hand.resolvedBp = resolvedBp;
      const result = handleIteratingActions(G, pending, '0', 1);
      if (resolvedBp === 3000) {
        expect(result).toBeUndefined();
        expect(G.activeResolution).toBeUndefined();
      } else {
        expect(result).toMatchObject({
          status: 'WAITING_FOR_INPUT',
          stage: 'chooseScalar',
          playerId: '0',
        });
        expect(G.activeResolution?.scalarChoice?.options).toEqual([1, 5]);
      }
      expect(G.playerField.hand).toHaveLength(1);
    },
  );

  it.each([4000, 4001])(
    'asks for energy only if the unfinished %i BP guard passes after preparation',
    (minimumBp) => {
      const { G, pending } = setup(
        { type: 'revealedEnergyComparison', lookId: 'mine', otherLookId: 'theirs', operator: '>' },
        false,
        [1, 5],
        false,
        minimumBp,
      );
      const reference = G.activeResolution!.savedBpReferences!.hand;
      const result = handleIteratingActions(G, pending, '0', 1);
      expect(reference).toMatchObject({ resolvedBp: 4000, complete: true });
      if (minimumBp === 4000) {
        expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'chooseScalar' });
      } else {
        expect(result).toBeUndefined();
        expect(G.activeResolution).toBeUndefined();
      }
    },
  );

  it('rechecks energy overrides after a mandatory BP modifier completes the reference', () => {
    const comparison = {
      type: 'revealedEnergyComparison',
      lookId: 'mine',
      otherLookId: 'theirs',
      operator: '>',
    } as const;
    const { G, pending } = setup(comparison, false, [1, 5], false);
    pending.ability.actions = [
      {
        type: 'modifyBP',
        target: 'self',
        amount: -1000,
        restrictions: { dynamicBpMax: { source: 'savedBpReference', resultKey: 'hand' } },
        conditionalValue: [
          {
            value: 1000,
            conditions: [comparison, { type: 'bpMin', value: 4000, savedBpReferenceKey: 'hand' }],
          },
        ],
      },
    ];
    expect(handleIteratingActions(G, pending, '0', 1)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'chooseScalar',
      playerId: '0',
    });
    expect(G.activeResolution?.savedBpReferences?.hand).toMatchObject({
      resolvedBp: 4000,
      complete: true,
    });
    expect(G.activeResolution?.scalarChoice?.options).toEqual([1, 5]);
  });

  it.each([4000, 4001])(
    'asks for energy only if the priority %i BP override fails after mandatory preparation',
    (minimumBp) => {
      const comparison = {
        type: 'revealedEnergyComparison',
        lookId: 'mine',
        otherLookId: 'theirs',
        operator: '>',
      } as const;
      const { G, pending } = setup(comparison, false, [1, 5], false);
      const reference = G.activeResolution!.savedBpReferences!.hand;
      pending.ability.actions = [
        {
          type: 'modifyBP',
          target: 'self',
          amount: -1000,
          restrictions: { dynamicBpMax: { source: 'savedBpReference', resultKey: 'hand' } },
          conditionalValue: [
            { value: 1000, conditions: [comparison] },
            {
              value: 2000,
              conditions: [{ type: 'bpMin', value: minimumBp, savedBpReferenceKey: 'hand' }],
            },
          ],
        },
      ];
      const result = handleIteratingActions(G, pending, '0', 1);
      expect(reference).toMatchObject({ resolvedBp: 4000, complete: true });
      if (minimumBp === 4000) {
        expect(result).toBeUndefined();
        expect(G.activeResolution).toBeUndefined();
        expect(G.fieldEffects).toContainEqual(
          expect.objectContaining({ attribute: 'bp', targetCardId: 'source', amount: 2000 }),
        );
      } else {
        expect(result).toMatchObject({
          status: 'WAITING_FOR_INPUT',
          stage: 'chooseScalar',
          playerId: '0',
        });
        expect(G.activeResolution?.scalarChoice?.options).toEqual([1, 5]);
      }
    },
  );
});

function setup(
  guard: CardCondition,
  complete: boolean,
  energies: number[],
  optional = true,
  minimumBp = 4000,
) {
  const source = createTestCard({ gameCardId: 'source' });
  const modifier = createTestCard({
    gameCardId: 'modifier',
    abilities: [
      {
        id: 'modifier-bp',
        timing: 'continuous',
        actions: [],
        bpReferenceModifier: {
          amount: 1000,
          optional,
          referenceRestrictions: { type: 'character', zones: ['hand'] },
        },
      },
    ],
  });
  const ability: CardAbility = {
    id: 'conditional-reference',
    timing: 'activateMain',
    actions: [
      {
        type: 'draw',
        count: 1,
        conditions: [guard, { type: 'bpMin', value: minimumBp, savedBpReferenceKey: 'hand' }],
      },
    ],
  };
  const pending: PendingAbility = { playerId: '0', sourceCardId: source.gameCardId, ability };
  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [source, modifier],
      hand: [createTestCard({ gameCardId: 'hand-card', power: 3000 })],
    }),
    pendingAbilities: [pending],
    activeResolution: {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: source.gameCardId,
      actionIndex: 0,
      ability,
      deckWindows: {
        mine: publicWindow('mine', '0', ...energies),
        theirs: publicWindow('theirs', '1', 4),
      },
      savedBpReferences: {
        hand: {
          cardId: 'hand-card',
          ownerId: '0',
          originalZone: 'hand',
          unmodifiedBp: 3000,
          resolvedBp: 3000,
          decidedModifierIds: [],
          complete,
        },
      },
    },
  });
  return { G, pending };
}

function publicWindow(lookId: string, ownerId: string, ...energies: number[]) {
  return {
    lookId,
    visibility: 'reveal' as const,
    sourceZone: 'deck' as const,
    cards: [],
    exposedCardIds: [],
    selectedCards: [],
    selectedCardIds: [],
    selectedCount: 0,
    remainingCardIds: [],
    orderedBucketResults: [],
    revealResult: {
      cardIds: [lookId],
      topCardReference: {
        cardId: lookId,
        ownerId,
        batchId: Number(ownerId) + 1,
        sourceZone: 'deck',
        requiredEnergyProfiles: energies.map((requiredEnergy) => ({
          color: 'yellow' as const,
          requiredEnergy,
        })),
      },
    },
  };
}
