import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../../../test/factories';
import { resolvePendingAbilityQueue } from '../../pendingAbility/resolvePendingAbilityQueue';
import { selectAbilityChoice } from './selectAbilityChoice';

describe('selectAbilityChoice departed Raid-base continuation', () => {
  it('replaces the wrapper with the selected full ability and resets its preamble', () => {
    const candidate = createTestAbility({
      id: 'base-on-sidelined',
      timing: 'onSidelined',
      optional: true,
      oncePerTurn: true,
      actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
    });
    const wrapper = createTestAbility({
      id: 'top-departed-base-choice',
      timing: 'onSidelined',
      optional: true,
      choices: [
        { id: candidate.id, description: candidate.description ?? candidate.id, actions: [] },
      ],
    });
    const G = createTestGameState({
      activeResolution: {
        phase: 'CHOOSING_BRANCH',
        ability: wrapper,
        choices: [{ id: candidate.id, description: candidate.id }],
        playerId: '0',
      },
      pendingAbilities: [
        {
          ability: wrapper,
          sourceCardId: 'departed-top',
          playerId: '0',
          departedBaseAbilityChoices: { baseCardId: 'base-card', candidates: [candidate] },
        },
      ],
    });

    expect(selectAbilityChoice(G, candidate.id)).toEqual({ initialCount: 0 });
    expect(G.pendingAbilities[0]?.ability).toMatchObject({
      id: 'base-on-sidelined',
      timing: 'onSidelined',
      optional: true,
      oncePerTurn: true,
      actions: candidate.actions,
    });
    expect(G.pendingAbilities[0]?.departedBaseAbilityChoices).toBeUndefined();
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities[0]?.preambleChecked).toBe(false);
  });

  it('rechecks the selected ability through the native queue and executes its action', () => {
    const source = createTestCard({ gameCardId: 'departed-top', color: 'yellow' });
    const candidate = createTestAbility({
      id: 'base-on-sidelined-draw',
      timing: 'onSidelined',
      actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
    });
    const wrapper = createTestAbility({
      id: 'top-departed-base-choice',
      timing: 'onSidelined',
      choices: [{ id: candidate.id, description: candidate.id, actions: [] }],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, sidelined: [source] },
      activeResolution: {
        phase: 'CHOOSING_BRANCH',
        ability: wrapper,
        choices: [{ id: candidate.id, description: candidate.id }],
        playerId: '0',
      },
      pendingAbilities: [
        {
          ability: wrapper,
          sourceCardId: 'departed-top',
          playerId: '0',
          preambleChecked: true,
          costPaid: true,
          departedBaseAbilityChoices: { baseCardId: 'base-card', candidates: [candidate] },
        },
      ],
    });
    const before = G.playerField.hand.length;

    expect(selectAbilityChoice(G, candidate.id)).toEqual({ initialCount: 0 });
    expect(resolvePendingAbilityQueue(G, '0').status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(before + 1);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('matches departed candidates by exact ID when IDs share a prefix', () => {
    const short = createTestAbility({
      id: 'base',
      timing: 'onSidelined',
      actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
    });
    const long = createTestAbility({
      id: 'base-extra',
      timing: 'onSidelined',
      actions: [{ type: 'draw', targetPlayer: 'self', count: 2 }],
    });
    const wrapper = createTestAbility({
      id: 'choice-wrapper',
      timing: 'onSidelined',
      choices: [
        { id: short.id, description: short.id, actions: [] },
        { id: long.id, description: long.id, actions: [] },
      ],
    });
    const G = createTestGameState({
      activeResolution: {
        phase: 'CHOOSING_BRANCH',
        ability: wrapper,
        choices: wrapper.choices,
        playerId: '0',
      },
      pendingAbilities: [
        {
          ability: wrapper,
          sourceCardId: 'departed-top',
          playerId: '0',
          departedBaseAbilityChoices: { baseCardId: 'base-card', candidates: [short, long] },
        },
      ],
    });

    expect(selectAbilityChoice(G, long.id)).toEqual({ initialCount: 0 });
    expect(G.pendingAbilities[0]?.ability.id).toBe(long.id);
    expect(G.pendingAbilities[0]?.ability.actions).toEqual(long.actions);
  });

  it('does not execute a departed ability whose once-per-turn ID is already used', () => {
    const source = createTestCard({ gameCardId: 'departed-top', color: 'yellow' });
    const candidate = createTestAbility({
      id: 'base-opt',
      timing: 'onSidelined',
      oncePerTurn: true,
      actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
    });
    const wrapper = createTestAbility({
      id: 'opt-wrapper',
      timing: 'onSidelined',
      choices: [{ id: candidate.id, description: candidate.id, actions: [] }],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, sidelined: [source] },
      activeResolution: {
        phase: 'CHOOSING_BRANCH',
        ability: wrapper,
        choices: wrapper.choices,
        playerId: '0',
      },
      pendingAbilities: [
        {
          ability: wrapper,
          sourceCardId: source.gameCardId,
          playerId: '0',
          preambleChecked: true,
          costPaid: true,
          departedBaseAbilityChoices: { baseCardId: 'base-card', candidates: [candidate] },
        },
      ],
    });
    G.turnHistory.usedAbilities.push(candidate.id);
    const before = G.playerField.hand.length;

    expect(selectAbilityChoice(G, candidate.id)).toEqual({ initialCount: 0 });
    expect(resolvePendingAbilityQueue(G, '0').status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(before);
  });
});
