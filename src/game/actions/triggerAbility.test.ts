import { describe, expect, it } from 'vitest';
import type { TriggerAbilityAction } from '../../types/actions/triggerAbility';
import {
  createTestAbility,
  createTestCard,
  createTestCombatState,
  createTestField,
  createTestGameState,
} from '../test/factories';
import type { ResolverContext } from '../effectResolver/types';
import { triggerAbilityHandler } from './triggerAbility';

const borrowedAction: TriggerAbilityAction = {
  type: 'triggerAbility',
  abilityTiming: 'onAttack',
  target: 'choice',
  asSource: true,
  chosenTargets: ['donor'],
  restrictions: {
    targetField: 'self',
    zones: ['frontLine', 'energyLine'],
    type: 'character',
    minSelection: 0,
    maxSelection: 1,
  },
};

const attackContext: ResolverContext = {
  sourceTiming: 'onAttack',
  triggerContext: {
    playerId: '0',
    triggeringCardId: 'borrower',
    causeCardId: 'borrower',
    correlationId: 'real-attack',
  },
};

function setup() {
  const donor = createTestCard({
    gameCardId: 'donor',
    abilities: [
      createTestAbility({ id: 'first', timing: 'onAttack', oncePerTurn: true }),
      createTestAbility({
        id: 'watches-other-attacks',
        timing: 'onAttack',
        conditions: [{ type: 'isNotSource' }],
      }),
      createTestAbility({ id: 'second', timing: 'onAttack' }),
      createTestAbility({ id: 'different-timing', timing: 'onPlayed' }),
    ],
    tempAbilities: [createTestAbility({ id: 'not-printed', timing: 'onAttack' })],
  });
  const borrower = createTestCard({
    gameCardId: 'borrower',
    abilities: [createTestAbility({ id: 'borrow', timing: 'onAttack' })],
  });
  const queued = createTestAbility({ id: 'waiting', timing: 'onAttack' });
  return createTestGameState({
    playerField: createTestField({ frontLine: [borrower], energyLine: [donor] }),
    activeResolution: { sourceCardId: 'borrower', playerId: '0' },
    combatState: createTestCombatState({ attackerCardId: 'borrower', phase: 'LIFE_TARGETING' }),
    pendingAbilities: [
      { ability: borrower.abilities[0], sourceCardId: 'borrower', playerId: '0' },
      { ability: queued, sourceCardId: 'borrower', playerId: '0' },
    ],
  });
}

