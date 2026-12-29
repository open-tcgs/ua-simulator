import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../../../../types/actions/publicTypes';
import { createTestCard, createTestGameState } from '../../../test';
import { cancelFieldReplacement, replaceFieldCard } from './placementOrchestration';
import { resolvePendingAbilityQueue } from '../pendingAbility/resolvePendingAbilityQueue';

describe('field replacement cancellation and pending resolution', () => {
  it('rejects cancelling an interrupted field move replacement', () => {
    const source = createTestCard({ gameCardId: 'source-card' });
    const ability: CardAbility = {
      id: 'raid-follow-up-move',
      timing: 'onPlayed',
      actions: [
        { type: 'switchState', target: 'self', state: 'active' },
        { type: 'moveToZone', target: 'self', destinationZone: 'frontLine' },
        {
          type: 'draw',
          targetPlayer: 'self',
          count: 1,
          executeIfCount: { operator: '==', value: 0 },
        },
      ],
    };
    const base = createTestGameState();
    const G = createTestGameState({
      playerField: {
        ...base.playerField,
        energyLine: [source],
        frontLine: Array.from({ length: 4 }, (_, index) =>
          createTestCard({ gameCardId: `front-${index}` }),
        ),
      },
      pendingAbilities: [{ playerId: '0', sourceCardId: source.gameCardId, ability }],
      activeResolution: {
        playerId: '0',
        sourceCardId: source.gameCardId,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
        ability,
        lastActionResultCount: 0,
      },
    });
    const pendingResult = resolvePendingAbilityQueue(G, '0');
    expect(pendingResult).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(G.activeResolution?.actionIndex).toBe(1);
    const beforeCancel = structuredClone(G);

    expect(cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision)).toBe('INVALID_MOVE');
    expect(G).toEqual(beforeCancel);
  });

  it('does not skip a following action when the pending play was already advanced', () => {
    const source = createTestCard({ gameCardId: 'already-advanced-source' });
    const pendingCard = createTestCard({ gameCardId: 'already-advanced-pending' });
    const ability: CardAbility = {
      id: 'already-advanced-follow-up',
      timing: 'onPlayed',
      actions: [
        { type: 'switchState', target: 'self', state: 'active' },
        { type: 'draw', targetPlayer: 'self', count: 1 },
      ],
    };
    const G = createTestGameState({
      pendingAbilities: [{ playerId: '0', sourceCardId: source.gameCardId, ability }],
      activeResolution: {
        playerId: '0',
        sourceCardId: source.gameCardId,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 1,
        ability,
        lastActionResultCount: 1,
      },
      pendingPlayCard: {
        cardId: pendingCard.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'frontLine',
        resolutionDecision: { decisionId: 'already-advanced', revision: 0 },
      },
    });
    G.playerField.hand = [pendingCard];
    const handBefore = G.playerField.hand.length;

    const result = cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision);

    expect(result).toMatchObject({ status: 'COMPLETE', playerId: '0' });
    expect(G.playerField.hand).toHaveLength(handBefore + 1);
  });

  it('runs the following count-one action once after a successful replacement', () => {
    const source = createTestCard({ gameCardId: 'successful-source' });
    const ability: CardAbility = {
      id: 'successful-follow-up',
      timing: 'onPlayed',
      actions: [
        { type: 'switchState', target: 'self', state: 'active' },
        { type: 'moveToZone', target: 'self', destinationZone: 'frontLine' },
        {
          type: 'draw',
          targetPlayer: 'self',
          count: 1,
          executeIfCount: { operator: '==', value: 1 },
        },
      ],
    };
    const base = createTestGameState();
    const G = createTestGameState({
      playerField: {
        ...base.playerField,
        energyLine: [source],
        frontLine: Array.from({ length: 4 }, (_, index) =>
          createTestCard({ gameCardId: `success-front-${index}` }),
        ),
      },
      pendingAbilities: [{ playerId: '0', sourceCardId: source.gameCardId, ability }],
      activeResolution: {
        playerId: '0',
        sourceCardId: source.gameCardId,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
        ability,
        lastActionResultCount: 0,
      },
    });
    const handBefore = G.playerField.hand.length;
    const pendingResult = resolvePendingAbilityQueue(G, '0');
    expect(pendingResult).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });

    const result = replaceFieldCard(G, 'success-front-0', G.pendingPlayCard!.resolutionDecision);

    expect(result).toMatchObject({ status: 'COMPLETE', playerId: '0' });
    expect(G.playerField.hand).toHaveLength(handBefore + 1);
    expect(G.activeResolution).toBeUndefined();
  });
});
