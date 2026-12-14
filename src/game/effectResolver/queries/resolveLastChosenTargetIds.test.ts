import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { resolveLastChosenTargetIds } from './resolveLastChosenTargetIds';

describe('resolveLastChosenTargetIds', () => {
  it('returns empty array when activeResolution is undefined', () => {
    const G = createTestGameState();
    G.activeResolution = undefined;
    expect(resolveLastChosenTargetIds(G)).toEqual([]);
  });

  it('returns targets when targetHistory is empty/undefined (single choice / synthetic test state)', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['synthetic-card'],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['synthetic-card']);
  });

  it('resolves the previous choice when a follow-up interactive prompt is offered (targets is empty)', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['ally-target']],
      targets: [],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['ally-target']);
  });

  it('resolves the prior choice during execution of a confirmed follow-up choice', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['ally-target'], ['discard-fodder']],
      targets: ['discard-fodder'],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['ally-target']);
  });

  it('handles consecutive identical choices without skipping', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['same-card'], ['same-card']],
      targets: ['same-card'],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['same-card']);
  });

  it('handles empty decline selections in targetHistory', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['ally-target'], []],
      targets: [],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['ally-target']);
  });

  it('resolves the most recent choice for non-interactive follow-up actions', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['choice-1'], ['choice-2']],
      targets: [],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['choice-2']);
  });

  it('preserves multi-card selections from prior choices', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['ally-1', 'ally-2'], ['discard-1']],
      targets: ['discard-1'],
    };
    expect(resolveLastChosenTargetIds(G)).toEqual(['ally-1', 'ally-2']);
  });
});
