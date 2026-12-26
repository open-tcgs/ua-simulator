import { describe, expect, it } from 'vitest';
import type { EffectAction } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { resolveCombatState } from '../logic/combat/resolveCombatState';
import { moveCard } from './moveCard';
import { triggerAbilityHandler } from '../../actions/triggerAbility';

const mandatoryReturnAction: Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'raidTopReturnToHandInstead' }
> = { type: 'replacementEffect', effectType: 'raidTopReturnToHandInstead' };

function createReturnState(
  options: {
    hiddenCount?: number;
    line?: 'frontLine' | 'energyLine';
    directBaseEnergy?: number;
    publicAttachment?: boolean;
    nested?: boolean;
    includePostReturn?: boolean;
  } = {},
) {
  const directBase = createTestCard({
    gameCardId: 'direct-base',
    requiredEnergy: options.directBaseEnergy ?? 2,
    visibility: 'public',
  });
  const nestedBase = createTestCard({ gameCardId: 'nested-base', visibility: 'private' });
  if (options.nested) {
    directBase.isRaided = true;
    directBase.raidedCard = nestedBase.gameCardId;
    directBase.cardsUnder = [nestedBase];
  }
  const hiddenAttachments = Array.from({ length: options.hiddenCount ?? 2 }, (_, index) =>
    createTestCard({ gameCardId: `hidden-${index}`, visibility: 'private' }),
  );
  const publicAttachment = options.publicAttachment
    ? createTestCard({ gameCardId: 'public-attachment', visibility: 'public' })
    : undefined;
  const postReturnAbility = {
    id: 'raid-top-post-return',
    timing: 'onRaidedTopReturnedToHand' as const,
    optional: true,
    conditions: [
      { type: 'isRaided' as const, checkProperty: 'triggeringCardPreviousState' as const },
      {
        type: 'cardsUnderCount' as const,
        checkProperty: 'triggeringCardPreviousState' as const,
        operator: '>=' as const,
        value: 3,
        restrictions: { visibility: 'hidden' as const },
      },
      {
        type: 'directReturnedRaidBaseRestriction' as const,
        restrictions: { energyMax: 2, zones: ['sidelined'] as ['sidelined'] },
      },
    ],
    actions: [
      {
        type: 'playCard' as const,
        target: 'directReturnedRaidBase' as const,
        playState: 'resting' as const,
        zones: ['sidelined'] as ['sidelined'],
        restrictions: { zones: ['sidelined'] as ['sidelined'], energyMax: 2 },
      },
    ],
  };
  const raidTop = createTestCard({
    gameCardId: 'raid-top',
    isRaided: true,
    raidedCard: directBase.gameCardId,
    cardsUnder: [directBase, ...hiddenAttachments, ...(publicAttachment ? [publicAttachment] : [])],
    abilities: [
      {
        id: 'raid-top-mandatory-return',
        timing: 'continuous',
        conditions: [
          { type: 'isRaided' },
          {
            type: 'cardsUnderCount',
            operator: '>=',
            value: 2,
            restrictions: { visibility: 'hidden' },
          },
        ],
        actions: [mandatoryReturnAction],
      },
      ...(options.includePostReturn === false ? [] : [postReturnAbility]),
    ],
  });
  const unrelated = createTestCard({ gameCardId: 'unrelated-sideline', requiredEnergy: 1 });
  const line = options.line ?? 'frontLine';
  const G = createTestGameState({
    playerField: createTestField({ [line]: [raidTop], sidelined: [unrelated] }),
  });
  return {
    G,
    raidTop,
    directBase,
    nestedBase,
    hiddenAttachments,
    publicAttachment,
    unrelated,
    line,
  };
}

