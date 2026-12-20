import { describe, expect, it, vi, beforeEach } from 'vitest';
import { dealDamageHandler } from './dealDamage';
import { createTestCard, createTestGameState, createTestField } from '../test/factories';
import { DealDamageAction } from '@core-types';
import { resolveDirectDamagePacketChoice } from '../effectResolver/logic/damagePacket';

const mockTriggerAbilities = vi.fn();
vi.mock('../effectResolver/logic/triggerAbility/triggerAbilities', () => ({
  triggerAbilities: (...args: unknown[]) => mockTriggerAbilities(...args),
}));

describe('dealDamageHandler', () => {
  beforeEach(() => {
    mockTriggerAbilities.mockClear();
  });

  it('damages 1 life by default when count and amount are undefined', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [lifeCard],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage', target: 'self' };
    const result = dealDamageHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.life).toHaveLength(0);
    expect(G.resolution).toContainEqual(lifeCard);
    expect(mockTriggerAbilities).toHaveBeenCalledTimes(1);
    expect(mockTriggerAbilities).toHaveBeenCalledWith(
      G,
      'onTrigger',
      { playerId: '0', sourceCardId: 'life-1' },
      undefined,
      [lifeCard],
      true,
    );
  });

  it('uses action.count if specified', () => {
    const lifeCard1 = createTestCard({ gameCardId: 'life-1' });
    const lifeCard2 = createTestCard({ gameCardId: 'life-2' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [lifeCard1, lifeCard2],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage', target: 'self', count: 2 };
    const result = dealDamageHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(2);
    expect(G.playerField.life).toHaveLength(0);
    expect(G.resolution).toHaveLength(2);
    expect(G.turnHistory.events).toContainEqual({
      type: 'lifeDamageTaken',
      playerId: '0',
      count: 2,
      cause: 'ability',
    });
    expect(mockTriggerAbilities).toHaveBeenCalledTimes(2);
  });

  it('targets opponent by default for player 0', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-opp' });
    const G = createTestGameState({
      playerId: '0',
      playerTwoField: createTestField({
        life: [lifeCard],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage' };
    const result = dealDamageHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.life).toHaveLength(0);
    expect(mockTriggerAbilities).toHaveBeenCalledWith(
      G,
      'onTrigger',
      { playerId: '1', sourceCardId: 'life-opp' },
      undefined,
      [lifeCard],
      true,
    );
  });

  it('targets opponent by default for player 1', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-opp' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [lifeCard],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage' };
    const result = dealDamageHandler(G, action, 'source-1', '1', 0);

    expect(result).toBe(1);
    expect(G.playerField.life).toHaveLength(0);
    expect(mockTriggerAbilities).toHaveBeenCalledWith(
      G,
      'onTrigger',
      { playerId: '0', sourceCardId: 'life-opp' },
      undefined,
      [lifeCard],
      true,
    );
  });

  it('targets self when player is 1', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-p1' });
    const G = createTestGameState({
      playerId: '0',
      playerTwoField: createTestField({
        life: [lifeCard],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage', target: 'self' };
    const result = dealDamageHandler(G, action, 'source-1', '1', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.life).toHaveLength(0);
    expect(mockTriggerAbilities).toHaveBeenCalledWith(
      G,
      'onTrigger',
      { playerId: '1', sourceCardId: 'life-p1' },
      undefined,
      [lifeCard],
      true,
    );
  });

  it('handles case where field has less life than the count', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [lifeCard],
      }),
    });

    const action: DealDamageAction = { type: 'dealDamage', target: 'self', count: 5 };
    const result = dealDamageHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.life).toHaveLength(0);
    expect(G.resolution).toHaveLength(1);
  });

  it('offers a native packet choice before removing life and resumes the same action once', () => {
    const providerAbility = {
      id: 'replacementActor-replacement',
      timing: 'continuous' as const,
      oncePerTurn: true,
      damageReplacement: {
        minimum: 2 as const,
        replacementCount: 1 as const,
        optional: true as const,
      },
      actions: [],
    };
    const provider = createTestCard({ gameCardId: 'provider', abilities: [providerAbility] });
    const lifeOne = createTestCard({ gameCardId: 'life-1' });
    const lifeTwo = createTestCard({ gameCardId: 'life-2' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider], life: [lifeOne, lifeTwo] }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: 'source',
        actionIndex: 0,
        ability: { id: 'source-ability', timing: 'onPlayed', actions: [] },
      },
    });
    const action: DealDamageAction = { type: 'dealDamage', target: 'self', count: 2 };
    const offered = dealDamageHandler(G, action, 'source', '0', 0);
    expect(offered).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.playerField.life).toHaveLength(2);
    const before = structuredClone(G);
    expect(
      resolveDirectDamagePacketChoice(G, 'forged', {
        decisionId: 'wrong',
        revision: 0,
      }),
    ).toBe('INVALID_MOVE');
    expect(G).toEqual(before);

    const choiceId = G.activeResolution!.choices![0].id;
    const decision = G.activeResolution!.resolutionDecision;
    expect(resolveDirectDamagePacketChoice(G, choiceId, decision)).toEqual({ initialCount: 0 });
    const resumed = dealDamageHandler(G, action, 'source', '0', 0);
    expect(resumed).toBe(1);
    expect(G.playerField.life).toHaveLength(1);
    expect(G.turnHistory.usedAbilities).toEqual(['replacementActor-replacement']);
  });
});
