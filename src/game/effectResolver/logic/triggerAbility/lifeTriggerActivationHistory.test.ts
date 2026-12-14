import { describe, expect, it } from 'vitest';
import type { GameEvent, PendingAbility } from '@core-types';
import { createTestGameState, createTestTurnHistory } from '../../../test/factories';
import { createOnTriggerSpecialAbility } from '../../../abilities';
import { skipPendingAbility } from '../abilityMoves/abilityInputHandlers';
import { settleTargetedLifeTriggerActivation } from './lifeTriggerActivationHistory';

const pending: PendingAbility = {
  ability: createOnTriggerSpecialAbility('life'),
  sourceCardId: 'life',
  playerId: '1',
};
const activation: GameEvent = {
  type: 'abilityActivated',
  timing: 'onTrigger',
  abilityId: pending.ability.id,
  sourceCardId: pending.sourceCardId,
  playerId: pending.playerId,
};
const reveal: GameEvent = {
  type: 'reveal',
  timing: 'onTrigger',
  reason: 'lifeDamage',
  cardId: pending.sourceCardId,
  playerId: pending.playerId,
};

function makeSavedPrompt(events: GameEvent[], processedEventCount: number) {
  return createTestGameState({
    stage: 'pickAbilityTarget',
    pendingAbilities: [pending],
    activeResolution: {
      ability: pending.ability,
      sourceCardId: pending.sourceCardId,
      playerId: pending.playerId,
      actionIndex: 0,
    },
    turnHistory: createTestTurnHistory({ events, processedEventCount }),
  });
}

describe('persisted targeted Life trigger prompt history', () => {
  it.each(['lifeDamage', 'trigger'] as const)(
    'removes only the eager activation on Skip after a %s reveal',
    (reason) => {
      const latestReveal = { ...reveal, reason } as GameEvent;
      const laterEvent = { ...reveal, cardId: 'another-life' } as GameEvent;
      const G = makeSavedPrompt([activation, latestReveal, activation, laterEvent], 3);

      expect(skipPendingAbility(G)).toEqual({ skipped: true });
      expect(G.turnHistory.events).toEqual([activation, latestReveal, laterEvent]);
      expect(G.turnHistory.processedEventCount).toBe(2);
    },
  );

  it('leaves an earlier activation alone when the pending reveal has no eager activation', () => {
    const G = makeSavedPrompt([activation, reveal], 2);

    expect(skipPendingAbility(G)).toEqual({ skipped: true });
    expect(G.turnHistory.events).toEqual([activation, reveal]);
    expect(G.turnHistory.processedEventCount).toBe(2);
  });

  it('does not double-record a legacy eager activation on commitment', () => {
    const G = makeSavedPrompt([reveal, activation], 2);

    settleTargetedLifeTriggerActivation(G, pending, 0, true);
    expect(G.turnHistory.events).toEqual([reveal, activation]);
  });
});
