import { createTestCard } from '../test/factories';
import { describe, expect, it } from 'vitest';
import { triggerAbilities } from '../effectResolver';
import { createOnTriggerRaidAbility } from '../abilities';
import { createTestCtx, createTestEvents, createTestGameState } from '../test/factories';
import { handleResolutionResult } from '../stages/ability.utils';
import { resolvePendingAbilityQueue } from '../effectResolver';

function setupRaidTriggerTest() {
  const G = createTestGameState();
  const playerCard = createTestCard({ color: 'green' });
  playerCard.name = 'Archer';
  playerCard.gameCardId = 'archer-target-card';
  G.playerField.frontLine = [playerCard];

  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
  const events = createTestEvents();

  return { G, ctx, events, playerCard };
}

describe('Raid Trigger (New System)', () => {
  it('offers a Raid with insufficient energy and adds the card to hand only after Use', () => {
    const { G } = setupRaidTriggerTest();

    const raidCard = createTestCard({ color: 'green' });
    raidCard.name = 'Archer';
    raidCard.requiredEnergy = 6;
    raidCard.gameCardId = 'archer-raid-card';
    raidCard.raidTargets = ['Archer'];
    raidCard.abilities = [createOnTriggerRaidAbility(raidCard.gameCardId)];

    G.playerField.life = [];
    G.resolution = [raidCard];
    G.playerField.hand = [];
    G.playerField.energyAvailable = 4; // Less than 6
    G.playerField.energyLine = [createTestCard({ color: 'green', energyGeneration: 4 })];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: raidCard.gameCardId }, [
      raidCard,
    ]);

    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
    expect(G.resolution).toContain(raidCard);
    expect(G.playerField.hand).toEqual([]);

    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({ status: 'COMPLETE' });
    expect(G.pendingAbilities).toEqual([]);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['archer-raid-card']);
    expect(G.resolution).toEqual([]);
  });

  it('should trigger if energy requirement IS met', () => {
    const { G } = setupRaidTriggerTest();

    const raidCard = createTestCard({ color: 'green' });
    raidCard.name = 'Archer';
    raidCard.requiredEnergy = 6;
    raidCard.gameCardId = 'archer-raid-card-2';
    raidCard.raidTargets = ['Archer'];
    raidCard.abilities = [createOnTriggerRaidAbility(raidCard.gameCardId)];

    G.playerField.life = [raidCard];
    G.playerField.energyAvailable = 6;
    G.playerField.energyLine = [
      createTestCard({ color: 'green', energyGeneration: 3 }),
      createTestCard({ color: 'green', energyGeneration: 3 }),
    ];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: raidCard.gameCardId }, [
      raidCard,
    ]);

    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe(`trigger-raid-${raidCard.gameCardId}`);
  });

  it('should put the correct player (P2) into the resolveAbilities stage and targeting should be correct', () => {
    const { G, ctx, events } = setupRaidTriggerTest();
    // Override ctx to simulate it's P1's turn
    ctx.currentPlayer = '0';

    const raidCard = createTestCard({ color: 'green' });
    raidCard.gameCardId = 'raid-source-card';
    raidCard.name = 'Raid Unit';
    raidCard.raidTargets = ['Target Unit'];
    raidCard.abilities = [createOnTriggerRaidAbility(raidCard.gameCardId)];
    G.playerTwoField.life = [raidCard];
    G.playerTwoField.energyAvailable = 0;

    // Put a valid raid target on P2's field
    const p2Target = createTestCard({ color: 'green' });
    p2Target.gameCardId = 'p2-target-card';
    p2Target.name = 'Target Unit';
    G.playerTwoField.frontLine = [p2Target];

    // 1. Activate trigger for Player 2
    triggerAbilities(G, 'onTrigger', { playerId: '1', sourceCardId: raidCard.gameCardId }, [
      raidCard,
    ]);

    // Player 2 owns the Use decision, even during Player 1's turn.
    const prompt = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: prompt });
    expect(events.setActivePlayers).toHaveBeenCalledWith(
      expect.objectContaining({ value: { '1': 'resolveAbilities' } }),
    );
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');

    const use = resolvePendingAbilityQueue(G, '1');
    handleResolutionResult({ G, events, ctx, result: use });

    // Player 2 should then choose their Raid base.
    expect(events.setActivePlayers).toHaveBeenCalledWith(
      expect.objectContaining({
        value: { '1': 'pickAbilityTarget' },
      }),
    );

    // Active resolution should be set with valid targets
    expect(G.activeResolution).toBeDefined();
    expect(G.activeResolution?.playerId).toBe('1');
    expect(G.activeResolution?.validTargets).toEqual(['p2-target-card']);
  });
});
