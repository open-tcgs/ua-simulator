import { embeddedTestCard } from '../../../test/factories';
import { resolvedBpDelta } from '../../../attributes/resolvedFieldAttributes';
import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCtx,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../../test/factories';
import { createGame } from '../../../createGame';
import { acceptMoveReplacement, declineMoveReplacement } from './moveReplacement';
import { isProtectedFromAction } from '../../queries/isProtectedFromAction';
import { getActiveBpRangeModifiers, retainInterruptedBpRangeUse } from '../../bpRangeModifiers';
import { getPower } from '../../queries/getPower';
import { confirmAbilityTargets } from '../confirmAbilityTargets/confirmAbilityTargets';
import { resolvePendingAbilityQueue } from '../pendingAbility/resolvePendingAbilityQueue';
import { selectAbilityTarget } from './selectAbilityTarget';

function createReplacementResolution() {
  const original = createTestCard({
    gameCardId: 'original',
    type: 'character',
    abilities: [
      createTestAbility({
        id: 'replacement-ability',
        timing: 'continuous',
        oncePerTurn: true,
        actions: [{ type: 'replacementEffect', effectType: 'sidelineHandCardInstead' }],
      }),
    ],
  });
  const remaining = createTestCard({ gameCardId: 'remaining', type: 'character' });
  const replacement = createTestCard({ gameCardId: 'replacement', type: 'character' });
  const ability = createTestAbility({
    actions: [
      {
        type: 'sideline',
        target: 'choice',
        chosenTargets: ['original', 'remaining'],
        saveResultAs: 'sidelined',
      },
      {
        type: 'moveToZone',
        target: 'savedResult',
        resultKey: 'sidelined',
        destinationZone: 'removal',
      },
    ],
  });

  return createTestGameState({
    playerField: createTestField({
      frontLine: [original, remaining],
      hand: [replacement],
    }),
    pendingAbilities: [
      {
        sourceCardId: 'source',
        playerId: '0',
        ability,
      },
    ],
    activeResolution: {
      phase: 'ITERATING_ACTIONS',
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      ability,
      resolutionDecision: { decisionId: 'replacement-decision-b', revision: 0 },
      savedActionResults: {
        sidelined: [],
      },
      pendingMoveReplacement: {
        originalMove: {
          cardId: 'original',
          toZone: 'sidelined',
          sourceCardId: 'source',
          cause: { category: 'ability', kind: 'directSideline', sourcePlayerId: '1' },
          actionIndex: 0,
        },
        replacement: {
          sourceCardId: 'original',
          abilityId: 'replacement-ability',
          playerId: '0',
          validReplacementCardIds: ['replacement'],
          effectType: 'sidelineHandCardInstead',
        },
        continuation: {
          actionType: 'sideline',
          remainingTargetIds: ['remaining'],
          runningCount: 0,
          playerId: '0',
          sourceCardId: 'source',
          action: {
            type: 'sideline',
            target: 'choice',
            chosenTargets: ['original', 'remaining'],
            saveResultAs: 'sidelined',
          },
        },
      },
    },
  });
}

