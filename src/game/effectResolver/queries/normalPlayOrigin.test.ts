import { describe, expect, it } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createTestCard, createTestGameState } from '../../test/factories';
import { PlayRestrictionFieldEffectSchema } from '../../../types/gameState/fieldEffects/playPermission';
import { getNormalPlayOrigin } from './normalPlayOrigin';
import { moves } from '../../moves/main';
import { confirmAbilityTargets } from '../logic/confirmAbilityTargets/confirmAbilityTargets';
import { projectLegacyResolvedEffects } from '../../attributes/projectLegacyResolvedAttributes';
import { canPlayCard } from './canPlayCard';

function scenario() {
  const G = createTestGameState();
  const source = createTestCard({
    gameCardId: 'permission',
    abilities: [
      {
        id: 'permission-main',
        timing: 'continuous',
        actions: [],
        conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
        playPermission: {
          originZone: 'removal',
          restrictions: {
            affinity: 'Mahou Shoujo',
            excludeName: ['SampleCX Kaname', 'Law of Cycles'],
            excludeRaid: true,
          },
        },
      },
    ],
  });
  const card = createTestCard({
    gameCardId: 'candidate',
    name: 'SampleDB SampleDC',
    affinities: 'Mahou Shoujo',
    requiredEnergy: 0,
    apCost: 1,
  });
  G.playerField.frontLine = [source];
  G.playerField.removal = [card];
  G.playerField.apAvailable = 2;
  G.playerField.energyAvailable = 0;
  return { G, source, card };
}