describe('triggerAbility', () => {
  it('queues printed donor abilities under the attacker ahead of existing queued work', () => {
    const G = setup();
    G.turnHistory.usedAbilities = ['first'];

    triggerAbilityHandler(G, borrowedAction, 'borrower', '0', 0, attackContext);

    expect(G.pendingAbilities.map(({ ability }) => ability.id)).toEqual([
      'borrow',
      'borrower-borrowed-donor-first',
      'borrower-borrowed-donor-second',
      'waiting',
    ]);
    expect(G.pendingAbilities.slice(1, 3)).toMatchObject([
      { sourceCardId: 'borrower', playerId: '0', context: attackContext.triggerContext },
      { sourceCardId: 'borrower', playerId: '0', context: attackContext.triggerContext },
    ]);
    expect(G.triggerBuffer).toEqual([]);
  });

  it('requires the current attacking source and a still-eligible selected donor', () => {
    const G = setup();
    const original = G.pendingAbilities.slice();
    triggerAbilityHandler(G, borrowedAction, 'borrower', '0', 0, { sourceTiming: 'onPlayed' });
    triggerAbilityHandler(
      G,
      { ...borrowedAction, chosenTargets: [] },
      'borrower',
      '0',
      0,
      attackContext,
    );
    G.playerField.sidelined.push(G.playerField.energyLine.pop()!);
    triggerAbilityHandler(G, borrowedAction, 'borrower', '0', 0, attackContext);
    expect(G.pendingAbilities).toEqual(original);
  });

  it.each([true, false])(
    'keeps the historical Raid condition tied to the triggering card (was Raided=%s)',
    (wasRaided) => {
      const G = setup();
      const historicalRaid = {
        type: 'isRaided',
        checkProperty: 'triggeringCardPreviousState',
      } as const;
      const donor = G.playerField.energyLine[0]!;
      donor.abilities = [
        createTestAbility({ id: 'historical', timing: 'onAttack', conditions: [historicalRaid] }),
      ];
      triggerAbilityHandler(G, borrowedAction, 'borrower', '0', 0, {
        sourceTiming: 'onAttack',
        triggerContext: {
          playerId: '0',
          triggeringCardId: 'borrower',
          triggeringCardPreviousState: { isRaided: wasRaided },
        },
      });

      const queued = G.pendingAbilities.find(({ ability }) =>
        ability.id.endsWith('-borrowed-donor-historical'),
      );
      if (wasRaided) {
        expect(queued?.ability.conditions).toEqual([historicalRaid]);
        expect(queued?.sourceCardId).toBe('borrower');
      } else {
        expect(queued).toBeUndefined();
      }
    },
  );

  it.each([false, true])(
    'borrows printed When Played text without replaying Raid (raided=%s)',
    (raided) => {
      const G = setup();
      const donor = G.playerField.energyLine[0]!;
      donor.isRaided = raided;
      donor.abilities = [
        createTestAbility({
          id: 'raid-activation',
          timing: 'onPlayed',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        }),
        createTestAbility({ id: 'ordinary', timing: 'onPlayed' }),
        createTestAbility({ id: 'raided', timing: 'onPlayed', conditions: [{ type: 'isRaided' }] }),
      ];
      donor.tempAbilities = [createTestAbility({ id: 'temporary', timing: 'onPlayed' })];
      const action = { ...borrowedAction, abilityTiming: 'onPlayed' } as const;
      triggerAbilityHandler(G, action, 'borrower', '0', 0, attackContext);
      expect(G.pendingAbilities).toHaveLength(2);
      triggerAbilityHandler(G, action, 'borrower', '0', 0, { sourceTiming: 'activateMain' });
      const queued = G.pendingAbilities.slice(1, -1);
      expect(queued.map((p) => p.ability.id)).toEqual([
        'borrower-borrowed-donor-ordinary',
        ...(raided ? ['borrower-borrowed-donor-raided'] : []),
      ]);
      for (const pending of queued)
        expect(pending).toMatchObject({
          sourceCardId: 'borrower',
          context: { triggeringCardId: 'borrower', sourceCardId: 'borrower' },
        });
    },
  );

  it('does not trigger the source when lastMovedCard is missing', () => {
    const G = setup();
    const original = G.pendingAbilities.slice();
    triggerAbilityHandler(
      G,
      { type: 'triggerAbility', abilityTiming: 'onAttack', target: 'lastMovedCard' },
      'borrower',
      '0',
      0,
    );
    expect(G.pendingAbilities).toEqual(original);
  });

  it('triggers the last moved card when one is recorded', () => {
    const G = setup();
    G.activeResolution!.lastMovedCardId = 'donor';
    triggerAbilityHandler(
      G,
      { type: 'triggerAbility', abilityTiming: 'onAttack', target: 'lastMovedCard', abilityId: 'first' },
      'borrower',
      '0',
      0,
    );
    expect(G.pendingAbilities[1]).toMatchObject({ sourceCardId: 'donor', ability: { id: 'first' } });
  });

  it.each([undefined, 'self'] as const)('preserves source activation with target %s', (target) => {
    const G = setup();
    triggerAbilityHandler(
      G,
      { type: 'triggerAbility', abilityTiming: 'onAttack', target },
      'borrower',
      '0',
      0,
    );
    expect(G.pendingAbilities[1]).toMatchObject({ sourceCardId: 'borrower', ability: { id: 'borrow' } });
  });

  it('retains the selected card as source for ordinary triggerAbility actions', () => {
    const G = setup();
    const legacy: TriggerAbilityAction = {
      type: 'triggerAbility',
      abilityTiming: 'onAttack',
      abilityId: 'first',
      target: 'choice',
      chosenTargets: ['donor'],
    };
    triggerAbilityHandler(G, legacy, 'borrower', '0', 0);
    expect(G.pendingAbilities[1]).toMatchObject({
      playerId: '0',
      sourceCardId: 'donor',
      ability: { id: 'first', timing: 'onAttack' },
    });
  });
});