describe('move replacement continuation', () => {
  it.each([undefined, 'self'] as const)(
    'keeps a replacement look with its executing player (%s)',
    (viewer) => {
      const G = createReplacementResolution();
      G.playerId = '0';
      G.playerTwoId = '1';
      G.playerTwoField = G.playerField;
      G.playerField = createTestField();
      G.playerTwoField.deck = [
        createTestCard({ gameCardId: 'replacement-secret', visibility: 'hidden' }),
      ];
      embeddedTestCard(G.playerTwoField.frontLine[0]).abilities[0].actions.push({
        type: 'lookAtTopDeck',
        lookId: 'replacement-look',
        count: 1,
        visibility: 'look',
        viewer,
      });
      const active = G.activeResolution!;
      const pending = active.pendingMoveReplacement!;
      pending.replacement.playerId = '1';
      pending.originalMove.cause = {
        category: 'ability',
        kind: 'directSideline',
        sourcePlayerId: '0',
      };
      active.ability!.actions[1] = {
        type: 'sideline',
        target: 'opponentChoice',
        restrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
      };
      const result = acceptMoveReplacement(G, '1', 'replacement', active.resolutionDecision);
      expect(result).toMatchObject({ stage: 'pickAbilityTarget', playerId: '0' });
      expect(G.activeResolution?.playerId).toBe('0');
      const project = createGame({ playerOne: () => [], playerTwo: () => [] }).playerView!;
      const ctx = createTestCtx({
        currentPlayer: '0',
        activePlayers: { '0': 'pickAbilityTarget' },
      });
      const view = (playerID: string | null) => project({ G, ctx, playerID });
      expect(view('1').activeResolution?.deckWindows?.['replacement-look']?.exposedCardIds).toEqual(
        ['replacement-secret'],
      );
      for (const seat of ['0', null])
        expect(JSON.stringify(view(seat))).not.toContain('replacement-secret');
    },
  );

  it('uses the original turn for effective BP when a reduction resumes', () => {
    const G = createReplacementResolution();
    const remaining = G.playerField.frontLine[1];
    embeddedTestCard(remaining).power = 3000;
    embeddedTestCard(remaining).abilities = [
      createTestAbility({
        timing: 'duringYourTurn',
        actions: [{ type: 'modifyBP', target: 'self', amount: 500 }],
      }),
    ];
    const active = G.activeResolution!;
    const pending = active.pendingMoveReplacement!;
    pending.originalMove.turnPlayerId = '0';
    const action = {
      type: 'modifyBP',
      target: 'all',
      amount: -3000,
      chosenTargets: ['remaining'],
    } as const;
    pending.continuation = {
      actionType: 'modifyBP',
      remainingTargetIds: ['remaining'],
      runningCount: 0,
      playerId: '1',
      sourceCardId: 'source',
      amount: -3000,
      action: { ...action, chosenTargets: ['remaining'] },
    };
    active.ability!.actions = [pending.continuation.action!];

    declineMoveReplacement(G, '0', active.resolutionDecision);

    expect(G.playerField.frontLine).toContain(remaining);
    expect(getPower(remaining, G, '0', '0')).toBe(500);
  });

  it('excludes an accepted attachment replacement from the sideline count and continues remaining moves', () => {
    const G = createReplacementResolution();
    const original = G.playerField.frontLine[0];
    original.cardsUnder = [createTestCard({ gameCardId: 'under', visibility: 'private' })];
    embeddedTestCard(original).abilities = [
      createTestAbility({
        id: 'under-replacement',
        timing: 'continuous',
        actions: [{ type: 'replacementEffect', effectType: 'underCardSidelineInstead' }],
      }),
    ];
    const active = G.activeResolution!;
    const pending = active.pendingMoveReplacement!;
    pending.replacement = {
      sourceCardId: original.gameCardId,
      abilityId: 'under-replacement',
      playerId: '0',
      validReplacementCardIds: ['under'],
      effectType: 'underCardSidelineInstead',
      destinationZone: 'sidelined',
    };
    const drawn = createTestCard({ gameCardId: 'drawn' });
    G.playerField.deck = [drawn];
    G.pendingAbilities[0].ability.actions.splice(1, 0, {
      type: 'draw',
      count: 1,
      executeIfCount: { operator: '==', value: 1 },
    });

    expect(acceptMoveReplacement(G, '0', 'under', active.resolutionDecision)).not.toBe(
      'INVALID_MOVE',
    );
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain(original.gameCardId);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['under']);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['remaining']);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('drawn');
  });

  it.each(['accept', 'decline'] as const)(
    'resumes the interrupted action after a second offer (%s)',
    (decision) => {
      const G = createReplacementResolution();
      const rangeModifier = {
        type: 'bpRangeModifier',
        amount: 1000,
        playerId: '0',
        sourceCardId: 'range-provider',
        duration: 'turn',
      } as const;
      G.fieldEffects.push({ ...rangeModifier, useLimit: 2 });
      retainInterruptedBpRangeUse(G, '0', getActiveBpRangeModifiers(G, '0'));
      G.fieldEffects.push({ ...rangeModifier, id: 'later-range-use', useLimit: 1 });
      G.playerField.hand = [];
      embeddedTestCard(G.playerField.frontLine[0]).name = 'Original target';
      G.playerField.frontLine.push(
        createTestCard({
          gameCardId: 'new-provider',
          abilities: [
            createTestAbility({
              id: 'new-replacement',
              timing: 'continuous',
              actions: [
                {
                  type: 'replacementEffect',
                  effectType: 'sidelineSourceInstead',
                  departureDestinations: ['sidelined'],
                  excludeDepartureKinds: ['bpReductionToZero'],
                  protectedRestrictions: {
                    targetField: 'self',
                    type: 'character',
                    name: 'Original target',
                  },
                  optional: true,
                },
              ],
            }),
          ],
        }),
      );
      const oldToken = G.activeResolution?.resolutionDecision;
      expect(acceptMoveReplacement(G, '0', 'replacement', oldToken)).toMatchObject({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickMoveReplacement',
      });
      expect(G.activeResolution?.resolutionDecision).not.toEqual(oldToken);
      expect(G.activeResolution?.pendingMoveReplacement).toMatchObject({
        replacement: { sourceCardId: 'new-provider', validReplacementCardIds: ['new-provider'] },
        bypassReplacementSourceIds: ['original'],
      });
      expect(G.pendingPlayCard).toBeUndefined();

      G.fieldEffects.push(
        {
          type: 'attackingRestriction',
          playerId: '1',
          sourceCardId: 'departed-source',
          targetOwner: '0',
          targetCardIds: ['original'],
          duration: 'untilEndOfTargetOwnersNextAttackPhase',
        },
        {
          type: 'blockingRestriction',
          playerId: '1',
          sourceCardId: 'departed-source',
          targetOwner: '0',
          targetCardIds: ['remaining'],
          duration: 'untilEndOfTargetOwnersNextAttackPhase',
        },
      );
      const restored: typeof G = JSON.parse(JSON.stringify(G));
      const newToken = restored.activeResolution?.resolutionDecision;
      const settled =
        decision === 'accept'
          ? acceptMoveReplacement(restored, '0', 'new-provider', newToken)
          : declineMoveReplacement(restored, '0', newToken);

      expect(settled).not.toBe('INVALID_MOVE');
      expect(restored.playerField.removal.map((card) => card.gameCardId)).toEqual(
        decision === 'accept' ? ['remaining'] : ['original', 'remaining'],
      );
      expect(restored.playerField.sidelined.map((card) => card.gameCardId)).toEqual(
        decision === 'accept' ? ['new-provider'] : [],
      );
      expect(restored.playerField.frontLine.map((card) => card.gameCardId)).toEqual(
        decision === 'accept' ? ['original'] : ['new-provider'],
      );
      const combatRestrictions = restored.fieldEffects.filter(
        (effect) => effect.type === 'attackingRestriction' || effect.type === 'blockingRestriction',
      );
      expect(combatRestrictions).toEqual(
        decision === 'accept'
          ? [G.fieldEffects.find((effect) => effect.type === 'attackingRestriction')]
          : [],
      );
      expect(restored.pendingAbilities).toEqual([]);
      expect(restored.activeResolution).toBeUndefined();
      expect(getActiveBpRangeModifiers(restored, '0')).toMatchObject([
        { id: 'bp-range:1', useLimit: 1 },
        { id: 'later-range-use', useLimit: 1 },
      ]);
      const settledState = JSON.stringify(restored);
      expect(declineMoveReplacement(restored, '0', newToken)).toBe('INVALID_MOVE');
      expect(JSON.stringify(restored)).toBe(settledState);
    },
  );

  function prepareNestedRaidPayment(chained = false) {
    const base = createTestCard({ gameCardId: 'raid-base' });
    const providerAbility = createTestAbility({
      id: 'blaze-replacement',
      timing: 'continuous',
      oncePerTurn: true,
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'sidelineRaidBaseInstead',
          departureDestinations: ['sidelined'],
          excludeDepartureKinds: ['bpReductionToZero'],
          protectedRestrictions: { targetField: 'self', type: 'character' },
          optional: true,
          onSuccess: { actions: [{ type: 'draw', count: 1 }] },
        },
      ],
    });
    const provider = createTestCard({
      gameCardId: 'blaze',
      name: 'Blaze',
      isRaided: true,
      raidedCard: base.gameCardId,
      cardsUnder: [base],
      abilities: [providerAbility],
    });
    const under = createTestCard({ gameCardId: 'legacy-under', visibility: 'private' });
    const target = createTestCard({
      gameCardId: 'protected-target',
      name: 'Protected target',
      power: 0,
      cardsUnder: [under],
      abilities: [
        {
          id: 'raid-aura-dependent-bp',
          timing: 'continuous',
          conditions: [
            {
              type: 'cardExists',
              restrictions: { isRaided: true },
              targetCardName: 'Blaze',
            },
          ],
          actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
        },
        {
          id: 'legacy-under-replacement',
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'underCardSidelineInstead',
              destinationZone: 'sidelined',
            },
          ],
        },
      ],
    });
    const remaining = createTestCard({
      gameCardId: 'remaining-zero-bp',
      power: 0,
      abilities: [target.abilities[0]],
    });
    const secondProvider = createTestCard({
      gameCardId: 'second-provider',
      abilities: [
        createTestAbility({
          id: 'second-provider-replacement',
          timing: 'continuous',
          oncePerTurn: true,
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'sidelineSourceInstead',
              departureDestinations: ['sidelined'],
              excludeDepartureKinds: ['bpReductionToZero'],
              protectedRestrictions: { targetField: 'self', name: target.name },
              optional: true,
            },
          ],
        }),
      ],
    });
    const originalAbility = createTestAbility({
      id: 'original-departure',
      actions: [
        {
          type: 'sideline',
          target: 'choice',
          restrictions: { targetField: 'self', name: target.name },
        },
        { type: 'draw', count: 2 },
      ],
    });
    const deckCardOne = createTestCard({ gameCardId: 'deck-one' });
    const deckCardTwo = createTestCard({ gameCardId: 'deck-two' });
    const deckCardThree = createTestCard({ gameCardId: 'deck-three' });
    const extraDraw = createTestCard({ gameCardId: 'extra-draw' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: chained ? [provider, target, secondProvider, remaining] : [provider, target],
        deck: chained
          ? [extraDraw, deckCardOne, deckCardTwo, deckCardThree]
          : [deckCardOne, deckCardTwo, deckCardThree],
      }),
      pendingAbilities: [
        {
          sourceCardId: provider.gameCardId,
          playerId: '0',
          ability: originalAbility,
          costPaid: true,
          preambleChecked: true,
        },
      ],
    });

    expect(getPower(target, G, '0', '0')).toBe(1000);
    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
    });
    selectAbilityTarget(G, target.gameCardId, G.activeResolution?.resolutionDecision);
    expect(confirmAbilityTargets(G, '0').status).not.toBe('INVALID');
    expect(G.activeResolution?.pendingMoveReplacement?.replacement.validReplacementCardIds).toEqual(
      [base.gameCardId],
    );
    const accepted = acceptMoveReplacement(
      G,
      '0',
      base.gameCardId,
      G.activeResolution?.resolutionDecision,
    );
    expect(accepted).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement' });
    expect(G.activeResolution?.pendingMoveReplacement?.paidReplacementContinuation).toBeDefined();
    expect(provider.isRaided).toBe(false);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(base.gameCardId);
    expect(getPower(target, G, '0', '0')).toBe(0);
    return { G, providerAbility, base, target, under, remaining, secondProvider };
  }

  it.each(['accept', 'decline'] as const)(
    'retains nested BP-zero replacement state while a Raid payment removes its aura (%s)',
    (nestedDecision) => {
      const { G, providerAbility, base, target, under } = prepareNestedRaidPayment();
      const nested = G.activeResolution?.pendingMoveReplacement;
      expect(nested?.replacement.validReplacementCardIds).toEqual([under.gameCardId]);
      const settled =
        nestedDecision === 'accept'
          ? acceptMoveReplacement(G, '0', under.gameCardId, G.activeResolution?.resolutionDecision)
          : declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);
      expect(settled).not.toBe('INVALID_MOVE');
      if (nestedDecision === 'accept') {
        expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain(target.gameCardId);
      } else {
        expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(target.gameCardId);
      }
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(base.gameCardId);
      expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
      expect(G.turnHistory.usedAbilities).toContain(providerAbility.id);
      expect(G.playerField.hand).toHaveLength(3);
      expect(G.playerField.deck).toHaveLength(0);
    },
  );

  it.each(['accept', 'decline'] as const)(
    'resumes the paid Raid cleanup after a second nested offer (%s)',
    (decision) => {
      const { G, providerAbility, base, target, under, remaining, secondProvider } =
        prepareNestedRaidPayment(true);
      const beforeReplay: typeof G = JSON.parse(JSON.stringify(G));
      const nested = beforeReplay.activeResolution!.pendingMoveReplacement!;
      const cleanup = nested.paidReplacementContinuation!;
      expect(nested.originalMove.cause?.kind).toBe('bpReductionToZero');
      expect(nested.replacement.validReplacementCardIds).toEqual([under.gameCardId]);
      expect(cleanup.attemptedCardIds).toEqual([target.gameCardId]);
      expect(cleanup.positiveFieldCardIds).toContain(remaining.gameCardId);
      expect(getPower(remaining, G, '0', '0')).toBe(0);

      // The persisted contract allows an omitted cause. A classified BP-zero
      // departure can only use the target's own replacement in this fixture.
      delete nested.originalMove.cause;
      const firstToken = beforeReplay.activeResolution!.resolutionDecision;
      expect(declineMoveReplacement(beforeReplay, '0', firstToken)).toMatchObject({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickMoveReplacement',
        playerId: '0',
      });

      const restored: typeof G = JSON.parse(JSON.stringify(beforeReplay));
      const secondToken = restored.activeResolution!.resolutionDecision;
      expect(secondToken).not.toEqual(firstToken);
      expect(restored.activeResolution?.pendingMoveReplacement).toMatchObject({
        replacement: { sourceCardId: secondProvider.gameCardId },
        bypassReplacementSourceIds: [target.gameCardId],
        paidReplacementContinuation: cleanup,
      });
      const waitingState = JSON.stringify(restored);
      expect(declineMoveReplacement(restored, '0', firstToken)).toBe('INVALID_MOVE');
      expect(JSON.stringify(restored)).toBe(waitingState);

      const settled =
        decision === 'accept'
          ? acceptMoveReplacement(restored, '0', secondProvider.gameCardId, secondToken)
          : declineMoveReplacement(restored, '0', secondToken);
      expect(settled).toMatchObject({ status: 'COMPLETE' });
      const { frontLine, sidelined, hand, deck } = restored.playerField;
      const expected =
        decision === 'accept'
          ? {
              moved: secondProvider.gameCardId,
              survivor: target.gameCardId,
              under: [under.gameCardId],
              detached: [],
              bp: 0,
              secondUses: 1,
            }
          : {
              moved: target.gameCardId,
              survivor: secondProvider.gameCardId,
              under: [],
              detached: [under.gameCardId],
              bp: 1000,
              secondUses: 0,
            };
      expect(frontLine.map((card) => card.gameCardId)).toEqual(['blaze', expected.survivor]);
      expect(frontLine[0]).toMatchObject({ isRaided: false, cardsUnder: [] });
      expect(frontLine[0].raidedCard).toBeUndefined();
      const underHost = [...frontLine, ...sidelined].find(
        (card) => card.gameCardId === target.gameCardId,
      )!;
      expect(underHost.cardsUnder?.map((card) => card.gameCardId)).toEqual(expected.under);
      expect(getPower(frontLine[1], restored, '0', '0')).toBe(expected.bp);
      expect(sidelined.map((card) => card.gameCardId)).toEqual([
        base.gameCardId,
        ...expected.detached,
        expected.moved,
        remaining.gameCardId,
      ]);
      const departures = restored.turnHistory.events
        .filter((event) => event.type === 'movedToZone')
        .filter((event) => event.to === 'sidelined');
      expect(departures.map((event) => event.cardId)).toEqual([
        base.gameCardId,
        expected.moved,
        remaining.gameCardId,
      ]);
      expect(departures[2]).toMatchObject({
        from: 'frontLine',
        playerId: '0',
        currentBpBeforeMove: 0,
        zoneChangeCause: { category: 'rule', kind: 'bpReductionToZero', sourceCardId: 'blaze' },
      });
      const { usedAbilities } = restored.turnHistory;
      expect(usedAbilities.filter((id) => id === providerAbility.id)).toHaveLength(1);
      expect(usedAbilities.filter((id) => id === 'second-provider-replacement')).toHaveLength(
        expected.secondUses,
      );
      expect(hand.map((card) => card.gameCardId).sort()).toEqual([
        'deck-one',
        'deck-three',
        'deck-two',
      ]);
      expect(deck.map((card) => card.gameCardId)).toEqual(['extra-draw']);
      expect(restored.playerField.energyLine).toEqual([]);
      expect(restored.playerField.removal).toEqual([]);
      expect(restored.resolution).toEqual([]);
      expect(restored.pendingAbilities).toEqual([]);
      expect(restored.triggerBuffer).toEqual([]);
      expect(restored.pendingPlayCard).toBeUndefined();
      expect(restored.activeResolution).toBeUndefined();
      const finishedState = JSON.stringify(restored);
      expect(declineMoveReplacement(restored, '0', secondToken)).toBe('INVALID_MOVE');
      expect(JSON.stringify(restored)).toBe(finishedState);
    },
  );

  it('uses area and resolved amount when checking a resumed modifyBP target', () => {
    const target = createTestCard({
      gameCardId: 'target',
      abilities: [
        {
          id: 'choose-only',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [{ actions: ['choose'], enforcement: { mode: 'block' } }],
        },
      ],
    });
    const immune = createTestCard({
      gameCardId: 'immune',
      abilities: [
        {
          id: 'negative-only',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              actions: ['modifyBP'],
              modifierSign: 'negative',
              sourceOwner: 'any',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [target, immune] }),
    });
    expect(isProtectedFromAction(G, target, 'modifyBP', '0', undefined, true, -1000)).toBe(false);
    expect(isProtectedFromAction(G, immune, 'modifyBP', '0', undefined, true, -1000)).toBe(true);
    expect(isProtectedFromAction(G, immune, 'modifyBP', '0', undefined, true, 1000)).toBe(false);
  });

  it('resumes an area modifyBP batch with protection-aware remaining targets', () => {
    const G = createReplacementResolution();
    const remaining = G.playerField.frontLine.find((card) => card.gameCardId === 'remaining')!;
    embeddedTestCard(remaining).power = 3000;
    embeddedTestCard(remaining).abilities = [
      {
        id: 'choose-only',
        timing: 'continuous',
        passive: true,
        actions: [],
        protection: [{ actions: ['choose'], sourceOwner: 'any', enforcement: { mode: 'block' } }],
      },
    ];
    const immune = createTestCard({
      gameCardId: 'immune',
      power: 3000,
      abilities: [
        {
          id: 'negative-only',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              actions: ['modifyBP'],
              modifierSign: 'negative',
              sourceOwner: 'any',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    G.playerField.frontLine.push(immune);
    const continuation = G.activeResolution!.pendingMoveReplacement!.continuation!;
    continuation.actionType = 'modifyBP';
    continuation.amount = -1000;
    continuation.remainingTargetIds = ['remaining', 'immune'];
    continuation.action = {
      type: 'modifyBP',
      target: 'all',
      amount: -1000,
      chosenTargets: ['remaining', 'immune'],
    };
    G.activeResolution!.ability!.actions = [continuation.action];

    declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);

    expect(resolvedBpDelta(G, remaining)).toBe(-1000);
    expect(resolvedBpDelta(G, immune)).toBe(0);
  });

  it.each(['sideline', 'moveToZone'] as const)(
    'preserves area context when a paused %s resumes',
    (actionType) => {
      const G = createReplacementResolution();
      const remaining = G.playerField.frontLine.find((card) => card.gameCardId === 'remaining')!;
      embeddedTestCard(remaining).abilities = [
        createTestAbility({
          id: 'area-choose-protection',
          timing: 'continuous',
          actions: [],
          protection: [{ actions: ['choose'], sourceOwner: 'any', enforcement: { mode: 'block' } }],
        }),
      ];
      const continuation = G.activeResolution!.pendingMoveReplacement!.continuation!;
      continuation.actionType = actionType;
      continuation.action =
        actionType === 'sideline'
          ? { type: 'sideline', target: 'all', saveResultAs: 'sidelined' }
          : {
              type: 'moveToZone',
              target: 'all',
              destinationZone: 'sidelined',
              saveResultAs: 'sidelined',
            };
      G.activeResolution!.ability!.actions = [continuation.action];

      declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);

      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
        'original',
        'remaining',
      ]);
      expect(G.playerField.frontLine).toHaveLength(0);
    },
  );

  it('preserves owner-choice protection rules after a moveToZone replacement', () => {
    const G = createReplacementResolution();
    G.playerTwoField = G.playerField;
    G.playerField = createTestField();
    const [, remaining] = G.playerTwoField.frontLine;
    embeddedTestCard(remaining).abilities = [
      createTestAbility({
        timing: 'continuous',
        actions: [],
        protection: [{ actions: ['choose'], sourceOwner: 'opponent' }],
      }),
    ];
    const blocked = createTestCard({
      gameCardId: 'blocked',
      abilities: [
        createTestAbility({
          timing: 'continuous',
          actions: [],
          protection: [{ actions: ['all'], sourceOwner: 'opponent' }],
        }),
      ],
    });
    G.playerTwoField.frontLine.push(blocked);

    const active = G.activeResolution!;
    const pending = active.pendingMoveReplacement!;
    pending.replacement.playerId = '1';
    const continuation = pending.continuation!;
    continuation.actionType = 'moveToZone';
    continuation.remainingTargetIds.push(blocked.gameCardId);
    continuation.action = {
      type: 'moveToZone',
      target: 'opponentDecision',
      destinationZone: 'sidelined',
    };
    active.ability!.actions = [continuation.action];

    expect(declineMoveReplacement(G, '1', active.resolutionDecision)).not.toBe('INVALID_MOVE');
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual([
      'original',
      'remaining',
    ]);
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual(['blocked']);
  });

  it.each(['live', 'missing', 'self', 'hand'] as const)(
    'replays private-group placement safely when the destination is %s',
    (location) => {
      const host = createTestCard({
        gameCardId: 'private-host',
        cardsUnder: [
          {
            ...createTestCard({ gameCardId: 'private-child' }),
            visibility: 'private',
          },
        ],
      });
      const destination = createTestCard({ gameCardId: 'private-destination' });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [host, destination] }),
        activeResolution: {
          phase: 'ITERATING_ACTIONS',
          sourceCardId: 'source',
          playerId: '0',
          actionIndex: 0,
          resolutionDecision: { decisionId: 'private-group-replay', revision: 0 },
          pendingMoveReplacement: {
            originalMove: {
              cardId: host.gameCardId,
              toZone: 'under',
              sourceCardId: 'source',
              cause: { category: 'ability' },
              actionIndex: 0,
              privateGroupDestinationId: destination.gameCardId,
            },
            replacement: {
              sourceCardId: host.gameCardId,
              abilityId: 'replacement-ability',
              playerId: '0',
              validReplacementCardIds: [],
              effectType: 'underCardSidelineInstead',
            },
          },
        },
      });

      if (location !== 'live') {
        G.playerField.frontLine = [host];
        if (location === 'hand') G.playerField.hand = [destination];
        if (location === 'self') {
          G.activeResolution!.pendingMoveReplacement!.originalMove.privateGroupDestinationId =
            host.gameCardId;
        }
      }
      const saved = structuredClone(G);
      declineMoveReplacement(saved, '0', saved.activeResolution?.resolutionDecision);

      if (location !== 'live') {
        expect(saved.playerField).toEqual(G.playerField);
        expect(saved.turnHistory.events).toEqual([]);
        return;
      }
      expect(saved.playerField.frontLine.map((card) => card.gameCardId)).toEqual([
        'private-destination',
      ]);
      expect(saved.playerField.frontLine[0]?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
        'private-host',
        'private-child',
      ]);
    },
  );

  it('saves the replayed original card and continuation cards when replacement is declined', () => {
    const G = createReplacementResolution();

    declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);

    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([]);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['original', 'remaining']);
  });

  it('does not save an accepted replacement card as part of the original sideline result', () => {
    const G = createReplacementResolution();

    acceptMoveReplacement(G, '0', 'replacement', G.activeResolution?.resolutionDecision);

    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['replacement']);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['remaining']);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['original']);
  });

  it.each(['missing', 'relocated', 'prevented'] as const)(
    'replays the original exactly once when the saved substitute is %s',
    (status) => {
      const G = createReplacementResolution();
      const [substitute] = G.playerField.hand;
      if (status === 'prevented') {
        G.fieldEffects.push({
          sourceCardId: 'blocked-payment',
          type: 'movementRestriction',
          playerId: '1',
          targetPlayer: 'opponent',
          scope: 'ownAbility',
          sourceZone: 'hand',
          destinationZone: 'sidelined',
          targetCardIds: [substitute.gameCardId],
          duration: 'turn',
        });
      } else {
        G.playerField.hand = [];
        if (status === 'relocated') G.playerField.deck = [substitute];
      }

      const saved = structuredClone(G);
      const decision = saved.activeResolution?.resolutionDecision;
      expect(acceptMoveReplacement(saved, '0', 'replacement', decision)).not.toBe('INVALID_MOVE');
      expect(saved.playerField.removal.map((card) => card.gameCardId)).toEqual([
        'original',
        'remaining',
      ]);
      expect(saved.playerField.sidelined).toEqual([]);
      expect(saved.turnHistory.usedAbilities).not.toContain('replacement-ability');
      expect(
        saved.turnHistory.events.filter(
          (event) =>
            event.type === 'movedToZone' && event.cardId === 'original' && event.to === 'sidelined',
        ),
      ).toHaveLength(1);
      expect(
        saved.turnHistory.events.some(
          (event) => event.type === 'movedToZone' && event.cardId === 'replacement',
        ),
      ).toBe(false);
      expect(acceptMoveReplacement(saved, '0', 'replacement', decision)).toBe('INVALID_MOVE');
    },
  );

  it.each(['decline', 'failed acceptance'] as const)(
    'hands replacement %s off to field placement without retaining its bypass',
    (decision) => {
      const original = createTestCard({ gameCardId: 'original', type: 'character' });
      const replacement = createTestCard({ gameCardId: 'replacement', type: 'character' });
      const occupiedEnergy = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `energy-${index}`, type: 'character' }),
      );
      const ability = createTestAbility({ actions: [] });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [original], energyLine: occupiedEnergy }),
        playerTwoField: createTestField({ frontLine: [createTestCard({ gameCardId: 'source' })] }),
        fieldEffects: [
          {
            type: 'replacementEffect',
            effectType: 'sidelinedToEnergyLine',
            sourceCardId: 'source',
            playerId: '1',
            duration: 'turn',
          },
        ],
        pendingAbilities: [{ sourceCardId: 'source', playerId: '0', ability }],
        activeResolution: {
          phase: 'ITERATING_ACTIONS',
          sourceCardId: 'source',
          playerId: '0',
          actionIndex: 0,
          ability,
          resolutionDecision: { decisionId: 'decline-to-field', revision: 0 },
          pendingMoveReplacement: {
            originalMove: {
              cardId: original.gameCardId,
              toZone: 'sidelined',
              sourceCardId: 'source',
              cause: { category: 'ability', sourceCardId: 'source', sourcePlayerId: '1' },
              actionIndex: 0,
            },
            replacement: {
              sourceCardId: replacement.gameCardId,
              abilityId: 'replacement-ability',
              playerId: '0',
              validReplacementCardIds: [replacement.gameCardId],
              effectType: 'sidelineHandCardInstead',
            },
            continuation: {
              actionType: 'moveToZone',
              remainingTargetIds: [],
              runningCount: 0,
              playerId: '0',
            },
          },
        },
      });

      const token = G.activeResolution?.resolutionDecision;
      const result =
        decision === 'decline'
          ? declineMoveReplacement(G, '0', token)
          : acceptMoveReplacement(G, '0', replacement.gameCardId, token);
      expect(result).toMatchObject({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickFieldReplacement',
      });
      expect(G.pendingPlayCard).toMatchObject({
        cardId: original.gameCardId,
        targetZone: 'energyLine',
        fieldPlacementContinuation: { actionIndex: 0 },
      });
      expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
    },
  );

  it.each(['accept', 'decline'] as const)(
    'rejects stale and missing %s callbacks without mutation',
    (kind) => {
      const G = createReplacementResolution();
      const before = structuredClone(G);
      const stale =
        kind === 'accept'
          ? acceptMoveReplacement(G, '0', 'replacement', {
              decisionId: 'replacement-decision-a',
              revision: 0,
            })
          : declineMoveReplacement(G, '0', { decisionId: 'replacement-decision-a', revision: 0 });
      expect(stale).toBe('INVALID_MOVE');
      expect(G).toEqual(before);

      G.activeResolution!.resolutionDecision = undefined;
      const missingBefore = structuredClone(G);
      const missing =
        kind === 'accept'
          ? acceptMoveReplacement(G, '0', 'replacement')
          : declineMoveReplacement(G, '0');
      expect(missing).toBe('INVALID_MOVE');
      expect(G).toEqual(missingBefore);
    },
  );
});