describe('normal plays from Remove Area', () => {
  it('preserves a type-specific hand denial in client state without exposing its source', () => {
    const { G } = scenario();
    const character = createTestCard({ requiredEnergy: 0, apCost: 0 });
    const event = createTestCard({ type: 'event', requiredEnergy: 0, apCost: 0 });
    G.playerField.hand = [character, event];
    const restriction = PlayRestrictionFieldEffectSchema.parse({
      type: 'playRestriction',
      originZone: 'hand',
      cardType: 'event',
      playerId: '0',
      sourceCardId: 'private-play-restriction-source',
      sourceAbilityId: 'private-play-restriction-ability',
      duration: 'untilTurnChanges',
    });
    G.fieldEffects.push(restriction);

    for (const viewer of ['0', '1', null]) {
      const projected = projectLegacyResolvedEffects(G, viewer, '0');
      expect(projected.fieldEffects).toContainEqual({
        type: 'playRestriction',
        originZone: 'hand',
        cardType: 'event',
        playerId: '0',
        sourceCardId: '',
        duration: 'untilTurnChanges',
      });
      expect(projected.turnHistory.handPlayPreventedPlayers ?? []).not.toContain('0');
      expect(JSON.stringify(projected)).not.toContain('private-play-restriction-');
      expect(
        canPlayCard(projected, projected.playerField, character, '0', { sourceZone: 'hand' }),
      ).toBe(true);
      expect(
        canPlayCard(projected, projected.playerField, event, '0', { sourceZone: 'hand' }),
      ).toBe(false);
      expect(
        canPlayCard(projected, projected.playerTwoField, event, '1', {
          sourceZone: 'hand',
          ignoreAp: true,
        }),
      ).toBe(true);
    }
    expect(G.fieldEffects).toContainEqual(restriction);
  });

  it('keeps a hand denial actor-scoped in a mixed save and strips its source from client state', () => {
    const { G, card } = scenario();
    const handCard = createTestCard({ gameCardId: 'hand-candidate', requiredEnergy: 0, apCost: 0 });
    G.playerField.hand = [handCard];
    G.turnHistory.handPlayPreventedPlayers = ['0'];
    G.fieldEffects.push({
      type: 'playRestriction',
      originZone: 'hand',
      playerId: '0',
      sourceCardId: 'private-play-restriction-source',
      sourceAbilityId: 'private-play-restriction-ability',
      duration: 'untilTurnChanges',
    });

    const projected = projectLegacyResolvedEffects(G, '1', '0');
    expect(projected.turnHistory.handPlayPreventedPlayers).toEqual(['0']);
    expect(JSON.stringify(projected)).not.toContain('private-play-restriction-');
    expect(G.fieldEffects).toHaveLength(1);
    for (const state of [G, projected]) {
      expect(canPlayCard(state, state.playerField, handCard, '0', { sourceZone: 'hand' })).toBe(
        false,
      );
      expect(canPlayCard(state, state.playerField, card, '0', { sourceZone: 'removal' })).toBe(
        true,
      );
      expect(canPlayCard(state, state.playerTwoField, handCard, '1', { sourceZone: 'hand' })).toBe(
        true,
      );
    }
  });

  it('requires a live own permission and candidate match', () => {
    const { G, source, card } = scenario();
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBe('removal');
    card.name = 'SampleCX Kaname';
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBeUndefined();
    card.name = 'SampleDB SampleDC';
    card.keywords.raid = { name: 'raid', value: 1 };
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBeUndefined();
    delete card.keywords.raid;
    source.suppressionEffects = [{ scope: 'all', duration: 'turn' }];
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBeUndefined();
    source.suppressionEffects = [];
    G.playerField.frontLine = [];
    G.playerField.energyLine = [source];
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBeUndefined();
    G.playerField.energyLine = [];
    G.playerTwoField.frontLine = [source];
    expect(getNormalPlayOrigin(G, '0', card.gameCardId)).toBeUndefined();
  });

  it('charges normal AP, records origin, and consumes removal cost reductions once', () => {
    const { G, card } = scenario();
    G.fieldEffects.push({
      type: 'playCostReduction',
      sourceCardId: 'permission',
      playerId: '0',
      reduction: { ap: 1 },
      duration: 'turn',
      restrictions: { zones: ['removal'] },
      appliesTo: ['play'],
      useLimit: 1,
    });
    expect(moves.playToLine(G, '0', card.gameCardId, 'frontLine')).not.toBe(INVALID_MOVE);
    expect(G.playerField.removal).toHaveLength(0);
    expect(G.playerField.frontLine.some((c) => c.gameCardId === card.gameCardId)).toBe(true);
    expect(G.playerField.apAvailable).toBe(2);
    expect(G.fieldEffects.filter((effect) => effect.type === 'playCostReduction')).toHaveLength(0);
    expect(
      G.turnHistory.events.find(
        (event) => event.type === 'playedCard' && event.cardId === card.gameCardId,
      ),
    ).toMatchObject({ originalSourceZone: 'removal', apCostPaid: 0 });
  });

  it('does not inherit effect-play energy/AP waivers', () => {
    const { G, card } = scenario();
    card.requiredEnergy = 1;
    G.pendingPlayCard = {
      cardId: 'unrelated',
      fromZone: 'hand',
      ignoreEnergy: true,
      ignoreAp: true,
      playerId: '0',
      resting: false,
    };
    expect(moves.playToLine(G, '0', card.gameCardId, 'frontLine')).toBe(INVALID_MOVE);
    expect(G.playerField.removal).toHaveLength(1);
    expect(G.playerField.apAvailable).toBe(2);
  });

  it('rechecks permission before paying for a pre-play target selection', () => {
    const { G, source, card } = scenario();
    card.type = 'event';
    card.prePlayTargetSelection = {
      restrictions: { zones: ['frontLine'], targetField: 'opponent', type: 'character' },
    };
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];
    expect(moves.playToLine(G, '0', card.gameCardId, 'frontLine')).not.toBe(INVALID_MOVE);
    expect(G.pendingPrePlayEvent?.sourceZone).toBe('removal');
    G.activeResolution!.targets = ['target'];
    G.playerField.frontLine = [];
    G.playerField.sidelined = [source];
    expect(confirmAbilityTargets(G, '0')).toMatchObject({ status: 'INVALID' });
    expect(G.playerField.apAvailable).toBe(2);
    expect(G.playerField.removal).toHaveLength(1);
  });

  it('does not consume a hand-only AP discount for a removal-origin play', () => {
    const { G, card } = scenario();
    G.fieldEffects.push({
      type: 'playCostReduction',
      sourceCardId: 'permission',
      playerId: '0',
      reduction: { ap: 1 },
      duration: 'turn',
      restrictions: { zones: ['hand'] },
      appliesTo: ['play'],
      useLimit: 1,
    });

    expect(moves.playToLine(G, '0', card.gameCardId, 'frontLine')).not.toBe(INVALID_MOVE);
    expect(G.playerField.apAvailable).toBeLessThan(2);
    expect(G.fieldEffects.some((effect) => effect.type === 'playCostReduction')).toBe(true);
  });

  it('revalidates required energy before paying for a removal-origin pre-play event', () => {
    const { G, source, card } = scenario();
    card.type = 'event';
    card.requiredEnergy = 1;
    card.prePlayTargetSelection = {
      restrictions: { zones: ['frontLine'], targetField: 'opponent', type: 'character' },
    };
    G.playerField.energyAvailable = 1;
    G.playerField.energyLine = [createTestCard({ color: card.color })];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];

    expect(moves.playToLine(G, '0', card.gameCardId, 'frontLine')).not.toBe(INVALID_MOVE);
    G.activeResolution!.targets = ['target'];
    G.playerField.frontLine = [source];
    G.playerField.energyAvailable = 0;
    G.playerField.energyLine = [];

    expect(confirmAbilityTargets(G, '0')).toMatchObject({ status: 'INVALID' });
    expect(G.playerField.apAvailable).toBe(2);
    expect(G.playerField.removal).toHaveLength(1);
  });
});
