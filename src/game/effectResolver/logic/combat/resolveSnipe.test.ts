import { describe, it, expect } from 'vitest';
import { resolveSnipe } from './resolveSnipe';
import {
  GameTestDriver,
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../test';

describe('resolveSnipe', () => {
  it('should resolve a snipe attack between units', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', power: 3000 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 2000 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState = createTestCombatState();

    const result = resolveSnipe(G, 0, 0, '0', ['0', '1']);

    if (result.combatEnded) throw new Error('Combat should not have ended');
    expect(result.status).toBe('COMPLETE');
    expect(G.playerTwoField.sidelined).toContain(blocker);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'battleResolved',
        result: 'win',
      }),
    );
  });

  it('should stash blockerCardId on combatState', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', power: 3000 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 2000 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState = createTestCombatState();

    resolveSnipe(G, 0, 0, '0', ['0', '1']);

    expect(G.combatState.blockerCardId).toBe('blocker');
  });

  it('should handle missing attacker/blocker', () => {
    const G = createTestGameState();
    const result = resolveSnipe(G, 0, 0, '0', ['0', '1']);
    expect(result.combatEnded).toBe(true);
    expect(G.combatState.targetedLife).toHaveLength(0);
  });

  it('does not queue a When Blocking ability for the Snipe target', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState = createTestCombatState({ attackType: 'snipe', snipeTargetIndex: 0 });

    blocker.abilities = [
      {
        id: 'block-trigger',
        timing: 'whenBlocking',
        optional: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    ];

    const result = resolveSnipe(G, 0, 0, '0', ['0', '1']);

    if (result.combatEnded) throw new Error('Combat should not have ended');
    expect(result.abilitiesTriggered).toBe(false);
    expect(G.triggerBuffer).toHaveLength(0);
  });
});

describe('blocking timing on the public combat path', () => {
  it.each(['block', 'snipe'] as const)('resolves the applicable abilities for %s', async (mode) => {
    const d = new GameTestDriver();
    d.setTurn('0').setLife('0', 3).setLife('1', 3);
    const attacker = d.addCard(
      {
        power: 3500,
        restForDuration: 0,
        keywords: { snipe: { name: 'snipe', value: 1 } },
        abilities: [
          {
            id: 'draw-on-unblocked-character-battle',
            timing: 'onAttackUnblocked',
            conditions: [{ type: 'combatPairMatch', attacker: 'source' }],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      },
      { id: 'attacker', player: '0', zone: 'frontLine' },
    );
    const defender = d.addCard(
      {
        power: 3000,
        restForDuration: 0,
        abilities: [
          {
            id: 'draw-and-boost-on-block',
            timing: 'whenBlocking',
            actions: [
              { type: 'draw', count: 1 },
              { type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' },
            ],
          },
        ],
      },
      { id: 'defender', player: '1', zone: 'frontLine' },
    );
    const attackDraw = d.addCard(createTestCard(), {
      id: 'attack-draw',
      player: '0',
      zone: 'deck',
    });
    const blockDraw = d.addCard(createTestCard(), { id: 'block-draw', player: '1', zone: 'deck' });

    if (mode === 'snipe') {
      await d.snipeAttack(attacker, '0');
      await d.selectSnipeTarget(defender, '0');
    } else {
      await d.attack(attacker, '0');
      await d.targetLife(0);
      await d.declareBlock(defender, '1');
    }

    expect(d.isInZone(attackDraw, 'hand', '0')).toBe(mode === 'snipe');
    expect(d.isInZone(blockDraw, 'hand', '1')).toBe(mode === 'block');
    expect(d.isInZone(defender, mode === 'snipe' ? 'sidelined' : 'frontLine', '1')).toBe(true);
    expect(d.field('1').life).toHaveLength(3);
    expect(d.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'battleResolved',
        attackerId: attacker,
        blockerId: defender,
        result: mode === 'snipe' ? 'win' : 'loss',
      }),
    );
  });
});
