import { Card, GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { matchesRestrictions } from './matchesRestrictions';
import { checkRestrictions } from './checkRestrictions';
import { createTestCard, createTestGameState, createTestField } from '../../test/factories';

describe('Restriction Queries', () => {
  type TestAction = Parameters<typeof checkRestrictions>[2];

  it('Diagnostic test', () => {
    expect(true).toBe(true);
  });
  it('matchesRestrictions should filter by name', () => {
    const card = { gameCardId: 'c1', name: 'SampleCI SampleCJ' } as Card;

    // Single name match (backward compatibility)
    expect(matchesRestrictions(card, { name: 'SampleCI SampleCJ' })).toBe(true);
    expect(matchesRestrictions(card, { name: 'SampleBG SampleBH' })).toBe(false);

    // Name list match (new functionality)
    expect(matchesRestrictions(card, { name: ['SampleCI SampleCJ', 'SampleBG SampleBH'] })).toBe(true);
    expect(matchesRestrictions(card, { name: ['SampleBG SampleBH', 'SampleEC SampleED'] })).toBe(false);

    // Empty list should match nothing
    expect(matchesRestrictions(card, { name: [] })).toBe(false);
  });

  it('matchesRestrictions should respect excludeName with name list', () => {
    const card = { gameCardId: 'c1', name: 'SampleCI SampleCJ' } as Card;
    expect(
      matchesRestrictions(card, { name: ['SampleCI SampleCJ'], excludeName: 'SampleBG SampleBH' }),
    ).toBe(true);
    expect(
      matchesRestrictions(card, { name: ['SampleCI SampleCJ'], excludeName: 'SampleCI SampleCJ' }),
    ).toBe(false);
  });

  it('matchesRestrictions should filter by color', () => {
    const card = createTestCard({ gameCardId: 'c1', color: 'purple' });
    expect(matchesRestrictions(card, { color: ['purple'] })).toBe(true);
    expect(matchesRestrictions(card, { color: ['blue'] })).toBe(false);
  });

  it('matchesRestrictions should apply apMin inclusively', () => {
    expect(matchesRestrictions(createTestCard({ apCost: 2 }), { apMin: 2 })).toBe(true);
    expect(matchesRestrictions(createTestCard({ apCost: 1 }), { apMin: 2 })).toBe(false);
  });

  it('checkRestrictions should use effective restrictions', () => {
    const card = createTestCard({ gameCardId: 'c1', color: 'purple', power: 4000 });
    const action: TestAction = {
      type: 'sideline',
      target: 'choice',
      restrictions: { type: 'character' },
      conditionalRestrictions: [
        {
          conditions: [{ type: 'historyCheck', value: 'sidelinedThisTurn' }],
          restrictions: { bpMin: 5000 },
        },
      ],
    };
    const G = {
      turnHistory: { sidelinedThisTurn: true },
      playerField: { sidelined: [] },
      playerTwoField: { sidelined: [] },
      playerId: '0',
    } as unknown as GameState;

    // Matches base but fails conditional minBP
    expect(checkRestrictions(G, card, action, 'source', '0')).toBe(false);
  });

  it('checkRestrictions should handle plural conditions', () => {
    const card = createTestCard({ power: 4000 });
    const action: TestAction = {
      type: 'sideline',
      target: 'choice',
      conditionalRestrictions: [
        {
          conditions: [
            { type: 'historyCheck', value: 'sidelinedThisTurn' },
            { type: 'cardExists', targetCardName: 'Buff' },
          ],
          restrictions: { bpMin: 5000 },
        },
      ],
    };

    const G = createTestGameState();
    G.turnHistory.sidelinedThisTurn = true;

    // Condition 1 true, but "Buff" doesn't exist -> matched = false -> restriction NOT applied
    // BP 4000 matches base (no restrictions)
    expect(checkRestrictions(G, card, action, 'source', '0')).toBe(true);

    // Add "Buff" card
    G.playerField.frontLine.push(createTestCard({ name: 'Buff' }));
    // Now both true -> restriction applied -> BP 4000 fails bpMin 5000
    expect(checkRestrictions(G, card, action, 'source', '0')).toBe(false);
  });

  it('matchesRestrictions should evaluate dynamicBpMax', () => {
    const targetCard = createTestCard({ power: 3000 });
    const restrictions = {
      dynamicBpMax: {
        baseValue: 1000,
        perCount: 1000,
        source: 'removalCount' as const,
      },
    };

    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        removal: [createTestCard(), createTestCard()], // count = 2, max = 3000
      }),
    });

    // 3000 <= 3000 -> true
    expect(matchesRestrictions(targetCard, restrictions, { G, playerId: '0' })).toBe(true);

    const G2 = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        removal: [createTestCard()], // count = 1, max = 2000
      }),
    });

    // 3000 <= 2000 -> false
    expect(matchesRestrictions(targetCard, restrictions, { G: G2, playerId: '0' })).toBe(false);
  });

  it('matchesRestrictions should respect the minimum of bpMax and dynamicBpMax', () => {
    const targetCard = createTestCard({ power: 3000 });
    const restrictions = {
      bpMax: 2500,
      dynamicBpMax: {
        baseValue: 1000,
        perCount: 1000,
        source: 'removalCount' as const,
      },
    };

    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        removal: [createTestCard(), createTestCard()], // dynamicMax = 3000, but bpMax = 2500
      }),
    });

    // 3000 <= min(2500, 3000) -> false
    expect(matchesRestrictions(targetCard, restrictions, { G, playerId: '0' })).toBe(false);
  });

  it('matchesRestrictions should evaluate additive dynamicBpMax sources', () => {
    const targetCard = createTestCard({ power: 3000 });
    const restrictions = {
      dynamicBpMax: {
        baseValue: 1000,
        sources: [
          {
            source: 'fieldCount' as const,
            perCount: 500,
            restrictions: { affinity: 'WORLDA' },
          },
          {
            source: 'handCount' as const,
            perCount: 500,
          },
        ],
      },
    };

    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [createTestCard({ affinities: 'WORLDA' }), createTestCard({ affinities: 'WORLDB' })],
        energyLine: [createTestCard({ affinities: 'WORLDA' })],
        hand: [createTestCard(), createTestCard()],
      }),
    });

    // base 1000 + 2 WORLDA field cards * 500 + 2 hand cards * 500 = 3000
    expect(matchesRestrictions(targetCard, restrictions, { G, playerId: '0' })).toBe(true);
    expect(
      matchesRestrictions(createTestCard({ power: 3500 }), restrictions, { G, playerId: '0' }),
    ).toBe(false);
  });

  it('matchesRestrictions should evaluate under-card aggregate dynamicBpMax sources', () => {
    const restrictions = {
      dynamicBpMax: {
        baseValue: 0,
        sources: [
          {
            source: 'fieldCount' as const,
            perCount: 1000,
            targetField: 'self' as const,
            zones: ['frontLine' as const],
            restrictions: { affinity: 'Spirit Beast' },
          },
          {
            source: 'underCardAggregate' as const,
            perCount: 1000,
            targetField: 'self' as const,
            parentZones: ['frontLine' as const],
            parentRestrictions: { type: 'character' as const },
            underCardRestrictions: { visibility: 'hidden' as const },
          },
        ],
      },
    };

    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [
          createTestCard({
            affinities: 'Spirit Beast',
            cardsUnder: [createTestCard({ visibility: 'private' })],
          }),
        ],
      }),
    });

    expect(
      matchesRestrictions(createTestCard({ power: 2000 }), restrictions, { G, playerId: '0' }),
    ).toBe(true);
    expect(
      matchesRestrictions(createTestCard({ power: 2500 }), restrictions, { G, playerId: '0' }),
    ).toBe(false);
  });

  describe('anyOf restrictions', () => {
    it('should match if any one entry in anyOf matches (Name match)', () => {
      const card = createTestCard({ name: 'SampleCZ SampleDA' });
      const restrictions = {
        anyOf: [{ name: 'SampleCZ SampleDA' }, { affinity: 'Ten Weapons' }],
      };
      expect(matchesRestrictions(card, restrictions)).toBe(true);
    });

    it('should match if any one entry in anyOf matches (Affinity match)', () => {
      const card = createTestCard({ affinities: 'Ten Weapons' });
      const restrictions = {
        anyOf: [{ name: 'SampleCZ SampleDA' }, { affinity: 'Ten Weapons' }],
      };
      expect(matchesRestrictions(card, restrictions)).toBe(true);
    });

    it('should fail if no entries in anyOf match', () => {
      const card = createTestCard({ name: 'Random', affinities: 'None' });
      const restrictions = {
        anyOf: [{ name: 'SampleCZ SampleDA' }, { affinity: 'Ten Weapons' }],
      };
      expect(matchesRestrictions(card, restrictions)).toBe(false);
    });

    it('should pass if anyOf is empty', () => {
      const card = createTestCard({ name: 'Random' });
      const restrictions = {
        anyOf: [],
      };
      expect(matchesRestrictions(card, restrictions)).toBe(true);
    });

    it('should combine anyOf with top-level restrictions (AND logic)', () => {
      const card = createTestCard({ type: 'character', name: 'SampleCZ SampleDA' });
      const restrictions = {
        type: 'character' as const,
        anyOf: [{ name: 'SampleCZ SampleDA' }, { name: 'SampleFE SampleFF' }],
      };
      expect(matchesRestrictions(card, restrictions)).toBe(true);

      const card2 = createTestCard({ type: 'event', name: 'SampleCZ SampleDA' });
      expect(matchesRestrictions(card2, restrictions)).toBe(false);
    });

    it('should require all fields in an anyOf entry to match (AND logic within entry)', () => {
      const restrictions = {
        anyOf: [{ name: 'SampleCZ SampleDA', affinity: 'Ten Weapons' }],
      };

      const cardMatch = createTestCard({ name: 'SampleCZ SampleDA', affinities: 'Ten Weapons' });
      expect(matchesRestrictions(cardMatch, restrictions)).toBe(true);

      const cardFailName = createTestCard({ name: 'SampleBG SampleBH', affinities: 'Ten Weapons' });
      expect(matchesRestrictions(cardFailName, restrictions)).toBe(false);

      const cardFailAffinity = createTestCard({ name: 'SampleCZ SampleDA', affinities: 'None' });
      expect(matchesRestrictions(cardFailAffinity, restrictions)).toBe(false);
    });

    it('keeps line and name requirements paired within each anyOf branch', () => {
      const left = createTestCard({ gameCardId: 'paired-left', name: 'Left' });
      const right = createTestCard({ gameCardId: 'paired-right', name: 'Right' });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [left], energyLine: [right] }),
      });
      const restrictions = {
        anyOf: [
          { name: 'Left', zones: ['energyLine' as const] },
          { name: 'Right', zones: ['frontLine' as const] },
        ],
      };

      expect(matchesRestrictions(left, restrictions, { G })).toBe(false);
      expect(matchesRestrictions(right, restrictions, { G })).toBe(false);
      expect(
        matchesRestrictions(left, { anyOf: [{ name: 'Left', zones: ['frontLine'] }] }, { G }),
      ).toBe(true);
    });

    it('should enforce bp and AP limits inside an anyOf branch', () => {
      const restrictions = {
        anyOf: [
          {
            type: 'character' as const,
            color: ['yellow' as const],
            bpMax: 3500,
            apMax: 1,
          },
        ],
      };

      const legal = createTestCard({
        type: 'character',
        color: 'yellow',
        power: 3500,
        apCost: 1,
      });
      const tooLarge = createTestCard({
        type: 'character',
        color: 'yellow',
        power: 4000,
        apCost: 1,
      });
      const tooExpensive = createTestCard({
        type: 'character',
        color: 'yellow',
        power: 3000,
        apCost: 2,
      });

      expect(matchesRestrictions(legal, restrictions)).toBe(true);
      expect(matchesRestrictions(tooLarge, restrictions)).toBe(false);
      expect(matchesRestrictions(tooExpensive, restrictions)).toBe(false);
    });

    it('should match Raid or cards with at least 2 AP across anyOf branches', () => {
      const restrictions = {
        anyOf: [{ hasTriggerType: 'raid' as const }, { apMin: 2 }],
      };
      const raidCard = createTestCard({
        apCost: 1,
        abilities: [
          {
            id: 'raid-trigger',
            timing: 'onTrigger',
            triggerType: 'raid',
            actions: [],
          },
        ],
      });
      const highApCard = createTestCard({ apCost: 2 });
      const lowApCard = createTestCard({ apCost: 1 });

      expect(matchesRestrictions(raidCard, restrictions)).toBe(true);
      expect(matchesRestrictions(highApCard, restrictions)).toBe(true);
      expect(matchesRestrictions(lowApCard, restrictions)).toBe(false);
    });

    it('should require trigger type and AP minimum within the same anyOf branch', () => {
      const restrictions = {
        anyOf: [{ hasTriggerType: 'raid' as const, apMin: 2 }],
      };
      const lowApRaid = createTestCard({
        apCost: 1,
        abilities: [
          {
            id: 'raid-trigger',
            timing: 'onTrigger',
            triggerType: 'raid',
            actions: [],
          },
        ],
      });
      const highApRaid = createTestCard({
        apCost: 2,
        abilities: lowApRaid.abilities,
      });

      expect(matchesRestrictions(lowApRaid, restrictions)).toBe(false);
      expect(matchesRestrictions(highApRaid, restrictions)).toBe(true);
    });

    it('should enforce resting state and BP limits across anyOf branches', () => {
      const restrictions = {
        type: 'character' as const,
        anyOf: [{ isResting: true }, { bpMax: 1500 }],
      };

      const restingHighBp = createTestCard({
        type: 'character',
        power: 4000,
        restForDuration: 1,
      });
      const activeLowBp = createTestCard({
        type: 'character',
        power: 1500,
        restForDuration: 0,
      });
      const activeHighBp = createTestCard({
        type: 'character',
        power: 4000,
        restForDuration: 0,
      });

      expect(matchesRestrictions(restingHighBp, restrictions)).toBe(true);
      expect(matchesRestrictions(activeLowBp, restrictions)).toBe(true);
      expect(matchesRestrictions(activeHighBp, restrictions)).toBe(false);
    });

    it('should enforce cardNumber restrictions inside an anyOf branch', () => {
      const restrictions = {
        anyOf: [{ name: 'Prototype', cardNumber: '01' }],
      };

      const matchingNumber = createTestCard({
        name: 'Prototype',
        cardNumber: 'UE15BT/EVA-1-001',
      });
      const wrongNumber = createTestCard({
        name: 'Prototype',
        cardNumber: 'UE15BT/EVA-1-095',
      });

      expect(matchesRestrictions(matchingNumber, restrictions)).toBe(true);
      expect(matchesRestrictions(wrongNumber, restrictions)).toBe(false);
    });
  });

  describe('hasAttackedThisTurn restrictions', () => {
    it('should match if card has attacked and restriction is true', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState({
        turnHistory: {
          ...createTestGameState().turnHistory,
          attackCount: { c1: 1 },
        },
      });
      expect(matchesRestrictions(card, { hasAttackedThisTurn: true }, { G })).toBe(true);
    });

    it('should fail if card has attacked and restriction is false', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState({
        turnHistory: {
          ...createTestGameState().turnHistory,
          attackCount: { c1: 1 },
        },
      });
      expect(matchesRestrictions(card, { hasAttackedThisTurn: false }, { G })).toBe(false);
    });

    it('should match if card has NOT attacked and restriction is false', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState({
        turnHistory: {
          ...createTestGameState().turnHistory,
          attackCount: {},
        },
      });
      expect(matchesRestrictions(card, { hasAttackedThisTurn: false }, { G })).toBe(true);
    });

    it('should fail if card has NOT attacked and restriction is true', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState({
        turnHistory: {
          ...createTestGameState().turnHistory,
          attackCount: {},
        },
      });
      expect(matchesRestrictions(card, { hasAttackedThisTurn: true }, { G })).toBe(false);
    });

    it('should pass if no GameState is provided (permissive)', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      expect(matchesRestrictions(card, { hasAttackedThisTurn: true })).toBe(true);
      expect(matchesRestrictions(card, { hasAttackedThisTurn: false })).toBe(true);
    });
  });

  describe('currentAttacker restrictions', () => {
    it('should match the current front-line attacker', () => {
      const card = createTestCard({ gameCardId: 'current-attacker' });
      const G = createTestGameState();
      G.playerField.frontLine = [card];
      G.combatState.attackerId = '0';
      G.combatState.attackerZone = 'frontLine';
      G.combatState.attackerIndex = 0;

      expect(matchesRestrictions(card, { currentAttacker: true }, { G })).toBe(true);
      expect(matchesRestrictions(card, { currentAttacker: false }, { G })).toBe(false);
    });

    it('should not match an earlier attacker from the same turn', () => {
      const earlierAttacker = createTestCard({ gameCardId: 'earlier-attacker' });
      const currentAttacker = createTestCard({ gameCardId: 'current-attacker' });
      const G = createTestGameState({
        turnHistory: {
          ...createTestGameState().turnHistory,
          attackCount: { 'earlier-attacker': 1, 'current-attacker': 1 },
        },
      });
      G.playerField.frontLine = [earlierAttacker, currentAttacker];
      G.combatState.attackerId = '0';
      G.combatState.attackerZone = 'frontLine';
      G.combatState.attackerIndex = 1;

      expect(matchesRestrictions(earlierAttacker, { currentAttacker: true }, { G })).toBe(false);
      expect(matchesRestrictions(currentAttacker, { currentAttacker: true }, { G })).toBe(true);
    });

    it('should match the current energy-line attacker', () => {
      const card = createTestCard({ gameCardId: 'energy-attacker' });
      const G = createTestGameState();
      G.playerField.energyLine = [card];
      G.combatState.attackerId = '0';
      G.combatState.attackerZone = 'energyLine';
      G.combatState.attackerIndex = 0;

      expect(matchesRestrictions(card, { currentAttacker: true }, { G })).toBe(true);
    });

    it('should fail closed when there is no active attacker context', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState();

      expect(matchesRestrictions(card, { currentAttacker: true }, { G })).toBe(false);
      expect(matchesRestrictions(card, { currentAttacker: true })).toBe(false);
      expect(matchesRestrictions(card, { currentAttacker: false }, { G })).toBe(true);
    });
  });

  describe('isResting restrictions', () => {
    it('should match if card is resting and restriction is true', () => {
      const card = createTestCard({ restForDuration: 1 });
      expect(matchesRestrictions(card, { isResting: true })).toBe(true);
    });

    it('should match if card is NOT resting and restriction is false', () => {
      const card = createTestCard({ restForDuration: 0 });
      expect(matchesRestrictions(card, { isResting: false })).toBe(true);
    });

    it('should fail if card is resting and restriction is false', () => {
      const card = createTestCard({ restForDuration: 1 });
      expect(matchesRestrictions(card, { isResting: false })).toBe(false);
    });

    it('should fail if card is NOT resting and restriction is true', () => {
      const card = createTestCard({ restForDuration: 0 });
      expect(matchesRestrictions(card, { isResting: true })).toBe(false);
    });

    it('should treat missing restForDuration as NOT resting', () => {
      const card = createTestCard({});
      // @ts-expect-error - testing default behavior when field is missing
      delete card.restForDuration;
      expect(matchesRestrictions(card, { isResting: false })).toBe(true);
      expect(matchesRestrictions(card, { isResting: true })).toBe(false);
    });
  });

  describe('frozen restrictions', () => {
    it('should match cards that will remain resting on their next active switch', () => {
      expect(matchesRestrictions(createTestCard({ restForDuration: 2 }), { frozen: true })).toBe(
        true,
      );
      expect(matchesRestrictions(createTestCard({ restForDuration: 3 }), { frozen: true })).toBe(
        true,
      );
      expect(matchesRestrictions(createTestCard({ restForDuration: 1 }), { frozen: true })).toBe(
        false,
      );
      expect(matchesRestrictions(createTestCard({ restForDuration: 0 }), { frozen: true })).toBe(
        false,
      );
      expect(matchesRestrictions(createTestCard({ restForDuration: 1 }), { frozen: false })).toBe(
        true,
      );
      expect(matchesRestrictions(createTestCard({ restForDuration: 2 }), { frozen: false })).toBe(
        false,
      );
    });
  });

  describe('energyGenerationMax restrictions', () => {
    it('uses temporary generation only for the live cap', () => {
      const G = createTestGameState();
      const card = createTestCard({ energyGeneration: 1, tempEnergyGeneration: 1 });
      G.playerTwoField.energyLine = [card];

      expect(
        matchesRestrictions(card, { energyGenerationMax: 1 }, { G, playerId: G.playerId }),
      ).toBe(true);
      expect(
        matchesRestrictions(card, { effectiveEnergyGenerationMax: 1 }, { G, playerId: G.playerId }),
      ).toBe(false);
      expect(
        matchesRestrictions(card, { effectiveEnergyGenerationMax: 2 }, { G, playerId: G.playerId }),
      ).toBe(true);
    });

    it('should match if card energy generation is less than or equal to max', () => {
      const card = createTestCard({ energyGeneration: 1 });
      expect(matchesRestrictions(card, { energyGenerationMax: 1 })).toBe(true);
      expect(matchesRestrictions(card, { energyGenerationMax: 2 })).toBe(true);
    });

    it('should fail if card energy generation is greater than max', () => {
      const card = createTestCard({ energyGeneration: 2 });
      expect(matchesRestrictions(card, { energyGenerationMax: 1 })).toBe(false);
    });

    it('should treat missing energyGeneration as 0', () => {
      const card = createTestCard({});
      // @ts-expect-error - testing default behavior when field is missing
      delete card.energyGeneration;
      expect(matchesRestrictions(card, { energyGenerationMax: 0 })).toBe(true);
      expect(matchesRestrictions(card, { energyGenerationMax: 1 })).toBe(true);
    });
  });

  describe('hasAnyAffinity restrictions', () => {
    it('should match if card has affinity and hasAnyAffinity is true', () => {
      const card = createTestCard({ affinities: '[Ten Weapons]' });
      expect(matchesRestrictions(card, { hasAnyAffinity: true })).toBe(true);
    });

    it('should fail if card has affinity and hasAnyAffinity is false', () => {
      const card = createTestCard({ affinities: '[Ten Weapons]' });
      expect(matchesRestrictions(card, { hasAnyAffinity: false })).toBe(false);
    });

    it('should match if card has NO affinity and hasAnyAffinity is false', () => {
      const card = createTestCard({ affinities: '' });
      expect(matchesRestrictions(card, { hasAnyAffinity: false })).toBe(true);
    });

    it('should fail if card has NO affinity and hasAnyAffinity is true', () => {
      const card = createTestCard({ affinities: '' });
      expect(matchesRestrictions(card, { hasAnyAffinity: true })).toBe(false);
    });

    it('should handle whitespace-only affinities as NO affinity', () => {
      const card = createTestCard({ affinities: '   ' });
      expect(matchesRestrictions(card, { hasAnyAffinity: false })).toBe(true);
      expect(matchesRestrictions(card, { hasAnyAffinity: true })).toBe(false);
    });

    it('should handle undefined affinities as NO affinity', () => {
      const card = createTestCard({});
      // @ts-expect-error - testing edge case
      delete card.affinities;
      expect(matchesRestrictions(card, { hasAnyAffinity: false })).toBe(true);
      expect(matchesRestrictions(card, { hasAnyAffinity: true })).toBe(false);
    });
  });

  describe('notAffinity restrictions', () => {
    it('should reject cards with the excluded affinity', () => {
      const fourthOnly = createTestCard({ affinities: 'Fourth Island Expedition' });
      const dualAffinity = createTestCard({
        affinities: 'Regional RangersÃƒÂ¯Ã‚Â¼Ã‚ÂFourth Island Expedition',
      });

      expect(
        matchesRestrictions(fourthOnly, {
          affinity: 'Fourth Island Expedition',
          notAffinity: 'Regional Rangers',
        }),
      ).toBe(true);
      expect(
        matchesRestrictions(dualAffinity, {
          affinity: 'Fourth Island Expedition',
          notAffinity: 'Regional Rangers',
        }),
      ).toBe(false);
    });
  });

  describe('restedThisTurn restrictions', () => {
    it('should match if card has been rested this turn and restriction is true', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState();
      G.turnHistory.events.push({
        type: 'cardRested',
        cardId: 'c1',
        causeCardId: 'source',
        playerId: '0',
      });
      expect(matchesRestrictions(card, { restedThisTurn: true }, { G })).toBe(true);
    });

    it('should fail if card has NOT been rested this turn and restriction is true', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState();
      expect(matchesRestrictions(card, { restedThisTurn: true }, { G })).toBe(false);
    });

    it('should match if card has NOT been rested this turn and restriction is false', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState();
      expect(matchesRestrictions(card, { restedThisTurn: false }, { G })).toBe(true);
    });

    it('should fail if card has been rested this turn and restriction is false', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      const G = createTestGameState();
      G.turnHistory.events.push({
        type: 'cardRested',
        cardId: 'c1',
        causeCardId: 'source',
        playerId: '0',
      });
      expect(matchesRestrictions(card, { restedThisTurn: false }, { G })).toBe(false);
    });

    it('should pass if no GameState is provided (permissive)', () => {
      const card = createTestCard({ gameCardId: 'c1' });
      expect(matchesRestrictions(card, { restedThisTurn: true })).toBe(true);
      expect(matchesRestrictions(card, { restedThisTurn: false })).toBe(true);
    });
  });

  describe('effectiveRequiredEnergy restrictions', () => {
    it('should match within energy range', () => {
      const G = createTestGameState();
      const card = createTestCard({
        requiredEnergy: 5,
        gameCardId: 'c1',
        abilities: [
          {
            id: 'test',
            timing: 'continuous',
            passive: true,
            actions: [{ type: 'reduceRequiredEnergy', amount: 2, target: 'self' }],
          },
        ],
      });
      G.playerField.frontLine = [card];
      expect(
        matchesRestrictions(
          card,
          { effectiveRequiredEnergyMin: 2, effectiveRequiredEnergyMax: 4 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('should fail if energy is below min', () => {
      const G = createTestGameState();
      const card = createTestCard({
        requiredEnergy: 5,
        gameCardId: 'c1',
        abilities: [
          {
            id: 'test',
            timing: 'continuous',
            passive: true,
            actions: [{ type: 'reduceRequiredEnergy', amount: 4, target: 'self' }],
          },
        ],
      });
      G.playerField.frontLine = [card];
      expect(
        matchesRestrictions(card, { effectiveRequiredEnergyMin: 2 }, { G, playerId: '0' }),
      ).toBe(false);
    });

    it('should fail if energy is above max', () => {
      const G = createTestGameState();
      const card = createTestCard({ requiredEnergy: 5, gameCardId: 'c1' });
      G.playerField.frontLine = [card];
      expect(
        matchesRestrictions(card, { effectiveRequiredEnergyMax: 4 }, { G, playerId: '0' }),
      ).toBe(false);
    });

    it('should evaluate dynamic effective required energy max from field count', () => {
      const G = createTestGameState({
        playerId: '0',
        playerField: createTestField({
          frontLine: [
            createTestCard({ gameCardId: 'no-trigger-front', abilities: [] }),
            createTestCard({
              gameCardId: 'trigger-front',
              abilities: [{ id: 'trigger', timing: 'onTrigger', triggerType: 'draw', actions: [] }],
            }),
          ],
          energyLine: [createTestCard({ gameCardId: 'no-trigger-energy', abilities: [] })],
        }),
      });
      const legal = createTestCard({ gameCardId: 'legal', requiredEnergy: 2 });
      const tooExpensive = createTestCard({ gameCardId: 'too-expensive', requiredEnergy: 3 });
      const restrictions = {
        effectiveRequiredEnergyMaxDynamic: {
          baseValue: 0,
          perCount: 1,
          source: 'fieldCount' as const,
          restrictions: {
            targetField: 'self' as const,
            zones: ['frontLine' as const, 'energyLine' as const],
            hasAnyTrigger: false,
          },
        },
      };

      expect(matchesRestrictions(legal, restrictions, { G, playerId: '0' })).toBe(true);
      expect(matchesRestrictions(tooExpensive, restrictions, { G, playerId: '0' })).toBe(false);
    });
  });

  describe('matchesLastMovedCardAnyOf restrictions', () => {
    it('matches a target with the same required energy as the last moved card', () => {
      const G = createTestGameState();
      G.playerField.sidelined = [
        createTestCard({
          gameCardId: 'discarded-card',
          requiredEnergy: 3,
          power: 2500,
        }),
      ];
      G.activeResolution = {
        sourceCardId: 'source',
        targets: [],
        lastMovedCardId: 'discarded-card',
      };

      const target = createTestCard({ requiredEnergy: 3, power: 4000 });
      expect(
        matchesRestrictions(
          target,
          { matchesLastMovedCardAnyOf: ['requiredEnergy', 'basePower'] },
          { G },
        ),
      ).toBe(true);
    });

    it('matches basePower and power aliases against the last moved card power', () => {
      const G = createTestGameState();
      G.playerField.sidelined = [
        createTestCard({
          gameCardId: 'discarded-card',
          requiredEnergy: 2,
          power: 3500,
        }),
      ];
      G.activeResolution = {
        sourceCardId: 'source',
        targets: [],
        lastMovedCardId: 'discarded-card',
      };

      const target = createTestCard({ requiredEnergy: 5, power: 3500 });
      expect(matchesRestrictions(target, { matchesLastMovedCardAnyOf: ['basePower'] }, { G })).toBe(
        true,
      );
      expect(matchesRestrictions(target, { matchesLastMovedCardAnyOf: ['power'] }, { G })).toBe(
        true,
      );
    });

    it('fails when none of the requested attributes match or lastMovedCard is missing', () => {
      const G = createTestGameState();
      G.playerField.sidelined = [
        createTestCard({
          gameCardId: 'discarded-card',
          requiredEnergy: 2,
          power: 3500,
        }),
      ];
      G.activeResolution = {
        sourceCardId: 'source',
        targets: [],
        lastMovedCardId: 'discarded-card',
      };

      const target = createTestCard({ requiredEnergy: 4, power: 4000 });
      expect(
        matchesRestrictions(
          target,
          { matchesLastMovedCardAnyOf: ['requiredEnergy', 'basePower'] },
          { G },
        ),
      ).toBe(false);

      delete G.activeResolution.lastMovedCardId;
      expect(
        matchesRestrictions(target, { matchesLastMovedCardAnyOf: ['requiredEnergy'] }, { G }),
      ).toBe(false);
    });
  });

  describe('matchesSavedScalarRequiredEnergy restrictions', () => {
    it('matches only the candidate with the saved printed required energy, including zero', () => {
      const G = createTestGameState({
        activeResolution: {
          playerId: '0',
          savedScalarResults: { 'selected-required-energy': 0 },
        },
      });
      const restrictions = {
        matchesSavedScalarRequiredEnergy: { resultKey: 'selected-required-energy' },
      };

      expect(matchesRestrictions(createTestCard({ requiredEnergy: 0 }), restrictions, { G })).toBe(
        true,
      );
      expect(matchesRestrictions(createTestCard({ requiredEnergy: 1 }), restrictions, { G })).toBe(
        false,
      );
    });

    it('fails closed when the active resolution has no scalar for the requested key', () => {
      const restrictions = {
        matchesSavedScalarRequiredEnergy: { resultKey: 'selected-required-energy' },
      };

      expect(matchesRestrictions(createTestCard({ requiredEnergy: 3 }), restrictions)).toBe(false);
      expect(
        matchesRestrictions(createTestCard({ requiredEnergy: 3 }), restrictions, {
          G: createTestGameState({ activeResolution: { playerId: '0' } }),
        }),
      ).toBe(false);
    });
  });
});
