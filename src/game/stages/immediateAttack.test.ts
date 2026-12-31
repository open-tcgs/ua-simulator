import { embeddedTestCard } from '../test/factories';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mainStage } from './main';
import { GameState, Ctx, Events } from '../../types';
import { createTestCard } from '../test/factories';
import { createTestGameState } from '../test/factories';

describe('Immediate Attack from Main Stage', () => {
  let G: GameState;
  let ctx: Ctx;
  let events: Events;

  beforeEach(() => {
    G = createTestGameState();
    G.phase = 'play';
    G.stage = 'main';
    G.setupComplete = true;
    G.p0Ready = true;
    G.p1Ready = true;

    G.playerField.frontLine = [createTestCard()];
    G.playerField.life = Array.from({ length: 7 }, () => createTestCard());
    G.playerTwoField.frontLine = [createTestCard()];
    G.playerTwoField.life = Array.from({ length: 7 }, () => createTestCard());

    G.turnHistory.canApDraw = true;
    G.turnHistory.canMoveCards = true;

    ctx = {
      currentPlayer: '0',
      playOrder: ['0', '1'],
    } as Partial<Ctx> as Ctx;

    events = {
      setStage: vi.fn(),
      setActivePlayers: vi.fn(),
    } as Partial<Events> as Events;
  });

  it('should transition to combat and initialize combat state when calling attack', () => {
    const attacker = G.playerField.frontLine[0];
    attacker.restForDuration = 0;

    // console.log('attack', attacker.abilities);

    if (mainStage.moves?.attack) {
      const attackMove = mainStage.moves.attack as (
        context: { G: GameState; ctx: Ctx; events: Events },
        attackerIndex: number,
      ) => void;
      attackMove({ G, ctx, events }, 0);
    }

    expect(G.stage).toBe('combat');
    expect(events.setStage).toHaveBeenCalledWith('combat');
    expect(G.turnHistory.canApDraw).toBe(false);
    expect(G.turnHistory.canMoveCards).toBe(false);

    expect(G.combatState.attackerIndex).toBe(0);
    expect(G.combatState.targetedPlayer).toBe('1');
    expect(attacker.restForDuration).toBe(1);
  });

  it('should initialize snipe attack correctly from main stage', () => {
    const attacker = G.playerField.frontLine[0];
    attacker.restForDuration = 0;
    embeddedTestCard(attacker).keywords.snipe = { name: 'snipe', value: 1 };

    if (mainStage.moves?.snipeAttack) {
      const snipeMove = mainStage.moves.snipeAttack as (
        context: { G: GameState; ctx: Ctx; events: Events },
        attackerIndex: number,
      ) => void;
      snipeMove({ G, ctx, events }, 0);
    }

    expect(G.stage).toBe('combat');
    expect(events.setStage).toHaveBeenCalledWith('combat');
    expect(G.targetUnit).toBe(true);
    expect(G.combatState.attackerIndex).toBe(0);
  });
});
