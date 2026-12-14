import { describe, expect, it } from 'vitest';
import type { DealDamageAction } from '../../../types/actions/dealDamage';
import { dealDamageHandler } from '../../actions/dealDamage';
import { beginDirectDamagePacket, resolveDirectDamagePacketChoice } from './damagePacket';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';

function replacementAbility(id: string, overrides: Record<string, unknown> = {}) {
  return createTestAbility({
    id,
    timing: 'continuous',
    oncePerTurn: true,
    damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
    ...overrides,
  });
}

function providerCard(id: string, ability = replacementAbility(`${id}-replacement`)) {
  return createTestCard({ gameCardId: id, abilities: [ability] });
}

function lifeCards(count: number, prefix = 'life') {
  return Array.from({ length: count }, (_, index) =>
    createTestCard({ gameCardId: `${prefix}-${index}` }),
  );
}

function damageAction(count: number): DealDamageAction {
  return { type: 'dealDamage', target: 'self', count };
}

describe('direct damage packet continuation', () => {
  it('does not offer a replacement for a one-damage packet', () => {
    const provider = providerCard('provider');
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider], life: lifeCards(1) }),
    });

    expect(dealDamageHandler(G, damageAction(1), 'source', '0', 0)).toBe(1);
    expect(G.activeResolution).toBeUndefined();
    expect(G.playerField.life).toHaveLength(0);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  it('accepts one provider, removes exactly one life, and spends its OPT', () => {
    const ability = replacementAbility('provider-opt');
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [providerCard('provider', ability)],
        life: lifeCards(2),
      }),
    });

    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });
    const choice = G.activeResolution!.choices![0];
    expect(
      resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision),
    ).toEqual({
      initialCount: 0,
    });
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(1);
    expect(G.playerField.life).toHaveLength(1);
    expect(G.turnHistory.usedAbilities).toEqual(['provider-opt']);
  });

  it('preserves the caller count while resuming an interrupted action', () => {
    const ability = replacementAbility('continuation-opt');
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [providerCard('provider', ability)],
        life: lifeCards(2),
      }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: 'source',
        actionIndex: 1,
        lastActionResultCount: 1,
        ability: createTestAbility({ id: 'source-ability', actions: [] }),
      },
    });

    dealDamageHandler(G, damageAction(2), 'source', '0', 1);
    const choice = G.activeResolution!.choices![0];
    expect(
      resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision),
    ).toEqual({
      initialCount: 1,
    });
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 1)).toBe(1);
    expect(G.activeResolution?.lastActionResultCount).toBe(1);
    expect(G.activeResolution?.sourceCardId).toBe('source');
    expect(G.turnHistory.usedAbilities).toEqual(['continuation-opt']);
  });

  it('does not spend a provider when an accepted packet has no life cards to remove', () => {
    const ability = replacementAbility('empty-life-opt');
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [providerCard('provider', ability)], life: [] }),
    });

    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });
    const choice = G.activeResolution!.choices![0];
    resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision);
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(0);
    expect(G.turnHistory.events.filter((event) => event.type === 'lifeDamageTaken')).toEqual([]);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  it('declines the first provider, then offers and accepts the second provider', () => {
    const first = replacementAbility('first-opt');
    const second = replacementAbility('second-opt');
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [providerCard('first', first), providerCard('second', second)],
        life: lifeCards(2),
      }),
    });

    dealDamageHandler(G, damageAction(2), 'source', '0', 0);
    const firstDecline = G.activeResolution!.choices![1];
    expect(firstDecline.id).toContain('first');
    expect(
      resolveDirectDamagePacketChoice(G, firstDecline.id, G.activeResolution!.resolutionDecision),
    ).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityChoice',
      playerId: '0',
    });
    const secondUse = G.activeResolution!.choices![0];
    expect(secondUse.id).toContain('second');
    expect(
      resolveDirectDamagePacketChoice(G, secondUse.id, G.activeResolution!.resolutionDecision),
    ).toEqual({
      initialCount: 0,
    });
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(1);
    expect(G.playerField.life).toHaveLength(1);
    expect(G.turnHistory.usedAbilities).toEqual(['second-opt']);
  });

  it('does not offer energy-line, suppressed, or already-used providers', () => {
    const energy = providerCard('energy');
    const suppressed = providerCard('suppressed');
    suppressed.abilitiesSuppressed = true;
    const usedAbility = replacementAbility('used');
    const used = providerCard('used', usedAbility);
    const G = createTestGameState({
      turnHistory: { ...createTestGameState().turnHistory, usedAbilities: ['used'] },
      playerField: createTestField({
        frontLine: [suppressed, used],
        energyLine: [energy],
        life: lifeCards(2),
      }),
    });

    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(2);
    expect(G.playerField.life).toHaveLength(0);
    expect(G.activeResolution).toBeUndefined();
  });

  it('rejects forged choice IDs and stale decision tokens without mutating the packet', () => {
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [providerCard('provider')], life: lifeCards(2) }),
    });
    dealDamageHandler(G, damageAction(2), 'source', '0', 0);
    const before = structuredClone(G);

    expect(
      resolveDirectDamagePacketChoice(G, 'damage-packet:forged:provider:use', {
        decisionId: 'stale',
        revision: 0,
      }),
    ).toBe('INVALID_MOVE');
    expect(G).toEqual(before);
  });

  it('treats a departed provider as stale and takes normal damage without spending OPT', () => {
    const ability = replacementAbility('departed-provider');
    const provider = providerCard('provider', ability);
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider], life: lifeCards(2) }),
    });
    dealDamageHandler(G, damageAction(2), 'source', '0', 0);
    const choice = G.activeResolution!.choices![0];
    G.playerField.frontLine = [];

    expect(
      resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision),
    ).toEqual({
      initialCount: 0,
    });
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(2);
    expect(G.playerField.life).toHaveLength(0);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  it('keeps separate packet identities and restores the caller resolution', () => {
    const ability = replacementAbility('packet-opt');
    const provider = providerCard('provider', ability);
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider], life: lifeCards(4) }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: 'source',
        actionIndex: 1,
        ability: createTestAbility({ id: 'caller', actions: [] }),
      },
    });

    dealDamageHandler(G, damageAction(2), 'source', '0', 0);
    const firstPacketId = G.activeResolution!.pendingDamagePacket!.packetId;
    const firstChoice = G.activeResolution!.choices![1];
    resolveDirectDamagePacketChoice(G, firstChoice.id, G.activeResolution!.resolutionDecision);
    expect(dealDamageHandler(G, damageAction(2), 'source', '0', 0)).toBe(2);
    expect(G.activeResolution?.pendingDamagePacket).toBeUndefined();
    expect(G.activeResolution?.sourceCardId).toBe('source');

    dealDamageHandler(G, damageAction(2), 'source', '0', 0);
    const secondPacketId = G.activeResolution!.pendingDamagePacket!.packetId;
    expect(secondPacketId).not.toBe(firstPacketId);
  });

  it('offers a provider owned by the damaged player, not the ability controller', () => {
    const opponentAbility = replacementAbility('opponent-opt');
    const opponentProvider = providerCard('opponent-provider', opponentAbility);
    const G = createTestGameState({
      playerField: createTestField({ life: lifeCards(1, 'self-life') }),
      playerTwoField: createTestField({
        frontLine: [opponentProvider],
        life: lifeCards(2, 'opponent-life'),
      }),
    });

    expect(dealDamageHandler(G, { type: 'dealDamage', count: 2 }, 'source', '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      playerId: '1',
    });
    const choice = G.activeResolution!.choices![0];
    resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision);
    expect(dealDamageHandler(G, { type: 'dealDamage', count: 2 }, 'source', '0', 0)).toBe(1);
    expect(G.playerTwoField.life).toHaveLength(1);
    expect(G.turnHistory.usedAbilities).toEqual(['opponent-opt']);
  });

  it('does not merge packet state when no replacement provider exists', () => {
    const G = createTestGameState({
      playerField: createTestField({ life: lifeCards(3) }),
    });
    const first = beginDirectDamagePacket(G, '0', 2, {
      kind: 'ability',
      sourceCardId: 'source-a',
      playerId: '0',
      initialCount: 0,
    });
    expect(first).toBe(2);
    const second = beginDirectDamagePacket(G, '0', 2, {
      kind: 'ability',
      sourceCardId: 'source-b',
      playerId: '0',
      initialCount: 0,
    });
    expect(second).toBe(2);
    expect(G.activeResolution).toBeUndefined();
  });
});
