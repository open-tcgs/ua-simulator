import { describe, it, expect } from 'vitest';
import { actionNeedsResolution, isInteractiveAction } from './interactiveActions';
import { createTestEffectAction } from '../../test/factories';

describe('actionNeedsResolution', () => {
  it('queues scalar prompts without requesting card targets', () => {
    const action = { type: 'chooseScalar' as const, resultKey: 'mill-count', options: [0, 1, 2] };
    expect(actionNeedsResolution(action)).toBe(true);
    expect(isInteractiveAction(action)).toBe(false);
  });
});

describe('isInteractiveAction', () => {
  it('should return true for playCard and raid', () => {
    expect(
      isInteractiveAction(
        createTestEffectAction({ type: 'playCard', target: 'choice', zones: ['hand'] }),
      ),
    ).toBe(true);
    expect(isInteractiveAction(createTestEffectAction({ type: 'raid' }))).toBe(true);
  });

  it('should treat playLookedCards as interactive', () => {
    expect(
      isInteractiveAction(
        createTestEffectAction({
          type: 'playLookedCards',
          lookId: 'look-1',
          selectionMin: 0,
          selectionMax: 1,
        }),
      ),
    ).toBe(true);
  });

  it('should return false for lastChosen and self', () => {
    expect(isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'self' }))).toBe(
      false,
    );
    expect(
      isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'lastChosen' })),
    ).toBe(false);
  });

  it('should return false if restrictions name is AP', () => {
    expect(
      isInteractiveAction(
        createTestEffectAction({
          type: 'sideline',
          target: 'choice',
          restrictions: { name: 'AP' },
        }),
      ),
    ).toBe(false);
  });

  it('should return true for choice, opponentChoice, and opponentDecision targets (except AP restriction)', () => {
    expect(
      isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'choice' })),
    ).toBe(true);
    expect(
      isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'opponentChoice' })),
    ).toBe(true);
    expect(
      isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'opponentDecision' })),
    ).toBe(true);
  });

  it('should return false for other cases', () => {
    expect(
      isInteractiveAction(createTestEffectAction({ type: 'sideline', target: 'frontLine' })),
    ).toBe(false);
  });

  it('should respect explicit isInteractive override', () => {
    expect(isInteractiveAction({ type: 'draw', isInteractive: true })).toBe(true);
    expect(isInteractiveAction({ type: 'raid', isInteractive: false })).toBe(false);
  });
});