describe('raidTopReturnToHandInstead', () => {
  it.each(['frontLine', 'energyLine'] as const)(
    'returns the qualifying Raid top from %s to hand without a replacement prompt',
    (line) => {
      const { G, raidTop, directBase, hiddenAttachments } = createReturnState({ line });

      const result = moveCard(G, raidTop.gameCardId, 'removal', 'source', undefined, 'ability');

      expect(result).toBeUndefined();
      expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
      expect(G.playerField[line]).toHaveLength(0);
      expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
      expect(G.playerField.sidelined.map((card) => card.gameCardId).sort()).toEqual(
        [
          'unrelated-sideline',
          directBase.gameCardId,
          ...hiddenAttachments.map((card) => card.gameCardId),
        ].sort(),
      );
      expect(G.playerField.removal).toHaveLength(0);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: raidTop.gameCardId,
          from: line,
          to: 'hand',
        }),
      );
    },
  );

  it('retains the Raid base when an own ability returns the top and activates its sideline ability', () => {
    const { G, raidTop, directBase } = createReturnState({ includePostReturn: false });
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'source' }));
    G.activeResolution = { sourceCardId: 'source', playerId: '0' };
    raidTop.abilities?.push({
      id: 'raid-top-sideline',
      timing: 'onSidelined',
      conditions: [{ type: 'isRaided', checkProperty: 'triggeringCardPreviousState' }],
      actions: [{ type: 'draw', count: 1 }],
    });

    moveCard(G, raidTop.gameCardId, 'hand', 'source', undefined, {
      category: 'ability',
      sourceCardId: 'source',
      sourcePlayerId: '0',
    });

    expect(G.activeResolution.lastMovedCardId).toBe(raidTop.gameCardId);
    expect(G.playerField.hand.map(({ gameCardId }) => gameCardId)).toEqual([raidTop.gameCardId]);
    expect(G.playerField.sidelined.map(({ gameCardId }) => gameCardId)).toContain(
      directBase.gameCardId,
    );
    triggerAbilityHandler(
      G,
      { type: 'triggerAbility', target: 'lastMovedCard', abilityTiming: 'onSidelined' },
      'source',
      '0',
      0,
    );

    expect(G.pendingAbilities).toMatchObject([
      {
        ability: { id: 'raid-top-sideline' },
        context: {
          previousZone: 'frontLine',
          destinationZone: 'hand',
          triggeringCardPreviousState: { isRaided: true, raidBaseCardId: directBase.gameCardId },
        },
      },
    ]);
  });
  it('also applies atomically for a battle departure', () => {
    const { G, raidTop } = createReturnState();

    moveCard(G, raidTop.gameCardId, 'sidelined', 'combat-source', undefined, 'battle');

    expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: raidTop.gameCardId,
        from: 'frontLine',
        to: 'hand',
      }),
    );
  });

  it('dispatches the post-split event only after the direct base is sidelined', () => {
    const { G, raidTop, directBase } = createReturnState({ hiddenCount: 3 });

    moveCard(G, raidTop.gameCardId, 'sidelined', 'source', undefined, 'ability');

    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0]).toMatchObject({
      ability: { id: 'raid-top-post-return' },
      context: {
        returnedTopId: raidTop.gameCardId,
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        priorHiddenAttachedCount: 3,
        wasRaidTopReturnReplacement: true,
      },
    });
    expect(G.pendingAbilities[0]?.context?.priorHiddenAttachedCards).toHaveLength(3);
  });

  it.each([
    [2, 0],
    [3, 1],
  ])(
    'dispatches the post-return timing only with %i hidden attachments',
    (hiddenCount, pendingCount) => {
      const { G, raidTop } = createReturnState({ hiddenCount, includePostReturn: false });
      raidTop.abilities?.push({
        id: 'unconditional-post-return-probe',
        timing: 'onRaidedTopReturnedToHand',
        actions: [{ type: 'draw', count: 1 }],
      });

      moveCard(G, raidTop.gameCardId, 'sidelined', 'source', undefined, 'ability');

      expect(G.pendingAbilities).toHaveLength(pendingCount);
      if (pendingCount === 1) {
        expect(G.pendingAbilities[0]?.ability.id).toBe('unconditional-post-return-probe');
      }
    },
  );

  it('does not qualify public attachments or a single hidden attachment', () => {
    const publicOnly = createReturnState({ hiddenCount: 1, publicAttachment: true });
    moveCard(
      publicOnly.G,
      publicOnly.raidTop.gameCardId,
      'removal',
      'source',
      undefined,
      'ability',
    );
    expect(publicOnly.G.playerField.removal.map((card) => card.gameCardId)).toEqual([
      publicOnly.raidTop.gameCardId,
    ]);
    expect(publicOnly.G.pendingAbilities).toHaveLength(0);

    const oneHidden = createReturnState({ hiddenCount: 1 });
    moveCard(oneHidden.G, oneHidden.raidTop.gameCardId, 'removal', 'source', undefined, 'ability');
    expect(oneHidden.G.playerField.removal.map((card) => card.gameCardId)).toEqual([
      oneHidden.raidTop.gameCardId,
    ]);
  });

  it('uses the ordinary move path and emits no post-return event when the Raid marker is absent', () => {
    const { G, raidTop } = createReturnState();
    raidTop.isRaided = false;
    raidTop.raidedCard = undefined;

    moveCard(G, raidTop.gameCardId, 'removal', 'source', undefined, 'ability');

    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('treats attachment under another card as a field departure and returns the top to hand', () => {
    const { G, raidTop } = createReturnState({ hiddenCount: 2 });
    const destinationHost = createTestCard({ gameCardId: 'destination-host' });
    G.playerField.energyLine = [destinationHost];

    moveCard(G, raidTop.gameCardId, 'under', destinationHost.gameCardId, undefined, 'ability');

    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
    expect(destinationHost.cardsUnder).toEqual([]);
    expect(G.playerField.sidelined).toEqual(
      expect.arrayContaining([expect.objectContaining({ gameCardId: 'direct-base' })]),
    );
  });

  it('preserves ordinary nested stack flattening without duplicate identities', () => {
    const { G, raidTop, directBase, nestedBase, hiddenAttachments } = createReturnState({
      hiddenCount: 2,
      nested: true,
      includePostReturn: false,
    });

    moveCard(G, raidTop.gameCardId, 'life', 'source', undefined, 'ability');

    const resultingIds = [
      ...G.playerField.hand,
      ...G.playerField.sidelined,
      ...G.playerField.life,
      ...G.playerField.removal,
    ].map((card) => card.gameCardId);
    expect(resultingIds).toEqual(
      expect.arrayContaining([
        raidTop.gameCardId,
        directBase.gameCardId,
        nestedBase.gameCardId,
        ...hiddenAttachments.map((card) => card.gameCardId),
      ]),
    );
    expect(new Set(resultingIds).size).toBe(resultingIds.length);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
  });

  it('clears fixed target-owner locks before the forced field departure', () => {
    const { G, raidTop } = createReturnState();
    G.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: 'lock-source',
        playerId: '1',
        targetCardId: raidTop.gameCardId,
        targetOwner: '0',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
      },
    ];

    moveCard(G, raidTop.gameCardId, 'removal', 'source', undefined, 'ability');

    expect(G.fieldEffects).toEqual([]);
  });

  it('takes priority over a simultaneously eligible legacy Raid-top replacement', () => {
    const { G, raidTop } = createReturnState();
    const legacyHand = createTestCard({ gameCardId: 'legacy-hand' });
    G.playerField.hand = [legacyHand];
    raidTop.abilities?.unshift({
      id: 'legacy-raid-top-replacement',
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'raidTopSidelineInstead',
          directRaidBaseRestrictions: { energyMin: 0 },
          departureCauses: ['opponentAbility'],
          replacementRestrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
        },
      ],
    });

    moveCard(G, raidTop.gameCardId, 'removal', 'opponent-source', undefined, {
      category: 'ability',
      kind: 'directSideline',
      sourceCardId: 'opponent-source',
      sourcePlayerId: '1',
    });

    expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
    expect(G.playerField.hand.map((card) => card.gameCardId).sort()).toEqual(
      [legacyHand.gameCardId, raidTop.gameCardId].sort(),
    );
  });

  it('resumes a synthetic battle host exactly once after the mandatory return', () => {
    const { G, raidTop } = createReturnState();
    const attacker = createTestCard({ gameCardId: 'battle-attacker', power: 5000 });
    G.playerTwoField.frontLine = [attacker];
    G.combatState = {
      phase: 'BATTLE_RESOLUTION',
      attackerIndex: 0,
      attackerId: '1',
      attackerZone: 'frontLine',
      blockerIndex: 0,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '0',
      snipeTargetIndex: null,
    };

    expect(resolveCombatState(G, { playerId: '1' }).status).toBe('COMPLETE');
    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain(raidTop.gameCardId);
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_WIN_TRIGGERS');
    expect(G.turnHistory.events.filter((event) => event.type === 'battleResolved')).toHaveLength(1);

    resolveCombatState(G, { playerId: '1' });
    expect(G.turnHistory.events.filter((event) => event.type === 'battleResolved')).toHaveLength(1);
  });
});
