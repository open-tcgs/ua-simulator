import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import {
  canAffordTargetingTaxes,
  getTargetingTaxesForTargets,
  getTaxPaymentTargets,
  isTaxChoiceAction,
} from './targetingTaxes';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import type { EffectAction } from '../../../types/actions/publicTypes';
import { INVALID_MOVE } from '@core-types';
import {
  clearAbilityTargets,
  selectAbilityTarget,
} from '../logic/abilityMoves/abilityInputHandlers';
import { confirmAbilityTargets } from '../logic/confirmAbilityTargets/confirmAbilityTargets';

describe('targeting tax affordability', () => {
  it.each(['opponentDecision', 'opponentChoice'] as const)(
    'retains all-action taxes and charges choose taxes only for opponent choices (%s)',
    (target) => {
      const protectedCard = createTestCard({
        gameCardId: 'protected',
        abilities: [
          createTestAbility({
            timing: 'continuous',
            actions: [],
            protection: [
              {
                actions: ['choose'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'tax', cost: { ap: 2 } },
              },
              {
                actions: ['all'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'tax', cost: { ap: 1 } },
              },
            ],
          }),
        ],
      });
      const G = createTestGameState({
        playerTwoField: createTestField({ frontLine: [protectedCard] }),
      });

      const taxes = getTargetingTaxesForTargets(G, [protectedCard.gameCardId], {
        playerId: '0',
        action: { type: 'moveToZone', target, destinationZone: 'hand' },
      });

      expect(taxes.map(({ tax }) => tax.cost?.ap).sort()).toEqual(
        target === 'opponentDecision' ? [1] : [1, 2],
      );
    },
  );
  it('admits alternate hand energy profiles while reserving distinct tax payments', () => {
    const alternate = createTestCard({
      gameCardId: 'alternate',
      color: 'red',
      requiredEnergy: 0,
      handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
    });
    const red = createTestCard({ gameCardId: 'red', color: 'red' });
    const G = createTestGameState({
      playerField: createTestField({ hand: [alternate, red] }),
    });
    const blueTax = {
      cardId: 'blue-tax',
      tax: {
        cost: {
          placeFromHandToSideline: true,
          discardRestrictions: { color: ['blue' as const], energyMin: 3 },
        },
      },
    };
    const context = { playerId: '0', sourceCardId: 'source' };
    expect(getTaxPaymentTargets(G, '0', 'source', blueTax)).toEqual(['alternate']);
    expect(canAffordTargetingTaxes(G, [blueTax], context)).toBe(true);
    expect(canAffordTargetingTaxes(G, [blueTax, blueTax], context)).toBe(false);
    expect(
      canAffordTargetingTaxes(
        G,
        [
          blueTax,
          {
            cardId: 'red-tax',
            tax: {
              cost: { placeFromHandToSideline: true, discardRestrictions: { color: ['red'] } },
            },
          },
        ],
        context,
      ),
    ).toBe(true);
  });

  it('aggregates AP across distinct taxes', () => {
    const G = createTestGameState({ playerField: createTestField({ apAvailable: 1 }) });
    expect(
      canAffordTargetingTaxes(
        G,
        [
          { cardId: 'a', tax: { cost: { ap: 1 } } },
          { cardId: 'b', tax: { cost: { ap: 1 } } },
        ],
        { playerId: '0', sourceCardId: 'source' },
      ),
    ).toBe(false);
  });

  it('matches distinct hand cards across restricted requirements and excludes the source', () => {
    const source = createTestCard({ gameCardId: 'source', color: 'red' });
    const red = createTestCard({ gameCardId: 'red', color: 'red' });
    const blue = createTestCard({ gameCardId: 'blue', color: 'blue' });
    const G = createTestGameState({
      playerField: createTestField({ hand: [source, red, blue] }),
    });
    expect(
      canAffordTargetingTaxes(
        G,
        [
          {
            cardId: 'a',
            tax: {
              cost: { placeFromHandToSideline: true, discardRestrictions: { color: ['red'] } },
            },
          },
          {
            cardId: 'b',
            tax: {
              cost: { placeFromHandToSideline: true, discardRestrictions: { color: ['blue'] } },
            },
          },
        ],
        { playerId: '0', sourceCardId: source.gameCardId },
      ),
    ).toBe(true);
    expect(
      canAffordTargetingTaxes(
        G,
        [
          {
            cardId: 'a',
            tax: {
              cost: { placeFromHandToSideline: true, discardRestrictions: { color: ['red'] } },
            },
          },
          {
            cardId: 'b',
            tax: {
              cost: { placeFromHandToSideline: true, discardRestrictions: { color: ['red'] } },
            },
          },
        ],
        { playerId: '0', sourceCardId: source.gameCardId },
      ),
    ).toBe(false);
  });

  it('reserves the full static count without counting the source or reusing a payment', () => {
    const G = createTestGameState({
      playerField: createTestField({
        hand: ['source', 'one', 'two'].map((gameCardId) => createTestCard({ gameCardId })),
      }),
    });
    const context = { sourceCardId: 'source', playerId: '0' };
    const tax = {
      cardId: 'ward',
      tax: { cost: { placeFromHandToSideline: true, sidelineCount: 2 } },
    };
    expect(canAffordTargetingTaxes(G, [tax], context)).toBe(true);
    expect(canAffordTargetingTaxes(G, [tax, tax], context)).toBe(false);
    G.playerField.hand.pop();
    expect(canAffordTargetingTaxes(G, [tax], context)).toBe(false);
  });

  it('fails closed for unsupported resource costs instead of reserving them optimistically', () => {
    const G = createTestGameState({ playerField: createTestField({ apAvailable: 2 }) });
    expect(
      canAffordTargetingTaxes(
        G,
        [
          { cardId: 'a', tax: { cost: { resting: true } } },
          { cardId: 'b', tax: { cost: { resting: true } } },
        ],
        { playerId: '0', sourceCardId: 'source' },
      ),
    ).toBe(false);
    expect(
      canAffordTargetingTaxes(G, [{ cardId: 'a', tax: { cost: { sidelineSelf: true } } }], {
        playerId: '0',
        sourceCardId: 'source',
      }),
    ).toBe(false);
    expect(
      canAffordTargetingTaxes(
        G,
        [
          {
            cardId: 'a',
            tax: {
              cost: {
                placeFromHandToSideline: true,
                dynamicSidelineCount: { source: 'handCount', baseValue: 1, perCount: 1 },
              },
            },
          },
        ],
        { playerId: '0', sourceCardId: 'source' },
      ),
    ).toBe(false);
  });
});

