import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState, GameTestDriver } from './test';
import { GrantTargetingProtectionActionSchema } from '../types/actions/grantTargetingProtection';
import { grantTargetingProtectionHandler } from './actions/grantTargetingProtection';
import { isTargetProtected } from './effectResolver/queries/isTargetProtected';
const grant = {
  type: 'grantTargetingProtection',
  scope: 'playerField',
  target: 'all',
  duration: 'turn',
  restrictions: { targetField: 'any', type: 'character', zones: ['frontLine', 'energyLine'] },
  protections: [
    {
      actions: ['sideline'],
      sources: ['ability', 'event', 'trigger', 'character'],
      sourceOwner: 'any',
    },
  ],
};

describe('persistent protection on live fields', () => {
  it.each(['any', 'opponent', 'self'] as const)(
    'checks the live owner for %s and keeps sourceOwner relative to the protected card',
    (targetField) => {
      const G = createTestGameState();
      const action = GrantTargetingProtectionActionSchema.parse({
        ...grant,
        restrictions: { ...grant.restrictions, targetField },
        protections: [{ actions: ['sideline'], sourceOwner: 'opponent' }],
      });
      grantTargetingProtectionHandler(G, action, 'gone', '1', 0);
      const own = createTestCard({ gameCardId: 'own' });
      const other = createTestCard({ gameCardId: 'other' });
      const site = createTestCard({ gameCardId: 'site', type: 'site' });
      const hand = createTestCard({ gameCardId: 'hand' });
      G.playerField.energyLine.push(other, site);
      G.playerField.hand.push(hand);
      G.playerTwoField.frontLine.push(own);
      expect(isTargetProtected(G, own, other.gameCardId, '0', 'sideline')).toBe(
        targetField !== 'opponent',
      );
      expect(isTargetProtected(G, other, own.gameCardId, '1', 'sideline')).toBe(
        targetField !== 'self',
      );
      expect(isTargetProtected(G, other, other.gameCardId, '0', 'sideline')).toBe(false);
      expect(isTargetProtected(G, site, own.gameCardId, '1', 'sideline')).toBe(false);
      expect(isTargetProtected(G, hand, own.gameCardId, '1', 'sideline')).toBe(false);
    },
  );
  it('protects both lines after source departure and permits the next action after a sweep', async () => {
    const d = new GameTestDriver(undefined, {
      playerField: createTestField({ hand: [], deck: [] }),
      playerTwoField: createTestField({ hand: [], deck: [] }),
    });
    d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
    const source = d.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          {
            id: 'protect',
            timing: 'onPlayed',
            actions: [GrantTargetingProtectionActionSchema.parse(grant)],
          },
        ],
      }),
      { id: 'source', zone: 'hand' },
    );
    const sweep = d.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          {
            id: 'sweep',
            timing: 'onPlayed',
            actions: [
              {
                type: 'sideline',
                target: 'all',
                restrictions: { targetField: 'any', zones: ['frontLine', 'energyLine'] },
              },
              { type: 'draw', count: 1 },
            ],
          },
        ],
      }),
      { id: 'sweep', zone: 'hand' },
    );
    const own = d.addCard(createTestCard(), { id: 'own', zone: 'hand' });
    const opponent = d.addCard(createTestCard(), {
      id: 'opponent',
      zone: 'energyLine',
      player: '1',
    });
    const site = d.addCard(createTestCard({ type: 'site' }), {
      id: 'site',
      zone: 'energyLine',
      player: '1',
    });
    d.addCard(createTestCard(), { id: 'filler', zone: 'deck' });
    const drawn = d.addCard(createTestCard(), { id: 'drawn', zone: 'deck' });
    await d.playCard(source, 'frontLine');
    expect(d.isInZone(source, 'sidelined', '0')).toBe(true);
    await d.playCard(own, 'frontLine');
    await d.playCard(sweep, 'frontLine');
    expect(d.isInZone(own, 'frontLine', '0')).toBe(true);
    expect(d.isInZone(opponent, 'energyLine', '1')).toBe(true);
    expect(d.isInZone(site, 'sidelined', '1')).toBe(true);
    expect(d.isInZone(drawn, 'hand', '0')).toBe(true);
  });
});
