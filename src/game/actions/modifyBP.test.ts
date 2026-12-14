import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, it, expect } from 'vitest';
import { modifyBPHandler } from './modifyBP';
import { createTestCard, createTestGameState } from '../test/factories';
import { CardAbility, GameState, ModifyBPAction } from '@core-types';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from '../effectResolver/logic/abilityMoves/moveReplacement';
import { syncPassiveStatModifierFieldEffects } from '../effectResolver/passiveFieldEffects';
import { getPower } from '../effectResolver/queries/getPower';

function settleAuraReplacement(G: GameState, choice: 'accept' | 'decline' | 'decline both') {
  const decision = G.activeResolution?.resolutionDecision;
  let result =
    choice === 'accept'
      ? acceptMoveReplacement(G, '1', 'payment', decision)
      : declineMoveReplacement(G, '1', decision);
  if (choice === 'decline both') {
    expect(result).toMatchObject({ stage: 'pickMoveReplacement', playerId: '1' });
    expect(G.activeResolution?.pendingMoveReplacement?.originalMove.cardId).toBe('recipient');
    result = declineMoveReplacement(G, '1', G.activeResolution?.resolutionDecision);
  }
  expect(result).toMatchObject({ status: 'COMPLETE' });
}

describe('modifyBPHandler', () => {
  it('records the first matching duration using the source and trigger context', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'duration-source' });
    const ally = createTestCard({ gameCardId: 'duration-ally' });
    G.playerField.energyLine = [source];
    G.playerField.frontLine = [ally];
    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: [ally.gameCardId],
      amount: 500,
      duration: 'turn',
      conditionalDuration: [
        {
          conditions: [
            { type: 'zoneCheck', value: 'energyLine', count: 1, restrictions: { isSource: true } },
            { type: 'triggerReason', value: 'ability' },
          ],
          duration: 'untilStartOfNextTurn',
        },
        { conditions: [{ type: 'triggerReason', value: 'ability' }], duration: 'attack' },
      ],
    };
    const ctx = {
      executeActions: () => 0,
      triggerContext: { playerId: '0', reason: 'ability' as const },
    };
    modifyBPHandler(G, action, source.gameCardId, '0', 0, ctx);
    expect(G.fieldEffects.at(-1)).toMatchObject({
      targetCardId: ally.gameCardId,
      duration: 'untilStartOfNextTurn',
    });
    G.playerField.energyLine = [];
    G.playerField.frontLine.push(source);
    modifyBPHandler(G, action, source.gameCardId, '0', 0, {
      ...ctx,
      triggerContext: { ...ctx.triggerContext, previousZone: 'energyLine', previousPlayerId: '0' },
    });
    expect(G.fieldEffects.at(-1)).toMatchObject({
      targetCardId: ally.gameCardId,
      duration: 'attack',
    });
    modifyBPHandler(G, action, source.gameCardId, '0', 0);
    expect(G.fieldEffects.at(-1)).toMatchObject({
      targetCardId: ally.gameCardId,
      duration: 'turn',
    });
  });

  it('uses trigger context when resolving conditional BP sign for negative-only protection', () => {
    const G = createTestGameState();
    const target = createTestCard({
      gameCardId: 'target',
      power: 3000,
      abilities: [
        {
          id: 'protect',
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
    G.playerField.frontLine = [target];
    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: ['target'],
      conditionalValue: [
        { conditions: [{ type: 'triggerReason', value: 'ability' }], value: -1000 },
        { conditions: [{ type: 'triggerReason', value: 'cost' }], value: 1000 },
      ],
    };
    modifyBPHandler(G, action, 'source', '0', 0, {
      executeActions: () => 0,
      triggerContext: { playerId: '0', reason: 'ability' },
    });
    expect(resolvedBpDelta(G, target)).toBe(0);
    modifyBPHandler(G, action, 'source', '0', 0, {
      executeActions: () => 0,
      triggerContext: { playerId: '0', reason: 'cost' },
    });
    expect(resolvedBpDelta(G, target)).toBe(1000);
  });

  it('should use dynamicValue if present', () => {
    const G = createTestGameState();
    const lastMovedCard = createTestCard({ gameCardId: 'moved-card', requiredEnergy: 3 });
    G.playerField.removal = [lastMovedCard];

    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });
    G.playerField.frontLine = [targetCard];

    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
      lastMovedCardId: 'moved-card',
    };

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'frontLine',
      dynamicValue: {
        source: 'lastMovedCard',
        attribute: 'requiredEnergy',
        multiplier: 500,
      },
    };

    modifyBPHandler(G, action, 'source-id', '0', 0);

    expect(resolvedBpDelta(G, targetCard)).toBe(1500);
  });

  it('should fallback to lastCount if dynamicValue source card is missing', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });
    G.playerField.frontLine = [targetCard];

    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
      lastMovedCardId: 'non-existent',
    };

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'frontLine',
      dynamicValue: {
        source: 'lastMovedCard',
        attribute: 'requiredEnergy',
        multiplier: 500,
      },
    };

    // lastCount is 1000
    modifyBPHandler(G, action, 'source-id', '0', 1000);

    expect(resolvedBpDelta(G, targetCard)).toBe(1000);
  });

  it('does not reduce a card protected from opponent modifyBP actions', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-card' });
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });

    G.playerField.frontLine = [targetCard];
    G.playerTwoField.frontLine = [sourceCard];
    G.activeResolution = {
      playerId: '1',
      sourceCardId: 'source-card',
    };
    G.fieldEffects = [
      {
        type: 'targetingProtection',
        targetRestrictions: { cardId: ['target-card'] },
        protection: [
          { actions: ['modifyBP'], sourceOwner: 'opponent', enforcement: { mode: 'block' } },
        ],
        sourceCardId: 'protector',
        playerId: '0',
        duration: 'untilStartOfNextTurn',
      },
    ];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: ['target-card'],
      amount: -1000,
    };

    modifyBPHandler(G, action, 'source-card', '1', 0);

    expect(resolvedBpDelta(G, targetCard)).toBe(0);
  });

  it('tracks BP changes that last until the next turn', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });
    G.playerTwoField.frontLine = [targetCard];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'opponentChoice',
      chosenTargets: ['target-card'],
      amount: -2000,
      duration: 'untilStartOfNextTurn',
    };

    modifyBPHandler(G, action, 'source-card', '0', 0);

    expect(resolvedBpDelta(G, targetCard)).toBe(-2000);
    expect(targetCard.tempBPEffects).toEqual([]);
    expect(G.fieldEffects).toMatchObject([
      {
        type: 'resolvedCardAttribute',
        attribute: 'bp',
        targetCardId: 'target-card',
        sourceCardId: 'source-card',
        amount: -2000,
        duration: 'untilStartOfNextTurn',
        playerId: '0',
      },
    ]);
  });

  it('records BP-increased events for successful positive character BP changes', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });
    G.playerField.frontLine = [targetCard];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: ['target-card'],
      amount: 1000,
    };

    modifyBPHandler(G, action, 'source-card', '0', 0, {
      executeActions: () => 0,
      triggerContext: { playerId: '0', correlationId: 'corr-1' },
    });

    expect(resolvedBpDelta(G, targetCard)).toBe(1000);
    expect(G.turnHistory.events).toContainEqual({
      type: 'bpIncreased',
      cardId: 'target-card',
      playerId: '0',
      sourceCardId: 'source-card',
      sourcePlayerId: '0',
      amount: 1000,
      correlationId: 'corr-1',
    });
  });

  it('does not record BP-increased events for zero, negative, or invalid numeric changes', () => {
    const G = createTestGameState();
    const zeroTarget = createTestCard({ gameCardId: 'zero-target', power: 3000 });
    const negativeTarget = createTestCard({ gameCardId: 'negative-target', power: 3000 });
    const invalidTarget = createTestCard({ gameCardId: 'invalid-target', power: 3000 });
    G.playerField.frontLine = [zeroTarget, negativeTarget, invalidTarget];

    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['zero-target'], amount: 0 },
      'source-card',
      '0',
      0,
    );
    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['negative-target'], amount: -1000 },
      'source-card',
      '0',
      0,
    );
    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['invalid-target'], amount: Number.NaN },
      'source-card',
      '0',
      0,
    );

    expect(resolvedBpDelta(G, zeroTarget)).toBe(0);
    expect(resolvedBpDelta(G, negativeTarget)).toBe(-1000);
    expect(resolvedBpDelta(G, invalidTarget)).toBe(0);
    expect(G.turnHistory.events.filter((event) => event.type === 'bpIncreased')).toHaveLength(0);
  });

  it('records a BP-decreased event on the target character when BP is reduced', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });
    G.playerField.frontLine = [targetCard];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: ['target-card'],
      amount: -1000,
    };

    modifyBPHandler(G, action, 'source-card', '0', 0, {
      executeActions: () => 0,
      triggerContext: { playerId: '0', correlationId: 'corr-debuff' },
    });

    expect(resolvedBpDelta(G, targetCard)).toBe(-1000);
    expect(G.turnHistory.events).toContainEqual({
      type: 'bpDecreased',
      cardId: 'target-card',
      playerId: '0',
      sourceCardId: 'source-card',
      sourcePlayerId: '0',
      amount: 1000,
      correlationId: 'corr-debuff',
    });
  });

  it('does not record BP-decreased events for zero, positive, or invalid numeric changes', () => {
    const G = createTestGameState();
    const zeroTarget = createTestCard({ gameCardId: 'zero-target', power: 3000 });
    const positiveTarget = createTestCard({ gameCardId: 'positive-target', power: 3000 });
    const invalidTarget = createTestCard({ gameCardId: 'invalid-target', power: 3000 });
    G.playerField.frontLine = [zeroTarget, positiveTarget, invalidTarget];

    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['zero-target'], amount: 0 },
      'source-card',
      '0',
      0,
    );
    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['positive-target'], amount: 1000 },
      'source-card',
      '0',
      0,
    );
    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'choice', chosenTargets: ['invalid-target'], amount: Number.NaN },
      'source-card',
      '0',
      0,
    );

    expect(resolvedBpDelta(G, zeroTarget)).toBe(0);
    expect(resolvedBpDelta(G, positiveTarget)).toBe(1000);
    expect(resolvedBpDelta(G, invalidTarget)).toBe(0);
    expect(G.turnHistory.events.filter((event) => event.type === 'bpDecreased')).toHaveLength(0);
  });

  it('can report how many targets were sidelined by BP reduction to zero', () => {
    const G = createTestGameState();
    const lowBpTarget = createTestCard({ gameCardId: 'low-bp', power: 1000 });
    const highBpTarget = createTestCard({ gameCardId: 'high-bp', power: 3000 });
    G.playerTwoField.frontLine = [lowBpTarget, highBpTarget];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'opponentFrontLine',
      amount: -1000,
      resultCountMode: 'bpReductionToZero',
    };

    const result = modifyBPHandler(G, action, 'source-id', '0', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toContain('low-bp');
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toContain('high-bp');
  });

  it('can preserve the incoming result count after applying BP', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 2000 });
    G.playerField.frontLine = [targetCard];

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'self',
      amount: 2000,
      resultCountMode: 'preserve',
    };

    const result = modifyBPHandler(G, action, 'target-card', '0', 2);

    expect(result).toBe(2);
    expect(resolvedBpDelta(G, targetCard)).toBe(2000);
  });

  it.each([
    { providerFirst: false, replacement: 'none' },
    { providerFirst: true, replacement: 'none' },
    { providerFirst: false, replacement: 'decline' },
    { providerFirst: true, replacement: 'decline' },
    { providerFirst: false, replacement: 'accept' },
    { providerFirst: false, replacement: 'decline both' },
  ] as const)(
    'resolves BP aura loss with provider first=$providerFirst and replacement=$replacement',
    ({ providerFirst, replacement }) => {
      const G = createTestGameState();
      const recipient = createTestCard({ gameCardId: 'recipient', name: 'Recipient', power: 1000 });
      const provider = createTestCard({
        gameCardId: 'provider',
        power: 1000,
        abilities: [
          {
            id: 'live-aura',
            timing: 'continuous',
            passive: true,
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: { targetField: 'self', name: ['Recipient'] },
              },
            ],
          },
        ],
      });
      if (replacement !== 'none') {
        provider.abilities.push({
          id: 'replace-provider-retirement',
          timing: 'continuous',
          actions: [{ type: 'replacementEffect', effectType: 'sidelineHandCardInstead' }],
        });
      }
      if (replacement === 'decline both') {
        recipient.abilities.push({
          id: 'replace-recipient-retirement',
          timing: 'continuous',
          actions: [{ type: 'replacementEffect', effectType: 'sidelineHandCardInstead' }],
        });
      }
      const action: ModifyBPAction = {
        type: 'modifyBP',
        target: 'opponentFrontLine',
        amount: -1000,
        resultCountMode: 'bpReductionToZero',
      };
      const ability: CardAbility = {
        id: 'area-reducer',
        timing: 'onPlayed',
        actions: [action, { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 2 } }],
      };
      const source = createTestCard({ gameCardId: 'reducer', abilities: [ability] });
      const survivor = createTestCard({ gameCardId: 'survivor', power: 2000 });
      G.playerField.frontLine = [source];
      G.playerField.hand = [];
      G.playerField.deck = [createTestCard({ gameCardId: 'draw-for-two-retirements' })];
      G.playerTwoField.frontLine = [
        ...(providerFirst ? [provider, recipient] : [recipient, provider]),
        survivor,
      ];
      G.playerTwoField.hand = [createTestCard({ gameCardId: 'payment' })];
      G.pendingAbilities = [{ sourceCardId: source.gameCardId, playerId: '0', ability }];
      G.activeResolution = {
        playerId: '0',
        turnPlayerId: '0',
        sourceCardId: source.gameCardId,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
        ability,
      };
      syncPassiveStatModifierFieldEffects(G, provider, '1');
      expect(getPower(recipient, G, '1', '0')).toBe(1500);

      const result = modifyBPHandler(G, action, source.gameCardId, '0', 0);
      if (replacement === 'none') {
        expect(result).toBe(2);
      } else {
        expect(result).toMatchObject({ stage: 'pickMoveReplacement', playerId: '1' });
        settleAuraReplacement(G, replacement);
        expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(
          replacement === 'accept' ? [] : ['draw-for-two-retirements'],
        );
      }

      const keptProvider = replacement === 'accept';
      expect(G.playerTwoField.frontLine.map((card) => card.gameCardId).sort()).toEqual(
        keptProvider ? ['provider', 'recipient', 'survivor'] : ['survivor'],
      );
      expect(G.playerTwoField.sidelined.map((card) => card.gameCardId).sort()).toEqual(
        keptProvider ? ['payment'] : ['provider', 'recipient'],
      );
      expect(getPower(survivor, G, '1', '0')).toBe(1000);
      if (keptProvider) expect(getPower(recipient, G, '1', '0')).toBe(500);
      expect(
        G.turnHistory.events
          .filter((event) => event.type === 'bpDecreased')
          .map((event) => event.cardId)
          .sort(),
      ).toEqual(['provider', 'recipient', 'survivor']);
    },
  );

  it('returns pickMoveReplacement when BP-to-zero sideline is replaceable', () => {
    const G = createTestGameState();
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      power: 1000,
      abilities: [
        {
          id: 'replace-bp-zero',
          timing: 'duringYourTurn',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'sidelineHandCardInstead',
              restrictions: { zones: ['hand'] },
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [targetCard];
    G.playerField.hand = [createTestCard({ gameCardId: 'replacement-card' })];
    G.activeResolution = {
      playerId: '0',
      turnPlayerId: '0',
      sourceCardId: 'source-id',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
    };

    const action: ModifyBPAction = {
      type: 'modifyBP',
      target: 'choice',
      chosenTargets: ['target-card'],
      amount: -1000,
    };

    const result = modifyBPHandler(G, action, 'source-id', '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickMoveReplacement',
      playerId: '0',
    });
    expect(G.activeResolution?.pendingMoveReplacement?.replacement.sourceCardId).toBe(
      'target-card',
    );
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['target-card']);
    expect(G.playerField.sidelined).toHaveLength(0);
  });

  it('resumes normal modifyBP replacement with the original target count', () => {
    const G = createTestGameState();
    const replaceable = createTestCard({
      gameCardId: 'replaceable',
      power: 1000,
      abilities: [
        {
          id: 'replace-bp-zero',
          timing: 'duringYourTurn',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'sidelineHandCardInstead',
              restrictions: { zones: ['hand'] },
            },
          ],
        },
      ],
    });
    const secondTarget = createTestCard({ gameCardId: 'second-target', power: 3000 });
    const replacementCard = createTestCard({ gameCardId: 'replacement-card' });
    const drawCard = createTestCard({ gameCardId: 'draw-card' });
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const ability: CardAbility = {
      id: 'normal-modify-bp-count',
      timing: 'onPlayed',
      actions: [
        {
          type: 'modifyBP',
          target: 'choice',
          chosenTargets: ['replaceable', 'second-target'],
          amount: -1000,
        },
        {
          type: 'draw',
          count: 1,
          executeIfCount: { operator: '==', value: 2 },
        },
      ],
    };

    G.playerField.frontLine = [sourceCard, replaceable, secondTarget];
    G.playerField.hand = [replacementCard];
    G.playerField.deck = [drawCard];
    G.pendingAbilities = [{ ability, sourceCardId: 'source-id', playerId: '0' }];
    G.activeResolution = {
      playerId: '0',
      turnPlayerId: '0',
      sourceCardId: 'source-id',
      ability,
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
    };

    const result = modifyBPHandler(G, ability.actions[0] as ModifyBPAction, 'source-id', '0', 0);
    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement' });

    acceptMoveReplacement(G, '0', 'replacement-card', G.activeResolution?.resolutionDecision);

    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('draw-card');
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['replacement-card']);
    expect(resolvedBpDelta(G, secondTarget)).toBe(-1000);
  });

  it('affects characters with "cannot be chosen" protection when target is area (e.g. opponentFrontLine), but respects "modifyBP" immunity', () => {
    const G = createTestGameState();
    const chooseProtectedTarget = createTestCard({
      gameCardId: 'choose-protected',
      power: 4000,
      abilities: [
        {
          id: 'prot-1',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['choose'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    const bpProtectedTarget = createTestCard({
      gameCardId: 'bp-protected',
      power: 4000,
      abilities: [
        {
          id: 'prot-2',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['modifyBP'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    G.playerTwoField.frontLine = [chooseProtectedTarget, bpProtectedTarget];

    // Area effect: target = 'opponentFrontLine'
    modifyBPHandler(
      G,
      { type: 'modifyBP', target: 'opponentFrontLine', amount: -1000, duration: 'turn' },
      'source-card',
      '0',
      0,
    );

    // choose-protected character is affected by area effect
    expect(resolvedBpDelta(G, chooseProtectedTarget)).toBe(-1000);
    // bp-protected character is immune to modifyBP
    expect(resolvedBpDelta(G, bpProtectedTarget)).toBe(0);

    // Targeted effect: target = 'choice'
    modifyBPHandler(
      G,
      {
        type: 'modifyBP',
        target: 'choice',
        chosenTargets: ['choose-protected'],
        amount: -1000,
        duration: 'turn',
      },
      'source-card',
      '0',
      0,
    );

    // choose-protected character is NOT affected by targeted effect (stays at -1000 from previous area effect)
    expect(resolvedBpDelta(G, chooseProtectedTarget)).toBe(-1000);
  });
});
