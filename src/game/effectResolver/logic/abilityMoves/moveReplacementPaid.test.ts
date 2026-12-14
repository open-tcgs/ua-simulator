import { describe, expect, it } from 'vitest';
import type { CardAbility, GameState } from '@core-types';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../../test/factories';
import { moveCard } from '../../mutators/moveCard';
import { acceptMoveReplacement, declineMoveReplacement } from './moveReplacement';

function paidAction(
  effectType: 'sidelineSourceInstead' | 'sidelineRaidBaseInstead',
): CardAbility['actions'][number] {
  return {
    type: 'replacementEffect',
    effectType,
    departureDestinations: ['sidelined'],
    excludeDepartureKinds: ['bpReductionToZero'],
    protectedRestrictions: { targetField: 'self', type: 'character', excludeName: 'Ace' },
    optional: true,
    ...(effectType === 'sidelineRaidBaseInstead'
      ? { onSuccess: { actions: [{ type: 'draw', count: 1 }] } }
      : {}),
  } as CardAbility['actions'][number];
}

function createPaidResolution(
  effectType: 'sidelineSourceInstead' | 'sidelineRaidBaseInstead' = 'sidelineSourceInstead',
) {
  const payment = createTestCard({ gameCardId: 'ace', name: 'Ace' });
  const protectedCard = createTestCard({ gameCardId: 'protected' });
  const ability = createTestAbility({
    id: `paid-${effectType}`,
    timing: 'continuous',
    oncePerTurn: true,
    actions: [paidAction(effectType)],
  });
  payment.abilities = [ability];
  const field = createTestField({ frontLine: [payment, protectedCard] });
  const G = createTestGameState({ playerField: field });
  G.activeResolution = { playerId: '0', turnPlayerId: '0' };
  moveCard(G, protectedCard.gameCardId, 'sidelined', 'effect-source', undefined, {
    category: 'ability',
    kind: 'directSideline',
    sourcePlayerId: '0',
    sourceCardId: 'effect-source',
  });
  return { G, payment, protectedCard, ability };
}

describe('paid sideline replacement decisions', () => {
  it('accepts the exact source payment, rescues the target, and spends OPT once', () => {
    const { G, payment, protectedCard, ability } = createPaidResolution();
    const decision = G.activeResolution?.resolutionDecision;

    const result = acceptMoveReplacement(G, '0', payment.gameCardId, decision);

    expect(result).not.toBe('INVALID_MOVE');
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['ace']);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual([
      protectedCard.gameCardId,
    ]);
    expect(G.turnHistory.usedAbilities).toContain(ability.id);
    expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
  });

  it('declines by moving the original exactly once and does not spend OPT', () => {
    const { G, protectedCard, ability } = createPaidResolution();

    const result = declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);

    expect(result).not.toBe('INVALID_MOVE');
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
      protectedCard.gameCardId,
    ]);
    expect(G.turnHistory.usedAbilities).not.toContain(ability.id);
    expect(
      G.turnHistory.events.filter(
        (event) => event.type === 'sidelined' && event.cardId === protectedCard.gameCardId,
      ),
    ).toHaveLength(1);
  });

  it.each([
    [
      'wrong card',
      (G: GameState) =>
        acceptMoveReplacement(G, '0', 'forged', G.activeResolution?.resolutionDecision),
    ],
    [
      'wrong player',
      (G: GameState) =>
        acceptMoveReplacement(G, '1', 'ace', G.activeResolution?.resolutionDecision),
    ],
    [
      'stale token',
      (G: GameState) => acceptMoveReplacement(G, '0', 'ace', { decisionId: 'stale', revision: 0 }),
    ],
  ])('rejects %s without mutating the pending replacement', (_label, attempt) => {
    const { G } = createPaidResolution();
    const before = structuredClone(G);
    const result = attempt(G);

    expect(result).toBe('INVALID_MOVE');
    expect(G).toEqual(before);
  });

  it('rejects acceptance while payment is already in progress without mutation', () => {
    const { G } = createPaidResolution();
    G.activeResolution!.pendingMoveReplacement!.phase = 'paying';
    const before = structuredClone(G);

    expect(acceptMoveReplacement(G, '0', 'ace', G.activeResolution?.resolutionDecision)).toBe(
      'INVALID_MOVE',
    );
    expect(G).toEqual(before);
  });

  it('replays the original exactly once when a legacy paid offer lacks the captured provider', () => {
    const { G, payment, protectedCard, ability } = createPaidResolution();
    const active = G.activeResolution!;
    const pending = active.pendingMoveReplacement!;
    delete pending.phase;
    delete pending.replacement.providerAbility;
    delete pending.bypassReplacementSourceIds;
    const decision = active.resolutionDecision;

    expect(acceptMoveReplacement(G, '0', payment.gameCardId, decision)).not.toBe('INVALID_MOVE');
    expect(acceptMoveReplacement(G, '0', payment.gameCardId, decision)).toBe('INVALID_MOVE');
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain(payment.gameCardId);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
      protectedCard.gameCardId,
    ]);
    expect(G.turnHistory.usedAbilities).not.toContain(ability.id);
    expect(
      G.turnHistory.events.filter(
        (event) => event.type === 'sidelined' && event.cardId === protectedCard.gameCardId,
      ),
    ).toHaveLength(1);
  });

  it('resumes the original when the exact payment becomes protected after offering', () => {
    const { G, payment, protectedCard } = createPaidResolution();
    payment.abilities = [
      {
        id: 'payment-block',
        timing: 'continuous',
        passive: true,
        actions: [],
        protection: [
          { actions: ['sideline'], sourceOwner: 'self', enforcement: { mode: 'block' } },
        ],
      },
      ...payment.abilities,
    ];

    const result = acceptMoveReplacement(
      G,
      '0',
      payment.gameCardId,
      G.activeResolution?.resolutionDecision,
    );

    expect(result).not.toBe('INVALID_MOVE');
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
      protectedCard.gameCardId,
    ]);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain(payment.gameCardId);
  });
});
