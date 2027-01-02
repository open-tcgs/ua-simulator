import { createNativeInstance } from '../../types/card/nativeInstance';
import { withCardDefinitions } from '../selectors/cardDefinitionResolver';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { moveCard } from './mutators/moveCard';
import { createStateChangeRestrictionHandler } from '../actions/createStateChangeRestriction';
import { switchStateHandler } from '../actions/switchState';
import { finalizeEndTurn } from '../moves/end';
import { orchestration } from '../moves/start';
import {
  canAutomaticallyReadyCard,
  canReadyCard,
  shouldConsumeAutomaticReadyStep,
  pruneExpiredStateChangeRestrictions,
  releaseTargetOwnersNextAttackPhaseRestrictions,
} from './automaticReady';

function addRestriction(
  G: ReturnType<typeof createTestGameState>,
  sourceId = 'void-source',
  targetId = 'target',
) {
  G.fieldEffects.push({
    type: 'stateChangeRestriction',
    restrictionKind: 'preventAutomaticReady',
    sourceCardId: sourceId,
    playerId: '0',
    targetCardId: targetId,
    targetOwner: '1',
    fromState: 'resting',
    toState: 'active',
    duringPhases: ['start', 'end'],
    duration: 'whileSourceOnField',
  });
}

describe('automatic ready restrictions', () => {
  it('preserves a next-turn lock without its source until the effect controller starts', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', restForDuration: 1 });
    G.playerTwoField.energyLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: 'departed',
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilStartOfNextTurn',
      },
    ];

    orchestration.processStartOfTurn(G, '1', 2);
    expect(target.restForDuration).toBe(1);
    expect(canReadyCard(G, target, '1')).toBe(false);

    orchestration.processStartOfTurn(G, '0', 3);
    expect(canReadyCard(G, target, '1')).toBe(true);
  });

  it.each(['source', 'target'] as const)(
    'ends selected while-source-on-field effects when the %s leaves and reenters',
    (departing) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source' });
      const otherSource = createTestCard({ gameCardId: 'other-source' });
      const target = createTestCard({ gameCardId: 'target', restForDuration: 1 });
      const otherTarget = createTestCard({ gameCardId: 'other-target' });
      G.playerField.energyLine = [source, otherSource];
      G.playerTwoField.frontLine = [target, otherTarget];
      addRestriction(G, 'source', 'target');
      addRestriction(G, 'other-source', 'other-target');
      G.fieldEffects.push({
        type: 'abilitySuppression',
        targetMode: 'card',
        targetCardId: 'target',
        sourceCardId: 'source',
        playerId: '0',
        duration: 'whileSourceOnField',
        scope: 'base',
      });
      target.suppressionEffects = [
        { duration: 'whileSourceOnField', sourceCardId: 'source', scope: 'base' },
      ];

      const unrelatedSuppression = {
        duration: 'whileSourceOnField',
        sourceCardId: otherSource.gameCardId,
        scope: 'base',
      } as const;
      otherTarget.suppressionEffects = [unrelatedSuppression];

      // No readiness or suppression query between departure and re-entry.
      moveCard(G, departing, 'hand');
      moveCard(G, departing, departing === 'source' ? 'energyLine' : 'frontLine');

      expect(G.fieldEffects).toEqual([
        expect.objectContaining({ sourceCardId: 'other-source', targetCardId: 'other-target' }),
      ]);
      const replayedTarget = G.playerTwoField.frontLine.find(
        (card) => card.gameCardId === 'target',
      );
      expect(replayedTarget?.suppressionEffects).toEqual([]);
      expect(otherTarget.suppressionEffects).toEqual([unrelatedSuppression]);
      expect(canAutomaticallyReadyCard(G, replayedTarget!, '1', 'start')).toBe(true);
      expect(canAutomaticallyReadyCard(G, otherTarget, '1', 'start')).toBe(false);
    },
  );

  it('preserves readiness and suppression links from a second source on the same target', () => {
    const G = createTestGameState();
    const firstSource = createTestCard({ gameCardId: 'first-source' });
    const secondSource = createTestCard({ gameCardId: 'second-source' });
    const target = createTestCard({ gameCardId: 'target', restForDuration: 1 });
    G.playerField.energyLine = [firstSource, secondSource];
    G.playerTwoField.frontLine = [target];

    for (const source of [firstSource, secondSource]) {
      addRestriction(G, source.gameCardId, target.gameCardId);
      G.fieldEffects.push({
        type: 'abilitySuppression',
        targetMode: 'card',
        targetCardId: target.gameCardId,
        sourceCardId: source.gameCardId,
        playerId: '0',
        duration: 'whileSourceOnField',
        scope: 'base',
      });
    }
    const survivingSuppression = {
      duration: 'whileSourceOnField',
      sourceCardId: secondSource.gameCardId,
      scope: 'base',
    } as const;
    target.suppressionEffects = [
      { ...survivingSuppression, sourceCardId: firstSource.gameCardId },
      survivingSuppression,
    ];

    moveCard(G, firstSource.gameCardId, 'hand');
    moveCard(G, firstSource.gameCardId, 'energyLine');

    expect(G.fieldEffects).toEqual([
      expect.objectContaining({
        type: 'stateChangeRestriction',
        sourceCardId: secondSource.gameCardId,
        targetCardId: target.gameCardId,
      }),
      expect.objectContaining({
        type: 'abilitySuppression',
        sourceCardId: secondSource.gameCardId,
        targetCardId: target.gameCardId,
      }),
    ]);
    expect(target.suppressionEffects).toEqual([survivingSuppression]);
    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
  });

  it('enforces intrinsic ready restrictions by actor and suppression scope', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const target = createTestCard({
      gameCardId: 'intrinsic-ready',
      restForDuration: 1,
      intrinsicReadyRestriction: { onlyByControllerAbility: true },
    });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
    expect(canReadyCard(G, target, '1')).toBe(false);
    expect(canReadyCard(G, target, '1', '0')).toBe(false);
    expect(canReadyCard(G, target, '1', '1')).toBe(true);

    G.playerTwoField.frontLine = [];
    G.playerTwoField.sidelined = [target];
    target.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    expect(canReadyCard(G, target, '1', '0')).toBe(false);
  });

  it('consumes a phase automatic-ready lock while intrinsic restriction remains', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const target = createTestCard({
      gameCardId: 'intrinsic-ready',
      restForDuration: 2,
      intrinsicReadyRestriction: { onlyByControllerAbility: true },
    });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventAutomaticReady',
        sourceCardId: 'source',
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'whileSourceOnField',
      },
    ];
    expect(shouldConsumeAutomaticReadyStep(G, target, '1', 'start')).toBe(true);
    target.restForDuration = 1;
    expect(shouldConsumeAutomaticReadyStep(G, target, '1', 'start')).toBe(false);
    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
  });
  it('blocks automatic ready for the locked target during configured phases', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'target' });
    G.playerField.energyLine = [source];
    G.playerTwoField.frontLine = [target];
    addRestriction(G);

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
    expect(canAutomaticallyReadyCard(G, target, '1', 'end')).toBe(false);
  });

  it('does not block unrelated cards', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'target' });
    const other = createTestCard({ gameCardId: 'other-target' });
    G.playerField.energyLine = [source];
    G.playerTwoField.frontLine = [target, other];
    addRestriction(G);

    expect(canAutomaticallyReadyCard(G, other, '1', 'start')).toBe(true);
  });

  it('does not block ability-driven switchState effects', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'target', restForDuration: 1 });
    G.playerField.energyLine = [source];
    G.playerTwoField.frontLine = [target];
    addRestriction(G);

    const result = switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [target.gameCardId],
        state: 'active',
      },
      source.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(target.restForDuration).toBe(0);
    expect(G.fieldEffects).toHaveLength(1);
  });

  it('tracks a specific target instance rather than the printed card identity', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const oldTarget = createTestCard({ gameCardId: 'target', cardNumber: 'TEST-LOCKED' });
    const newTarget = createTestCard({ gameCardId: 'new-target', cardNumber: 'TEST-LOCKED' });
    G.playerField.energyLine = [source];
    G.playerTwoField.sidelined = [oldTarget];
    G.playerTwoField.frontLine = [newTarget];
    addRestriction(G, source.gameCardId, oldTarget.gameCardId);

    expect(canAutomaticallyReadyCard(G, newTarget, '1', 'start')).toBe(true);
    expect(G.fieldEffects).toEqual([]);
  });

  it('keeps independent locks when a different source leaves the field', () => {
    const G = createTestGameState();
    const firstSource = createTestCard({ gameCardId: 'first-void' });
    const secondSource = createTestCard({ gameCardId: 'second-void' });
    const firstTarget = createTestCard({ gameCardId: 'first-target' });
    const secondTarget = createTestCard({ gameCardId: 'second-target' });
    G.playerField.sidelined = [firstSource];
    G.playerField.energyLine = [secondSource];
    G.playerTwoField.frontLine = [firstTarget, secondTarget];
    addRestriction(G, firstSource.gameCardId, firstTarget.gameCardId);
    addRestriction(G, secondSource.gameCardId, secondTarget.gameCardId);

    pruneExpiredStateChangeRestrictions(G);

    expect(G.fieldEffects).toHaveLength(1);
    expect(G.fieldEffects[0]).toMatchObject({
      sourceCardId: secondSource.gameCardId,
      targetCardId: secondTarget.gameCardId,
    });
  });

  it('expires when the source leaves its controller field', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'target' });
    G.playerField.sidelined = [source];
    G.playerTwoField.frontLine = [target];
    addRestriction(G);

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(true);
    expect(G.fieldEffects).toEqual([]);
  });

  it.each(['preventAutomaticReady', 'preventReady'] as const)(
    'keeps %s on a moved target until its front-line provider exits',
    (restrictionKind) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'provider' });
      const target = createTestCard({ gameCardId: 'target', restForDuration: 1 });
      G.playerField.frontLine = [source];
      G.playerTwoField.frontLine = [target];
      createStateChangeRestrictionHandler(
        G,
        {
          type: 'createStateChangeRestriction',
          target: 'choice',
          chosenTargets: ['target'],
          restrictionKind,
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start', 'end'],
          duration: 'whileSourceOnFrontLine',
        },
        source.gameCardId,
        '0',
      );
      moveCard(G, 'target', 'energyLine');
      expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
      expect(canAutomaticallyReadyCard(G, target, '1', 'end')).toBe(false);
      expect(canReadyCard(G, target, '1', '1')).toBe(restrictionKind === 'preventAutomaticReady');
      moveCard(G, 'provider', 'energyLine');
      moveCard(G, 'provider', 'frontLine');
      expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(true);
      expect(G.fieldEffects).toEqual([]);
    },
  );

  it('expires when the target leaves its owner front line', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'target' });
    G.playerField.energyLine = [source];
    G.playerTwoField.energyLine = [target];
    addRestriction(G);

    pruneExpiredStateChangeRestrictions(G);

    expect(G.fieldEffects).toEqual([]);
  });
  it('blocks both automatic and ability-driven ready while its source remains on the front line', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'ready-source' });
    const target = createTestCard({ gameCardId: 'locked-target', restForDuration: 1 });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: source.gameCardId,
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'whileSourceOnFrontLine',
      },
    ];

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
    switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [target.gameCardId],
        state: 'active',
      },
      source.gameCardId,
      '0',
      0,
    );
    expect(target.restForDuration).toBe(1);

    G.playerField.energyLine = [source];
    G.playerField.frontLine = [];
    switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [target.gameCardId],
        state: 'active',
      },
      source.gameCardId,
      '0',
      0,
    );

    expect(target.restForDuration).toBe(0);
    expect(G.fieldEffects).toEqual([]);
  });
  it('does not apply a front-line hard lock while its source is on the energy line', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'ready-source' });
    const target = createTestCard({ gameCardId: 'locked-target', restForDuration: 1 });
    G.playerField.energyLine = [source];
    G.playerTwoField.frontLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: source.gameCardId,
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'whileSourceOnFrontLine',
      },
    ];

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(true);
    expect(G.fieldEffects).toEqual([]);
  });

  it('does not apply a hard lock to a different target', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'ready-source' });
    const lockedTarget = createTestCard({ gameCardId: 'locked-target', restForDuration: 1 });
    const otherTarget = createTestCard({ gameCardId: 'other-target', restForDuration: 1 });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [lockedTarget, otherTarget];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: source.gameCardId,
        playerId: '0',
        targetCardId: lockedTarget.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'whileSourceOnFrontLine',
      },
    ];

    expect(canAutomaticallyReadyCard(G, otherTarget, '1', 'start')).toBe(true);
    switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [otherTarget.gameCardId],
        state: 'active',
      },
      source.gameCardId,
      '0',
      0,
    );

    expect(otherTarget.restForDuration).toBe(0);
    expect(lockedTarget.restForDuration).toBe(1);
  });

  it('keeps a fixed target-owned lock through source removal and target movement to the energy line', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'fixtureFQ-source' });
    const target = createTestCard({ gameCardId: 'locked-energy-target', restForDuration: 1 });
    G.playerField.sidelined = [source];
    G.playerTwoField.energyLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: source.gameCardId,
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
      },
    ];

    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(false);
    expect(canReadyCard(G, target, '1')).toBe(false);
    expect(G.fieldEffects).toHaveLength(1);
  });

  it('blocks numeric ready effects until the target owner reaches the release checkpoint', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'locked-target', restForDuration: 1 });
    G.playerTwoField.frontLine = [target];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: 'removed-source',
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
      },
    ];

    switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [target.gameCardId],
        state: 0 as unknown as 'active',
      },
      'effect-source',
      '0',
      0,
    );
    expect(target.restForDuration).toBe(1);

    releaseTargetOwnersNextAttackPhaseRestrictions(G, '0');
    expect(G.fieldEffects).toHaveLength(1);
    releaseTargetOwnersNextAttackPhaseRestrictions(G, '1');
    expect(G.fieldEffects).toEqual([]);

    switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'choice',
        chosenTargets: [target.gameCardId],
        state: 0 as unknown as 'active',
      },
      'effect-source',
      '0',
      0,
    );
    expect(target.restForDuration).toBe(0);
  });

  it("releases only the completed owner's timed suppression and preserves legacy suppression", () => {
    const G = createTestGameState();
    const releasedTarget = createTestCard({
      gameCardId: 'released-target',
      abilitiesSuppressed: true,
      suppressionEffects: [
        { duration: 'untilEndOfTargetOwnersNextAttackPhase', scope: 'base', targetOwner: '0' },
      ],
    });
    const retainedTarget = createTestCard({
      gameCardId: 'retained-target',
      suppressionEffects: [
        { duration: 'untilEndOfTargetOwnersNextAttackPhase', scope: 'base', targetOwner: '1' },
      ],
    });
    G.playerField.frontLine = [releasedTarget];
    G.playerTwoField.frontLine = [retainedTarget];

    releaseTargetOwnersNextAttackPhaseRestrictions(G, '0');

    expect(releasedTarget.suppressionEffects).toEqual([]);
    expect(releasedTarget.abilitiesSuppressed).toBe(true);
    expect(retainedTarget.suppressionEffects).toHaveLength(1);
  });

  it('prunes a fixed lock when its exact target instance leaves the field', () => {
    const G = createTestGameState();
    const departedTarget = createTestCard({ gameCardId: 'departed-target' });
    G.playerTwoField.sidelined = [departedTarget];
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: 'removed-source',
        playerId: '0',
        targetCardId: departedTarget.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
      },
    ];

    pruneExpiredStateChangeRestrictions(G);

    expect(G.fieldEffects).toEqual([]);
  });

  it.each(['frontLine', 'energyLine'] as const)(
    'keeps a turn lock on %s after source departure and attack-phase release, then expires at end turn',
    (zone) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'turn-source' });
      const target = createTestCard({ gameCardId: 'turn-target', restForDuration: 1 });
      G.playerField.frontLine = [source];
      G.playerTwoField[zone] = [target];
      expect(
        createStateChangeRestrictionHandler(
          G,
          {
            type: 'createStateChangeRestriction',
            target: zone === 'frontLine' ? 'opponentFrontLine' : 'opponentEnergyLine',
            restrictionKind: 'preventAutomaticReady',
            fromState: 'resting',
            toState: 'active',
            duringPhases: ['start', 'end'],
            duration: 'turn',
          },
          source.gameCardId,
          '0',
        ),
      ).toBe(1);

      expect(canAutomaticallyReadyCard(G, target, '1', 'end')).toBe(false);
      moveCard(G, source.gameCardId, 'sidelined');
      expect(canAutomaticallyReadyCard(G, target, '1', 'end')).toBe(false);
      releaseTargetOwnersNextAttackPhaseRestrictions(G, '1');
      expect(G.fieldEffects).toHaveLength(1);
      finalizeEndTurn(G, '0');
      expect(target.restForDuration).toBe(1);
      expect(G.fieldEffects).toEqual([]);
      expect(canAutomaticallyReadyCard(G, target, '1', 'end')).toBe(true);
    },
  );
});

