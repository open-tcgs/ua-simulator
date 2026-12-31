import { getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { embeddedTestCard } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import type { CardCondition } from '@core-types';
import type { AbilityCost } from '../../../types/abilities/cost/schema';
import {
  createTestAbility,
  createTestApCard,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import { syncPassiveStatModifierFieldEffects } from '../passiveFieldEffects';
import { orchestration } from '../../moves/ability';
import { projectTaxPayment } from './projectTaxPayment';
import { getPower } from './getPower';
import {
  canConfirmAbilityTargets,
  confirmAbilityTargets,
} from '../logic/confirmAbilityTargets/confirmAbilityTargets';
import { selectAbilityTarget } from '../logic/abilityMoves/abilityInputHandlers';
import { handleUnpaidTaxes, payCurrentTax } from '../logic/confirmAbilityTargets/handleUnpaidTaxes';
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

function prepareChoice(G: ReturnType<typeof scenario>, count = 1, dynamic = false) {
  const ward = G.playerTwoField.frontLine[0]!;
  embeddedTestCard(ward).abilities = [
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
  embeddedTestCard(ward).power = 4000;
  if (count === 2)
    G.playerTwoField.frontLine.push(
      createTestCard({
        ...embeddedTestCard(ward),
        gameCardId: 'second-ward',
      }),
    );
  const targets = G.playerTwoField.frontLine.map((card) => card.gameCardId);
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
          minSelection: count,
          maxSelection: count,
          ...(dynamic ? { dynamicBpMax: { source: 'sourceCurrentBp' as const } } : {}),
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
    targets,
    validTargets: [...targets],
  };
  return ward;
}

function activeAura(
  G: ReturnType<typeof scenario>,
  amount: number,
  condition: CardCondition = { type: 'restCheck', operator: '==', value: 0 },
) {
  const source = G.playerField.frontLine[0]!;
  embeddedTestCard(source).abilities = [
    {
      id: 'active-aura',
      timing: 'continuous',
      conditions: [condition],
      actions: [
        {
          type: 'modifyBP',
          target: 'all',
          amount,
          restrictions: {
            targetField: 'self',
            type: 'character',
            zones: ['frontLine'],
          },
        },
      ],
    },
  ];
  syncPassiveStatModifierFieldEffects(G, source, '0');
  return source;
}

function historyScenario(kind: 'discard' | 'AP', count: number) {
  const G = scenario();
  G.playerField.frontLine = G.playerField.frontLine.slice(0, 1);
  G.playerField.apLine = [createTestApCard({ isAvailable: false }), createTestApCard()];
  const ability = createTestAbility({ timing: 'onAttack' });
  G.pendingAbilities = [{ ...payer, ability }];
  G.activeResolution!.ability = ability;
  const condition: CardCondition =
    kind === 'discard'
      ? {
          type: 'historyCheck',
          value: 'movedToZoneThisTurn',
          from: 'hand',
          to: 'sidelined',
          targetField: 'self',
          operator: '==',
          count,
        }
      : {
          type: 'historyCheck',
          value: 'paidApCostThisTurn',
          phase: 'attack',
          paymentSource: 'abilityCost',
          operator: '==',
          count,
        };
  embeddedTestCard(activeAura(G, 500, condition)).power = 2500;
  const cost: AbilityCost = kind === 'discard' ? { placeFromHandToSideline: true } : { ap: 1 };
  G.activeResolution!.unpaidTaxes = [{ cardId: 'first', tax: { cost } }, restTax('ward')];
  G.activeResolution!.targets = kind === 'discard' ? ['hand'] : [];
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
    embeddedTestCard(G.playerField.frontLine[0]!).abilities = [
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
    const ward = prepareChoice(G);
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

  it('offers only the order that keeps a live BP aura until the dependent payer rests', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 2);
    const source = activeAura(G, 500);
    const small = G.playerField.frontLine[1]!;
    prepareChoice(G, 2);
    expect(getPower(small, G, '0', '0')).toBe(3000);
    expect(confirmAbilityTargets(G, '0').status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.validTargets).toEqual(['small']);
    G.activeResolution!.targets = ['source'];
    const before = structuredClone(G);
    expect(canConfirmAbilityTargets(G, '0')).toBe(false);
    expect(confirmAbilityTargets(G, '0').status).toBe('INVALID');
    expect(G).toEqual(before);
    G.activeResolution!.targets = [];
    selectAbilityTarget(G, 'small');
    expect(canConfirmAbilityTargets(G, '0')).toBe(true);
    expect(confirmAbilityTargets(G, '0').status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.validTargets).toEqual(['source']);
    selectAbilityTarget(G, 'source');
    expect(confirmAbilityTargets(G, '0').status).toBe('CONTINUE');
    expect(source.restForDuration).toBe(1);
    expect(getPower(small, G, '0', '0')).toBe(2500);
    expect(G.playerTwoField.frontLine.map((c) => c.restForDuration)).toEqual([1, 1]);
  });

  it('rejects a pair before opening payment when either rest disables the other payer', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 2);
    const source = activeAura(G, 500);
    embeddedTestCard(source).power = 2000;
    const small = G.playerField.frontLine[1]!;
    embeddedTestCard(small).power = 2000;
    embeddedTestCard(small).abilities = structuredClone([...getPrintedAbilities(source)]);
    syncPassiveStatModifierFieldEffects(G, small, '0');
    prepareChoice(G, 2);
    expect(getPower(small, G, '0', '0')).toBe(3000);
    expect(getPower(source, G, '0', '0')).toBe(3000);
    const before = structuredClone(G);
    expect(canConfirmAbilityTargets(G, '0')).toBe(false);
    expect(confirmAbilityTargets(G, '0').status).toBe('INVALID');
    expect(G).toEqual(before);
  });

  it('commits the legal dynamic BP choice before resting its source as payment', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 1);
    const source = activeAura(G, 1000);
    const ward = prepareChoice(G, 1, true);
    expect(getPower(source, G, '0', '0')).toBe(4000);
    expect(canConfirmAbilityTargets(G, '0')).toBe(true);
    expect(orchestration.confirmAbilityTargets(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });
    selectAbilityTarget(G, 'source');
    expect(canConfirmAbilityTargets(G, '0')).toBe(true);
    expect(orchestration.confirmAbilityTargets(G, '0')).toMatchObject({ status: 'COMPLETE' });
    expect(G.pendingAbilities).toHaveLength(0);
    expect(getPower(source, G, '0', '0')).toBe(3000);
    expect(source.restForDuration).toBe(1);
    expect(ward.restForDuration).toBe(1);
  });

  it('projects rest history when the first payment enables the second payer', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 2);
    const source = activeAura(G, 500, { type: 'historyCheck', value: 'restedThisTurn' });
    embeddedTestCard(source).power = 2500;
    G.activeResolution!.unpaidTaxes = [restTax('first', 2000), restTax('second')];
    const before = structuredClone(G);
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['source']);
    expect(G).toEqual(before);
    G.activeResolution!.targets = ['source'];
    expect(payCurrentTax(G, payer)).toBe(true);
    G.activeResolution!.unpaidTaxes!.shift();
    G.activeResolution!.targets = [];
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['small']);
  });

  it('refuses to discard the last hand card if it powers the only later rest payer', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 1);
    const source = activeAura(G, 500, { type: 'handCount', operator: '>=', value: 1 });
    embeddedTestCard(source).power = 2500;
    const taxes = [
      { cardId: 'discard', tax: { cost: { placeFromHandToSideline: true } } },
      restTax('ward'),
    ];
    G.activeResolution!.unpaidTaxes = taxes;
    G.activeResolution!.targets = ['hand'];
    const before = structuredClone(G);
    expect(canAffordTargetingTaxes(G, taxes, payer)).toBe(false);
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual([]);
    expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
    expect(G).toEqual(before);
  });

  it.each([1, 2])('checks the last discard for a later BP cap with %i hand payments', (n) => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 1);
    G.playerField.hand = [
      createTestCard({ gameCardId: 'high', power: 4000 }),
      createTestCard({ gameCardId: 'low', power: 2000 }),
    ];
    G.pendingAbilities = [{ ...payer, ability: createTestAbility() }];
    const rest = restTax('ward');
    rest.tax.cost.restTarget!.restrictions!.dynamicBpMax = {
      source: 'lastMovedCard',
      attribute: 'power',
    };
    const taxes = [
      ...Array.from({ length: n }, (_, i) => ({
        cardId: `discard-${i}`,
        tax: { cost: { placeFromHandToSideline: true, sidelineCount: 2 / n } },
      })),
      rest,
      // A nonterminal rest visits the failed-state cache after both discards.
      ...(n === 2 ? [{ cardId: 'ap', tax: { cost: { ap: 1 } } }] : []),
    ];
    G.activeResolution!.unpaidTaxes = taxes;
    expect(canAffordTargetingTaxes(G, taxes, payer)).toBe(true);
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['low']);
    G.activeResolution!.targets = n === 1 ? ['high', 'low'] : ['high'];
    expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
    expect(G.playerField.hand).toHaveLength(2);
    for (const targets of n === 1 ? [['low', 'high']] : [['low'], ['high']]) {
      G.activeResolution!.targets = targets;
      expect(handleUnpaidTaxes(G, G.pendingAbilities[0]!).status).toBe('WAITING_FOR_INPUT');
    }
    expect(G.activeResolution!.lastMovedCardId).toBe('high');
    expect(G.activeResolution!.validTargets).toEqual(['source']);
  });

  it('reserves a named hand card across a multi-card discard and a later rest', () => {
    const G = scenario();
    G.playerField.frontLine = G.playerField.frontLine.slice(0, 1);
    const source = activeAura(G, 500, {
      type: 'cardExists',
      restrictions: { zones: ['hand'], name: 'Support' },
    });
    embeddedTestCard(source).power = 2500;
    G.playerField.hand.push(
      createTestCard({ gameCardId: 'keep', name: 'Support' }),
      createTestCard({ gameCardId: 'other', name: 'Other' }),
    );
    G.activeResolution!.unpaidTaxes = [
      { cardId: 'discard', tax: { cost: { placeFromHandToSideline: true, sidelineCount: 2 } } },
      restTax('ward'),
    ];
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['hand', 'other']);
    G.activeResolution!.targets = ['hand'];
    expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['hand', 'other']);
    G.activeResolution!.targets = ['hand', 'other'];
    expect(payCurrentTax(G, payer)).toBe(true);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['keep']);
    expect(getPower(source, G, '0', '0')).toBe(3000);
  });

  it.each(['discard', 'AP'] as const)(
    'rejects the %s tax before payment if its history would disable the last rest payer',
    (kind) => {
      const G = historyScenario(kind, 0);
      const before = structuredClone(G);
      expect(getPower(G.playerField.frontLine[0]!, G, '0', '0')).toBe(3000);
      expect(canAffordTargetingTaxes(G, G.activeResolution!.unpaidTaxes!, payer)).toBe(false);
      if (kind === 'discard') expect(getPendingTaxChoices(G, '0', 'source')).toEqual([]);
      expect(canConfirmTaxPayment(G, payer)).toBe(false);
      expect(payCurrentTax(G, payer)).toEqual({ status: 'INVALID' });
      expect(G).toEqual(before);
    },
  );

  it.each(['discard', 'AP'] as const)(
    'allows the %s payment that enables a later rest through history without mutating the preview',
    (kind) => {
      const G = historyScenario(kind, 1);
      const before = structuredClone(G);
      expect(getPower(G.playerField.frontLine[0]!, G, '0', '0')).toBe(2500);
      expect(canAffordTargetingTaxes(G, G.activeResolution!.unpaidTaxes!, payer)).toBe(true);
      if (kind === 'discard') expect(getPendingTaxChoices(G, '0', 'source')).toEqual(['hand']);
      expect(canConfirmTaxPayment(G, payer)).toBe(true);
      expect(G).toEqual(before);
      expect(handleUnpaidTaxes(G, G.pendingAbilities[0]!).status).toBe('WAITING_FOR_INPUT');
      expect(G.activeResolution?.validTargets).toEqual(['source']);
      expect(getPower(G.playerField.frontLine[0]!, G, '0', '0')).toBe(3000);
      if (kind === 'AP') {
        expect(G.playerField.apLine.map((card) => card.isUsed)).toEqual([false, true]);
        expect(G.playerField.apAvailable).toBe(0);
      }
      G.activeResolution!.targets = ['source'];
      expect(payCurrentTax(G, payer)).toBe(true);
      expect(G.playerField.frontLine[0]!.restForDuration).toBe(1);
    },
  );

  it('previews the same AP line and ordered movement receipts as a real combined tax', () => {
    const G = scenario();
    G.playerField.apLine = [createTestApCard({ isAvailable: false }), createTestApCard()];
    G.playerField.hand.push(createTestCard({ gameCardId: 'second', type: 'event' }));
    const cost = { ap: 1, placeFromHandToSideline: true, sidelineCount: 2 };
    const ids = ['second', 'hand'];
    G.activeResolution!.unpaidTaxes = [{ cardId: 'ward', tax: { cost } }];
    G.activeResolution!.targets = ids;
    const before = structuredClone(G);
    const preview = projectTaxPayment(G, '0', 'source', cost, ids);
    expect(G).toEqual(before);
    expect(payCurrentTax(G, payer)).toBe(true);
    expect(preview.playerField.apLine).toEqual(G.playerField.apLine);
    expect(preview.playerField.apAvailable).toBe(G.playerField.apAvailable);
    expect(preview.playerField.sidelined.map((card) => card.gameCardId)).toEqual(
      G.playerField.sidelined.map((card) => card.gameCardId),
    );
    expect(preview.activeResolution?.lastMovedCardId).toBe(G.activeResolution?.lastMovedCardId);
    const receipts = (state: typeof G) =>
      state.turnHistory.events.map((event) => {
        if (event.type !== 'movedToZone' && event.type !== 'sidelined') return event;
        return {
          ...event,
          zoneChangeCause: { ...event.zoneChangeCause, movementBatchId: expect.any(String) },
        };
      });
    expect(G.turnHistory.events).toEqual(receipts(preview));
    expect(preview.turnHistory.events).toEqual(receipts(G));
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
