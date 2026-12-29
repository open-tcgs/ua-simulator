import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';
import { getValidTargetsForAction } from './effectResolver/queries/getValidTargetsForAction';
import { switchStateHandler } from './actions/switchState';
import { restandApHandler } from './actions/restandAp';

const apChange = {
  type: 'switchState',
  target: 'choice',
  state: 'active',
  restrictions: { name: 'AP' },
} as const;
const lock = { type: 'preventApReadyByAbilities', duration: 'turn' } as const;
const restand = { type: 'restandAp', count: 2 } as const;
describe('ability-only AP ready restriction', () => {
  it('rejects AP activation targets and both handlers but permits spending and another player’s recovery', () => {
    const G = createTestGameState();
    for (const field of [G.playerField, G.playerTwoField]) {
      field.apLine.forEach((ap) => {
        ap.isAvailable = true;
        ap.isUsed = true;
      });
      field.apAvailable = 0;
    }
    G.fieldEffects.push({
      type: 'abilityApReadyRestriction',
      playerId: '0',
      sourceCardId: 'gone',
      duration: 'untilTurnChanges',
    });
    expect(getValidTargetsForAction(G, apChange, '0')).toEqual([]);
    expect(getValidTargetsForAction(G, apChange, '1')).toEqual(['AP']);
    expect(switchStateHandler(G, apChange, 'later', '0', 0)).toBe(0);
    expect(switchStateHandler(G, { ...apChange, target: 'all' }, 'later', '0', 0)).toBe(0);
    expect(restandApHandler(G, restand, 'later', '0', 0)).toBe(0);
    expect(G.playerField.apAvailable).toBe(0);
    expect(restandApHandler(G, restand, 'other', '1', 0)).toBe(2);
    expect(switchStateHandler(G, apChange, 'other', '1', 0)).toBe(1);
    expect(G.playerTwoField.apAvailable).toBe(3);
    G.playerField.apLine[0].isUsed = false;
    expect(switchStateHandler(G, { ...apChange, state: 'resting' }, 'later', '0', 0)).toBe(1);
    expect(G.playerField.apLine[0].isUsed).toBe(true);
  });
  it.each([
    restand,
    { ...restand, selectionMin: 0, selectionMax: 2 },
    { ...apChange, target: 'all' },
  ] as const)(
    'skips $type while resolving the following draw and allowing normal turn readiness',
    async (action) => {
      const d = new GameTestDriver(undefined, {
        playerField: createTestField({ hand: [], deck: [] }),
        playerTwoField: createTestField({ deck: [] }),
      });
      d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
      for (const player of ['0', '1'] as const)
        for (let i = 0; i < 5; i++)
          d.addCard(createTestCard(), { id: player + '-deck-' + i, zone: 'deck', player });
      const source = d.addCard(
        createTestCard({
          type: 'event',
          abilities: [CardAbilitySchema.parse({ id: 'lock', timing: 'onPlayed', actions: [lock] })],
        }),
        { id: 'source', zone: 'hand' },
      );
      const recover = d.addCard(
        createTestCard({
          type: 'event',
          abilities: [
            CardAbilitySchema.parse({
              id: 'recover',
              timing: 'onPlayed',
              actions: [action, { type: 'draw', count: 1 }],
            }),
          ],
        }),
        { id: 'recover', zone: 'hand' },
      );
      await d.playCard(source, 'frontLine');
      expect(d.G.fieldEffects).toContainEqual(
        expect.objectContaining({
          type: 'abilityApReadyRestriction',
          playerId: '0',
          sourceCardId: source,
        }),
      );
      await d.playCard(recover, 'frontLine');
      expect(d.stage).toBe('main');
      expect(d.field('0').apAvailable).toBe(1);
      expect(d.field('0').hand).toHaveLength(1);
      await d.advanceTurn('0');
      expect(d.G.fieldEffects.some((e) => e.type === 'abilityApReadyRestriction')).toBe(false);
      await d.advanceTurn('1');
      expect(d.field('0').apLine.every((ap) => !ap.isUsed)).toBe(true);
      expect(d.field('0').apAvailable).toBeGreaterThan(0);
    },
  );
});
