import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import type { CardCondition, GameEvent } from '@core-types';
import { historyCheckHandler } from './historyCheck';
import { moveCard } from '../mutators/moveCard';
import { HistoryCheckConditionSchema } from '../../../types/rules/conditions/history/historyCheck';

const condition: CardCondition = {
  type: 'historyCheck',
  value: 'sidelinedThisTurn',
  targetField: 'self',
  restrictions: { name: 'SampleBD', zones: ['frontLine', 'energyLine'] },
};
function event(
  overrides: Partial<Extract<GameEvent, { type: 'sidelined' }>> = {},
): Extract<GameEvent, { type: 'sidelined' }> {
  return {
    type: 'sidelined',
    cardId: 'sampleToken',
    playerId: '0',
    from: 'energyLine',
    cardSnapshot: { cardNumber: 'KMR-2-013', name: 'SampleBD', type: 'character' },
    ...overrides,
  };
}

describe('filtered sideline history', () => {
  it.each([
    ['own field SampleBD', {}, true],
    ['opponent SampleBD', { playerId: '1' }, false],
    ['hand discard', { from: 'hand' }, false],
    [
      'other card',
      { cardSnapshot: { cardNumber: 'OTHER', name: 'Other', type: 'character' } },
      false,
    ],
    ['legacy event lacking snapshot', { cardSnapshot: undefined }, false],
  ] as const)('%s', (_name, override, matches) => {
    const G = createTestGameState();
    G.turnHistory.sidelinedThisTurn = true;
    G.turnHistory.events.push(event(override));
    expect(historyCheckHandler(G, condition, 'sorbet', '0')).toBe(matches);
    expect(
      historyCheckHandler(G, { ...condition, value: 'noSidelinedThisTurn' }, 'sorbet', '0'),
    ).toBe(!matches);
  });

  it('records departure identity and origin before later movement or renaming', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'sampleToken', name: 'SampleBD' });
    G.playerField.energyLine = [card];
    moveCard(G, 'sampleToken', 'sidelined');
    card.name = 'Renamed';
    moveCard(G, 'sampleToken', 'removal');
    expect(historyCheckHandler(G, condition, 'sorbet', '0')).toBe(true);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'sidelined',
        from: 'energyLine',
        cardSnapshot: expect.objectContaining({ name: 'SampleBD' }),
      }),
    );
  });

  it('honors filtered counts, anyOf and departure zones without querying current targets', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(event(), event({ cardId: 'second' }), event({ playerId: '1' }));
    expect(historyCheckHandler(G, { ...condition, count: 2, operator: '==' }, 'sorbet', '0')).toBe(
      true,
    );
    expect(historyCheckHandler(G, { ...condition, count: 3 }, 'sorbet', '0')).toBe(false);
    expect(
      historyCheckHandler(
        G,
        { ...condition, restrictions: { anyOf: [{ zones: ['hand'] }, { name: 'SampleBD' }] } },
        'sorbet',
        '0',
      ),
    ).toBe(true);
  });

  it('does not carry qualifying events into a cleared turn', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(event());
    G.turnHistory.events = [];
    G.turnHistory.sidelinedThisTurn = false;
    expect(historyCheckHandler(G, condition, 'sorbet', '0')).toBe(false);
  });

  it.each([
    { restrictions: { bpMax: 4000 } },
    { restrictions: { anyOf: [{ hasRaid: true }] } },
    { cause: 'battle' },
    { sourceRestrictions: { name: 'SampleBD' } },
  ])('rejects unsupported history surface %j', (extra) => {
    expect(HistoryCheckConditionSchema.safeParse({ ...condition, ...extra }).success).toBe(false);
  });
  it('accepts the implemented snapshot contract', () => {
    expect(HistoryCheckConditionSchema.safeParse(condition).success).toBe(true);
  });
});
