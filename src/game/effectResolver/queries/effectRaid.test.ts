import { resolvedBpDelta } from '../../attributes/resolvedFieldAttributes';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { PlayCardActionSchema } from '../../../types/actions/playCard';
import { canUseEffectRaid, completeEffectRaid, isEffectRaidNameAvailable } from './effectRaid';
import { hasRaidTargets } from './hasRaidTargets';

describe('source-bound effect Raid', () => {
  const action = PlayCardActionSchema.parse({
    type: 'playCard',
    target: 'choice',
    raid: true,
    raidOptions: { baseTarget: 'self', nameLimitKey: 'attack-end', bpBonus: 1000 },
  });

  it('checks completed Raid names after the top leaves play only for limited effects', () => {
    const G = createTestGameState();
    const top = createTestCard({ name: 'Sample' });
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: 'former-top',
      zone: 'frontLine',
      playerId: '0',
      cardType: 'character',
      isRaid: true,
      cardSnapshot: { cardNumber: 'TEST-001', name: top.name, type: 'character' },
    });
    expect(isEffectRaidNameAvailable(G, top, '0', 'attack-end')).toBe(false);
    expect(isEffectRaidNameAvailable(G, top, '1', 'attack-end')).toBe(true);
    expect(isEffectRaidNameAvailable(G, top, '0')).toBe(true);
  });

  it('requires the captured source, even when another legal base remains', () => {
    const G = createTestGameState();
    const top = createTestCard({
      gameCardId: 'top',
      name: 'SampleBE SampleBF',
      raidTargets: ['SampleEK'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const source = createTestCard({ gameCardId: 'source', name: 'SampleEK' });
    const other = createTestCard({ gameCardId: 'other', name: 'SampleEK' });
    G.playerField.frontLine = [source, other];
    expect(canUseEffectRaid(G, top, action, '0', 'source')).toBe(true);
    G.pendingPlayCard = {
      cardId: 'top',
      playerId: '0',
      resting: false,
      targetZone: 'frontLine',
      effectRaid: { baseCardId: 'source' },
    };
    expect(
      hasRaidTargets(G.playerField, top, { G, playerId: '0' }).map((c) => c.gameCardId),
    ).toEqual(['source']);
    G.playerField.frontLine = [other];
    expect(canUseEffectRaid(G, top, action, '0', 'source')).toBe(false);
    expect(hasRaidTargets(G.playerField, top, { G, playerId: '0' })).toEqual([]);
  });

  it('consumes the name only on success and buffs the live top, scoped by player and turn', () => {
    const G = createTestGameState();
    const top = createTestCard({ gameCardId: 'top', name: 'SampleBE SampleBF' });
    const captured = { baseCardId: 'source', nameLimitKey: 'attack-end', bpBonus: 1000 };
    G.playerField.frontLine = [top];
    completeEffectRaid(G, top, '0', captured);
    expect(isEffectRaidNameAvailable(G, top, '0', 'attack-end')).toBe(true);
    expect(resolvedBpDelta(G, top)).toBe(0);
    const liveTop = { ...top, isRaided: true, raidedCard: 'source' };
    G.playerField.frontLine = [liveTop];
    completeEffectRaid(G, top, '0', captured);
    expect(resolvedBpDelta(G, liveTop)).toBe(1000);
    expect(top.tempBP).toBe(0);
    expect(isEffectRaidNameAvailable(G, top, '0', 'attack-end')).toBe(false);
    expect(isEffectRaidNameAvailable(G, createTestCard({ ...top, name: 'Other' }), '0', 'attack-end')).toBe(true);
    expect(isEffectRaidNameAvailable(G, top, '1', 'attack-end')).toBe(true);
    G.turnHistory.usedNamedAbilities = [];
    expect(isEffectRaidNameAvailable(G, top, '0', 'attack-end')).toBe(true);
  });

  it('admits an independently chosen base without binding it to the source', () => {
    const G = createTestGameState();
    const base = createTestCard({ gameCardId: 'different-base', name: 'SampleAS Base' });
    const source = createTestCard({ gameCardId: 'source', name: 'Unrelated Source' });
    const top = createTestCard({ gameCardId: 'top', raidTargets: ['SampleAS Base'] });
    G.playerField.frontLine = [source, base];
    const chosenBaseAction = PlayCardActionSchema.parse({
      type: 'playCard',
      target: 'choice',
      raid: true,
      raidOptions: { baseTarget: 'choice', bpBonus: 1000 },
    });
    expect(canUseEffectRaid(G, top, chosenBaseAction, '0', 'source')).toBe(true);
    G.pendingPlayCard = {
      cardId: 'top',
      playerId: '0',
      resting: false,
      targetZone: 'frontLine',
      effectRaid: { baseTarget: 'choice', bpBonus: 1000 },
    };
    expect(
      hasRaidTargets(G.playerField, top, { G, playerId: '0' }).map((card) => card.gameCardId),
    ).toEqual(['different-base']);
    G.playerField.frontLine = [source];
    expect(canUseEffectRaid(G, top, chosenBaseAction, '0', 'source')).toBe(false);
  });

  it('binds a saved-result Raid to exactly one captured base and fails closed', () => {
    const G = createTestGameState();
    const base = createTestCard({ gameCardId: 'restored-base', name: 'SampleAS Base' });
    const other = createTestCard({ gameCardId: 'other-base', name: 'SampleAS Base' });
    const top = createTestCard({ gameCardId: 'top', raidTargets: ['SampleAS Base'] });
    G.playerField.frontLine = [base, other];
    G.activeResolution = { savedActionResults: { restored: ['restored-base'] } };
    const savedAction = PlayCardActionSchema.parse({
      type: 'playCard',
      target: 'choice',
      raid: true,
      raidOptions: { baseTarget: 'savedResult', baseResultKey: 'restored' },
    });
    expect(canUseEffectRaid(G, top, savedAction, '0', 'source')).toBe(true);
    G.activeResolution.savedActionResults = { restored: ['restored-base', 'other-base'] };
    expect(canUseEffectRaid(G, top, savedAction, '0', 'source')).toBe(false);
    G.activeResolution.savedActionResults = {};
    expect(canUseEffectRaid(G, top, savedAction, '0', 'source')).toBe(false);
  });

  it('awards chosen-base success bonuses only to a live completed Raid top', () => {
    const G = createTestGameState();
    const top = createTestCard({ gameCardId: 'top' });
    const capture = { baseTarget: 'choice' as const, bpBonus: 1000 };
    G.playerField.frontLine = [top];
    completeEffectRaid(G, top, '0', capture);
    expect(resolvedBpDelta(G, top)).toBe(0);
    const raided = { ...top, isRaided: true, raidedCard: 'actual-base' };
    G.playerField.frontLine = [raided];
    completeEffectRaid(G, top, '0', capture);
    expect(resolvedBpDelta(G, raided)).toBe(1000);
    expect(top.tempBP).toBe(0);
  });

  it('does not permit effect Raid options on an ordinary play action', () => {
    expect(PlayCardActionSchema.safeParse({ ...action, raid: false }).success).toBe(false);
  });
});
