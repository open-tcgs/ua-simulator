import { describe, it, expect } from 'vitest';
import { checkCardMatch } from './checkCardMatch';
import { canEnterFieldZone } from './canEnterFieldZone';
import { checkPlayRestrictions } from './checkPlayRestrictions';
import { checkNotNamedOnField } from './cardMatch/evaluators/fieldPlacement';
import { createTestCard, createTestGameState } from '../../test/factories';
import type { CardRestrictions, TriggerType } from '@core-types';

describe('checkCardMatch', () => {
  it('should return true if no restrictions', () => {
    const card = createTestCard();
    expect(checkCardMatch(card, undefined)).toBe(true);
  });

  it('uses the matched card owner rather than the evaluating actor for intrinsic names', () => {
    const G = createTestGameState();
    G.playerTwoField.sidelined = Array.from({ length: 15 }, (_, index) =>
      createTestCard({ gameCardId: `sideline-${index}` }),
    );
    const card = createTestCard({
      gameCardId: 'opponent-hidden-fixtureEB',
      name: 'Fighter SampleER',
      abilities: [
        {
          id: 'intrinsic-name',
          timing: 'continuous',
          conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
          nameReplacement: { name: 'SampleER, the SampleES', intrinsic: true },
          actions: [],
        },
      ],
    });
    G.resolution.push(card);

    expect(
      checkCardMatch(
        card,
        { name: 'SampleER, the SampleES' },
        { G, playerId: '0', cardOwnerId: '1' },
      ),
    ).toBe(true);
    expect(
      checkCardMatch(card, { name: 'SampleER, the SampleES' }, { G, playerId: '0' }),
    ).toBe(false);
  });

  it('fails closed for an unknown transient candidate owner in notNamedOnField', () => {
    const G = createTestGameState();
    G.playerField.sidelined = Array.from({ length: 15 }, (_, index) =>
      createTestCard({ gameCardId: `actor-sideline-${index}` }),
    );
    G.playerTwoField.sidelined = Array.from({ length: 15 }, (_, index) =>
      createTestCard({ gameCardId: `sideline-${index}` }),
    );
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'field-fixtureEB', name: 'SampleER, the SampleES' }),
    ];
    const candidate = createTestCard({
      gameCardId: 'unknown-transient-fixtureEB',
      name: 'Fighter SampleER',
      abilities: [
        {
          id: 'intrinsic-name',
          timing: 'continuous',
          conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
          nameReplacement: { name: 'SampleER, the SampleES', intrinsic: true },
          actions: [],
        },
      ],
    });
    G.resolution.push(candidate);

    expect(checkNotNamedOnField(candidate, { notNamedOnField: true }, { G, playerId: '0' })).toBe(
      true,
    );
    expect(
      checkNotNamedOnField(
        candidate,
        { notNamedOnField: true },
        { G, playerId: '0', cardOwnerId: '1' },
      ),
    ).toBe(false);
  });

  it('excludes only exact game-card IDs saved by the active resolution', () => {
    const G = createTestGameState({
      activeResolution: {
        savedActionResults: { played: ['played-instance'] },
      },
    });
    const played = createTestCard({ gameCardId: 'played-instance', name: 'Duplicate' });
    const duplicate = createTestCard({ gameCardId: 'other-instance', name: 'Duplicate' });

    expect(checkCardMatch(played, { excludeSavedResultKey: 'played' }, { G, playerId: '0' })).toBe(
      false,
    );
    expect(
      checkCardMatch(duplicate, { excludeSavedResultKey: 'played' }, { G, playerId: '0' }),
    ).toBe(true);
    expect(checkCardMatch(played, { excludeSavedResultKey: 'missing' }, { G, playerId: '0' })).toBe(
      true,
    );
  });

  it('checks live energy fulfillment for a card restriction', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: {
        ...createTestGameState().playerField,
        energyLine: [createTestCard({ color: 'purple', requiredEnergy: 99, energyGeneration: 3 })],
        energyAvailable: 3,
      },
    });
    const card = createTestCard({ requiredEnergy: 4 });

    expect(checkCardMatch(card, { fulfillsRequiredEnergy: true }, { G, playerId: '0' })).toBe(
      false,
    );

    G.playerField.energyAvailable = 4;
    G.playerField.energyLine.push(createTestCard({ color: 'yellow', energyGeneration: 1 }));
    expect(checkCardMatch(card, { fulfillsRequiredEnergy: true }, { G, playerId: '0' })).toBe(
      false,
    );

    G.playerField.energyLine.push(createTestCard({ color: 'yellow', energyGeneration: 3 }));
    expect(checkCardMatch(card, { fulfillsRequiredEnergy: true }, { G, playerId: '0' })).toBe(true);
  });

  it('checks legal Raid candidates for a card restriction', () => {
    const base = createTestCard({ gameCardId: 'raid-base', name: 'Researcher' });
    const G = createTestGameState({
      playerId: '0',
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [base],
      },
    });
    const raidCard = createTestCard({ raidTargets: ['Researcher'] });

    expect(checkCardMatch(raidCard, { canRaid: true }, { G, playerId: '0' })).toBe(true);

    G.playerField.frontLine[0].isRaided = true;
    expect(checkCardMatch(raidCard, { canRaid: true }, { G, playerId: '0' })).toBe(false);
  });

  it('requires Raid candidates to pass play and destination admission', () => {
    const base = createTestCard({ gameCardId: 'raid-admission-base', name: 'Researcher' });
    const G = createTestGameState({
      playerId: '0',
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [base],
      },
    });
    const admission = (raidCard: typeof G.playerField.hand[number], targetZone: 'frontLine' | 'energyLine') =>
      checkPlayRestrictions(G, raidCard, '0', targetZone, { playAsRaid: true }) &&
      canEnterFieldZone(G, raidCard, '0', targetZone);

    const prohibitedRaid = createTestCard({
      raidTargets: ['Researcher'],
      playRestrictions: [
        {
          zone: 'any',
          source: 'raid',
          conditions: [{ type: 'never' }],
        },
      ],
    });
    expect(
      checkCardMatch(
        prohibitedRaid,
        { canRaid: true },
        { G, playerId: '0', raidAdmission: admission },
      ),
    ).toBe(false);

    const prohibitedZone = createTestCard({
      raidTargets: ['Researcher'],
      prohibitedFieldEntryZones: ['frontLine'],
    });
    expect(
      checkCardMatch(
        prohibitedZone,
        { canRaid: true },
        { G, playerId: '0', raidAdmission: admission },
      ),
    ).toBe(false);
  });

  describe('Basic Restrictions', () => {
    it('matches or excludes effective names on the evaluating player field', () => {
      const G = createTestGameState({ playerId: '0' });
      const front = createTestCard({ name: 'Front Name' });
      const energy = createTestCard({ name: 'FixtureFV', aliases: ['Soldier'] });
      G.playerField.frontLine = [front];
      G.playerField.energyLine = [energy];

      expect(
        checkCardMatch(
          createTestCard({ name: 'Front Name' }),
          { notNamedOnField: true },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          createTestCard({ name: 'Soldier' }),
          { notNamedOnField: true },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          createTestCard({ name: 'Unique' }),
          { notNamedOnField: true },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(
          createTestCard({ name: 'Front Name' }),
          { notNamedOnField: false },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(
          createTestCard({ name: 'Unique' }),
          { notNamedOnField: false },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          createTestCard({ name: 'Front Name' }),
          { notNamedOnField: true },
          { G, playerId: '1' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(createTestCard({ name: 'Front Name' }), { notNamedOnField: true }),
      ).toBe(false);
    });

    it('should match name', () => {
      const card = createTestCard({ name: 'SampleFG' });
      expect(checkCardMatch(card, { name: 'SampleFG' })).toBe(true);
      expect(checkCardMatch(card, { name: 'SampleCH' })).toBe(false);
    });

    it('should match color', () => {
      const card = createTestCard({ color: 'blue' });
      expect(checkCardMatch(card, { color: ['blue'] })).toBe(true);
      expect(checkCardMatch(card, { color: ['green'] })).toBe(false);
    });

    it('matches intrinsic all-color identity without a game-state context', () => {
      const card = createTestCard({
        color: 'yellow',
        requiredEnergy: 4,
        intrinsicColorIdentity: { colors: 'all', requiredEnergyColors: 'all' },
      });

      for (const color of ['yellow', 'green', 'purple', 'red', 'blue'] as const) {
        expect(checkCardMatch(card, { color: [color] })).toBe(true);
        expect(checkCardMatch(card, { color: [color], energyMin: 4, energyMax: 4 })).toBe(true);
      }
      expect(checkCardMatch(card, { color: ['green'], energyMin: 5 })).toBe(false);
    });

    it('should match visibility', () => {
      const publicCard = createTestCard({ visibility: 'public' });
      const hiddenCard = createTestCard({ visibility: 'hidden' });
      const privateCard = createTestCard({ visibility: 'private' });

      expect(checkCardMatch(publicCard, { visibility: 'public' })).toBe(true);
      expect(checkCardMatch(publicCard, { visibility: 'hidden' })).toBe(false);
      expect(checkCardMatch(hiddenCard, { visibility: 'hidden' })).toBe(true);
      expect(checkCardMatch(privateCard, { visibility: 'hidden' })).toBe(false);
    });

    it('counts private under-cards for face-down under-card restrictions', () => {
      const parent = createTestCard({
        cardsUnder: [
          { ...createTestCard({ gameCardId: 'under-private' }), visibility: 'private' },
          { ...createTestCard({ gameCardId: 'under-public' }), visibility: 'public' },
        ],
      });

      expect(
        checkCardMatch(parent, {
          cardsUnderCount: { operator: '>=', value: 1, visibility: 'hidden' },
        }),
      ).toBe(true);
      expect(
        checkCardMatch(parent, {
          cardsUnderCount: { operator: '>=', value: 2, visibility: 'hidden' },
        }),
      ).toBe(false);
    });

    it('should match BP thresholds', () => {
      const card = createTestCard({ power: 4000 });
      expect(checkCardMatch(card, { bpMin: 3000 })).toBe(true);
      expect(checkCardMatch(card, { bpMax: 5000 })).toBe(true);
      expect(checkCardMatch(card, { bpMin: 5000 })).toBe(false);
    });

    it('should match base BP thresholds independently of temp BP', () => {
      const card = createTestCard({ power: 2500, tempBP: 1000 }); // Total BP 3500, base 2500
      expect(checkCardMatch(card, { baseBpMax: 2500 })).toBe(true);
      expect(checkCardMatch(card, { baseBpMax: 2000 })).toBe(false);
      expect(checkCardMatch(card, { baseBpMin: 2000 })).toBe(true);
      expect(checkCardMatch(card, { baseBpMin: 3000 })).toBe(false);

      // Verify that normal BP threshold check uses current BP (base + temp)
      expect(checkCardMatch(card, { bpMax: 3000 })).toBe(false); // 3500 > 3000
    });

    it('should compare current BP to base BP with statComparisons', () => {
      const boostedCard = createTestCard({ power: 2500, tempBP: 1000 });
      const equalCard = createTestCard({ power: 2500 });

      expect(
        checkCardMatch(boostedCard, {
          statComparisons: [{ stat: 'bp', op: '>', value: 'base' }],
        }),
      ).toBe(true);
      expect(
        checkCardMatch(equalCard, {
          statComparisons: [{ stat: 'bp', op: '>', value: 'base' }],
        }),
      ).toBe(false);
    });

    it('should include self passive BP in statComparison current BP when context is available', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'self-passive-bp',
        power: 2500,
        abilities: [
          {
            id: 'self-bp',
            timing: 'duringYourTurn',
            passive: true,
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      });
      G.playerField.frontLine = [card];

      expect(
        checkCardMatch(
          card,
          { statComparisons: [{ stat: 'bp', op: '>', value: 'base' }] },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it("uses a target's effective BP for normal BP restrictions when context is available", () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'legacy-bp-min',
        power: 4000,
        abilities: [
          {
            id: 'self-bp',
            timing: 'continuous',
            passive: true,
            actions: [{ type: 'modifyBP', target: 'self', amount: -2000 }],
          },
        ],
      });
      G.playerTwoField.frontLine = [card];

      expect(checkCardMatch(card, { bpMax: 3000 }, { G, playerId: '0' })).toBe(true);
    });

    it('should pass energyMax when recomputed effective energy is within threshold', () => {
      const G = createTestGameState({
        playerId: '0',
        activeResolution: { playerId: '0', turnPlayerId: '0' },
      });
      const card = createTestCard({
        gameCardId: 'c1',
        requiredEnergy: 5,
        abilities: [
          {
            id: 'self-reduce',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              {
                type: 'reduceRequiredEnergy',
                target: 'self',
                amount: 2,
                restrictions: { zones: ['hand', 'sidelined'] },
              },
            ],
          },
        ],
      });
      G.playerField.sidelined = [card];

      expect(checkCardMatch(card, { energyMax: 3 }, { G, playerId: '0' })).toBe(true);
    });

    it('matches base required energy independently of effective energy', () => {
      const G = createTestGameState({
        playerId: '0',
        activeResolution: { playerId: '0', turnPlayerId: '0' },
      });
      const card = createTestCard({
        gameCardId: 'base-energy-min',
        requiredEnergy: 1,
        abilities: [
          {
            id: 'self-reduce',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              {
                type: 'reduceRequiredEnergy',
                target: 'self',
                amount: 1,
                restrictions: { zones: ['hand', 'sidelined'] },
              },
            ],
          },
        ],
      });
      G.playerField.sidelined = [card];

      expect(checkCardMatch(card, { baseRequiredEnergyMin: 1 }, { G, playerId: '0' })).toBe(true);
      expect(checkCardMatch(card, { baseRequiredEnergyMin: 2 }, { G, playerId: '0' })).toBe(false);
      expect(checkCardMatch(card, { baseRequiredEnergyMin: 1 })).toBe(true);
      expect(checkCardMatch(card, { energyMin: 1 }, { G, playerId: '0' })).toBe(false);
      expect(checkCardMatch(card, { baseRequiredEnergyMax: 0 }, { G, playerId: '0' })).toBe(false);
      expect(checkCardMatch(card, { baseRequiredEnergyMax: 1 })).toBe(true);
      expect(checkCardMatch(card, { baseRequiredEnergyMin: 1, baseRequiredEnergyMax: 1 })).toBe(
        true,
      );
      expect(checkCardMatch(card, {})).toBe(true);
      const zero = createTestCard({ requiredEnergy: 0 });
      expect(checkCardMatch(zero, { baseRequiredEnergyMin: 1 }, { G, playerId: '0' })).toBe(false);
      expect(checkCardMatch(zero, { baseRequiredEnergyMin: 1 })).toBe(false);
    });

    it('should fail energyMax when recomputed effective energy is still above threshold', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'c1',
        requiredEnergy: 5,
        abilities: [
          {
            id: 'self-reduce',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              {
                type: 'reduceRequiredEnergy',
                target: 'self',
                amount: 1,
                restrictions: { zones: ['hand', 'sidelined'] },
              },
            ],
          },
        ],
      });
      G.playerField.sidelined = [card];

      expect(checkCardMatch(card, { energyMax: 3 }, { G, playerId: '0' })).toBe(false);
    });

    it('matches a deck-zone alternate required-energy profile while preserving printed deck matching', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'deck-auraOrigin-112',
        color: 'green',
        requiredEnergy: 2,
        alternateRequiredEnergy: [
          {
            zones: ['deck'],
            color: 'green',
            requiredEnergy: 3,
          },
        ],
      });
      G.playerField.deck = [card];

      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 3, energyMax: 3 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(checkCardMatch(card, { energyMin: 3, energyMax: 3 }, { G, playerId: '0' })).toBe(true);
      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 2, energyMax: 2 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('does not use a deck-zone alternate required-energy profile outside deck or deck windows', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'hand-auraOrigin-112',
        color: 'green',
        requiredEnergy: 2,
        alternateRequiredEnergy: [
          {
            zones: ['deck'],
            color: 'green',
            requiredEnergy: 3,
          },
        ],
      });
      G.playerField.hand = [card];

      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 3, energyMax: 3 },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 2, energyMax: 2 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('treats active deck-window cards as deck-zone cards for alternate required-energy matching', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'window-auraOrigin-112',
        color: 'green',
        requiredEnergy: 2,
        alternateRequiredEnergy: [
          {
            zones: ['deck'],
            color: 'green',
            requiredEnergy: 3,
          },
        ],
      });
      G.activeResolution = {
        phase: 'ITERATING_ACTIONS',
        deckWindows: {
          'look-1': {
            lookId: 'look-1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [card],
            exposedCardIds: ['window-auraOrigin-112'],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: ['window-auraOrigin-112'],
            orderedBucketResults: [],
          },
        },
      };

      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 3, energyMax: 3 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('requires color and required energy to match the same requirement profile', () => {
      const G = createTestGameState({ playerId: '0' });
      const card = createTestCard({
        gameCardId: 'mixed-profile-card',
        color: 'red',
        requiredEnergy: 2,
        alternateRequiredEnergy: [
          {
            zones: ['deck'],
            color: 'green',
            requiredEnergy: 3,
          },
        ],
      });
      G.playerField.deck = [card];

      expect(
        checkCardMatch(
          card,
          { color: ['green'], energyMin: 3, energyMax: 3 },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(card, { color: ['red'], energyMin: 3, energyMax: 3 }, { G, playerId: '0' }),
      ).toBe(false);
      expect(checkCardMatch(card, { color: ['green'] }, { G, playerId: '0' })).toBe(false);
    });
  });

  describe('Affinity Restrictions', () => {
    it('should match affinities', () => {
      const card = createTestCard({ affinities: 'Team SampleFH' });
      expect(checkCardMatch(card, { affinity: 'Team SampleFH' })).toBe(true);
      expect(checkCardMatch(card, { affinity: 'Team Granite' })).toBe(false);
    });

    it('should match affinities with HTML-encoded entities', () => {
      const encodedCard = createTestCard({ affinities: 'Shopkeeper&#039;s' });
      expect(checkCardMatch(encodedCard, { affinity: "Shopkeeper's" })).toBe(true);

      const normalCard = createTestCard({ affinities: "Shopkeeper's" });
      expect(checkCardMatch(normalCard, { affinity: 'Shopkeeper&#039;s' })).toBe(true);
    });
  });

  describe('Source Restrictions', () => {
    it('should exclude source card', () => {
      const card = createTestCard({ gameCardId: 'source' });
      expect(checkCardMatch(card, { excludeSource: true }, { sourceCardId: 'source' })).toBe(false);
      expect(checkCardMatch(card, { excludeSource: true }, { sourceCardId: 'other' })).toBe(true);
    });

    it('should match only source card when isSource is true', () => {
      const card = createTestCard({ gameCardId: 'source' });
      expect(checkCardMatch(card, { isSource: true }, { sourceCardId: 'source' })).toBe(true);
      expect(checkCardMatch(card, { isSource: true }, { sourceCardId: 'other' })).toBe(false);
      expect(checkCardMatch(card, { isSource: true })).toBe(false);
      expect(checkCardMatch(card, { isSource: true }, { sourceCardId: '' })).toBe(false);
    });

    it('should match only non-source card when isSource is false', () => {
      const card = createTestCard({ gameCardId: 'source' });
      expect(checkCardMatch(card, { isSource: false }, { sourceCardId: 'source' })).toBe(false);
      expect(checkCardMatch(card, { isSource: false }, { sourceCardId: 'other' })).toBe(true);
      expect(checkCardMatch(card, { isSource: false })).toBe(true);
    });

    it('should fail when both isSource and excludeSource are true', () => {
      const card = createTestCard({ gameCardId: 'source' });
      expect(
        checkCardMatch(card, { isSource: true, excludeSource: true }, { sourceCardId: 'source' }),
      ).toBe(false);
      expect(
        checkCardMatch(card, { isSource: true, excludeSource: true }, { sourceCardId: 'other' }),
      ).toBe(false);
    });
  });

  describe('Trigger Restrictions', () => {
    it('ignores suppressed printed triggers while retaining granted triggers and printed identity', () => {
      const card = createTestCard({
        abilities: [{ id: 'printed-draw', timing: 'onTrigger', triggerType: 'draw', actions: [] }],
        suppressionEffects: [{ duration: 'turn', scope: 'base' }],
      });
      expect(checkCardMatch(card, { hasAnyTrigger: true })).toBe(false);
      expect(checkCardMatch(card, { hasTriggerType: 'draw' })).toBe(false);
      expect(checkCardMatch(card, { excludeTriggerTypes: ['draw'] })).toBe(true);
      expect(checkCardMatch(card, { hasPrintedAbilityTiming: 'onTrigger' })).toBe(true);

      card.tempAbilities = [
        { id: 'granted-get', timing: 'onTrigger', triggerType: 'get', actions: [] },
      ];
      expect(checkCardMatch(card, { hasAnyTrigger: true })).toBe(true);
      expect(checkCardMatch(card, { hasTriggerType: 'get' })).toBe(true);
      expect(checkCardMatch(card, { excludeTriggerTypes: ['get'] })).toBe(false);

      card.suppressionEffects = [];
      expect(checkCardMatch(card, { hasTriggerType: 'draw' })).toBe(true);
      expect(checkCardMatch(card, { excludeTriggerTypes: ['draw'] })).toBe(false);
    });

    it('should reject cards with one excluded trigger type', () => {
      const specialTrigger = createTestCard({
        abilities: [
          {
            id: 'special-trigger',
            timing: 'onTrigger',
            triggerType: 'special',
            actions: [],
          },
        ],
      });
      const drawTrigger = createTestCard({
        abilities: [
          {
            id: 'draw-trigger',
            timing: 'onTrigger',
            triggerType: 'draw',
            actions: [],
          },
        ],
      });

      expect(checkCardMatch(specialTrigger, { excludeTriggerTypes: ['special'] })).toBe(false);
      expect(checkCardMatch(drawTrigger, { excludeTriggerTypes: ['special'] })).toBe(true);
    });

    it('should reject cards with any of multiple excluded trigger types', () => {
      const activeTrigger = createTestCard({
        abilities: [
          {
            id: 'active-trigger',
            timing: 'onTrigger',
            triggerType: 'active',
            actions: [],
          },
        ],
      });
      const getTrigger = createTestCard({
        abilities: [
          {
            id: 'get-trigger',
            timing: 'onTrigger',
            triggerType: 'get',
            actions: [],
          },
        ],
      });
      const drawTrigger = createTestCard({
        abilities: [
          {
            id: 'draw-trigger',
            timing: 'onTrigger',
            triggerType: 'draw',
            actions: [],
          },
        ],
      });

      const excluded: TriggerType[] = ['special', 'active'];
      const restrictions: CardRestrictions = { excludeTriggerTypes: excluded };

      expect(checkCardMatch(activeTrigger, restrictions)).toBe(false);
      expect(checkCardMatch(getTrigger, restrictions)).toBe(true);
      expect(checkCardMatch(drawTrigger, restrictions)).toBe(true);
    });

    it('should keep hasTriggerType and hasAnyTrigger behavior unchanged', () => {
      const drawTrigger = createTestCard({
        abilities: [
          {
            id: 'draw-trigger',
            timing: 'onTrigger',
            triggerType: 'draw',
            actions: [],
          },
        ],
      });

      expect(checkCardMatch(drawTrigger, { hasTriggerType: 'draw' })).toBe(true);
      expect(checkCardMatch(drawTrigger, { hasAnyTrigger: true })).toBe(true);
      expect(checkCardMatch(drawTrigger, { hasAnyTrigger: false })).toBe(false);
      expect(
        checkCardMatch(drawTrigger, {
          hasTriggerType: 'draw',
          excludeTriggerTypes: ['special'],
        }),
      ).toBe(true);
    });

    it('matches printed ability timing without counting temporary abilities', () => {
      const printedMain = createTestCard({
        abilities: [{ id: 'printed-main', timing: 'activateMain', actions: [] }],
      });
      const temporaryMainOnly = createTestCard({
        abilities: [{ id: 'printed-played', timing: 'onPlayed', actions: [] }],
        tempAbilities: [{ id: 'temporary-main', timing: 'activateMain', actions: [] }],
      });

      expect(checkCardMatch(printedMain, { hasPrintedAbilityTiming: 'activateMain' })).toBe(true);
      expect(checkCardMatch(temporaryMainOnly, { hasPrintedAbilityTiming: 'activateMain' })).toBe(
        false,
      );
    });

    it.each(['onAttack', 'whenBlocking'] as const)(
      'does not count a %s observer as printed timing',
      (timing) => {
        const observer = createTestCard({
          abilities: [
            { id: 'observer', timing, conditions: [{ type: 'isNotSource' }], actions: [] },
          ],
        });
        expect(checkCardMatch(observer, { hasPrintedAbilityTiming: timing })).toBe(false);
        const both = createTestCard({
          abilities: [...(observer.abilities ?? []), { id: 'self', timing, actions: [] }],
        });
        expect(checkCardMatch(both, { hasPrintedAbilityTiming: timing })).toBe(true);
      },
    );

    it('matches printed ability timing even when abilities are currently suppressed', () => {
      const suppressedPrintedMain = createTestCard({
        abilities: [{ id: 'printed-main', timing: 'activateMain', actions: [] }],
        abilitiesSuppressed: true,
        suppressedTimings: ['activateMain'],
      });

      expect(
        checkCardMatch(suppressedPrintedMain, { hasPrintedAbilityTiming: 'activateMain' }),
      ).toBe(true);
    });
  });

  describe('Field Restrictions', () => {
    it('should match targetField self', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'card' });
      G.playerField.frontLine[0] = card;

      expect(checkCardMatch(card, { targetField: 'self' }, { G, playerId: '0' })).toBe(true);
    });
  });

  describe('isRaided Restriction', () => {
    it('should match cards with Raid when hasRaid is true', () => {
      const raidCard = createTestCard({ raidTargets: ['SampleAU SampleAV'] });
      const nonRaidCard = createTestCard({ raidTargets: [] });

      expect(checkCardMatch(raidCard, { hasRaid: true })).toBe(true);
      expect(checkCardMatch(nonRaidCard, { hasRaid: true })).toBe(false);
    });

    it('should match cards without Raid when hasRaid is false', () => {
      const raidCard = createTestCard({ raidTargets: ['SampleAU SampleAV'] });
      const nonRaidCard = createTestCard({ raidTargets: [] });

      expect(checkCardMatch(nonRaidCard, { hasRaid: false })).toBe(true);
      expect(checkCardMatch(raidCard, { hasRaid: false })).toBe(false);
    });

    it('uses printed Raid keywords and structured targets, excluding temporary keywords', () => {
      const keywordRaid = createTestCard({
        keywords: { raid: { name: 'raid', value: 1 } },
        raidTargets: [],
      });
      const structuredRaid = createTestCard({
        raidTargets: [],
        raidTargetRestrictions: [{ anyOf: [{ name: 'Base' }] }],
      });
      const temporaryPermission = createTestCard({
        raidTargets: [],
        tempKeywords: { raid: { name: 'raid', value: 1 } },
      });

      expect(checkCardMatch(keywordRaid, { hasRaid: true })).toBe(true);
      expect(checkCardMatch(structuredRaid, { hasRaid: true })).toBe(true);
      expect(checkCardMatch(keywordRaid, { excludeRaid: true })).toBe(false);
      expect(checkCardMatch(temporaryPermission, { hasRaid: false })).toBe(true);
      expect(checkCardMatch(temporaryPermission, { excludeRaid: true })).toBe(true);
    });

    it('should match if isRaided is true and card is raided', () => {
      const card = createTestCard({ isRaided: true });
      expect(checkCardMatch(card, { isRaided: true })).toBe(true);
    });

    it('should match if isRaided is false and card is not raided', () => {
      const card = createTestCard({ isRaided: false });
      expect(checkCardMatch(card, { isRaided: false })).toBe(true);
    });

    it('should NOT match if isRaided is true but card is not raided', () => {
      const card = createTestCard({ isRaided: false });
      expect(checkCardMatch(card, { isRaided: true })).toBe(false);
    });

    it('should NOT match if isRaided is false but card is raided', () => {
      const card = createTestCard({ isRaided: true });
      expect(checkCardMatch(card, { isRaided: false })).toBe(false);
    });
  });

  describe('returnBaseToHand Restriction', () => {
    it('should match the correct base card if source is raided', () => {
      const G = createTestGameState();
      const baseCardId = 'base-123';
      const sourceCardId = 'source-456';

      const sourceCard = createTestCard({
        gameCardId: sourceCardId,
        isRaided: true,
        raidedCard: baseCardId,
      });
      const targetCard = createTestCard({ gameCardId: baseCardId });
      const otherCard = createTestCard({ gameCardId: 'other' });

      G.playerField.frontLine = [sourceCard];
      G.playerField.sidelined = [targetCard, otherCard];

      expect(checkCardMatch(targetCard, { returnBaseToHand: true }, { G, sourceCardId })).toBe(
        true,
      );
      expect(checkCardMatch(otherCard, { returnBaseToHand: true }, { G, sourceCardId })).toBe(
        false,
      );
    });

    it('should return false if source card is not raided', () => {
      const G = createTestGameState();
      const sourceCardId = 'source-456';
      const sourceCard = createTestCard({ gameCardId: sourceCardId, isRaided: false });
      const targetCard = createTestCard({ gameCardId: 'base' });

      G.playerField.frontLine = [sourceCard];

      expect(checkCardMatch(targetCard, { returnBaseToHand: true }, { G, sourceCardId })).toBe(
        false,
      );
    });
  });

  describe('matchesChosenCardProperties Restriction', () => {
    it('matches a candidate by name against the previously chosen reference card', () => {
      const G = createTestGameState();
      const reference = createTestCard({ gameCardId: 'reference', name: 'Mirror Mage' });
      const matchingCandidate = createTestCard({
        gameCardId: 'matching-candidate',
        name: 'Mirror Mage',
      });
      const otherCandidate = createTestCard({
        gameCardId: 'other-candidate',
        name: 'Different Mage',
      });

      G.playerField.frontLine = [reference];
      G.playerField.hand = [matchingCandidate, otherCandidate];
      G.activeResolution = {
        sourceCardId: 'source',
        playerId: '0',
        targetHistory: [['reference']],
      };

      expect(
        checkCardMatch(
          matchingCandidate,
          { matchesChosenCardProperties: ['name'] },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(
          otherCandidate,
          { matchesChosenCardProperties: ['name'] },
          { G, playerId: '0' },
        ),
      ).toBe(false);
    });

    it('fails when no chosen reference card is available', () => {
      const G = createTestGameState();
      const candidate = createTestCard({ gameCardId: 'candidate', name: 'Mirror Mage' });

      expect(
        checkCardMatch(candidate, { matchesChosenCardProperties: ['name'] }, { G, playerId: '0' }),
      ).toBe(false);
    });

    it('matches and excludes candidates by required energy while preserving exact values', () => {
      const G = createTestGameState();
      const reference = createTestCard({ gameCardId: 'reference', requiredEnergy: 3 });
      const matchingCandidate = createTestCard({ gameCardId: 'matching', requiredEnergy: 3 });
      const differentCandidate = createTestCard({ gameCardId: 'different', requiredEnergy: 2 });
      G.playerField.frontLine = [reference];
      G.playerField.hand = [matchingCandidate, differentCandidate];
      G.activeResolution = {
        sourceCardId: 'source',
        playerId: '0',
        targetHistory: [['reference']],
      };

      expect(
        checkCardMatch(
          matchingCandidate,
          { matchesChosenCardProperties: ['requiredEnergy'] },
          { G, playerId: '0' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(
          differentCandidate,
          { matchesChosenCardProperties: ['requiredEnergy'] },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          matchingCandidate,
          { excludesChosenCardProperties: ['requiredEnergy'] },
          { G, playerId: '0' },
        ),
      ).toBe(false);
    });

    it('excludes a candidate by exact name against the previously chosen reference card', () => {
      const G = createTestGameState();
      const reference = createTestCard({ gameCardId: 'reference', name: 'Mirror Mage' });
      const sameNameCandidate = createTestCard({
        gameCardId: 'same-name-candidate',
        name: 'Mirror Mage',
      });
      const differentNameCandidate = createTestCard({
        gameCardId: 'different-name-candidate',
        name: 'Different Mage',
      });

      G.playerField.frontLine = [reference];
      G.playerField.sidelined = [sameNameCandidate, differentNameCandidate];
      G.activeResolution = {
        sourceCardId: 'source',
        playerId: '0',
        targetHistory: [['reference']],
      };

      expect(
        checkCardMatch(
          sameNameCandidate,
          { excludesChosenCardProperties: ['name'] },
          { G, playerId: '0' },
        ),
      ).toBe(false);
      expect(
        checkCardMatch(
          differentNameCandidate,
          { excludesChosenCardProperties: ['name'] },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('compares the printed number of the prior selection, including alternate art', () => {
      const G = createTestGameState();
      const selected = createTestCard({
        gameCardId: 'prior-top',
        name: 'SampleEH SampleEI',
        cardNumber: 'UA36BT/MCR-1-011-ALT1',
      });
      const candidate = createTestCard({
        gameCardId: 'current',
        name: 'SampleEH SampleEI',
        cardNumber: 'UA36BT/MCR-1-012',
      });
      const sameNumber = createTestCard({ ...selected, gameCardId: 'copy', cardNumber: 'MCR/1-011' });
      G.playerField.sidelined = [selected];
      G.playerField.hand = [candidate, sameNumber];
      G.activeResolution = {
        sourceCardId: 'source',
        playerId: '0',
        targets: ['current'],
        targetHistory: [['prior-top'], ['current']],
      };
      const restriction: CardRestrictions = { excludesChosenCardProperties: ['cardNumber'] };
      expect(checkCardMatch(candidate, restriction, { G, playerId: '0' })).toBe(true);
      expect(checkCardMatch(sameNumber, restriction, { G, playerId: '0' })).toBe(false);
      expect(checkCardMatch(sameNumber, { matchesChosenCardProperties: ['cardNumber'] }, { G })).toBe(
        true,
      );
    });

    it('uses the previous history entry when the current action target is already recorded', () => {
      const G = createTestGameState();
      const reference = createTestCard({ gameCardId: 'reference', name: 'Mirror Mage' });
      const currentTarget = createTestCard({
        gameCardId: 'current-target',
        name: 'Different Mage',
      });

      G.playerField.frontLine = [reference];
      G.playerField.sidelined = [currentTarget];
      G.activeResolution = {
        sourceCardId: 'source',
        playerId: '0',
        targets: ['current-target'],
        targetHistory: [['reference'], ['current-target']],
      };

      expect(
        checkCardMatch(
          currentTarget,
          { excludesChosenCardProperties: ['name'] },
          { G, playerId: '0' },
        ),
      ).toBe(true);
    });

    it('fails chosen-card exclusions when no chosen reference card is available', () => {
      const G = createTestGameState();
      const candidate = createTestCard({ gameCardId: 'candidate', name: 'Mirror Mage' });

      expect(
        checkCardMatch(candidate, { excludesChosenCardProperties: ['name'] }, { G, playerId: '0' }),
      ).toBe(false);
    });
  });

  describe('matchesSourceCardProperties Restriction', () => {
    it('keeps an explicit candidate BP snapshot separate from the live source', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 3000, tempBP: 500 });
      const candidate = createTestCard({ gameCardId: 'candidate', power: 3500 });
      G.playerField.frontLine = [source];
      G.playerTwoField.frontLine = [candidate];
      const restrictions: CardRestrictions = { matchesSourceCardProperties: ['currentBp'] };
      const context = { G, playerId: '0', sourceCardId: source.gameCardId };

      expect(checkCardMatch(candidate, restrictions, context)).toBe(true);
      expect(checkCardMatch(candidate, restrictions, { ...context, effectivePower: 3000 })).toBe(
        false,
      );
      expect(checkCardMatch(candidate, restrictions, { ...context, sourceCardId: 'missing' })).toBe(
        false,
      );
    });

    it('matches a candidate by card number against the source card', () => {
      const G = createTestGameState();
      const source = createTestCard({
        gameCardId: 'source',
        cardNumber: 'UE09BT/FMA-1-079',
      });
      const matchingCandidate = createTestCard({
        gameCardId: 'matching-candidate',
        cardNumber: 'UE09BT/FMA-1-079',
      });
      const otherCandidate = createTestCard({
        gameCardId: 'other-candidate',
        cardNumber: 'UE09BT/FMA-1-080',
      });

      G.playerField.hand = [source];
      G.playerField.energyLine = [matchingCandidate, otherCandidate];

      expect(
        checkCardMatch(
          matchingCandidate,
          { matchesSourceCardProperties: ['cardNumber'] },
          { G, playerId: '0', sourceCardId: 'source' },
        ),
      ).toBe(true);
      expect(
        checkCardMatch(
          otherCandidate,
          { matchesSourceCardProperties: ['cardNumber'] },
          { G, playerId: '0', sourceCardId: 'source' },
        ),
      ).toBe(false);
    });

    it('fails when no source card is available', () => {
      const G = createTestGameState();
      const candidate = createTestCard({
        gameCardId: 'candidate',
        cardNumber: 'UE09BT/FMA-1-079',
      });

      expect(
        checkCardMatch(
          candidate,
          { matchesSourceCardProperties: ['cardNumber'] },
          { G, playerId: '0', sourceCardId: 'missing-source' },
        ),
      ).toBe(false);
    });
  });
});
