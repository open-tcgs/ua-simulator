import { EffectAction } from '@core-types';
import { describe, it, expect } from 'vitest';
import { isHandBound } from './isHandBound';

describe('isHandBound', () => {
  it('should return true for playCard targeting self', () => {
    const actions: EffectAction[] = [{ type: 'playCard', target: 'self', zones: ['hand'] }];
    expect(isHandBound(actions)).toBe(true);
  });

  it('should return true for raid targeting a choice', () => {
    const actions: EffectAction[] = [{ type: 'raid', target: 'choice' }];
    expect(isHandBound(actions)).toBe(true);
  });

  it('should return true for moveToZone to hand targeting self', () => {
    const actions: EffectAction[] = [
      { type: 'moveToZone', destinationZone: 'hand', target: 'self' },
    ];
    expect(isHandBound(actions)).toBe(true);
  });

  it('should return false if target is not self', () => {
    const actions: EffectAction[] = [
      { type: 'playCard', target: 'choice', zones: ['hand'] },
      { type: 'moveToZone', destinationZone: 'hand', target: 'choice' },
    ];
    expect(isHandBound(actions)).toBe(false);
  });

  it('should return false for other zones', () => {
    const actions: EffectAction[] = [
      { type: 'moveToZone', destinationZone: 'sidelined', target: 'self' },
    ];
    expect(isHandBound(actions)).toBe(false);
  });

  it('should return false for unrelated actions', () => {
    const actions: EffectAction[] = [{ type: 'draw', count: 1 }];
    expect(isHandBound(actions)).toBe(false);
  });

  it('should return true if at least one action is hand-bound', () => {
    const actions: EffectAction[] = [
      { type: 'draw', count: 1 },
      { type: 'raid', target: 'choice' },
    ];
    expect(isHandBound(actions)).toBe(true);
  });
});
