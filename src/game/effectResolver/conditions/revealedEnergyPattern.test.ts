import { embeddedTestCard } from '../../test/factories';
import { it, describe, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { lookAtTopDeckHandler } from '../../actions/lookAtTopDeck';
import { CardConditionSchema } from '../../../types/rules/conditions/schema';
import { revealedEnergyPatternHandler as matches } from './revealedEnergyPattern';

const condition = {
  type: 'revealedEnergyPattern' as const,
  lookId: 'shown',
  count: 3,
  patterns: ['allEqual' as const, 'consecutive' as const],
};
function open(values: number[], visibility: 'look' | 'reveal' = 'reveal') {
  const G = createTestGameState();
  G.playerField.deck = values.map((requiredEnergy, index) =>
    createTestCard({ gameCardId: 'card-' + index, requiredEnergy }),
  );
  lookAtTopDeckHandler(
    G,
    { type: 'lookAtTopDeck', lookId: 'shown', count: values.length, visibility },
    'source',
    '0',
  );
  return G;
}
describe('revealedEnergyPattern', () => {
  it.each([
    { values: [2, 2, 2], expected: true },
    { values: [0, 0, 0], expected: true },
    { values: [10, 8, 9], expected: true },
    { values: [2, 2, 3], expected: false },
    { values: [2, 4, 2], expected: false },
    { values: [4, 1, 2], expected: false },
    { values: [1, 1], expected: false },
    { values: [1, 2], expected: false },
    { values: [0], expected: false },
    { values: [1, 2, 3, 4], expected: false },
  ])('checks the complete group $values', ({ values, expected }) => {
    const G = open(values);
    expect(matches(G, condition, 'source', '0')).toBe(expected);
  });
  it('uses only the requested pattern and exact public reveal', () => {
    const G = open([3, 1, 2]);
    expect(matches(G, { ...condition, patterns: ['allEqual'] }, 'source', '0')).toBe(false);
    expect(matches(G, { ...condition, lookId: 'different' }, 'source', '0')).toBe(false);
    expect(matches(G, condition, 'different', '0')).toBe(false);
    expect(matches(open([4, 4, 4], 'look'), condition, 'source', '0')).toBe(false);
    expect(
      matches(open([4, 4, 4]), { ...condition, patterns: ['consecutive'] }, 'source', '0'),
    ).toBe(false);
  });
  it('uses that batch’s snapshots and fails closed on a missing reveal', () => {
    const G = open([1, 3, 2]);
    const window = G.activeResolution!.deckWindows!.shown;
    const before = [...window.exposedCardIds];
    embeddedTestCard(window.cards[0]).requiredEnergy = 9;
    expect(matches(G, condition, 'source', '0')).toBe(true);
    expect(window.cards.map((c) => c.gameCardId)).toEqual(before);
    G.turnHistory.events = G.turnHistory.events.filter(
      (e) => e.type !== 'reveal' || e.cardId !== before[1],
    );
    expect(matches(G, condition, 'source', '0')).toBe(false);
  });
  it.each([{ count: 1 }, { count: 2.5 }, { patterns: [] }, { patterns: ['sum'] }, { lookId: ' ' }])(
    'rejects unsupported inputs %j',
    (invalid) => {
      expect(CardConditionSchema.safeParse({ ...condition, ...invalid }).success).toBe(false);
    },
  );
});
