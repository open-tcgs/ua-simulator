import { describe, expect, it } from 'vitest';
import type { CardAbility, PendingAbility } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../../../test/factories';
import { handleIteratingActions } from './iterateActions';

describe('conditional BP reference preflight', () => {
  it.each([
    { type: 'handCount', operator: '>=', value: 2 },
    { type: 'revealedEnergyComparison', lookId: 'mine', otherLookId: 'theirs', operator: '>' },
  ] as const)('does not offer a BP modifier after $type fails', (guard) => {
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
            optional: true,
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
          conditions: [guard, { type: 'bpMin', value: 4000, savedBpReferenceKey: 'hand' }],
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
        deckWindows: { mine: publicWindow('mine', '0', 1), theirs: publicWindow('theirs', '1', 4) },
        savedBpReferences: {
          hand: {
            cardId: 'hand-card',
            ownerId: '0',
            originalZone: 'hand',
            unmodifiedBp: 3000,
            resolvedBp: 3000,
            decidedModifierIds: [],
            complete: false,
          },
        },
      },
    });
    const reference = G.activeResolution!.savedBpReferences!.hand;
    expect(handleIteratingActions(G, pending, '0', 1)).toBeUndefined();
    expect(G.activeResolution).toBeUndefined();
    expect(G.playerField.hand).toHaveLength(1);
    expect(reference.decidedModifierIds).toEqual([]);
    expect(reference.resolvedBp).toBe(3000);
  });
});

function publicWindow(lookId: string, ownerId: string, requiredEnergy: number) {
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
        requiredEnergyProfiles: [{ color: 'yellow' as const, requiredEnergy }],
      },
    },
  };
}
