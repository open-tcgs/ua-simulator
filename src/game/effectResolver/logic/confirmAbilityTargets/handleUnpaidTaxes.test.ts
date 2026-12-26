import * as payments from '../../mutators/payCost';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { handleUnpaidTaxes, processTaxPayment } from './handleUnpaidTaxes';
import { createTestGameState, createTestAbility } from '../../../test/factories';

// Observe the committed selection at the execution boundary.
vi.mock('./executeActionStep', () => ({
  executeCommittedActionStep: vi.fn(() => ({ status: 'CONTINUE', initialCount: 0 })),
}));

import { executeCommittedActionStep } from './executeActionStep';

beforeEach(() => {
  vi.mocked(executeCommittedActionStep).mockClear();
});

describe('handleUnpaidTaxes', () => {
  it.each([
    { status: 'INVALID', playerId: '0' },
    { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId: '0' },
  ] as const)('keeps the unpaid tax when payment returns $status', (payment) => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        unpaidTaxes: [{ cardId: 'target-1', tax: { cost: { ap: 1 } } }],
        isPayingCost: true,
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 'source-1', playerId: '0' }],
    });
    G.playerField.apAvailable = 1;
    const pay = vi.spyOn(payments, 'payCost').mockReturnValueOnce(payment);
    try {
      const result = handleUnpaidTaxes(G, G.pendingAbilities[0]);
      expect(pay).toHaveBeenCalledOnce();
      expect(result.status).toBe(payment.status);
      if (payment.status === 'WAITING_FOR_INPUT') expect(result).toEqual(payment);
      expect(G.activeResolution?.unpaidTaxes).toHaveLength(1);
      expect(G.activeResolution?.isPayingCost).toBe(true);
    } finally {
      pay.mockRestore();
    }
  });

  it('should return INVALID if no tax info is found', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        unpaidTaxes: [],
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const result = handleUnpaidTaxes(G, pending);
    expect(result.status).toBe('INVALID');
  });

  it('should successfully pay tax and move to processTaxPayment', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        unpaidTaxes: [
          {
            cardId: 'target-1',
            tax: { cost: { ap: 1 } },
          },
        ],
        isPayingCost: true,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: {
        apAvailable: 1,
        // Other fields required by createTestField...
        hand: [],
        frontLine: [],
        energyLine: [],
        apLine: [],
        deck: [],
        life: [],
        sidelined: [],
        removal: [],
        energyAvailable: 0,
      },
    });

    const pending = G.pendingAbilities[0];
    handleUnpaidTaxes(G, pending);

    // After success, it calls processTaxPayment which shifts the tax
    expect(G.activeResolution?.unpaidTaxes).toHaveLength(0);
    expect(G.activeResolution?.isPayingCost).toBe(false);
  });
});

describe('processTaxPayment', () => {
  it('should wait for input if more taxes remain', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        unpaidTaxes: [
          { cardId: 't1', tax: { cost: { ap: 1 } } },
          { cardId: 't2', tax: { cost: { ap: 1 } } },
        ],
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 's1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];

    // processTaxPayment shifts the current (already paid) tax
    const result = processTaxPayment(G, pending);

    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.playerId).toBe('0');
    }
    expect(G.activeResolution?.unpaidTaxes).toHaveLength(1);
    expect(G.activeResolution?.isPayingCost).toBe(true);
  });

  it('should call executeCommittedActionStep if no more taxes remain', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        selectedTargets: ['t1'],
        validTargets: ['hand-tax-card'],
        unpaidTaxes: [{ cardId: 't1', tax: { cost: { ap: 1 } } }],
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 's1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];

    processTaxPayment(G, pending);

    expect(executeCommittedActionStep).toHaveBeenCalledOnce();
    expect(executeCommittedActionStep).toHaveBeenCalledWith(G, pending);
    expect(G.activeResolution?.targets).toEqual(['t1']);
    expect(G.activeResolution?.selectedTargets).toBeUndefined();
    expect(G.activeResolution?.validTargets).toBeUndefined();
  });
});
