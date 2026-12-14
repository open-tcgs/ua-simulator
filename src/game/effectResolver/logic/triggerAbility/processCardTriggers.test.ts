import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestGameState, createTestCard, createTestAbility } from '../../../test/factories';
import { processCardTriggers } from './processCardTriggers';
import * as activation from './handleAbilityActivation';
import * as fallback from './onTriggerFallback';
import * as queries from '../../queries';
import { checkAbilityPreamble } from '../checkAbilityPreamble';
import { runPreValidation } from './preValidation';

vi.mock('../../queries');
vi.mock('../checkAbilityPreamble');
// vi.mock('./preValidation', () => ({ runPreValidation: vi.fn(() => ({ valid: true })) }));
vi.mock('./preValidation');
vi.mock('./handleAbilityActivation');
vi.mock('./onTriggerFallback');

describe('processCardTriggers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Setup default successes for dependencies
    vi.mocked(queries.shouldTriggerAbility).mockReturnValue(true);
    vi.mocked(checkAbilityPreamble).mockReturnValue(true);
    vi.mocked(runPreValidation).mockReturnValue({ valid: true });
  });

  it('should filter and activate abilities', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ id: 'a1', timing: 'onPlayed', actions: [] });
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [ability],
    });

    processCardTriggers(G, card, '0', 'onPlayed', { playerId: '0' });

    expect(activation.handleAbilityActivation).toHaveBeenCalledWith(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      undefined,
      false,
    );
  });

  it('does not process suppressed card abilities', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ id: 'a1', timing: 'onAttack', actions: [] });
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [ability],
      abilitiesSuppressed: true,
    });

    processCardTriggers(G, card, '0', 'onAttack', { playerId: '0', sourceCardId: 'c1' });

    expect(queries.shouldTriggerAbility).not.toHaveBeenCalled();
    expect(activation.handleAbilityActivation).not.toHaveBeenCalled();
  });

  it('should call fallback onTrigger if it is the source card', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });

    processCardTriggers(G, card, '0', 'onTrigger', { playerId: '0', sourceCardId: 'c1' });

    expect(fallback.handleOnTriggerFallback).toHaveBeenCalled();
  });

  it('should NOT process if cardId mismatch with sourceCardId', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c2' });

    processCardTriggers(G, card, '0', 'onPlayed', { playerId: '0', sourceCardId: 'c1' });

    expect(activation.handleAbilityActivation).not.toHaveBeenCalled();
  });

  it('preserves eager Raid prevalidation for every ordinary trigger caller', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'raid-trigger',
      timing: 'onTrigger',
      actions: [{ type: 'raid' }],
    });
    const card = createTestCard({ gameCardId: 'raid-card', abilities: [ability] });
    vi.mocked(runPreValidation).mockReturnValue({ valid: false, handled: true });

    processCardTriggers(G, card, '0', 'onTrigger', { playerId: '0', sourceCardId: 'raid-card' });

    expect(runPreValidation).toHaveBeenCalledWith(G, card, ability, '0', 'onTrigger');
    expect(activation.handleAbilityActivation).not.toHaveBeenCalled();
  });

  it('defers only the explicit combat-life prevalidation opt-in', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'raid-trigger',
      timing: 'onTrigger',
      actions: [{ type: 'raid' }],
    });
    const card = createTestCard({ gameCardId: 'raid-card', abilities: [ability] });
    vi.mocked(runPreValidation).mockReturnValue({ valid: false, handled: true });

    processCardTriggers(
      G,
      card,
      '0',
      'onTrigger',
      { playerId: '0', sourceCardId: 'raid-card' },
      undefined,
      false,
      { deferLifeTriggerPreValidation: true },
    );

    expect(runPreValidation).not.toHaveBeenCalled();
    expect(activation.handleAbilityActivation).toHaveBeenCalledWith(
      G,
      card,
      ability,
      '0',
      'onTrigger',
      { playerId: '0', sourceCardId: 'raid-card' },
      undefined,
      false,
    );
  });

  it.each(['card-onPlayed-raid-activation', 'card-onPlayed-raidActivation', 'transfer-raid-ready'])(
    'runs %s first only for the card that just Raided',
    (id) => {
      const G = createTestGameState();
      const otherAbility1 = createTestAbility({
        id: 'card-onPlayed-draw',
        timing: 'onPlayed',
        actions: [],
      });
      const raidActivation = createTestAbility({
        id,
        timing: 'onPlayed',
        description:
          id === 'transfer-raid-ready'
            ? undefined
            : 'Raid: Switch to active. May move to the front line.',
        conditions: [{ type: 'isRaided' }],
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      });
      const otherAbility2 = createTestAbility({
        id: 'card-onPlayed-search',
        timing: 'onPlayed',
        conditions: [{ type: 'isRaided' }],
        actions: [
          { type: 'switchState', target: 'self', state: 'active' },
          { type: 'draw', count: 1 },
        ],
      });

      // Defined with otherAbility1 first, then raidActivation, then otherAbility2
      const card = createTestCard({
        gameCardId: 'c1',
        abilities: [otherAbility1, raidActivation, otherAbility2],
      });

      processCardTriggers(G, card, '0', 'onPlayed', {
        playerId: '0',
        completedRaidCardId: 'c1',
      });

      expect(activation.handleAbilityActivation).toHaveBeenCalledTimes(3);
      expect(vi.mocked(activation.handleAbilityActivation).mock.calls[0][2]).toBe(raidActivation);
      expect(vi.mocked(activation.handleAbilityActivation).mock.calls[1][2]).toBe(otherAbility1);
      expect(vi.mocked(activation.handleAbilityActivation).mock.calls[2][2]).toBe(otherAbility2);

      vi.mocked(activation.handleAbilityActivation).mockClear();
      processCardTriggers(G, card, '0', 'onPlayed', { playerId: '0', sourceCardId: 'c1' });
      processCardTriggers(G, card, '0', 'onPlayed', {
        playerId: '0',
        completedRaidCardId: 'other-card',
      });
      expect(
        vi.mocked(activation.handleAbilityActivation).mock.calls.map((call) => call[2]),
      ).toEqual([otherAbility1, otherAbility2, otherAbility1, otherAbility2]);
    },
  );

  it('replays only the printed part of a combined Raid ability from a saved card', () => {
    const ability = createTestAbility({
      id: 'card-onPlayed-raid-activation',
      timing: 'onPlayed',
      description: 'Raid: Switch to active. May move to the front line. When Played: Draw a card.',
      conditions: [{ type: 'isRaided' }],
      actions: [
        { type: 'switchState', target: 'self', state: 'active' },
        { type: 'draw', count: 1 },
      ],
      choices: [{ id: 'stay-in-energy', description: 'Stay in the energy line.', actions: [] }],
    });
    const card = createTestCard({ gameCardId: 'saved-raid', abilities: [ability] });
    processCardTriggers(createTestGameState(), card, '0', 'onPlayed', {
      playerId: '0',
      sourceCardId: card.gameCardId,
    });

    expect(activation.handleAbilityActivation).toHaveBeenCalledTimes(1);
    expect(vi.mocked(activation.handleAbilityActivation).mock.calls[0][2]).toMatchObject({
      id: 'card-onPlayed-when-played',
      description: 'Draw a card.',
      conditions: ability.conditions,
      actions: [{ type: 'draw', count: 1 }],
      choices: [],
    });
  });
});
