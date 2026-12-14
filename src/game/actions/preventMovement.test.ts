import { describe, expect, it } from 'vitest';
import { preventMovementHandler } from './preventMovement';
import { createTestGameState } from '../test/factories';
import { EffectAction } from '@core-types';

describe('preventMovementHandler', () => {
  it('correctly maps target self and untilStartOfNextTurn duration', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'self',
      sourceZone: 'frontLine',
      destinationZone: 'energyLine',
      duration: 'untilStartOfNextTurn',
    };

    const result = preventMovementHandler(G, action, 'source-1', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    expect(G.fieldEffects[0]).toEqual({
      type: 'movementRestriction',
      sourceZone: 'frontLine',
      destinationZone: 'energyLine',
      targetPlayer: 'self',
      targetCardIds: undefined,
      sourceCardId: 'source-1',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
    });
  });

  it('correctly maps target opponent and permanent duration', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'opponentChoice',
      sourceZone: 'energyLine',
      destinationZone: 'frontLine',
      duration: 'permanent',
    };

    const result = preventMovementHandler(G, action, 'source-1', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    expect(effect.type).toBe('movementRestriction');
    if (effect.type === 'movementRestriction') {
      expect(effect.targetPlayer).toBe('opponent');
      expect(effect.duration).toBe('permanent');
    }
  });

  it('defaults duration to turn if it is not untilStartOfNextTurn or permanent', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'opponentChoice',
      sourceZone: 'energyLine',
      destinationZone: 'frontLine',
      duration: 'turn',
    };

    preventMovementHandler(G, action, 'source-1', '0');

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    expect(effect.type).toBe('movementRestriction');
    if (effect.type === 'movementRestriction') {
      expect(effect.duration).toBe('turn');
    }
  });

  it('defaults duration to turn if duration is undefined', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'opponentChoice',
      sourceZone: 'energyLine',
      destinationZone: 'frontLine',
    };

    preventMovementHandler(G, action, 'source-1', '0');

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    expect(effect.type).toBe('movementRestriction');
    if (effect.type === 'movementRestriction') {
      expect(effect.duration).toBe('turn');
    }
  });

  it('records chosen target ids when movement prevention is scoped to selected cards', () => {
    const G = createTestGameState();
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'lastChosen',
      chosenTargets: ['chosen-1', 'chosen-2'],
      duration: 'untilStartOfNextTurn',
    };

    const result = preventMovementHandler(G, action, 'source-1', '0');

    expect(result).toBe(2);
    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    expect(effect.type).toBe('movementRestriction');
    if (effect.type === 'movementRestriction') {
      expect(effect.targetCardIds).toEqual(['chosen-1', 'chosen-2']);
    }
  });

  it('resolves lastChosen into scoped target ids', () => {
    const G = createTestGameState();
    G.activeResolution = {
      sourceCardId: 'source-1',
      ability: { id: 'ability-1', timing: 'activateMain', actions: [] },
      targets: ['chosen-1'],
      targetHistory: [['chosen-1']],
    };
    const action: EffectAction = {
      type: 'preventMovement',
      target: 'lastChosen',
      duration: 'untilStartOfNextTurn',
    };

    const result = preventMovementHandler(G, action, 'source-1', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    expect(effect.type).toBe('movementRestriction');
    if (effect.type === 'movementRestriction') {
      expect(effect.targetCardIds).toEqual(['chosen-1']);
    }
  });
});