it('expires target-owned attack and block restrictions only for the completing player', () => {
  const G = createTestGameState();
  const duration = 'untilEndOfTargetOwnersNextAttackPhase';
  G.fieldEffects.push(
    {
      type: 'attackingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration,
      targetOwner: '1',
      targetCardIds: ['one'],
    },
    {
      type: 'blockingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration,
      targetOwner: '1',
      targetCardIds: ['one'],
    },
    {
      type: 'blockingRestriction',
      sourceCardId: 'other',
      playerId: '1',
      duration,
      targetOwner: '0',
      targetCardIds: ['zero'],
    },
  );

  releaseTargetOwnersNextAttackPhaseRestrictions(G, '1');

  expect(G.fieldEffects).toEqual([
    expect.objectContaining({
      type: 'blockingRestriction',
      targetOwner: '0',
      targetCardIds: ['zero'],
    }),
  ]);
});

it.each(['legacy', 'native'] as const)(
  'clears only the departing card from combat restrictions on %s cards',
  (representation) => {
    const definition = createTestCard({ cardNumber: 'TEST-DEPARTURE' });
    const card = (id: string) =>
      representation === 'native'
        ? createNativeInstance(definition, id)
        : { ...definition, gameCardId: id };
    const G = createTestGameState();
    G.playerTwoField.frontLine = [card('departing'), card('remaining')];
    const singleTarget = {
      type: 'attackingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
      targetCardIds: ['departing'],
    } as const;
    const twoTargets = {
      type: 'blockingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
      targetCardIds: ['departing', 'remaining'],
    } as const;
    const playerLimit = {
      type: 'attackingRestriction',
      sourceCardId: 'limit-source',
      playerId: '1',
      duration: 'turn',
      playerAttackLimit: 1,
    } as const;
    G.fieldEffects = [
      { ...singleTarget, targetCardIds: [...singleTarget.targetCardIds] },
      { ...twoTargets, targetCardIds: [...twoTargets.targetCardIds] },
      playerLimit,
    ];

    withCardDefinitions(
      (number) => (number === definition.cardNumber ? definition : undefined),
      () => {
        moveCard(G, 'departing', 'energyLine');
        expect(G.playerTwoField.energyLine[0]?.gameCardId).toBe('departing');
        expect(G.fieldEffects).toHaveLength(3);
        moveCard(G, 'departing', 'hand');
        expect(G.playerTwoField.hand.map((target) => target.gameCardId)).toContain('departing');
        moveCard(G, 'departing', 'frontLine');
      },
    );

    expect(G.playerTwoField.frontLine.map((target) => target.gameCardId)).toContain('departing');
    expect(G.fieldEffects).toEqual([{ ...twoTargets, targetCardIds: ['remaining'] }, playerLimit]);
  },
);
