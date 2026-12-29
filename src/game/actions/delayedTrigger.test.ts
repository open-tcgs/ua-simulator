import { describe, expect, it } from 'vitest';
import { setupDelayedObserver } from '../test/delayedObserverFixture';

describe('delayed observers of this effect’s choices', () => {
  it.each(['a', 'b'])('binds separate resolutions even with second source %s', (second) => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', ['x']);
    watch(second, ['y']);
    expect(sideline('x')).toEqual(['a']);
    expect(G.fieldEffects).toHaveLength(1);
    expect(sideline('y')).toEqual([second]);
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('binds an observer declared before the choice only to that resolution', () => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', ['x'], { before: true });
    watch('b', ['y'], { before: true });
    watch('b', [], { before: true });
    expect(G.fieldEffects).toHaveLength(2);
    expect(sideline('x')).toEqual(['a']);
    expect(sideline('y')).toEqual(['b']);
  });

  it('waits through a declined choice for a later selection', () => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', [], { before: true, next: ['y'] });
    expect(sideline('x')).toEqual([]);
    expect(sideline('y')).toEqual(['a']);
    expect(G.fieldEffects).toHaveLength(0);
  });

  it.each([
    { before: true, first: 'x', second: 'y' },
    { before: true, first: 'y', second: 'x' },
    { before: false, first: 'x', second: 'y' },
    { before: false, first: 'y', second: 'x' },
  ])(
    'retains both choices with before=$before and $first sidelined first',
    ({ before, first, second }) => {
      const { G, watch, sideline } = setupDelayedObserver();
      watch('a', ['x'], { before, next: ['y'] });
      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects).toHaveLength(1);
      expect(sideline(first)).toEqual(['a']);
      expect(G.fieldEffects).toHaveLength(0);
      expect(sideline(second)).toEqual([]);
    },
  );

  it('registers nothing if every choice is declined', () => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', [], { before: true, next: [] });
    expect(G.fieldEffects).toHaveLength(0);
    expect(sideline('x')).toEqual([]);
  });

  it('does not revive a consumed observer on a later choice in the same resolution', () => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', ['x'], {
      next: ['y'],
      beforeNext: () => {
        const active = G.activeResolution;
        expect(active?.abilityChoices?.targets).toEqual(['x']);
        expect(sideline('x')).toEqual(['a']);
        expect(G.fieldEffects).toHaveLength(0);
        expect(G.activeResolution).toBe(active);
      },
    });
    const chosen = G.turnHistory.events
      .filter((event) => event.type === 'abilityTargetChosen')
      .map((event) => event.targetCardId);
    expect(chosen).toEqual(['x', 'y']);
    expect(G.fieldEffects).toHaveLength(0);
    expect(sideline('y')).toEqual([]);
  });

  it.each(['x', 'y'])('checks oncePerTurn before consuming a second observer for %s', (target) => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', ['x'], { oncePerTurn: true });
    watch('a', [target], { oncePerTurn: true });
    expect(G.fieldEffects).toHaveLength(2);
    expect(sideline('x')).toEqual(['a']);
    expect(sideline(target)).toEqual([]);
    expect(G.fieldEffects).toHaveLength(1);
  });

  it('resolves both observers for a shared target', () => {
    const { watch, sideline } = setupDelayedObserver();
    watch('a', ['x']);
    watch('b', ['x']);
    expect(sideline('x')).toEqual(['a', 'b']);
  });

  it('keeps turn-wide history for references to another ability', () => {
    const { watch, sideline } = setupDelayedObserver();
    watch('a', ['x']);
    watch('b', ['y'], { abilityId: 'different' });
    expect(sideline('x')).toEqual(['a', 'b']);
  });

  it('does not borrow an earlier choice when selection is declined', () => {
    const { G, watch, sideline } = setupDelayedObserver();
    watch('a', ['x']);
    watch('b', []);
    expect(sideline('x')).toEqual(['a']);
    expect(G.fieldEffects).toHaveLength(0);
  });
});
