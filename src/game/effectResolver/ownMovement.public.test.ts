import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from '../test';
import { executeSwap } from '../movement/movement';
import { moveCard } from './mutators/moveCard';
import { BaseCardDefinitionSchema } from '../../types/card/schemas';

const lock = { onlyBySourceAbility: true, destinationZone: 'frontLine' } as const;
function restricted(id: string) {
  return createTestCard({
    gameCardId: id,
    name: 'Gamera',
    canMoveToFrontLine: false,
    intrinsicMovementRestriction: lock,
  });
}
describe('movement allowed only by this card’s ability', () => {
  it('accepts exactly one exception and lifts the printed lock under suppression', () => {
    const G = createTestGameState();
    const card = restricted('locked');
    const schema = BaseCardDefinitionSchema.shape.intrinsicMovementRestriction;
    expect(schema.parse(lock)).toEqual(lock);
    expect(schema.safeParse({ ...lock, onlyByControllerAbility: true }).success).toBe(false);
    G.playerField.energyLine = [card];
    moveCard(G, 'locked', 'frontLine');
    expect(G.playerField.energyLine).toContain(card);
    card.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    moveCard(G, 'locked', 'frontLine');
    expect(G.playerField.frontLine).toContain(card);
  });
  it.each([
    {},
    { sourcePlayerId: '0' },
    { sourceCardId: 'locked' },
    { sourcePlayerId: '0', sourceCardId: 'copy' },
    { sourcePlayerId: '1', sourceCardId: 'locked' },
  ])('refuses a swap without complete own ability provenance %j', (cause) => {
    const G = createTestGameState();
    G.playerField.energyLine = [restricted('locked')];
    G.playerField.frontLine = [createTestCard({ gameCardId: 'child' })];
    expect(
      executeSwap(G, { cardIds: ['child', 'locked'], cause: { category: 'ability', ...cause } })
        .kind,
    ).toBe('invalid');
    expect(G.playerField.frontLine[0]?.gameCardId).toBe('child');
    expect(G.playerField.energyLine[0]?.gameCardId).toBe('locked');
  });
  it.each(['self', 'opponent'] as const)(
    'filters another copy from %s move choices and rejects forced selection',
    async (targetField) => {
      const d = new GameTestDriver().setTurn('0').setLife('0', 3).setLife('1', 3);
      const player = targetField === 'self' ? '0' : '1';
      d.addCard(restricted('copy'), { id: 'copy', zone: 'energyLine', player });
      d.addCard(createTestCard({ name: 'Gamera' }), { id: 'free', zone: 'energyLine', player });
      d.addCard(
        createTestCard({
          ...restricted('source'),
          abilities: [
            {
              id: 'move',
              timing: 'activateMain',
              actions: [
                {
                  type: 'moveToZone',
                  target: 'choice',
                  destinationZone: 'frontLine',
                  restrictions: {
                    targetField,
                    zones: ['energyLine'],
                    minSelection: 1,
                    maxSelection: 1,
                  },
                },
              ],
            },
          ],
        }),
        { id: 'source', zone: 'energyLine' },
      );
      await d.activateMainAbility('source', 'move');
      expect(d.resolution?.validTargets).toContain('free');
      expect(d.resolution?.validTargets).not.toContain('copy');
      await expect(d.pickTarget('copy')).rejects.toThrow(/illegal/);
      const selected = player === '0' ? 'source' : 'free';
      expect(d.resolution?.validTargets).toContain(selected);
      await d.pickTargets([selected]);
      expect(d.isInZone(selected, 'frontLine', player)).toBe(true);
      expect(d.isInZone('copy', 'energyLine', player)).toBe(true);
    },
  );
});
