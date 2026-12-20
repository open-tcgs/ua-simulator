import { describe, expect, it } from 'vitest';
import {
  checkSelectionPrefix,
  getDeckSelectionRule,
  isCompleteSelection,
  selectableFromVisible,
} from './deckSelection';

const names = { a1: 'Alpha', a2: 'Alpha', eta: 'Eta', delta: 'Delta' };

describe('deck selection rules (pure)', () => {
  it('derives min/max/uniqueProperty from the action, with "all" meaning every candidate', () => {
    expect(
      getDeckSelectionRule({ selectionMax: 2, restrictions: { uniqueProperty: 'name' } }, 5),
    ).toEqual({ min: 0, max: 2, uniqueProperty: 'name' });
    expect(getDeckSelectionRule({ selectionMin: 1, selectionMax: 'all' }, 3)).toEqual({
      min: 1,
      max: 3,
    });
    expect(getDeckSelectionRule({}, 4)).toEqual({ min: 0, max: 4 });
  });

  it('excludes a same-name card once its twin is selected; a different name stays selectable', () => {
    const rule = { min: 0, max: 2, uniqueProperty: 'name' };
    const ids = ['a1', 'a2', 'eta'];
    expect(selectableFromVisible(ids, [], rule, names)).toEqual(['a1', 'a2', 'eta']);
    expect(selectableFromVisible(ids, ['a1'], rule, names)).toEqual(['eta']);
    expect(selectableFromVisible(ids, ['a1', 'eta'], rule, names)).toEqual([]);
  });

  it('respects the max count', () => {
    const rule = { min: 0, max: 1 };
    expect(selectableFromVisible(['eta', 'delta'], ['eta'], rule, {})).toEqual([]);
    expect(checkSelectionPrefix(['eta', 'delta'], ['eta', 'delta'], rule, {})).toBe(false);
  });

  it('assigns distinct cards to the two slots regardless of pick order', () => {
    const rule = getDeckSelectionRule(
      { selectionMax: 2, selectionSlots: [{ affinity: 'Penguin Logistics' }, { bpMin: 2500 }] },
      4,
    );
    const values = { matchingSlots: { a: [0], b: [0], either: [0, 1], neither: [] } };
    const ids = Object.keys(values.matchingSlots);

    expect(selectableFromVisible(ids, [], rule, values)).toEqual(['a', 'b', 'either']);
    expect(selectableFromVisible(ids, ['a'], rule, values)).toEqual(['either']);
    expect(selectableFromVisible(ids, ['either'], rule, values)).toEqual(['a', 'b']);
    expect(isCompleteSelection(['a', 'b'], ids, rule, values)).toBe(false);
    expect(isCompleteSelection(['either'], ids, rule, values)).toBe(true);
    expect(isCompleteSelection(['either', 'a'], ids, rule, values)).toBe(true);
  });

  it('enforces a live current-BP sum maximum', () => {
    const rule = {
      min: 0,
      max: 3,
      selectionStatSumMax: { stat: 'currentBp' as const, value: 7500 },
    };
    const values = { low: 3500, high: 4000, over: 4500 };
    expect(checkSelectionPrefix(['low', 'high'], ['low', 'high', 'over'], rule, values)).toBe(true);
    expect(checkSelectionPrefix(['low', 'over'], ['low', 'high', 'over'], rule, values)).toBe(
      false,
    );
    expect(selectableFromVisible(['low', 'high', 'over'], ['low', 'high'], rule, values)).toEqual(
      [],
    );
  });

  it('keeps uniqueness values independent from aggregate stat values', () => {
    const rule = {
      min: 0,
      max: 2,
      uniqueProperty: 'name',
      selectionStatSumMax: { stat: 'currentBp' as const, value: 7500 },
    };
    const values = Object.assign(
      { a: 'Alpha', b: 'Agent B' },
      {
        selectionStatValues: { a: 4000, b: 3500 },
      },
    );
    expect(checkSelectionPrefix(['a', 'b'], ['a', 'b'], rule, values)).toBe(true);
  });

  it('fails closed when an aggregate-selected card has no numeric BP value', () => {
    const rule = {
      min: 0,
      max: 1,
      selectionStatSumMax: { stat: 'currentBp' as const, value: 7500 },
    };
    expect(checkSelectionPrefix(['missing-bp'], ['missing-bp'], rule, {})).toBe(false);
    expect(checkSelectionPrefix(['null-bp'], ['null-bp'], rule, { 'null-bp': null })).toBe(false);
  });

  it('rejects duplicates and non-candidates; min only applies at confirm', () => {
    const rule = { min: 1, max: 2 };
    expect(checkSelectionPrefix(['eta', 'eta'], ['eta', 'delta'], rule, {})).toBe(false);
    expect(checkSelectionPrefix(['zzz'], ['eta', 'delta'], rule, {})).toBe(false);
    expect(checkSelectionPrefix([], ['eta'], rule, {})).toBe(true);
    expect(isCompleteSelection([], ['eta'], rule, {})).toBe(false);
    expect(isCompleteSelection(['eta'], ['eta'], rule, {})).toBe(true);
  });

  it('returns nothing selectable from an already-invalid selection', () => {
    expect(
      selectableFromVisible(
        ['a1', 'a2', 'eta'],
        ['a1', 'a2'],
        { min: 0, max: 3, uniqueProperty: 'name' },
        names,
      ),
    ).toEqual([]);
  });
});
