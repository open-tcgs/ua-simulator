import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { createStateChangeRestrictionHandler } from './createStateChangeRestriction';
import { CreateStateChangeRestrictionActionSchema } from '../../types/actions/createStateChangeRestriction';
import { StateChangeRestrictionFieldEffectSchema } from '../../types/gameState/fieldEffects/stateChangeRestriction';

describe('createStateChangeRestrictionHandler', () => {
  const action = {
    type: 'createStateChangeRestriction' as const,
    target: 'lastChosen' as const,
    restrictionKind: 'preventAutomaticReady' as const,
    fromState: 'resting' as const,
    toState: 'active' as const,
    duringPhases: ['start', 'end'] as Array<'start' | 'end'>,
    duration: 'whileSourceOnField' as const,
  };

  it('creates a source-bound automatic-ready restriction for each selected target', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'void-source' });
    const target = createTestCard({ gameCardId: 'locked-target' });
    G.playerField.energyLine = [source];
    G.playerTwoField.frontLine = [target];
    G.activeResolution = {
      sourceCardId: source.gameCardId,
      playerId: '0',
      ability: { id: 'void-lock', timing: 'onPlayed', actions: [] },
      targets: [target.gameCardId],
      targetHistory: [[target.gameCardId]],
      validTargets: [],
      selectedTargets: [],
      revealedCards: [],
      choices: [],
    };

    const result = createStateChangeRestrictionHandler(G, action, source.gameCardId, '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toContainEqual({
      type: 'stateChangeRestriction',
      restrictionKind: 'preventAutomaticReady',
      sourceCardId: source.gameCardId,
      playerId: '0',
      targetCardId: target.gameCardId,
      targetOwner: '1',
      fromState: 'resting',
      toState: 'active',
      duringPhases: ['start', 'end'],
      duration: 'whileSourceOnField',
    });
  });

  it('does not create a restriction when no target was chosen', () => {
    const G = createTestGameState();

    const result = createStateChangeRestrictionHandler(G, action, 'void-source', '0');

    expect(result).toBe(0);
    expect(G.fieldEffects).toEqual([]);
  });

  it('accepts the fixed target-owner duration and rejects unknown values in both schemas', () => {
    const fixedAction = {
      ...action,
      duration: 'untilEndOfTargetOwnersNextAttackPhase',
    };
    expect(CreateStateChangeRestrictionActionSchema.safeParse(fixedAction).success).toBe(true);
    expect(
      CreateStateChangeRestrictionActionSchema.safeParse({
        ...fixedAction,
        duration: 'not-a-duration',
      }).success,
    ).toBe(false);

    const fixedEffect = {
      type: 'stateChangeRestriction',
      restrictionKind: 'preventReady',
      sourceCardId: 'source',
      playerId: '0',
      targetCardId: 'target',
      targetOwner: '1',
      fromState: 'resting',
      toState: 'active',
      duringPhases: ['start', 'end'],
      duration: 'untilEndOfTargetOwnersNextAttackPhase',
    };
    expect(StateChangeRestrictionFieldEffectSchema.safeParse(fixedEffect).success).toBe(true);
    expect(
      StateChangeRestrictionFieldEffectSchema.safeParse({
        ...fixedEffect,
        duration: 'not-a-duration',
      }).success,
    ).toBe(false);
    expect(
      CreateStateChangeRestrictionActionSchema.safeParse({ ...action, duration: 'turn' }).success,
    ).toBe(true);
    expect(
      StateChangeRestrictionFieldEffectSchema.safeParse({ ...fixedEffect, duration: 'turn' })
        .success,
    ).toBe(true);
  });
});
