import { describe, expect, it } from 'vitest';
import { createTestGameState } from './test/factories';
import { resolveTurnPhase } from './turnPhase';

describe('movement event turn phase', () => {
  it('keeps attack attribution while a target decision replaces the combat stage', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.combatState.attackerIndex = 0;
    expect(resolveTurnPhase(G)).toBe('attack');
  });

  it('keeps main-phase choices in main without a live attack', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    expect(resolveTurnPhase(G)).toBe('main');
  });

  it.each([
    ['pendingAttackPhaseStart', 'main'],
    ['resolvingAttackPhaseStart', 'attack'],
  ] as const)('attributes decisions at %s to the %s phase', (status, phase) => {
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      postResolutionAction: { type: 'mainPhaseEnd', playerId: '0', status },
    });

    expect(resolveTurnPhase(G)).toBe(phase);
  });

  it('preserves an explicit end stage even if combat metadata remains', () => {
    const G = createTestGameState({ stage: 'end' });
    G.combatState.attackerIndex = 0;
    expect(resolveTurnPhase(G)).toBe('end');
  });
});
