import { describe, expect, it } from 'vitest';
import type { EffectAction, GameState } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from '../logic/abilityMoves/moveReplacement';
import { moveCard } from './moveCard';

const raidReplacementAction: Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'raidTopSidelineInstead' }
> = {
  type: 'replacementEffect' as const,
  effectType: 'raidTopSidelineInstead' as const,
  directRaidBaseRestrictions: { energyMin: 4 },
  departureCauses: ['battle', 'opponentAbility'],
  replacementRestrictions: { zones: ['hand'] as const, minSelection: 1, maxSelection: 1 },
};

function createReplacementState(
  options: {
    line?: 'frontLine' | 'energyLine';
    directBaseEnergy?: number;
    nested?: boolean;
  } = {},
) {
  const directBase = createTestCard({
    gameCardId: 'direct-base',
    name: 'Direct Base',
    requiredEnergy: options.directBaseEnergy ?? 4,
    ...(options.nested ? { isRaided: true, raidedCard: 'nested-base', cardsUnder: [] } : {}),
  });
  const nestedBase = createTestCard({ gameCardId: 'nested-base', requiredEnergy: 1 });
  const raidTop = createTestCard({
    gameCardId: 'raid-top',
    name: 'Raid Top',
    isRaided: true,
    raidedCard: directBase.gameCardId,
    cardsUnder: options.nested ? [directBase, nestedBase] : [directBase],
    abilities: [
      {
        id: 'raid-top-replacement',
        timing: 'continuous',
        actions: [raidReplacementAction],
      },
    ],
  });
  const handCard = createTestCard({ gameCardId: 'replacement-hand', name: 'Replacement Hand' });
  const line = options.line ?? 'frontLine';
  const G = createTestGameState({
    playerField: createTestField({
      [line]: [raidTop],
      hand: [handCard],
    }),
    playerTwoField: createTestField({
      frontLine: [createTestCard({ gameCardId: 'opponent-source', power: 5000 })],
    }),
    activeResolution: {
      playerId: '1',
      turnPlayerId: '1',
      phase: 'ITERATING_ACTIONS',
    },
  });
  return { G, directBase, nestedBase, raidTop, handCard, line };
}

const opponentAbilityCause = {
  category: 'ability' as const,
  kind: 'directSideline' as const,
  sourceCardId: 'opponent-source',
  sourcePlayerId: '1',
};

function getActiveResolutionForAssertion(G: GameState): GameState['activeResolution'] {
  return G.activeResolution;
}

