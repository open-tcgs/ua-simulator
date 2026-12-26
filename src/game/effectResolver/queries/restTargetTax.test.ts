import { describe, expect, it } from 'vitest';
import type { AbilityCost } from '../../../types/abilities/cost/schema';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import { confirmAbilityTargets } from '../logic/confirmAbilityTargets/confirmAbilityTargets';
import { selectAbilityTarget } from '../logic/abilityMoves/abilityInputHandlers';
import { payCurrentTax } from '../logic/confirmAbilityTargets/handleUnpaidTaxes';
import {
  canAffordTargetingTaxes,
  canConfirmTaxPayment,
  getPendingTaxChoices,
} from './targetingTaxes';
import { canAffordCost } from './canAffordCost';

const payer = { playerId: '0', sourceCardId: 'source' };
function restTax(cardId: string, bpMin = 3000) {
  const cost: AbilityCost = {
    restTarget: {
      restrictions: {
        zones: ['frontLine'],
        type: 'character',
        targetField: 'self',
        bpMin,
        isResting: false,
      },
    },
  };
  return { cardId, tax: { cost } };
}

function scenario() {
  const G = createTestGameState({
    playerField: createTestField({
      apAvailable: 1,
      hand: [createTestCard({ restForDuration: 0, gameCardId: 'hand' })],
      frontLine: [
        createTestCard({ restForDuration: 0, gameCardId: 'source', power: 3000 }),
        createTestCard({ restForDuration: 0, gameCardId: 'small', power: 2500 }),
        createTestCard({ gameCardId: 'rested', power: 5000, restForDuration: 1 }),
        createTestCard({ restForDuration: 0, gameCardId: 'big', power: 4000 }),
      ],
      energyLine: [createTestCard({ restForDuration: 0, gameCardId: 'energy', power: 5000 })],
    }),
    playerTwoField: createTestField({
      frontLine: [createTestCard({ restForDuration: 0, gameCardId: 'ward', power: 5000 })],
    }),
  });
  G.activeResolution = {
    ...payer,
    targets: [],
    isPayingCost: true,
    unpaidTaxes: [restTax('ward')],
  };
  return G;
}

describe('resting a character as a targeting tax', () => {
  it('permits the choosing character itself and accounts for effective BP', () => {
    const G = scenario();
    G.playerField.frontLine[1]!.tempBP = 500;
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['source', 'small', 'big']);
    expect(canAffordCost(G, restTax('ward').tax.cost, 'source', '0', ['source'])).toBe(false);
    G.activeResolution!.targets = ['source'];
    expect(payCurrentTax(G, payer)).toBe(true);
    expect(G.playerField.frontLine[0]!.restForDuration).toBe(1);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'cardRested',
        cardId: 'source',
        playerId: '0',
        causeCardId: 'ward',
        reason: 'cost',
        zoneChangeCause: { category: 'cost' },
      }),
    );
  });

  it('allows the protected character to pay a friendly tax when it is the only payer', () => {
    const G = scenario();
    G.activeResolution!.unpaidTaxes = [restTax('source')];
    G.playerField.frontLine[3]!.restForDuration = 1;
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['source']);
    G.activeResolution!.targets = ['source'];
    expect(payCurrentTax(G, payer)).toBe(true);
    expect(G.playerField.frontLine[0]!.restForDuration).toBe(1);
  });

  it('reserves distinct payers across rest, hand and AP taxes', () => {
    const G = scenario();
    const taxes = [
      restTax('ward'),
      { cardId: 'other', tax: { cost: { ap: 1, placeFromHandToSideline: true } } },
      restTax('strict', 4000),
    ];
    G.activeResolution!.unpaidTaxes = taxes;
    expect(canAffordTargetingTaxes(G, taxes, payer)).toBe(true);
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['source']);
    G.activeResolution!.targets = ['big'];
    expect(canConfirmTaxPayment(G, payer)).toBe(false);
    G.activeResolution!.targets = ['source'];
    expect(canConfirmTaxPayment(G, payer)).toBe(true);
    G.playerField.frontLine[3]!.restForDuration = 1;
    expect(canAffordTargetingTaxes(G, taxes, payer)).toBe(false);
  });

  it('requires exactly one current legal selection before mutating state', () => {
    const G = scenario();
    for (const ids of [[], ['small'], ['energy'], ['ward'], ['source', 'big'], ['rested']]) {
      G.activeResolution!.targets = ids;
      const before = structuredClone(G);
      expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
      expect(G).toEqual(before);
    }
    G.activeResolution!.targets = ['big'];
    G.playerField.frontLine[3]!.tempBP = -1500;
    expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
    expect(G.turnHistory.events).toHaveLength(0);
  });

  it('revalidates direct rest protection before payment and preserves the other option', () => {
    const G = scenario();
    G.activeResolution!.targets = ['source'];
    G.playerField.frontLine[0]!.abilities = [
      {
        id: 'protected',
        timing: 'continuous',
        actions: [],
        protection: [
          { actions: ['switchState'], targetState: 'resting', enforcement: { mode: 'block' } },
        ],
      },
    ];
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['big']);
    const before = structuredClone(G);
    expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
    expect(G).toEqual(before);
  });

  it('restores the original action target after choosing a different payer', () => {
    const G = scenario();
    const ward = G.playerTwoField.frontLine[0]!;
    ward.abilities = [
      {
        id: 'protect',
        timing: 'continuous',
        actions: [],
        protection: [
          {
            actions: ['choose'],
            sourceOwner: 'opponent',
            enforcement: { mode: 'tax', cost: restTax('ward').tax.cost },
          },
        ],
      },
    ];
    const ability = createTestAbility({
      timing: 'activateMain',
      actions: [
        {
          type: 'switchState',
          target: 'opponentChoice',
          state: 'resting',
          restrictions: {
            zones: ['frontLine'],
            targetField: 'opponent',
            type: 'character',
            minSelection: 1,
            maxSelection: 1,
          },
        },
      ],
    });
    G.stage = 'pickAbilityTarget';
    G.pendingAbilities = [{ ...payer, ability }];
    G.activeResolution = {
      ...payer,
      ability,
      actionIndex: 0,
      targets: ['ward'],
      validTargets: ['ward'],
    };
    expect(confirmAbilityTargets(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
    });
    expect(G.activeResolution).toMatchObject({
      selectedTargets: ['ward'],
      targets: [],
      validTargets: ['source', 'big'],
    });
    selectAbilityTarget(G, 'big');
    expect(confirmAbilityTargets(G, '0').status).toBe('CONTINUE');
    expect(ward.restForDuration).toBe(1);
    expect(G.playerField.frontLine[3]!.restForDuration).toBe(1);
    expect(G.playerField.frontLine[0]!.restForDuration).toBe(0);
  });

  it('rejects unsupported compound payments and grouped rest taxes', () => {
    const G = scenario();
    for (const cost of [
      { ...restTax('ward').tax.cost, placeFromHandToSideline: true },
      { restTarget: { targetGroups: [{ count: 2, restrictions: {} }] } },
    ]) {
      expect(canAffordTargetingTaxes(G, [{ cardId: 'ward', tax: { cost } }], payer)).toBe(false);
    }
  });
});
