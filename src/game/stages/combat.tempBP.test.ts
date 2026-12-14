import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, it, expect } from 'vitest';
import { blockStage } from './combat';
import { resolveEffect } from '../effectResolver';
import { processEndOfTurn } from '../moves/end';
import { CardAbility } from '@core-types';
import {
  createTestGameState,
  createTestCtx,
  createTestEvents,
  TestMoveFn,
  createTestCombatState,
  createTestCard,
} from '../test/factories';

function setupTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
  });
  const events = createTestEvents();

  return { G, ctx, events };
}

describe('Temp BP Logic', () => {
  it('Trigger applies tempBP', () => {
    const { G } = setupTest();
    const card = createTestCard({ color: 'yellow' });
    card.gameCardId = 'test-card-1';
    G.playerField.frontLine = [card];

    const ability: CardAbility = {
      id: 'test-ability',
      timing: 'onTrigger',
      actions: [
        {
          type: 'modifyBP',
          target: 'choice',
          chosenTargets: ['test-card-1'],
          amount: 3000,
        },
      ],
    };

    resolveEffect(G, ability, 'source-card', '0', true);

    const updatedCard = G.playerField.frontLine[0];
    expect(resolvedBpDelta(G, updatedCard)).toBe(3000);
  });

  it('Combat uses tempBP (Attacker Buffed wins)', () => {
    const { G, ctx, events } = setupTest();

    // Attacker: Base 3000 + Temp 3000 = 6000
    const attackerCard = createTestCard({
      color: 'yellow',
      power: 3000,
      tempBP: 3000,
      restForDuration: 0,
    });

    // Blocker: Base 5000
    const blockerCard = createTestCard({ color: 'blue', power: 5000, restForDuration: 0 });

    G.playerField.frontLine = [attackerCard];
    G.playerTwoField.frontLine = [blockerCard];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: '0',
      snipeTargetIndex: null,
    });

    // Move: declareBlock
    (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0);

    // Blocker should be sidelined (6000 > 5000)
    expect(G.playerTwoField.frontLine.length).toBe(0);
    expect(G.playerTwoField.sidelined.length).toBe(1);
  });

  it('Combat uses tempBP (Blocker Buffed wins)', () => {
    const { G, ctx, events } = setupTest();

    // Attacker: Base 5000
    const attackerCard = createTestCard({ color: 'yellow', power: 5000, restForDuration: 0 });

    // Blocker: Base 3000 + Temp 3000 = 6000
    const blockerCard = createTestCard({
      color: 'blue',
      power: 3000,
      tempBP: 3000,
      restForDuration: 0,
    });

    G.playerField.frontLine = [attackerCard];
    G.playerTwoField.frontLine = [blockerCard];
    G.combatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: '0',
      snipeTargetIndex: null,
    };

    // Move: declareBlock
    (blockStage.moves?.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0);

    // Blocker should remain (6000 > 5000) and attacker just rested (handled by startAttack usually, but block outcome is what matters here)
    // blockStage.moves.declareBlock logic:
    // if attacker >= blocker -> sideline blocker
    // else -> do nothing (blocker wins/survives)

    expect(G.playerTwoField.frontLine.length).toBe(1);
    expect(G.playerTwoField.sidelined.length).toBe(0);
  });

  it('End of Turn resets tempBP', () => {
    const { G } = setupTest();

    const card = createTestCard({ color: 'yellow', tempBP: 3000 });
    G.playerField.frontLine = [card];

    processEndOfTurn(G.playerField, G.playerTwoField);

    expect(resolvedBpDelta(G, G.playerField.frontLine[0])).toBe(0);
  });
});
