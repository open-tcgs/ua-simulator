import { describe, expect, it } from 'vitest';
import { CardAbilitySchema, EffectActionSchema } from './schemas';

describe('deck window action schemas', () => {
  it('requires a private own-deck look and a saved result for an opponent random pick', () => {
    const look = {
      type: 'lookAtTopDeck',
      lookId: 'blind',
      visibility: 'look',
      count: 7,
      chooser: 'opponentRandom',
      saveResultAs: 'pick',
    };
    expect(EffectActionSchema.parse(look)).toMatchObject(look);
    for (const extra of [
      { visibility: 'reveal' },
      { sourceZone: 'life' },
      { deckOwner: 'opponent' },
      { saveResultAs: undefined },
      { chooser: undefined },
      { chooser: 'opponent' },
    ])
      expect(EffectActionSchema.safeParse({ ...look, ...extra }).success).toBe(false);
  });
  it('accepts bottom deck extraction and excludes bottom Life windows', () => {
    const draw = { type: 'draw', count: 1, sourceEdge: 'bottom' };
    const look = {
      type: 'lookAtTopDeck',
      count: 2,
      lookId: 'window',
      visibility: 'look',
      sourceEdge: 'bottom',
    };
    expect(EffectActionSchema.parse(draw)).toEqual(draw);
    expect(EffectActionSchema.parse(look)).toEqual(look);
    expect(EffectActionSchema.safeParse({ ...look, sourceZone: 'life' }).success).toBe(false);
  });

  it('accepts a blind move from either Deck edge with a saved result', () => {
    const placement = {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'sidelined',
      saveResultAs: 'milled',
    };
    for (const sourceEdge of ['top', 'bottom']) {
      const action = { ...placement, sourceEdge };
      expect(EffectActionSchema.parse(action)).toEqual(action);
    }
    expect(EffectActionSchema.safeParse({ ...placement, sourceEdge: 'middle' }).success).toBe(
      false,
    );
  });

  it('accepts canonical top-deck action shapes', () => {
    const positiveCases = [
      {
        type: 'lookAtTopDeck',
        lookId: 'look-private',
        count: 5,
        visibility: 'look',
      },
      {
        type: 'lookAtTopDeck',
        lookId: 'look-public',
        count: 1,
        visibility: 'reveal',
        deckOwner: 'opponent',
      },
      {
        type: 'moveLookedCards',
        lookId: 'look-move',
        destination: 'hand',
        selectionMin: 3,
        selectionMax: 3,
        restrictions: { affinity: 'Ten Weapons' },
        orderMode: 'chooseOrder',
        selectedVisibility: 'private',
      },
      {
        type: 'moveLookedCards',
        lookId: 'logistics-look',
        destination: 'hand',
        selectionMin: 0,
        selectionMax: 'all',
        selectionStatSumMax: { stat: 'currentBp', value: 7500 },
        restrictions: { color: ['red'], type: 'character' },
      },
      {
        type: 'moveLookedCards',
        lookId: 'look-two-categories',
        destination: 'hand',
        selectionMin: 0,
        selectionMax: 2,
        selectionSlots: [
          { affinity: 'Sample Logistics' },
          { type: 'character', bpMin: 2500, bpMax: 2500 },
        ],
      },
      {
        type: 'moveLookedCards',
        lookId: 'look-raid-or-ap',
        destination: 'hand',
        selectionMin: 0,
        selectionMax: 1,
        restrictions: {
          type: 'character',
          anyOf: [{ hasTriggerType: 'raid' }, { apMin: 2 }],
        },
      },
      {
        type: 'moveLookedCards',
        lookId: 'look-any',
        destination: 'sidelined',
        selectionMin: 0,
        selectionMax: 'all',
      },
      {
        type: 'moveLookedCards',
        lookId: 'look-under-saved-target',
        destination: 'under',
        destinationTarget: { type: 'savedResult', resultKey: 'fixtureDBDestination' },
        destinationRestrictions: {
          name: 'SampleDN',
          zones: ['frontLine', 'energyLine'],
          targetField: 'self',
        },
        selectionMin: 1,
        selectionMax: 1,
      },
      {
        type: 'playLookedCards',
        lookId: 'look-play',
        selectionMin: 0,
        selectionMax: 1,
        playState: 'active',
        restrictions: { type: 'character' },
        raid: true,
      },
      {
        type: 'placeRemainingLookedCards',
        lookId: 'look-place',
        destination: 'bottom',
        orderMode: 'chooseOrder',
      },
      {
        type: 'lookAtTopDeck',
        lookId: 'life-look',
        count: 'all',
        visibility: 'look',
        deckOwner: 'self',
        sourceZone: 'life',
      },
      {
        type: 'placeRemainingLookedCards',
        lookId: 'life-look',
        destination: 'life',
        orderMode: 'chooseOrder',
      },
      {
        type: 'chooseLookedCardsDestination',
        lookId: 'look-choice',
        choices: ['top', 'sidelined'],
        faceUpOnTop: true,
        decisionOwner: 'deckOwner',
      },
      {
        type: 'useLookedCardsResult',
        lookId: 'look-result',
        source: 'topRevealedCard',
      },
    ] as const;

    for (const action of positiveCases) {
      expect(EffectActionSchema.safeParse(action).success).toBe(true);
    }

    expect(
      CardAbilitySchema.safeParse({
        id: 'deck-window-ability',
        timing: 'onPlayed',
        actions: positiveCases,
      }).success,
    ).toBe(true);
  });

  it('rejects mixed-intent look actions that still carry movement or partition fields', () => {
    const result = EffectActionSchema.safeParse({
      type: 'lookAtTopDeck',
      lookId: 'look-invalid',
      count: 2,
      visibility: 'look',
      destinationZone: 'hand',
      selectionMin: 1,
      selectionMax: 1,
    });

    expect(result.success).toBe(false);
  });

  it('rejects whole-group destination choice shapes that expose partition semantics', () => {
    const result = EffectActionSchema.safeParse({
      type: 'chooseLookedCardsDestination',
      lookId: 'look-invalid-choice',
      choices: ['top', 'bottom'],
      selectionMin: 1,
      selectionMax: 1,
    });

    expect(result.success).toBe(false);
  });

  it('rejects life destinations outside the remainder path', () => {
    // Life restore is scoped to placeRemainingLookedCards; selections and
    // destination choices cannot target life until a card needs it.
    expect(
      EffectActionSchema.safeParse({
        type: 'moveLookedCards',
        lookId: 'look-invalid-life-move',
        destination: 'life',
        selectionMin: 0,
        selectionMax: 1,
      }).success,
    ).toBe(false);
    expect(
      EffectActionSchema.safeParse({
        type: 'chooseLookedCardsDestination',
        lookId: 'look-invalid-life-choice',
        choices: ['top', 'life'],
      }).success,
    ).toBe(false);
  });

  it('rejects result-consumption shapes that try to move cards directly', () => {
    const result = EffectActionSchema.safeParse({
      type: 'useLookedCardsResult',
      lookId: 'look-invalid-result',
      source: 'selectedCards',
      destination: 'hand',
    });

    expect(result.success).toBe(false);
  });

  it('rejects move actions that are shaped like whole-group destination choices', () => {
    const result = EffectActionSchema.safeParse({
      type: 'moveLookedCards',
      lookId: 'look-invalid-move',
      destination: 'hand',
      selectionMin: 0,
      selectionMax: 2,
      choices: ['hand', 'sidelined'],
    });

    expect(result.success).toBe(false);
  });

  it('rejects selectedVisibility outside a hand destination', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'moveLookedCards',
        lookId: 'look-invalid-selected-visibility',
        destination: 'sidelined',
        selectionMin: 0,
        selectionMax: 1,
        selectedVisibility: 'private',
      }).success,
    ).toBe(false);
  });

  it('accepts named hosts only for supported attachment actions', () => {
    const base = {
      type: 'moveLookedCards',
      lookId: 'look-invalid-saved-target',
      destination: 'under',
      destinationTarget: { type: 'savedResult', resultKey: 'fixtureDBDestination' },
      destinationRestrictions: { name: 'SampleDN', zones: ['frontLine'], targetField: 'self' },
      selectionMin: 1,
      selectionMax: 1,
    } as const;

    expect(
      EffectActionSchema.safeParse({ ...base, destinationRestrictions: undefined }).success,
    ).toBe(false);
    expect(EffectActionSchema.safeParse({ ...base, destination: 'sidelined' }).success).toBe(false);
    expect(
      EffectActionSchema.safeParse({
        ...base,
        destinationTarget: { type: 'savedResult', resultKey: '' },
      }).success,
    ).toBe(false);
    expect(
      EffectActionSchema.safeParse({
        ...base,
        destinationTarget: { type: 'savedResult', resultKey: '   ' },
      }).success,
    ).toBe(false);
    const normalized = EffectActionSchema.parse({
      ...base,
      destinationTarget: { type: 'savedResult', resultKey: ' fixtureDBDestination ' },
    });
    if (normalized.type !== 'moveLookedCards') {
      throw new Error('Expected a moveLookedCards action');
    }
    expect(normalized.destinationTarget).toEqual({
      type: 'savedResult',
      resultKey: 'fixtureDBDestination',
    });
    expect(
      EffectActionSchema.safeParse({
        type: 'placeUnder',
        sourceRestrictions: { zones: ['hand'] },
        destinationRestrictions: { name: 'SampleDN' },
        destinationTarget: { type: 'savedResult', resultKey: 'fixtureDBDestination' },
      }).success,
    ).toBe(true);
    expect(
      EffectActionSchema.safeParse({
        type: 'placeFromDeck',
        count: 1,
        destinationZone: 'frontLine',
        destinationTarget: { type: 'savedResult', resultKey: 'fixtureDBDestination' },
      }).success,
    ).toBe(false);
  });

  it('rejects playLookedCards shapes that exceed the single deferred-play window', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'playLookedCards',
        lookId: 'look-invalid-play',
        selectionMin: 0,
        selectionMax: 2,
      }).success,
    ).toBe(false);

    expect(
      EffectActionSchema.safeParse({
        type: 'playLookedCards',
        lookId: 'look-invalid-play-min',
        selectionMin: 1,
        selectionMax: 0,
      }).success,
    ).toBe(false);
  });

  it('rejects invalid deck-window ownership values and ownership fields on other actions', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'lookAtTopDeck',
        lookId: 'look-invalid-owner',
        count: 1,
        visibility: 'reveal',
        deckOwner: 'viewer',
      }).success,
    ).toBe(false);

    expect(
      EffectActionSchema.safeParse({
        type: 'chooseLookedCardsDestination',
        lookId: 'look-invalid-decision-owner',
        choices: ['top', 'sidelined'],
        decisionOwner: 'opponent',
      }).success,
    ).toBe(false);

    expect(
      EffectActionSchema.safeParse({
        type: 'draw',
        count: 1,
        deckOwner: 'opponent',
      }).success,
    ).toBe(false);
  });
});