function taxScenario(apAvailable = 0) {
  const source = createTestCard({ gameCardId: 'source', type: 'event' });
  const target = createTestCard({
    gameCardId: 'protected',
    abilities: [
      {
        id: 'ward',
        timing: 'continuous',
        actions: [],
        protection: [
          {
            sources: ['ability'],
            actions: ['choose'],
            sourceOwner: 'opponent',
            enforcement: { mode: 'tax', cost: { ap: 1 } },
          },
        ],
      },
    ],
  });
  const plain = createTestCard({ gameCardId: 'plain' });
  const action: EffectAction = {
    type: 'sideline',
    target: 'opponentChoice',
    restrictions: {
      zones: ['frontLine'],
      targetField: 'opponent',
      minSelection: 1,
      maxSelection: 2,
    },
  };
  const G = createTestGameState({
    playerField: createTestField({ apAvailable, sidelined: [source] }),
    playerTwoField: createTestField({ frontLine: [target, plain] }),
  });
  return { G, source, target, plain, action };
}

describe('shared tax admission boundaries', () => {
  it.each([false, true])('filters AP protection without mutating state (payable=%s)', (payable) => {
    const { G, action } = taxScenario(payable ? 1 : 0);
    const before = structuredClone(G);
    expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual(
      payable ? ['protected', 'plain'] : ['plain'],
    );
    expect(G).toEqual(before);
  });

  it('uses the source turn context when evaluating protection', () => {
    const { G, action, target } = taxScenario();
    target.abilities[0]!.timing = 'duringOpponentsTurn';
    expect(
      getValidTargetsForAction(G, action, '0', 'source', { playerId: '0', turnPlayerId: '0' }),
    ).toEqual(['plain']);
    expect(
      getValidTargetsForAction(G, action, '0', 'source', { playerId: '0', turnPlayerId: '1' }),
    ).toEqual(['protected', 'plain']);
  });

  it('does not filter automatic area effects or explicit noninteractive choice actions', () => {
    const { G, action } = taxScenario();
    expect(getValidTargetsForAction(G, { ...action, target: 'all' }, '0', 'source')).toEqual([
      'protected',
      'plain',
    ]);
    expect(getValidTargetsForAction(G, { ...action, isInteractive: false }, '0', 'source')).toEqual(
      ['protected', 'plain'],
    );
  });

  it('uses the canonical interactivity rule for AP markers', () => {
    expect(
      isTaxChoiceAction({ type: 'sideline', target: 'choice', restrictions: { name: 'AP' } }),
    ).toBe(false);
    expect(isTaxChoiceAction({ type: 'sideline', target: 'choice', isInteractive: false })).toBe(
      false,
    );
    expect(isTaxChoiceAction({ type: 'sideline', target: 'choice' })).toBe(true);
  });

  it('deduplicates equivalent rules without merging distinct taxes', () => {
    const { G, target } = taxScenario(3);
    const protection = target.abilities[0]!.protection!;
    protection.push({ ...protection[0]! });
    const context = { sourceCardId: 'source', playerId: '0' };
    expect(getTargetingTaxesForTargets(G, ['protected', 'protected'], context)).toHaveLength(1);
    protection.push({
      sources: ['ability'],
      actions: ['choose'],
      sourceOwner: 'opponent',
      enforcement: { mode: 'tax', cost: { ap: 2 } },
    });
    expect(getTargetingTaxesForTargets(G, ['protected'], context)).toHaveLength(2);
  });

  it('does not charge a paid target again when execution revalidates a grouped selection', () => {
    const { G, action } = taxScenario();
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      ability: { id: 'test-ability', timing: 'onPlayed', actions: [action] },
      actionIndex: 0,
      targets: ['protected'],
      paidTaxCardIds: ['protected'],
    };
    expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual(['protected', 'plain']);
    G.activeResolution.sourceCardId = 'another-ability-source';
    expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual(['plain']);
  });

  it('rejects a stale selection before creating an unpaid-tax prompt', () => {
    const { G, action } = taxScenario();
    const ability = { id: 'test-ability', timing: 'onPlayed' as const, actions: [action] };
    G.stage = 'pickAbilityTarget';
    G.pendingAbilities = [{ ability, sourceCardId: 'source', playerId: '0' }];
    G.activeResolution = {
      ability,
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      targets: ['protected'],
      validTargets: ['protected', 'plain'],
    };
    const before = structuredClone(G);
    expect(confirmAbilityTargets(G, '0').status).toBe('INVALID');
    expect(G).toEqual(before);
  });

  it('clearing a taxed group restores candidates and rejects the old decision token', () => {
    const { G, action, target } = taxScenario(1);
    G.playerTwoField.frontLine.push({ ...target, gameCardId: 'second-protected' });
    G.stage = 'pickAbilityTarget';
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      ability: { id: 'test-ability', timing: 'onPlayed', actions: [action] },
      targets: ['protected'],
      validTargets: ['protected', 'plain'],
      resolutionDecision: { decisionId: 'tax-selection', revision: 0 },
    };
    const token = { decisionId: 'tax-selection', revision: 0 };
    expect(clearAbilityTargets(G, token)).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([]);
    expect(G.activeResolution.validTargets).toEqual(['protected', 'plain', 'second-protected']);
    const after = structuredClone(G);
    expect(clearAbilityTargets(G, token)).toBe(INVALID_MOVE);
    expect(G).toEqual(after);
  });

  it('rejects a direct pick against stale valid-target IDs without changing state', () => {
    const { G, action } = taxScenario();
    G.stage = 'pickAbilityTarget';
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      ability: { id: 'test-ability', timing: 'onPlayed', actions: [action] },
      targets: [],
      validTargets: ['protected', 'plain'],
      resolutionDecision: { decisionId: 'tax-selection', revision: 0 },
    };
    const before = structuredClone(G);
    expect(selectAbilityTarget(G, 'protected', { decisionId: 'tax-selection', revision: 0 })).toBe(
      INVALID_MOVE,
    );
    expect(G).toEqual(before);
  });
});
