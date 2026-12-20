import { describe, it, expect } from 'vitest';
import { triggerAbilities } from './triggerAbility/triggerAbilities';
import { createTestCard, createTestGameState } from '../../test/factories';
import type { GameState } from '@core-types';

function createInitialState(): GameState {
  return createTestGameState({
    playerField: {
      frontLine: [],
      energyLine: [],
      sidelined: [],
      hand: [],
      deck: [],
      life: [],
      removal: [],
      apLine: [],
      apAvailable: 0,
      energyAvailable: 4,
    },
    playerTwoField: {
      frontLine: [],
      energyLine: [],
      sidelined: [],
      hand: [],
      deck: [],
      life: [],
      removal: [],
      apLine: [],
      apAvailable: 0,
      energyAvailable: 4,
    },
    pendingAbilities: [],
    triggerBuffer: [],
    playerId: '0',
  });
}

function createFixtureDHAttacker(overrides: Partial<ReturnType<typeof createTestCard>> = {}) {
  const underCard = createTestCard({
    gameCardId: 'under-hidden',
    visibility: 'private',
  });
  return createTestCard({
    gameCardId: 'fixtureDH-attacker',
    name: 'SampleDU',
    isRaided: false,
    cardsUnder: [underCard as unknown as ReturnType<typeof createTestCard>],
    ...overrides,
  });
}

function create005Ability() {
  return {
    id: 'PC02BT/NIK-2-005-onAttackEnd-raidFromHand',
    timing: 'onAttackEnd' as const,
    triggerZones: ['hand'] as const,
    description:
      "At the end of the attack of your <SampleDU> without [Raid], if there is a face-down card under that character and you fulfill this card's required energy, you may raid this card from your hand onto that <SampleDU>.",
    optional: true,
    oncePerTurn: true,
    conditions: [
      { type: 'isNotSource' },
      {
        type: 'triggeringCardMatch',
        restrictions: {
          name: 'SampleDU',
          isRaided: false,
          cardsUnderCount: { operator: '>=', value: 1, visibility: 'hidden' },
          targetField: 'self',
        },
      },
      { type: 'energyCheck', operator: '>=', value: 4 },
    ],
    actions: [
      { type: 'raid', target: 'choice', restrictions: { name: 'SampleDU', targetField: 'self' } },
    ],
  };
}

function create005InHand() {
  return createTestCard({
    gameCardId: 'fixtureDH-sample-red-unit-005',
    name: 'SampleDU: SampleDV',
    requiredEnergy: 4,
    abilities: [create005Ability() as unknown as ReturnType<typeof createTestCard>['abilities'][number]],
  });
}

describe('onAttackEnd with triggerZones: hand observer (PC02BT/NIK-2-005)', () => {
  it('queues 005 from hand when own non-raided SampleDU with hidden under attacks and energy gate met', () => {
    const G = createInitialState();
    const attacker = createFixtureDHAttacker();
    G.playerField.frontLine = [attacker];
    G.playerField.hand = [create005InHand()];
    G.playerField.energyAvailable = 4;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0].sourceCardId).toBe('fixtureDH-sample-red-unit-005');
    expect(G.pendingAbilities[0].ability.id).toBe('PC02BT/NIK-2-005-onAttackEnd-raidFromHand');
  });

  it('does NOT queue when attacker is raided', () => {
    const G = createInitialState();
    const attacker = createFixtureDHAttacker({ isRaided: true, raidedCard: 'some-base' });
    G.playerField.frontLine = [attacker];
    G.playerField.hand = [create005InHand()];
    G.playerField.energyAvailable = 4;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does NOT queue when attacker has no hidden under-card', () => {
    const G = createInitialState();
    const attacker = createTestCard({
      gameCardId: 'fixtureDH-attacker',
      name: 'SampleDU',
      isRaided: false,
      cardsUnder: [],
    });
    G.playerField.frontLine = [attacker];
    G.playerField.hand = [create005InHand()];
    G.playerField.energyAvailable = 4;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does NOT queue when energy gate not met', () => {
    const G = createInitialState();
    const attacker = createFixtureDHAttacker();
    G.playerField.frontLine = [attacker];
    G.playerField.hand = [create005InHand()];
    G.playerField.energyAvailable = 0;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does NOT queue regular field onAttackEnd draw card without triggerZones when in hand (regression)', () => {
    const G = createInitialState();
    const attacker = createTestCard({ gameCardId: 'attacker', name: 'Attacker' });
    G.playerField.frontLine = [attacker];
    const handCard = createTestCard({
      gameCardId: 'regular-hand',
      abilities: [
        {
          id: 'regular-onAttackEnd-draw',
          timing: 'onAttackEnd',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.hand = [handCard];

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    // Must not leak: hand scan is only for triggerZones-declared abilities.
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does NOT queue a field copy of a hand-only triggerZones observer', () => {
    const G = createInitialState();
    const attacker = createFixtureDHAttacker();
    const fieldCopy = createTestCard({
      gameCardId: 'fixtureDH-sample-red-unit-on-field',
      name: 'SampleDU: SampleDV',
      requiredEnergy: 4,
      abilities: [create005Ability() as unknown as ReturnType<typeof createTestCard>['abilities'][number]],
    });
    G.playerField.frontLine = [attacker, fieldCopy];
    G.playerField.energyAvailable = 4;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does NOT queue opponent hand onAttackEnd raid with triggerZones on your attack (player scoping)', () => {
    const G = createInitialState();
    const attacker = createFixtureDHAttacker();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.hand = [create005InHand()];
    G.playerField.energyAvailable = 4;
    G.playerTwoField.energyAvailable = 4;

    triggerAbilities(G, 'onAttackEnd', {
      playerId: '0',
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      attackerCardId: attacker.gameCardId,
    });

    // Opponent's hand card declares hand trigger but its condition requires targetField:self (attacker on opponent field) -> fails
    expect(G.pendingAbilities).toHaveLength(0);
  });
});
