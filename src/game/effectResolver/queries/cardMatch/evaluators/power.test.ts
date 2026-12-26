import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardAbility } from '@core-types';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import * as powerQueries from '../../getPower';
import { checkPowerRestrictions } from './power';

const mockedGetPower = vi.spyOn(powerQueries, 'getPower');

function bpPassive(amount = 1000): CardAbility {
  return {
    id: 'bp-passive',
    timing: 'continuous',
    actions: [{ type: 'modifyBP', target: 'self', amount }],
  };
}

describe('checkPowerRestrictions', () => {
  beforeEach(() => {
    mockedGetPower.mockClear();
  });

  it.each([
    ['no restrictions', {}],
    ['identity restrictions', { name: 'Test Card' }],
    ['energy restrictions', { energyMin: 1 }],
    ['base BP restrictions', { baseBpMax: 1000 }],
  ])('does not derive current BP for %s', (_label, restrictions) => {
    const card = createTestCard({ power: 1000, tempBP: 1000, abilities: [bpPassive()] });
    const G = createTestGameState({
      playerId: '0',
      playerField: { ...createTestGameState().playerField, frontLine: [card] },
    });

    expect(checkPowerRestrictions(card, restrictions, { G, playerId: '0' })).toBe(true);
    expect(mockedGetPower).not.toHaveBeenCalled();
  });

  it('uses derived BP for temporary, passive, and suppression-aware current restrictions', () => {
    const card = createTestCard({
      power: 2000,
      tempBP: 500,
      abilities: [bpPassive()],
      abilitiesSuppressed: true,
    });
    const G = createTestGameState({
      playerId: '0',
      playerField: { ...createTestGameState().playerField, frontLine: [card] },
    });

    expect(checkPowerRestrictions(card, { bpMax: 2500 }, { G, playerId: '0' })).toBe(true);
    expect(mockedGetPower).toHaveBeenCalledTimes(1);

    card.abilitiesSuppressed = false;
    mockedGetPower.mockClear();
    expect(checkPowerRestrictions(card, { bpMax: 2500 }, { G, playerId: '0' })).toBe(false);
    expect(mockedGetPower).toHaveBeenCalledTimes(1);
  });

  it.each(['0', '1'] as const)(
    'uses the current turn for BP thresholds against player %s',
    (owner) => {
      const opponent = owner === '0' ? '1' : '0';
      const G = createTestGameState({ turnPlayerId: opponent });
      const card = createTestCard({
        power: 3000,
        tempBP: -1000,
        abilities: [{ ...bpPassive(), timing: 'duringOpponentsTurn' }],
      });
      const field = owner === '0' ? G.playerField : G.playerTwoField;
      field.frontLine = [card];

      const context = { G, playerId: opponent };
      expect(checkPowerRestrictions(card, { bpMin: 2500 }, context)).toBe(true);
      expect(checkPowerRestrictions(card, { bpMax: 2500 }, context)).toBe(false);

      G.activeResolution = { playerId: owner, sourceCardId: 'none' };
      expect(checkPowerRestrictions(card, { bpMin: 2500 }, context)).toBe(true);
      G.activeResolution = undefined;

      G.turnPlayerId = owner;
      expect(checkPowerRestrictions(card, { bpMin: 2500 }, context)).toBe(false);
      expect(checkPowerRestrictions(card, { bpMax: 2500 }, context)).toBe(true);
      expect(
        checkPowerRestrictions(card, { bpMin: 2500 }, { ...context, turnPlayerId: opponent }),
      ).toBe(true);
    },
  );

  it('uses derived BP for stat comparisons against printed BP', () => {
    const card = createTestCard({ power: 2000, abilities: [bpPassive()] });
    const G = createTestGameState({
      playerId: '0',
      playerField: { ...createTestGameState().playerField, frontLine: [card] },
    });

    expect(
      checkPowerRestrictions(
        card,
        { statComparisons: [{ stat: 'bp', op: '>', value: 'base' }] },
        { G, playerId: '0' },
      ),
    ).toBe(true);
    expect(mockedGetPower).toHaveBeenCalledTimes(2);
  });

  it('derives candidate BP before resolving a dynamic source current BP', () => {
    const card = createTestCard({ gameCardId: 'candidate', power: 2000, abilities: [bpPassive()] });
    const source = createTestCard({ gameCardId: 'source', power: 3000 });
    const G = createTestGameState({
      playerId: '0',
      playerField: { ...createTestGameState().playerField, frontLine: [card, source] },
    });

    expect(
      checkPowerRestrictions(
        card,
        { dynamicBpMax: { source: 'sourceCurrentBp' } },
        { G, playerId: '0', sourceCardId: source.gameCardId },
      ),
    ).toBe(true);
    expect(mockedGetPower.mock.calls.map(([calledCard]) => calledCard.gameCardId)).toEqual([
      'candidate',
      'source',
    ]);
  });
});
