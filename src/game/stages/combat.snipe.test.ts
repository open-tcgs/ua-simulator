import { describe, it, expect } from 'vitest';
import { getActiveResolutionDecisionToken } from '@core-types';
import { setupClient, waitForSync } from '../test/test-utils';
import {
  createTestCard,
  createTestDrawAction,
  createTestGameState,
  createTestAbility,
} from '../test';

describe('Snipe Mechanic', () => {
  it('should allow attacking a specific unit with Snipe', async () => {
    const G = createTestGameState();

    // Setup: Attacker has Snipe
    const attackerCard = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      damage: 1,
      power: 5000,
      keywords: { snipe: { name: 'snipe' as const, value: 1 } },
    };
    G.playerField.frontLine = [attackerCard];

    // Defender has two units
    const defenderUnit1 = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'defender1',
      power: 2000,
    };
    const defenderUnit2 = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'defender2',
      power: 3000,
    };
    G.playerTwoField.frontLine = [defenderUnit1, defenderUnit2];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0 } = await setupClient(G);
    await waitForSync();

    // Move: startSnipeAttack on index 0
    p0.moves.startSnipeAttack(0);
    await waitForSync();

    // Verify intermediate state
    let state = p0.store.getState().G;
    expect(state.targetUnit).toBe(true);
    expect(state.combatState?.snipeTargetIndex).toBeNull();

    // Move: selectSnipeTarget on index 1 (defenderUnit2)
    p0.moves.selectSnipeTarget(1);
    await waitForSync();

    // Verify state
    state = p0.store.getState().G;
    // Attacker (5000) vs DefenderUnit2 (3000) -> Defender Sidelined
    expect(state.playerTwoField.frontLine.length).toBe(1);
    expect(state.playerTwoField.frontLine[0].gameCardId).toBe('defender1');
    expect(state.playerTwoField.sidelined.length).toBe(1);
    expect(state.playerTwoField.sidelined[0].gameCardId).toBe('defender2');

    // Attacker should be rested
    expect(state.playerField.frontLine[0].restForDuration).toBe(1);
  });

  it('should allow attacking a unit with Snipe + Impact', async () => {
    const G = createTestGameState();

    // Setup: Attacker has Snipe AND Impact
    const attackerCard = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      damage: 1,
      power: 5000,
      keywords: {
        snipe: { name: 'snipe' as const, value: 1 },
        impact: { name: 'impact' as const, value: 1 },
      },
    };
    G.playerField.frontLine = [attackerCard];

    // Defender has a unit
    const defenderUnit1 = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'defender1',
      power: 2000,
    };
    G.playerTwoField.frontLine = [defenderUnit1];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.life = [
      createTestCard({
        color: 'blue',
        abilities: [
          {
            ...createTestAbility({
              timing: 'onTrigger',
              triggerType: 'draw',
            }),
            actions: [createTestDrawAction()],
          },
        ],
      }),
      createTestCard({ color: 'blue' }),
    ];
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    // Move: startSnipeAttack on index 0
    p0.moves.startSnipeAttack(0);
    await waitForSync();

    // Move: selectSnipeTarget on index 0 (defenderUnit1)
    p0.moves.selectSnipeTarget(0);
    await waitForSync();

    // Should wait for life target
    let state = p0.store.getState().G;
    expect(state.combatState?.lifeToTarget).toBe(1);
    expect(state.targetLife).toBe(true);
    expect(state.targetUnit).toBe(false);

    // Move: targetLife
    p0.moves.targetLife(0);
    await waitForSync();

    // The defending player uses the revealed Draw trigger.
    const defending = p1.store.getState().G;
    expect(defending.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
    p1.moves.resolveNextAbility(
      getActiveResolutionDecisionToken(defending.activeResolution, defending.stage ?? ''),
    );
    await waitForSync();

    state = p0.store.getState().G;
    expect(state.playerTwoField.frontLine.length).toBe(0);
    // 1 = sniped blocker, 1 = life trigger card moved to sidelined after onTrigger resolves
    expect(state.playerTwoField.sidelined.length).toBe(2);

    // Impact damage dealt - 1 life removed
    expect(state.playerTwoField.life.length).toBe(1);

    // The removed life card had an onTrigger draw ability that should have resolved:
    // defender's hand grows from initial 7 -> 8
    expect(state.playerTwoField.hand.length).toBe(8);
  });
});