describe('raidTopSidelineInstead', () => {
  it('pauses before an opponent ability move to a non-Sideline destination and exposes only hand cards', () => {
    const { G, raidTop, handCard } = createReplacementState({ line: 'energyLine' });

    const result = moveCard(
      G,
      raidTop.gameCardId,
      'removal',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );

    expect(result).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickMoveReplacement',
      playerId: '0',
    });
    expect(G.playerField.energyLine.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
    expect(G.activeResolution?.pendingMoveReplacement?.replacement).toMatchObject({
      effectType: 'raidTopSidelineInstead',
      validReplacementCardIds: [handCard.gameCardId],
      directRaidBaseCardId: 'direct-base',
    });
  });

  it('uses recorded controller provenance even after the opponent source has left the field', () => {
    const { G, raidTop } = createReplacementState();
    G.playerTwoField.frontLine = [];

    const result = moveCard(
      G,
      raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement' });
    expect(G.activeResolution?.pendingMoveReplacement?.replacement.effectType).toBe(
      'raidTopSidelineInstead',
    );
  });

  it('acceptance sidelines exactly the hand card and Raid top while preserving nested topology before events', () => {
    const { G, directBase, raidTop, handCard, line } = createReplacementState({ nested: true });
    directBase.tempBP = 2000;
    moveCard(G, raidTop.gameCardId, 'removal', 'opponent-source', undefined, opponentAbilityCause);

    expect(
      acceptMoveReplacement(G, '0', handCard.gameCardId, G.activeResolution?.resolutionDecision),
    ).not.toBe('INVALID_MOVE');

    expect(G.playerField[line].map((card) => card.gameCardId)).toEqual(['direct-base']);
    expect(G.playerField.frontLine[0]).toMatchObject({
      gameCardId: 'direct-base',
      isRaided: true,
      raidedCard: 'nested-base',
      tempBP: 0,
    });
    expect(G.playerField.frontLine[0]?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'nested-base',
    ]);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
      handCard.gameCardId,
      raidTop.gameCardId,
    ]);
    expect(G.playerField.removal).toHaveLength(0);
    expect(
      G.turnHistory.events.filter(
        (event) => event.type === 'movedToZone' && event.cardId === raidTop.gameCardId,
      ),
    ).toHaveLength(1);
    expect(
      G.turnHistory.events.filter(
        (event) => event.type === 'sidelined' && event.cardId === raidTop.gameCardId,
      ),
    ).toHaveLength(1);
    expect(
      G.turnHistory.events.some(
        (event) =>
          'cardId' in event && (event.cardId === 'direct-base' || event.cardId === 'nested-base'),
      ),
    ).toBe(false);
  });

  it('rejects a stale malformed Raid stack before moving the selected hand card', () => {
    const { G, raidTop, handCard } = createReplacementState();
    moveCard(G, raidTop.gameCardId, 'removal', 'opponent-source', undefined, opponentAbilityCause);

    // The game cannot normally mutate while the prompt is open, but the
    // replacement handler must still be atomic if a stale state is supplied.
    raidTop.cardsUnder = [];

    expect(
      acceptMoveReplacement(G, '0', handCard.gameCardId, G.activeResolution?.resolutionDecision),
    ).toBe('INVALID_MOVE');
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([handCard.gameCardId]);
    expect(G.playerField.sidelined).toHaveLength(0);

    const staleProvenance = createReplacementState();
    moveCard(
      staleProvenance.G,
      staleProvenance.raidTop.gameCardId,
      'removal',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );
    const pending = staleProvenance.G.activeResolution?.pendingMoveReplacement;
    if (pending?.originalMove.cause?.category === 'ability') {
      pending.originalMove.cause = {
        ...pending.originalMove.cause,
        sourcePlayerId: 'unresolvable-controller',
      };
    }

    expect(acceptMoveReplacement(staleProvenance.G, '0', staleProvenance.handCard.gameCardId)).toBe(
      'INVALID_MOVE',
    );
    expect(staleProvenance.G.playerField.hand.map((card) => card.gameCardId)).toEqual([
      staleProvenance.handCard.gameCardId,
    ]);
    expect(staleProvenance.G.playerField.sidelined).toHaveLength(0);
  });

  it('decline performs the original move and full stack split once without another offer', () => {
    const { G, raidTop } = createReplacementState({ nested: true });
    moveCard(G, raidTop.gameCardId, 'removal', 'opponent-source', undefined, opponentAbilityCause);

    expect(declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision)).not.toBe(
      'INVALID_MOVE',
    );

    expect(G.playerField.frontLine).toHaveLength(0);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual([raidTop.gameCardId]);
    expect(G.playerField.sidelined.map((card) => card.gameCardId).sort()).toEqual([
      'direct-base',
      'nested-base',
    ]);
    expect(G.activeResolution?.pendingMoveReplacement).toBeUndefined();
  });

  it('fails closed for own, arbitrary, or unattributed causes and a malformed/deeper direct base', () => {
    const own = createReplacementState();
    moveCard(own.G, own.raidTop.gameCardId, 'sidelined', 'own-source', undefined, {
      ...opponentAbilityCause,
      sourceCardId: 'own-source',
      sourcePlayerId: '0',
    });
    expect(own.G.activeResolution?.pendingMoveReplacement).toBeUndefined();

    const unattributed = createReplacementState();
    moveCard(
      unattributed.G,
      unattributed.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      {
        category: 'ability',
        kind: 'directSideline',
        sourceCardId: 'opponent-source',
      },
    );
    expect(unattributed.G.activeResolution?.pendingMoveReplacement).toBeUndefined();

    const arbitraryController = createReplacementState();
    moveCard(
      arbitraryController.G,
      arbitraryController.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      { ...opponentAbilityCause, sourcePlayerId: 'unresolvable-controller' },
    );
    expect(arbitraryController.G.activeResolution?.pendingMoveReplacement).toBeUndefined();

    const lowDirect = createReplacementState({ directBaseEnergy: 3, nested: true });
    const deeperRaidCard = lowDirect.raidTop.cardsUnder?.[1];
    if (deeperRaidCard) deeperRaidCard.requiredEnergy = 5;
    moveCard(
      lowDirect.G,
      lowDirect.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );
    expect(lowDirect.G.activeResolution?.pendingMoveReplacement).toBeUndefined();

    const malformedDeeperBase = createReplacementState({ nested: true });
    malformedDeeperBase.raidTop.raidedCard = malformedDeeperBase.nestedBase.gameCardId;
    moveCard(
      malformedDeeperBase.G,
      malformedDeeperBase.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );
    expect(malformedDeeperBase.G.activeResolution?.pendingMoveReplacement).toBeUndefined();
  });

  it('uses a synthetic combat host and resumes after battle exactly once', () => {
    const { G, raidTop, handCard } = createReplacementState();
    G.activeResolution = undefined;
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

    const result = moveCard(G, raidTop.gameCardId, 'sidelined', 'opponent-source', undefined, {
      category: 'battle',
      kind: 'battleDefeat',
      attackerCardId: 'opponent-source',
      blockerCardId: raidTop.gameCardId,
      battleResult: 'win',
    });
    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement' });
    const activeResolution = getActiveResolutionForAssertion(G);
    expect(activeResolution?.pendingMoveReplacement?.resume).toMatchObject({
      kind: 'combatBattle',
      battleResult: 'win',
    });

    expect(
      acceptMoveReplacement(G, '0', handCard.gameCardId, activeResolution?.resolutionDecision),
    ).not.toBe('INVALID_MOVE');
    expect(G.activeResolution).toBeUndefined();
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_WIN_TRIGGERS');
    expect(G.combatState.battleResult).toBe('win');
    expect(G.turnHistory.events.filter((event) => event.type === 'battleResolved')).toHaveLength(1);
  });

  it('promotes the direct base with the Raid top current active/resting state and public visibility', () => {
    const activeOverRested = createReplacementState({ nested: true });
    activeOverRested.directBase.restForDuration = 1;
    activeOverRested.directBase.visibility = 'private';
    activeOverRested.raidTop.restForDuration = 0;

    moveCard(
      activeOverRested.G,
      activeOverRested.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );
    expect(
      acceptMoveReplacement(
        activeOverRested.G,
        '0',
        activeOverRested.handCard.gameCardId,
        activeOverRested.G.activeResolution?.resolutionDecision,
      ),
    ).not.toBe('INVALID_MOVE');
    expect(activeOverRested.G.playerField.frontLine[0]).toMatchObject({
      gameCardId: 'direct-base',
      restForDuration: 0,
      visibility: 'public',
    });

    const restedOverActive = createReplacementState();
    restedOverActive.directBase.restForDuration = 0;
    restedOverActive.raidTop.restForDuration = 1;

    moveCard(
      restedOverActive.G,
      restedOverActive.raidTop.gameCardId,
      'sidelined',
      'opponent-source',
      undefined,
      opponentAbilityCause,
    );
    expect(
      acceptMoveReplacement(
        restedOverActive.G,
        '0',
        restedOverActive.handCard.gameCardId,
        restedOverActive.G.activeResolution?.resolutionDecision,
      ),
    ).not.toBe('INVALID_MOVE');
    expect(restedOverActive.G.playerField.frontLine[0]).toMatchObject({
      gameCardId: 'direct-base',
      restForDuration: 1,
      visibility: 'public',
    });
  });
});
