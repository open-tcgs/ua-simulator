import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { PlaceFromDeckActionSchema } from '../../types/actions/placeFromDeck';
import { FieldEffectSchema } from '../../types/gameState/fieldEffects';
import { placeFromDeckHandler } from './placeFromDeck';
import { getNormalPlayOrigin } from '../effectResolver/queries/normalPlayOrigin';
import { moves } from '../moves/main';
import { moves as raidMoves } from '../moves/raid';
import { finalizeEndTurn } from '../moves/end';
import { INVALID_MOVE } from 'boardgame.io/core';

const grantAction = {
  type: 'placeFromDeck',
  count: 1,
  destinationZone: 'removal',
  grantPlayPermission: { duration: 'turn' },
} as const;
function scenario() {
  const G = createTestGameState();
  const source = createTestCard({ gameCardId: 'source' });
  const top = createTestCard({
    gameCardId: 'top',
    requiredEnergy: 0,
    apCost: 1,
    name: 'Duplicate',
  });
  G.playerField.frontLine = [source];
  G.playerField.deck = [top];
  G.playerField.apAvailable = 3;
  return { G, source, top };
}
describe('turn-scoped removal play permission', () => {
  it('validates only the removal destination and turn duration', () => {
    expect(PlaceFromDeckActionSchema.safeParse(grantAction).success).toBe(true);
    expect(
      PlaceFromDeckActionSchema.safeParse({ ...grantAction, destinationZone: 'hand' }).success,
    ).toBe(false);
    expect(
      PlaceFromDeckActionSchema.safeParse({
        ...grantAction,
        grantPlayPermission: { duration: 'permanent' },
      }).success,
    ).toBe(false);
  });
  it('grants the exact moved instance without an active resolution, independently of source presence or suppression', () => {
    const { G, source, top } = scenario();
    const duplicate = createTestCard({ gameCardId: 'duplicate', name: 'Duplicate' });
    G.playerField.removal = [duplicate];
    expect(placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0)).toBe(1);
    expect(FieldEffectSchema.safeParse(G.fieldEffects[0]).success).toBe(true);
    expect(getNormalPlayOrigin(G, '0', top.gameCardId)).toBe('removal');
    expect(getNormalPlayOrigin(G, '0', duplicate.gameCardId)).toBeUndefined();
    expect(getNormalPlayOrigin(G, '1', top.gameCardId)).toBeUndefined();
    source.suppressionEffects = [{ scope: 'all', duration: 'turn' }];
    expect(getNormalPlayOrigin(G, '0', top.gameCardId)).toBe('removal');
    G.playerField.frontLine = [];
    G.playerField.sidelined = [source];
    expect(getNormalPlayOrigin(G, '0', top.gameCardId)).toBe('removal');
  });
  it('creates no grant for an empty deck or an ordinary ungranted movement', () => {
    const { G, source } = scenario();
    placeFromDeckHandler(
      G,
      { type: 'placeFromDeck', count: 1, destinationZone: 'removal' },
      source.gameCardId,
      '0',
      0,
    );
    expect(G.fieldEffects).toHaveLength(0);
    placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0);
    expect(G.fieldEffects).toHaveLength(0);
  });
  it('grants only actually available cards for a multiple-card placement', () => {
    const { G, source, top } = scenario();
    expect(placeFromDeckHandler(G, { ...grantAction, count: 3 }, source.gameCardId, '0', 0)).toBe(
      1,
    );
    expect(G.fieldEffects).toHaveLength(1);
    expect(getNormalPlayOrigin(G, '0', top.gameCardId)).toBe('removal');
  });
  it('keeps normal AP/energy requirements and records removal origin on successful play', () => {
    const { G, source, top } = scenario();
    placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0);
    top.requiredEnergy = 99;
    expect(moves.playToLine(G, '0', top.gameCardId, 'frontLine')).toBe(INVALID_MOVE);
    expect(G.playerField.apAvailable).toBe(3);
    top.requiredEnergy = 0;
    G.playerField.apAvailable = 0;
    expect(moves.playToLine(G, '0', top.gameCardId, 'frontLine')).toBe(INVALID_MOVE);
    G.playerField.apAvailable = 3;
    expect(moves.playToLine(G, '0', top.gameCardId, 'frontLine')).not.toBe(INVALID_MOVE);
    expect(
      G.turnHistory.events.find((e) => e.type === 'playedCard' && e.cardId === top.gameCardId),
    ).toMatchObject({ originalSourceZone: 'removal', apCostPaid: 1 });
  });
  it('expires through the ordinary end-turn cleanup', () => {
    const { G, source, top } = scenario();
    placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0);
    finalizeEndTurn(G, '0');
    expect(getNormalPlayOrigin(G, '0', top.gameCardId)).toBeUndefined();
  });
  it('permits normal Raid from removal, applies its origin-specific discount and records the actual origin', () => {
    const { G, source, top } = scenario();
    top.abilities = [
      {
        id: 'raid-optional-draw',
        timing: 'onPlayed',
        optional: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    ];
    top.raidTargets = ['Base'];
    top.keywords.raid = { name: 'raid', value: 1 };
    const base = createTestCard({ gameCardId: 'base', name: 'Base' });
    G.playerField.frontLine.push(base);
    const args = {
      handCardId: top.gameCardId,
      targetCardId: base.gameCardId,
      targetZone: 'frontLine' as const,
    };
    G.playerField.removal = [top];
    G.playerField.deck = [];
    expect(raidMoves.raidCard(G, '0', args)).toBe(INVALID_MOVE);
    G.playerField.removal = [];
    G.playerField.deck = [top];
    placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0);
    G.fieldEffects.push({
      type: 'playCostReduction',
      reduction: { ap: 1 },
      restrictions: { zones: ['removal'] },
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
      useLimit: 1,
    });
    expect(raidMoves.raidCard(G, '0', args)).not.toBe(INVALID_MOVE);
    expect(G.playerField.apAvailable).toBe(3);
    expect(G.fieldEffects.some((effect) => effect.type === 'playCostReduction')).toBe(false);
    expect(G.turnHistory.canApDraw).toBe(false);
    expect(G.pendingAbilities.length).toBeGreaterThan(0);
    expect(G.playerField.removal).toHaveLength(0);
    expect(G.playerField.frontLine.find((c) => c.gameCardId === top.gameCardId)?.raidedCard).toBe(
      base.gameCardId,
    );
    expect(
      G.turnHistory.events.find((e) => e.type === 'playedCard' && e.cardId === top.gameCardId),
    ).toMatchObject({ originalSourceZone: 'removal', isRaid: true, apCostPaid: 0 });
  });
  it('does not inherit unrelated effect-play cost waivers for a removal Raid', () => {
    const { G, source, top } = scenario();
    top.raidTargets = ['Base'];
    top.requiredEnergy = 99;
    const base = createTestCard({ gameCardId: 'base', name: 'Base' });
    G.playerField.frontLine.push(base);
    placeFromDeckHandler(G, grantAction, source.gameCardId, '0', 0);
    G.pendingPlayCard = {
      cardId: 'unrelated',
      fromZone: 'hand',
      ignoreEnergy: true,
      ignoreAp: true,
      playerId: '0',
      resting: false,
    };
    const args = {
      handCardId: top.gameCardId,
      targetCardId: base.gameCardId,
      targetZone: 'frontLine' as const,
    };
    expect(raidMoves.raidCard(G, '0', args)).toBe(INVALID_MOVE);
    expect(G.playerField.apAvailable).toBe(3);
    top.requiredEnergy = 0;
    top.apCost = 99;
    expect(raidMoves.raidCard(G, '0', args)).toBe(INVALID_MOVE);
    expect(G.playerField.apAvailable).toBe(3);
  });
});
