import { describe, expect, it } from 'vitest';
import type { CardAbility, EffectAction } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getPower } from './getPower';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { matchesRestrictions } from './matchesRestrictions';
import { matchesSelectionRelation } from './selectionRelation';
import { bpMinHandler } from '../conditions/bpMin';

function bpPassive(timing: CardAbility['timing'], amount = 1000): CardAbility {
  return { id: 'bp-passive', timing, actions: [{ type: 'modifyBP', target: 'self', amount }] };
}

function setupOpponent(controller: string, power = 2000) {
  const owner = controller === '0' ? '1' : '0';
  const G = createTestGameState({
    activeResolution: { playerId: controller, turnPlayerId: owner },
  });
  const card = createTestCard({
    gameCardId: 'opponent',
    power,
    abilities: [bpPassive('duringYourTurn')],
  });
  const field = owner === '0' ? G.playerField : G.playerTwoField;
  field.frontLine = [card];
  return { G, card, owner, field };
}

describe('effective BP with separate controller and turn player', () => {
  it.each(['0', '1'])(
    'excludes boosted opponents from red and blue limits for controller %s',
    (controller) => {
      for (const [power, limit, type] of [
        [2000, 2500, 'sideline'],
        [3000, 3500, 'moveToZone'],
      ] as const) {
        const { G, card, owner } = setupOpponent(controller, power);
        const action: EffectAction =
          type === 'sideline'
            ? {
                type,
                target: 'opponentChoice',
                restrictions: { zones: ['frontLine'], bpMax: limit },
              }
            : {
                type,
                target: 'opponentChoice',
                destinationZone: 'hand',
                restrictions: { zones: ['frontLine'], bpMax: limit },
              };
        expect(getPower(card, G, undefined, owner)).toBe(power + 1000);
        expect(
          getValidTargetsForAction(G, action, controller, undefined, {
            playerId: controller,
            turnPlayerId: owner,
          }),
        ).toEqual([]);
      }
    },
  );

  it('uses explicit trigger turn context even when combat and resolution turn differ', () => {
    const { G, card } = setupOpponent('0');
    G.activeResolution = undefined;
    G.combatState.attackerId = '0';
    expect(
      getValidTargetsForAction(
        G,
        {
          type: 'sideline',
          target: 'opponentChoice',
          restrictions: { bpMax: 2500 },
        },
        '0',
        undefined,
        { playerId: '0', turnPlayerId: '1' },
      ),
    ).not.toContain(card.gameCardId);
  });

  it('does not activate opponent-turn buffs on the candidate owner turn', () => {
    const { G, card, owner } = setupOpponent('0');
    card.abilities = [bpPassive('duringOpponentsTurn')];
    expect(
      getValidTargetsForAction(
        G,
        {
          type: 'sideline',
          target: 'opponentChoice',
          restrictions: { bpMax: 2500 },
        },
        '0',
        undefined,
        { playerId: '0', turnPlayerId: owner },
      ),
    ).toEqual([card.gameCardId]);
  });

  it('uses reduced effective BP and keeps inclusive range boundaries', () => {
    const { G, card } = setupOpponent('0', 3500);
    card.abilities = [bpPassive('duringYourTurn', -1000)];
    expect(matchesRestrictions(card, { bpMax: 2500, bpMin: 2500 }, { G, playerId: '0' })).toBe(
      true,
    );
    expect(matchesRestrictions(card, { bpBelowBase: true }, { G, playerId: '0' })).toBe(true);
    expect(matchesRestrictions(card, { baseBpMin: 3500 }, { G, playerId: '0' })).toBe(true);
  });

  it('uses effective BP for minimum and current-versus-base restrictions', () => {
    const { G, card } = setupOpponent('0');
    expect(matchesRestrictions(card, { bpMin: 3000 }, { G, playerId: '0' })).toBe(true);
    expect(
      matchesRestrictions(
        card,
        { statComparisons: [{ stat: 'bp', op: '>', value: 'base' }] },
        { G, playerId: '0' },
      ),
    ).toBe(true);
    expect(matchesRestrictions(card, { bpMax: 2500 }, { G })).toBe(false);
  });

  it('keeps temporary and continuous bonuses and ignores field passives in sideline', () => {
    const { G, card, field } = setupOpponent('0');
    card.abilities = [bpPassive('continuous')];
    card.tempBP = 500;
    expect(getPower(card, G)).toBe(3500);
    field.frontLine = [];
    field.sidelined = [card];
    expect(getPower(card, G)).toBe(2500);
  });

  it('compares effective BP for same-current-BP target selection', () => {
    const { G, card, field } = setupOpponent('0');
    const peer = createTestCard({ gameCardId: 'peer', power: 2000 });
    field.frontLine.push(peer);
    const relation = { type: 'sharedAttribute', attribute: 'currentBp' } as const;
    expect(matchesSelectionRelation(G, relation, [card.gameCardId, peer.gameCardId])).toBe(false);
    peer.power = 3000;
    expect(matchesSelectionRelation(G, relation, [card.gameCardId, peer.gameCardId])).toBe(true);
  });

  it('includes passive BP in bpMin conditions', () => {
    const { G, card, owner } = setupOpponent('0');
    expect(
      bpMinHandler(G, { type: 'bpMin', value: 3000 }, card.gameCardId, owner, {
        playerId: owner,
        turnPlayerId: owner,
      }),
    ).toBe(true);
  });

  it('terminates self-referential BP conditions without counting a bonus twice', () => {
    const { G, card, owner } = setupOpponent('0');
    card.abilities = [{ ...bpPassive('continuous'), conditions: [{ type: 'bpMin', value: 2000 }] }];
    expect(getPower(card, G, undefined, owner)).toBe(3000);
    expect(bpMinHandler(G, { type: 'bpMin', value: 3000 }, card.gameCardId, owner)).toBe(true);
    card.abilities[0].conditions = [{ type: 'bpMin', value: 2500 }];
    expect(getPower(card, G, undefined, owner)).toBe(2000);
  });
});
