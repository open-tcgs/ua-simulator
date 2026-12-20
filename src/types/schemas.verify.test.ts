import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from './actions';
import { CardSchema } from './card';

describe('Explicit optional confirmation', () => {
  const ability = {
    id: 'optional-mill',
    timing: 'onAttack',
    optional: true,
    confirmOptionalBeforeActions: true,
    actions: [{ type: 'placeFromDeck', count: 2, destinationZone: 'sidelined' }],
  };

  it('allows an optional attack ability to ask before milling', () => {
    expect(CardAbilitySchema.safeParse(ability).success).toBe(true);
  });

  it('still requires optionality and restricts fallback to on-play abilities', () => {
    expect(CardAbilitySchema.safeParse({ ...ability, optional: false }).success).toBe(false);
    const withFallback = {
      ...ability,
      optionalFallback: { description: 'Draw one card.', actions: [{ type: 'draw', count: 1 }] },
    };
    expect(CardAbilitySchema.safeParse(withFallback).success).toBe(false);
    expect(CardAbilitySchema.safeParse({ ...withFallback, timing: 'onPlayed' }).success).toBe(true);
  });
});

describe('Schema Validation - Archer Ability', () => {
  it('accepts playCard saveResultAs and exact saved-result exclusion keys', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'play-and-exclude-saved-result',
      timing: 'onPlayed',
      actions: [
        {
          type: 'playCard',
          target: 'choice',
          saveResultAs: 'played-card',
          restrictions: { excludeSavedResultKey: 'played-card' },
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects empty playCard saveResultAs and saved-result exclusion keys', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'empty-play-saved-result',
      timing: 'onPlayed',
      actions: [
        {
          type: 'playCard',
          target: 'choice',
          saveResultAs: '   ',
          restrictions: { excludeSavedResultKey: '' },
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('accepts direct effect Raid with a named result and a matching attachment host', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'raid-save-result',
      timing: 'onPlayed',
      actions: [
        {
          type: 'playCard',
          target: 'choice',
          raid: true,
          saveResultAs: 'raid-card',
        },
        {
          type: 'placeUnder',
          sourceTarget: 'self',
          sourceRestrictions: {},
          destinationRestrictions: { zones: ['frontLine', 'energyLine'] },
          destinationTarget: { type: 'savedResult', resultKey: 'raid-card' },
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('accepts a non-empty placeFromDeck saved-result key', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'place-from-deck-saved-result',
      timing: 'onAttack',
      actions: [
        {
          type: 'placeFromDeck',
          count: 1,
          destinationZone: 'sidelined',
          saveResultAs: 'milled-card',
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects an empty placeFromDeck saved-result key', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'place-from-deck-empty-saved-result',
      timing: 'onAttack',
      actions: [
        {
          type: 'placeFromDeck',
          count: 1,
          destinationZone: 'sidelined',
          saveResultAs: '   ',
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('accepts resolveActionsBeforeChoice on abilities with branches', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'draw-before-choice',
      timing: 'onPlayed',
      resolveActionsBeforeChoice: true,
      actions: [{ type: 'draw', count: 1 }],
      choices: [
        { id: 'a', description: 'A', actions: [] },
        { id: 'b', description: 'B', actions: [] },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('should validate the complex Archer buff ability JSON', () => {
    const archerAbility = {
      id: 'sampleWorld-bullshit',
      timing: 'activateMain',
      description:
        "Choose one character on your field. It gains 2500 BP and 'When this character attacks and wins a battle, draw a card' until the end of the turn. If the chosen character is <Archer>, it also gains Snipe until the end of the turn.",
      actions: [
        {
          type: 'modifyBP',
          amount: 2500,
          target: 'choice',
        },
        {
          type: 'gainKeyword',
          keyword: 'snipe',
          target: 'choice',
          restrictions: {
            name: 'Archer',
          },
        },
        {
          type: 'gainAbility',
          target: 'choice',
          grantedAbility: {
            id: 'granted-draw-on-win',
            timing: 'onAttackEnd',
            conditions: [
              {
                type: 'battleResult',
                value: 'win',
              },
            ],
            actions: [
              {
                type: 'draw',
                count: 1,
              },
            ],
          },
        },
      ],
    };

    CardAbilitySchema.parse(archerAbility);
  });

  it('rejects legacy grantTargetingProtection.value payloads', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'strict-targeting-protection',
      timing: 'activateMain',
      actions: [
        {
          type: 'grantTargetingProtection',
          target: 'self',
          value: [
            {
              sourceOwner: 'opponent',
              actionType: 'all',
              unexpected: true,
            },
          ],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects legacy ability targetingProtection fields', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'legacy-targeting-protection',
      timing: 'continuous',
      actions: [],
      targetingProtection: [{ sourceOwner: 'opponent', actionType: 'all' }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects granted ability targetingTax fields', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'strict-granted-ability',
      timing: 'activateMain',
      actions: [
        {
          type: 'gainAbility',
          target: 'self',
          grantedAbility: {
            id: 'granted-ability',
            timing: 'passive',
            actions: [],
            targetingTax: {
              cost: { ap: 1 },
            },
          },
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects singular condition keys in canonical ability payloads', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'singular-condition-rejected',
      timing: 'activateMain',
      condition: { type: 'always' },
      actions: [
        {
          type: 'draw',
          count: 1,
          condition: { type: 'always' },
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('accepts full card restrictions inside anyOf branches', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'anyof-resting-sideline',
      timing: 'onPlayed',
      description:
        "Choose one resting character or one character with 1500 or less BP on your opponent's front line and sideline it.",
      actions: [
        {
          type: 'sideline',
          target: 'opponentChoice',
          count: 1,
          restrictions: {
            zones: ['frontLine'],
            type: 'character',
            anyOf: [{ isResting: true }, { bpMax: 1500 }],
          },
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('accepts a bpIncreased ability with exact triggering source matching', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'UEX04BT/HTR-2-068-bpIncreased-self-plus1000',
      timing: 'bpIncreased',
      oncePerTurn: true,
      conditions: [{ type: 'duringYourTurn' }, { type: 'triggeringCardIsSource' }],
      actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
    });

    expect(result.success).toBe(true);
  });

  it('rejects unsupported instance restrictions for bpIncreased self matching', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'bad-bpIncreased-self-plus1000',
      timing: 'bpIncreased',
      oncePerTurn: true,
      conditions: [
        { type: 'duringYourTurn' },
        { type: 'triggeringCardMatch', restrictions: { instance: 'self' } },
      ],
      actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
    });

    expect(result.success).toBe(false);
  });

  it('accepts card-level self sideline-to-removal movement replacements', () => {
    const result = CardSchema.safeParse({
      requiredEnergy: 1,
      apCost: 1,
      name: 'Back',
      affinities: '-',
      rarity: 'U',
      color: 'yellow',
      power: null,
      damage: 1,
      energyGeneration: 0,
      restForDuration: 0,
      type: 'event',
      canMoveToFrontLine: false,
      playRestrictions: [
        {
          zone: 'any',
          conditions: [
            {
              type: 'cardExists',
              operator: '==',
              count: 0,
              restrictions: {
                name: 'Back',
                zones: ['sidelined'],
              },
            },
          ],
        },
      ],
      movementReplacementRules: [
        {
          id: 'UEX04BT/HTR-2-035-self-sideline-to-removal',
          effectType: 'selfSidelineToRemoval',
          appliesTo: 'self',
          fromZones: ['any'],
          wouldMoveTo: 'sidelined',
          moveInsteadTo: 'removal',
          exclude: [
            {
              sourceZone: 'resolution',
              playMode: 'normal',
              cause: { category: 'rule', kind: 'normalPlayCleanup' },
            },
          ],
        },
      ],
      abilities: [],
      keywords: {},
      cardNumber: 'UEX04BT/HTR-2-035',
      cardsUnder: [],
    });

    expect(result.success).toBe(true);
  });

  it('accepts non-empty prohibited field-entry zones and rejects unsupported values', () => {
    const card = {
      requiredEnergy: 1,
      apCost: 1,
      name: 'No Energy Line',
      affinities: '-',
      rarity: 'C',
      color: 'green',
      power: 1000,
      damage: 1,
      energyGeneration: 0,
      restForDuration: 0,
      type: 'character',
      canMoveToFrontLine: true,
      abilities: [],
      keywords: {},
      cardNumber: 'TEST-ENTRY-001',
      cardsUnder: [],
    };

    expect(
      CardSchema.safeParse({ ...card, prohibitedFieldEntryZones: ['energyLine'] }).success,
    ).toBe(true);
    expect(CardSchema.safeParse({ ...card, prohibitedFieldEntryZones: [] }).success).toBe(false);
    expect(CardSchema.safeParse({ ...card, prohibitedFieldEntryZones: ['hand'] }).success).toBe(
      false,
    );
  });
});
