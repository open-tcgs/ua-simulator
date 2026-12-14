import { describe, it, expect } from 'vitest';
import { CardAbility } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { triggerAbilities } from './logic';
import { resolvePendingAbilityQueue } from './logic';
import { orchestrateRaidTarget, skipPendingAbility } from './logic/abilityMoves';
import { moveCard } from './mutators/moveCard';

describe('Resolution Zone Flow', () => {
  it('should allow finding a card in the resolution zone', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card', name: 'Test Unit' });
    G.resolution.push(card);

    // triggerAbilities should be able to validate targets because matchesRestrictions finds the card
    const raidAbility: CardAbility = {
      id: 'raid-1',
      timing: 'onTrigger',
      actions: [
        {
          type: 'raid',
          target: 'choice',
          restrictions: { matchesRaidSource: true, zones: ['energyLine'] },
        },
      ],
    };
    card.abilities = [raidAbility];

    const target = createTestCard({ gameCardId: 'target', name: 'Valid Target' });
    card.raidTargets = ['Valid Target'];
    G.playerField.energyLine.push(target);

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'test-card' });

    expect(G.pendingAbilities.length).toBe(1);
    expect(G.resolution.length).toBe(1);
    expect(G.resolution[0].gameCardId).toBe('test-card');
  });

  it('should allow opponent-targeting triggers while source is in resolution', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card', name: 'Test Unit' });
    G.resolution.push(card);

    const opponentTarget = createTestCard({ gameCardId: 'opp-target', name: 'Opponent Unit' });
    G.playerTwoField.frontLine.push(opponentTarget);

    const opponentTrigger: CardAbility = {
      id: 'trigger-opponent-sideline',
      timing: 'onTrigger',
      actions: [
        {
          type: 'sideline',
          target: 'opponentChoice',
          restrictions: { zones: ['frontLine'] },
        },
      ],
    };
    card.abilities = [opponentTrigger];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'test-card' });

    expect(G.pendingAbilities.length).toBe(1);
    const queued = G.pendingAbilities[0];
    const validTargets = queued.ability.actions[0].validTargets || [];
    expect(validTargets).toContain('opp-target');
    expect(G.resolution).toContainEqual(expect.objectContaining({ gameCardId: 'test-card' }));
  });

  it('should move from Resolution -> Field via successful Raid', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target'],
    });
    const target = createTestCard({ gameCardId: 'target-id', name: 'Target' });

    G.resolution.push(card);
    G.playerField.energyLine.push(target);

    G.pendingAbilities.push({
      ability: {
        id: 'raid-1',
        timing: 'onTrigger',
        actions: [
          {
            type: 'raid',
            target: 'choice',
            restrictions: { matchesRaidSource: true, zones: ['energyLine'] },
          },
        ],
      } as CardAbility,
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
    });

    const res = resolvePendingAbilityQueue(G, '0');
    expect(res.status).toBe('WAITING_FOR_INPUT');

    orchestrateRaidTarget(G, '0', 'target-id', '0');

    // Should be on energy line now
    expect(G.playerField.energyLine).toContainEqual(
      expect.objectContaining({ gameCardId: 'raid-card' }),
    );
    expect(G.resolution).not.toContainEqual(expect.objectContaining({ gameCardId: 'raid-card' }));
  });

  it('should move from Resolution -> Hand via Raid cancel/fallback', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target'],
      abilities: [
        {
          id: 'raid-1',
          timing: 'onTrigger',
          actions: [
            {
              type: 'raid',
              target: 'choice',
              restrictions: { matchesRaidSource: true, zones: ['energyLine'] },
            },
          ],
        } as CardAbility,
      ],
    });

    G.resolution.push(card);
    // No targets

    G.pendingAbilities.push({
      ability: card.abilities[0],
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Resolve until input or completion
    // Since there are no targets, it should auto-fallback in preValidation or iteration
    resolvePendingAbilityQueue(G, '0');

    expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'raid-card' }));
    expect(G.resolution).not.toContainEqual(expect.objectContaining({ gameCardId: 'raid-card' }));
  });

  it('should move from Resolution -> Sidelined via skip/fallback', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target'],
      abilities: [
        {
          id: 'raid-1',
          timing: 'onTrigger',
          actions: [
            {
              type: 'raid',
              target: 'choice',
              restrictions: { matchesRaidSource: true, zones: ['energyLine'] },
            },
          ],
        } as CardAbility,
      ],
    });
    const target = createTestCard({ gameCardId: 'target-id', name: 'Target' });

    G.resolution.push(card);
    G.playerField.energyLine.push(target);

    G.pendingAbilities.push({
      ability: card.abilities[0],
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'sidelined',
    });

    resolvePendingAbilityQueue(G, '0');
    skipPendingAbility(G);

    expect(G.playerField.sidelined).toContainEqual(
      expect.objectContaining({ gameCardId: 'raid-card' }),
    );
    expect(G.resolution).not.toContainEqual(expect.objectContaining({ gameCardId: 'raid-card' }));
  });

  it('should move from Resolution -> Removal if ability targets it', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card' });
    G.resolution.push(card);

    moveCard(G, 'test-card', 'removal');

    expect(G.playerField.removal).toContainEqual(
      expect.objectContaining({ gameCardId: 'test-card' }),
    );
    expect(G.resolution).not.toContainEqual(expect.objectContaining({ gameCardId: 'test-card' }));
  });
});
