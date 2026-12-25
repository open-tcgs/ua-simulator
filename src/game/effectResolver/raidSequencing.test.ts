import { describe, it, expect } from 'vitest';
import { moves as raidMoves } from '../moves/raid';

import { createTestCard, createTestGameState } from '../test/factories';

describe('Raid Sequencing (SAO-2-073)', () => {
  it.each([
    { type: 'modifyBP', amount: 1000, target: 'choice' },
    { type: 'deRaid', target: 'self', destinationZone: 'life', detachBase: true },
  ] as const)('queues Raid movement before $type', (action) => {
    const G = createTestGameState();

    // Setup Player 1 field
    const targetCard = createTestCard({
      color: 'green',
      gameCardId: 'target-archer',
      name: 'Archer',
    });
    G.playerField.energyLine[0] = targetCard;
    G.playerField.energyAvailable = 4;
    G.playerField.apAvailable = 1;

    // Create SAO-2-073 Archer
    const raidArcher = createTestCard({ color: 'green' });
    raidArcher.gameCardId = 'raid-archer';
    raidArcher.name = 'Archer-Raid';
    raidArcher.raidTargets = ['Archer'];
    raidArcher.abilities = [
      {
        id: 'archer-raid-activation',
        timing: 'onPlayed',
        description: 'Raid: Switch to active. May move to the front line.',
        conditions: [{ type: 'isRaided' }],
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        choices: [
          {
            id: 'move-to-front',
            description: 'Move to the front line.',
            conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
            actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
          },
          {
            id: 'stay-in-energy',
            description: 'Stay in the energy line.',
            conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
            actions: [],
          },
        ],
      },
      {
        id: 'when-played-archer',
        timing: 'onPlayed',
        actions: [action],
      },
    ];
    G.playerField.hand.push(raidArcher);

    // Perform Raid
    const result = raidMoves.raidCard(G, '0', {
      handCardId: 'raid-archer',
      targetCardId: 'target-archer',
      targetZone: 'energyLine',
    });

    // EXPECTATION:
    // Sequence should be:
    // 1. the Raid activation ability (with choices)
    // 2. onPlayed abilities (when-played-archer)

    expect(result).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    // Even though we're waiting for input, the remaining abilities should still be in the queue
    // The active ability stays at [0] until resolution completes
    expect(G.activeResolution?.ability?.id).toBe('archer-raid-activation');
    expect(G.pendingAbilities.length).toBe(2);
    expect(G.pendingAbilities[0].ability.id).toBe('archer-raid-activation');
    expect(G.pendingAbilities[1].ability.id).toBe('when-played-archer');
  });
});
