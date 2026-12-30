import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../test/factories';
import { createTestCard } from '../test/factories';
import { resolveBattle, resolveCombatTriggers } from '../effectResolver';
import { handleImpactLifeTargeting } from '../effectResolver/logic/combat/stateHandlers/handleImpactLifeTargeting';

describe('Draw Trigger Bug Reproduction', () => {
  it('should draw a card when an Impact damage trigger reveals a Draw trigger during a block', () => {
    const G = createTestGameState();
    const [playerOne, playerTwo] = ['0', '1'];

    // Setup Attacker (P1)
    const attacker = createTestCard({ color: 'yellow' });
    attacker.power = 5000;
    attacker.keywords = { impact: { name: 'impact', value: 1 } };
    G.playerField.frontLine = [attacker];

    // Setup Blocker (P2)
    const blocker = createTestCard({ color: 'blue' });
    blocker.power = 3000;
    G.playerTwoField.frontLine = [blocker];

    // Setup Draw Trigger in Life (P2)
    const drawTriggerCard = createTestCard({ color: 'yellow' });
    drawTriggerCard.gameCardId = 'trigger-card-id';
    drawTriggerCard.abilities = [
      {
        id: 'trigger-card-draw',
        timing: 'onTrigger',
        actions: [{ type: 'draw', count: 1 }],
      },
    ];
    G.playerTwoField.life = [drawTriggerCard, createTestCard({ gameCardId: 'remaining-life' })];

    const initialHandSizeP2 = G.playerTwoField.hand.length;
    const initialDeckSizeP2 = G.playerTwoField.deck.length;

    // Simulate Combat
    // 1. Start Attack
    G.combatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0], // Impact targets index 0
      lifeToTarget: 1,
      targetedPlayer: playerTwo,
      snipeTargetIndex: null,
      attackerId: playerOne,
      attackerZone: 'frontLine',
    };

    // 2. Resolve Battle (Block)
    // resolveBattle(G, blockerIndex, currentPlayer, playOrder, executeActions)
    const battleResult = resolveBattle(G, 0, playerOne, [playerOne, playerTwo]);

    expect(battleResult.impactDamageDealt).toBe(false);
    handleImpactLifeTargeting(G, playerOne);
    // Life-card trigger groups now leave the shared buffer immediately so
    // observers retain their ordinary priority. The life window is the
    // authoritative queue for this revealed card.
    expect(G.triggerBuffer).toEqual([]);
    expect(G.lifeTriggerWindows[0]?.unresolvedGroups[0]?.sourceCardId).toBe('trigger-card-id');

    // 3. Resolve Triggers
    resolveCombatTriggers(G, playerOne);

    // Assertions
    // P2 should have drawn 1 card from deck.
    // IF THE BUG EXISTS: Hand size will remain initialHandSizeP2.
    expect(G.playerTwoField.hand.length).toBe(initialHandSizeP2 + 1);
    expect(G.playerTwoField.deck.length).toBe(initialDeckSizeP2 - 1);

    // Trigger card itself should be in sideline.
    // IF THE BUG EXISTS: It will be missing from sidelined.
    expect(G.playerTwoField.sidelined).toContain(drawTriggerCard);
    expect(G.playerTwoField.hand).not.toContain(drawTriggerCard);
  });
});
