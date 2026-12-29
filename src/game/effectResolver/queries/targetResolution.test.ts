import { describe, it, expect } from 'vitest';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { resolveTargetIds } from './resolveTargetIds';
import {
  createTestAbility,
  createTestCard,
  createTestGameState,
  createTestField,
} from '../../test/factories';

describe('Target Resolution Queries', () => {
  type ResolveAction = Parameters<typeof resolveTargetIds>[1];
  type TargetAction = Parameters<typeof getValidTargetsForAction>[1];
  const card1 = createTestCard({ gameCardId: 'c1', type: 'character' });
  const card2 = createTestCard({ gameCardId: 'c2', type: 'character' });

  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [card1],
      energyLine: [card2],
    }),
    playerTwoField: createTestField({}),
    playerId: '0',
    playerTwoId: '1',
    activeResolution: undefined,
  });

  it('getValidTargetsForAction should find all characters by default', () => {
    const action: TargetAction = { type: 'sideline', target: 'choice' };
    const targets = getValidTargetsForAction(G, action, '0');
    expect(targets).toContain('c1');
    expect(targets).toContain('c2');
  });

  it('resolveTargetIds for self should return sourceCardId', () => {
    const action: ResolveAction = { type: 'sideline', target: 'self' };
    expect(resolveTargetIds(G, action, 'source', '0')).toEqual(['source']);
  });

  it('resolveTargetIds for frontLine should return all in frontLine', () => {
    const action: ResolveAction = { type: 'sideline', target: 'frontLine' };
    expect(resolveTargetIds(G, action, 'source', '0')).toEqual(['c1']);
  });

  it('getValidTargetsForAction for opponentDecision should find targets on opponent field', () => {
    const opponentCard = createTestCard({ gameCardId: 'oc1', type: 'character' });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({
        frontLine: [opponentCard],
      }),
    });

    const action: TargetAction = { type: 'sideline', target: 'opponentDecision' };
    const targets = getValidTargetsForAction(state, action, '0');
    expect(targets).toContain('oc1');
    expect(targets).not.toContain('c1');
  });

  it('getValidTargetsForAction should respect zone restrictions for opponentDecision', () => {
    const opponentHandCard = createTestCard({ gameCardId: 'oh1', type: 'character' });
    const opponentFieldCard = createTestCard({ gameCardId: 'of1', type: 'character' });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({
        frontLine: [opponentFieldCard],
        hand: [opponentHandCard],
      }),
    });

    const action: TargetAction = {
      type: 'sideline',
      target: 'opponentDecision',
      restrictions: { zones: ['hand'] },
    };
    const targets = getValidTargetsForAction(state, action, '0');
    expect(targets).toContain('oh1');
    expect(targets).not.toContain('of1');
  });

  it('allows either chooser to select return-immune cards and respects who is barred from choosing', () => {
    const chooseProtected = createTestCard({
      gameCardId: 'choose-protected',
      abilities: [
        createTestAbility({
          timing: 'continuous',
          protection: [{ actions: ['choose'], sources: ['ability'], sourceOwner: 'opponent' }],
        }),
      ],
    });
    const moveProtected = createTestCard({
      gameCardId: 'move-protected',
      abilities: [
        createTestAbility({
          timing: 'continuous',
          protection: [
            {
              actions: ['moveToZone'],
              sources: ['ability'],
              sourceOwner: 'opponent',
              destinationZone: 'hand',
            },
          ],
        }),
      ],
    });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({ frontLine: [chooseProtected, moveProtected] }),
    });
    const action: TargetAction = {
      type: 'moveToZone',
      target: 'opponentDecision',
      restrictions: { zones: ['frontLine'] },
      destinationZone: 'hand',
    };

    expect(getValidTargetsForAction(state, action, '0', 'c1')).toEqual([
      'choose-protected',
      'move-protected',
    ]);
    expect(
      getValidTargetsForAction(state, { ...action, target: 'opponentChoice' }, '0', 'c1'),
    ).toEqual(['move-protected']);
  });

  it('getValidTargetsForAction for opponentDecision should find targets in energy line by default', () => {
    const opponentEnergyCard = createTestCard({ gameCardId: 'oe1', type: 'character' });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({
        energyLine: [opponentEnergyCard],
      }),
    });

    const action: TargetAction = { type: 'sideline', target: 'opponentDecision' };
    const targets = getValidTargetsForAction(state, action, '0');
    expect(targets).toContain('oe1');
  });

  it('getValidTargetsForAction should strictly respect sideline zone restriction', () => {
    const opponentSidelinedCard = createTestCard({ gameCardId: 'os1', type: 'character' });
    const opponentFieldCard = createTestCard({ gameCardId: 'of1', type: 'character' });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({
        frontLine: [opponentFieldCard],
        sidelined: [opponentSidelinedCard],
      }),
    });

    const action: TargetAction = {
      type: 'moveToZone',
      target: 'opponentDecision',
      restrictions: { zones: ['sidelined'] },
      destinationZone: 'hand',
    };
    const targets = getValidTargetsForAction(state, action, '0');
    expect(targets).toEqual(['os1']);
    expect(targets).not.toContain('of1');
  });

  it('getValidTargetsForAction should narrow candidates to a saved result key', () => {
    const savedFront = createTestCard({ gameCardId: 'saved-front', type: 'character' });
    const unsavedEnergy = createTestCard({ gameCardId: 'unsaved-energy', type: 'character' });
    const state = createTestGameState({
      ...G,
      playerTwoField: createTestField({
        frontLine: [savedFront],
        energyLine: [unsavedEnergy],
      }),
      activeResolution: {
        sourceCardId: 'source',
        ability: { id: 'ability', timing: 'onPlayed', actions: [] },
        targets: [],
        validTargets: [],
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
        pendingActions: [],
        savedActionResults: {
          chosen: ['saved-front'],
        },
      },
    });

    const action: TargetAction = {
      type: 'sideline',
      target: 'opponentDecision',
      restrictions: {
        targetField: 'opponent',
        zones: ['frontLine', 'energyLine'],
        savedResultKey: 'chosen',
      },
    };

    expect(getValidTargetsForAction(state, action, '0')).toEqual(['saved-front']);
  });
});
