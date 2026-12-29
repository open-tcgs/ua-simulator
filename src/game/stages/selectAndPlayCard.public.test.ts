import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test';
import { createBoardgameIoDeckTestAdapter } from '../test/driver/runtimeAdapter';

describe('selectAndPlayCard invalid placement through the client path', () => {
  it('rejects without clearing reveals or mutating state, then accepts a legal destination', async () => {
    const card = createTestCard({
      gameCardId: 'restricted-client-play',
      apCost: 0,
      playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
    });
    const ability = createTestAbility({ actions: [{ type: 'playCard', target: 'choice' }] });
    const decision = { decisionId: 'client-placement', revision: 0 };
    const reveal = { cardId: 'revealed-card', playerId: '0', timestamp: 123 };
    const base = createTestGameState();
    const initialState = {
      ...base,
      setupComplete: true,
      phase: 'play' as const,
      stage: 'pickAbilityTarget' as const,
      playerField: {
        ...base.playerField,
        apAvailable: 1,
        energyAvailable: 1,
        hand: [card],
        life: [createTestCard({ gameCardId: 'p0-life' })],
      },
      playerTwoField: {
        ...base.playerTwoField,
        life: [createTestCard({ gameCardId: 'p1-life' })],
      },
      activeResolution: {
        playerId: '0',
        sourceCardId: 'source-card',
        phase: 'ITERATING_ACTIONS' as const,
        actionIndex: 0,
        ability,
        validTargets: [card.gameCardId],
        resolutionDecision: decision,
      },
      pendingAbilities: [{ ability, sourceCardId: 'source-card', playerId: '0' }],
      publicReveals: [reveal],
      lastPublicReveal: reveal,
    };
    const runtime = await createBoardgameIoDeckTestAdapter(initialState);
    const beforeGame = structuredClone(runtime.getState('0'));
    const beforeCtx = structuredClone(runtime.getCtx('0'));
    const beforeStateId = runtime.getStoreState('0')._stateID;

    const invalid = await runtime.selectAndPlayCard(
      card.gameCardId,
      'frontLine',
      undefined,
      '0',
      decision,
    );

    expect(invalid.applied).toBe(false);
    expect(runtime.getState('0')).toEqual(beforeGame);
    expect(runtime.getCtx('0')).toEqual(beforeCtx);
    expect(runtime.getStoreState('0')._stateID).toBe(beforeStateId);
    expect(runtime.getState('0').publicReveals).toEqual([reveal]);
    expect(runtime.getState('0').lastPublicReveal).toEqual(reveal);
    expect(runtime.getState('0').turnHistory.events).toEqual(beforeGame.turnHistory.events);

    const valid = await runtime.selectAndPlayCard(
      card.gameCardId,
      'energyLine',
      undefined,
      '0',
      decision,
    );

    expect(valid.applied).toBe(true);
    expect(
      runtime
        .getState('0')
        .playerField.energyLine.some((candidate) => candidate.gameCardId === card.gameCardId),
    ).toBe(true);
    expect(runtime.getState('0').pendingAbilities).toHaveLength(0);
  });
});
