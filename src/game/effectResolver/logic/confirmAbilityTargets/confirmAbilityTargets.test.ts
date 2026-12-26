import { describe, it, expect, vi } from 'vitest';
import { confirmAbilityTargets } from './confirmAbilityTargets';
import {
  createTestGameState,
  createTestAbility,
  createTestCard,
  createTestField,
} from '../../../test/factories';

// Mock helpers
vi.mock('./handleUnpaidTaxes', () => ({
  handleUnpaidTaxes: vi.fn(() => ({
    status: 'WAITING_FOR_INPUT',
    stage: 'pickAbilityTarget',
    playerId: '0',
  })),
}));
vi.mock('./handleCostPayment', () => ({
  handleCostPayment: vi.fn(() => ({ status: 'CONTINUE', initialCount: 0 })),
}));

vi.mock('./executeActionStep', () => ({
  canExecuteActionStep: vi.fn(() => true),
  executeActionStep: vi.fn(() => ({ status: 'CONTINUE', initialCount: 10 })),
}));

import { handleUnpaidTaxes } from './handleUnpaidTaxes';
import { handleCostPayment } from './handleCostPayment';
import { executeActionStep } from './executeActionStep';

describe('confirmAbilityTargets Orchestrator', () => {
  it('should delegate to handleUnpaidTaxes if unpaidTaxes exist', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        unpaidTaxes: [{ cardId: 't1', tax: { cost: {} } }],
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 's1', playerId: '0' }],
    });

    const result = confirmAbilityTargets(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.playerId).toBe('0');
    }
    expect(handleUnpaidTaxes).toHaveBeenCalled();
  });

  it('should delegate to handleCostPayment if isPayingCost is true', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        isPayingCost: true,
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 's1', playerId: '0' }],
    });

    const result = confirmAbilityTargets(G, '0');
    expect(result.status).toBe('CONTINUE');
    expect(handleCostPayment).toHaveBeenCalled();
  });

  it('should discover taxes and transition to WAITING_FOR_INPUT', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            {
              sources: ['ability'],
              actions: ['all'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'tax', cost: { ap: 1 } },
            },
          ],
        }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 's1', playerId: '0' }],
      playerField: createTestField({
        apAvailable: 1,
        sidelined: [createTestCard({ gameCardId: 's1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const result = confirmAbilityTargets(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.playerId).toBe('0');
    }
    expect(G.activeResolution?.isPayingCost).toBe(true);
    expect(G.activeResolution?.unpaidTaxes).toHaveLength(1);
  });

  it('should preserve selected targets and expose hand cards when a discovered tax needs discard payment', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            {
              sources: ['ability'],
              actions: ['all'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'tax', cost: { placeFromHandToSideline: true } },
            },
          ],
        }),
      ],
    });
    const handCard = createTestCard({
      gameCardId: 'hand-tax-card',
      type: 'character',
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        validTargets: ['target-1'],
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 'source-1', playerId: '0' }],
      playerField: createTestField({
        hand: [handCard],
        sidelined: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const result = confirmAbilityTargets(G, '0');

    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.playerId).toBe('0');
    }
    expect(G.activeResolution?.isPayingCost).toBe(true);
    expect(G.activeResolution?.selectedTargets).toEqual(['target-1']);
    expect(G.activeResolution?.targets).toEqual([]);
    expect(G.activeResolution?.validTargets).toEqual(['hand-tax-card']);
  });

  it('should preserve selected targets and expose hand cards for new-schema discard taxes', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            {
              sources: ['ability'],
              actions: ['choose'],
              sourceOwner: 'opponent',
              enforcement: {
                mode: 'tax',
                cost: {
                  placeFromHandToSideline: true,
                  discardRestrictions: { type: 'character' },
                },
              },
            },
          ],
        }),
      ],
    });
    const handCard = createTestCard({
      gameCardId: 'hand-tax-card',
      type: 'character',
    });
    const eventCard = createTestCard({
      gameCardId: 'event-tax-card',
      type: 'event',
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        validTargets: ['target-1'],
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 'source-1', playerId: '0' }],
      playerField: createTestField({
        hand: [handCard, eventCard],
        frontLine: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const result = confirmAbilityTargets(G, '0');

    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.stage).toBe('pickAbilityTarget');
      expect(result.playerId).toBe('0');
    }
    expect(G.activeResolution?.isPayingCost).toBe(true);
    expect(G.activeResolution?.unpaidTaxes).toHaveLength(1);
    expect(G.activeResolution?.selectedTargets).toEqual(['target-1']);
    expect(G.activeResolution?.targets).toEqual([]);
    expect(G.activeResolution?.validTargets).toEqual(['hand-tax-card']);
  });

  it('should delegate to executeActionStep if no taxes or cost pending', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
      },
      pendingAbilities: [{ ability: createTestAbility(), sourceCardId: 's1', playerId: '0' }],
    });

    const result = confirmAbilityTargets(G, '0');
    if (result.status !== 'CONTINUE') {
      expect.fail('Expected status to be CONTINUE');
    }
    expect(result.initialCount).toBe(10);
    expect(executeActionStep).toHaveBeenCalled();
  });

  it.each([{ targets: ['fixtureCL-1'] }, { targets: ['fixtureCL-1', 'fixtureCL-1'] }])(
    'rejects a low or duplicated selection: $targets',
    ({ targets }) => {
      vi.clearAllMocks();
      const lowEnergy = createTestCard({ gameCardId: 'fixtureCL-1', requiredEnergy: 2 });
      const source = createTestCard({ gameCardId: 'devil-fixtureBH' });
      const G = createTestGameState({
        activeResolution: {
          actionIndex: 0,
          ability: createTestAbility(),
          targets,
        },
        pendingAbilities: [
          {
            ability: {
              id: 'move-fixtureCL',
              timing: 'activateMain',
              actions: [
                {
                  type: 'moveToZone',
                  target: 'choice',
                  destinationZone: 'deck',
                  restrictions: { selectionRequiredEnergyMin: 4 },
                },
              ],
            },
            sourceCardId: source.gameCardId,
            playerId: '0',
          },
        ],
        playerField: createTestField({ sidelined: [lowEnergy], frontLine: [source] }),
      });

      expect(confirmAbilityTargets(G, '0').status).toBe('INVALID');
      expect(executeActionStep).not.toHaveBeenCalled();
    },
  );

  it('allows a selection whose total required energy meets the minimum', () => {
    vi.clearAllMocks();
    const first = createTestCard({ gameCardId: 'fixtureCL-1', requiredEnergy: 2 });
    const second = createTestCard({ gameCardId: 'fixtureCL-2', requiredEnergy: 2 });
    const source = createTestCard({ gameCardId: 'devil-fixtureBH' });
    const G = createTestGameState({
      activeResolution: {
        actionIndex: 0,
        ability: createTestAbility(),
        targets: ['fixtureCL-1', 'fixtureCL-2'],
      },
      pendingAbilities: [
        {
          ability: {
            id: 'move-fixtureCL',
            timing: 'activateMain',
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'deck',
                restrictions: { selectionRequiredEnergyMin: 4 },
              },
            ],
          },
          sourceCardId: source.gameCardId,
          playerId: '0',
        },
      ],
      playerField: createTestField({ sidelined: [first, second], frontLine: [source] }),
    });

    expect(confirmAbilityTargets(G, '0').status).toBe('CONTINUE');
    expect(executeActionStep).toHaveBeenCalled();
  });
});
