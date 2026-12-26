import { describe, expect, it, vi } from 'vitest';
import * as conditions from './conditions';
import { handleIteratingActions } from '../logic/pendingAbility/phases/iterateActions';
import { handlePlayLookedCardsStep } from '../../moves/deckOrdering/selection';
import type { CardRestrictions, PlayLookedCardsAction } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { lookAtTopDeckHandler } from '../../actions/lookAtTopDeck';
import { getMoveLookedCardsCandidateIds } from '../deckWindow/moveLookedCardsCandidates';
import { getDeckSelectionPropertyValues } from '../../queries/deckSelection';
import { playedThisTurnHandler } from '../conditions/historyCheck/handlers';
import { matchesPlayCostReduction } from './matchesPlayCostReduction';
import { matchesRestrictions } from './matchesRestrictions';

function commander024(gameCardId = 'commander-024') {
  return createTestCard({
    gameCardId,
    name: 'Commander',
    cardNumber: 'UE22BT/CSM-1-024',
    color: 'purple',
    type: 'character',
    isRaided: true,
    abilities: [
      {
        id: 'effective-event-type',
        timing: 'continuous',
        conditions: [{ type: 'isRaided' }, { type: 'zoneCheck', value: 'frontLine' }],
        actions: [
          {
            type: 'addEffectiveType',
            effectiveType: 'event',
            restrictions: {
              color: ['purple'],
              type: 'character',
              excludeName: 'Commander',
            },
            targetZones: ['hand', 'sidelined', 'removal'],
          },
        ],
      },
    ],
  });
}

function purpleCharacter(gameCardId: string, name = 'SampleAT') {
  return createTestCard({
    gameCardId,
    name,
    color: 'purple',
    type: 'character',
    apCost: 1,
    requiredEnergy: 0,
    energyGeneration: 0,
    abilities: [],
  });
}

function intrinsicSprite(gameCardId = 'sprite-001') {
  return createTestCard({
    gameCardId,
    name: 'Sprite',
    cardNumber: 'UE24BT/REZ-1-001',
    color: 'yellow',
    type: 'character',
    abilities: [
      {
        id: 'intrinsic-event-type',
        timing: 'continuous',
        actions: [
          {
            type: 'addEffectiveType',
            effectiveType: 'event',
            intrinsic: true,
            restrictions: { matchesSourceCardProperties: ['cardNumber'] },
            targetZones: [
              'frontLine',
              'energyLine',
              'hand',
              'deck',
              'sidelined',
              'removal',
              'life',
              'under',
            ],
          },
        ],
      },
    ],
  });
}

function stateWith(
  source: ReturnType<typeof commander024>,
  target: ReturnType<typeof purpleCharacter>,
  targetZone: 'hand' | 'sidelined' | 'removal' | 'frontLine',
) {
  return createTestGameState({
    playerField: createTestField({
      frontLine: targetZone === 'frontLine' ? [source, target] : [source],
      hand: targetZone === 'hand' ? [target] : [],
      sidelined: targetZone === 'sidelined' ? [target] : [],
      removal: targetZone === 'removal' ? [target] : [],
    }),
  });
}

describe('effective card type matching', () => {
  it.each(['deck', 'life'] as const)(
    'keeps intrinsic card type while looking at %s',
    (sourceZone) => {
      const source = intrinsicSprite();
      const G = createTestGameState({ playerField: createTestField({ [sourceZone]: [source] }) });
      G.activeResolution = { playerId: '0', sourceCardId: 'viewer', actionIndex: 0 };
      lookAtTopDeckHandler(
        G,
        { type: 'lookAtTopDeck', lookId: 'look', sourceZone, visibility: 'look', count: 1 },
        'viewer',
        '0',
      );

      expect(G.playerField[sourceZone]).toEqual([]);
      expect(matchesRestrictions(source, { type: 'event' }, { G, playerId: '0' })).toBe(true);
      expect(matchesRestrictions(source, { type: 'character' }, { G, playerId: '0' })).toBe(true);
    },
  );

  it('keeps intrinsic self type treatment active in every listed zone', () => {
    const zones = [
      'frontLine',
      'energyLine',
      'hand',
      'deck',
      'sidelined',
      'removal',
      'life',
    ] as const;

    for (const zone of zones) {
      const source = intrinsicSprite(`sprite-${zone}`);
      const G = createTestGameState({
        playerField: createTestField({
          frontLine: zone === 'frontLine' ? [source] : [],
          energyLine: zone === 'energyLine' ? [source] : [],
          hand: zone === 'hand' ? [source] : [],
          deck: zone === 'deck' ? [source] : [],
          sidelined: zone === 'sidelined' ? [source] : [],
          removal: zone === 'removal' ? [source] : [],
          life: zone === 'life' ? [source] : [],
        }),
      });

      expect(matchesRestrictions(source, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    }
  });

  it('keeps intrinsic self type treatment active for a card under a field card', () => {
    const source = intrinsicSprite('sprite-under');
    const parent = createTestCard({ gameCardId: 'parent', cardsUnder: [source] });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [parent] }) });

    expect(matchesRestrictions(source, { type: 'event' }, { G, playerId: '0' })).toBe(true);
  });

  it('does not activate ordinary continuous type auras from off-field sources', () => {
    const source = commander024();
    const target = purpleCharacter('off-field-target');
    const G = createTestGameState({
      playerField: createTestField({ hand: [target], sidelined: [source] }),
    });

    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });

  it('matches qualifying purple printed characters as events only in the listed zones', () => {
    const source = commander024();
    const fixtureAO = purpleCharacter('fixtureAO');
    const G = stateWith(source, fixtureAO, 'sidelined');

    expect(matchesRestrictions(fixtureAO, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    expect(fixtureAO.type).toBe('character');

    G.playerField.sidelined = [];
    G.playerField.frontLine.push(fixtureAO);
    expect(matchesRestrictions(fixtureAO, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });

  it('applies in hand, sideline, and removal, but not deck or life', () => {
    const source = commander024();
    const target = purpleCharacter('zone-target');
    const G = stateWith(source, target, 'hand');

    for (const zone of ['hand', 'sidelined', 'removal'] as const) {
      G.playerField.hand = zone === 'hand' ? [target] : [];
      G.playerField.sidelined = zone === 'sidelined' ? [target] : [];
      G.playerField.removal = zone === 'removal' ? [target] : [];
      expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    }

    G.playerField.removal = [];
    G.playerField.deck = [target];
    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(false);
    G.playerField.deck = [];
    G.playerField.life = [target];
    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });

  it('stops matching immediately when the continuous source de-Raids, moves, is suppressed, or leaves the field', () => {
    const source = commander024();
    const target = purpleCharacter('inactive-source-target');
    const G = stateWith(source, target, 'hand');
    const matchesEvent = () => matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' });

    expect(matchesEvent()).toBe(true);
    source.isRaided = false;
    expect(matchesEvent()).toBe(false);
    source.isRaided = true;
    G.playerField.frontLine = [];
    G.playerField.energyLine = [source];
    expect(matchesEvent()).toBe(false);
    G.playerField.energyLine = [];
    G.playerField.frontLine = [source];
    source.abilitiesSuppressed = true;
    expect(matchesEvent()).toBe(false);
    source.abilitiesSuppressed = false;
    G.playerField.frontLine = [];
    expect(matchesEvent()).toBe(false);
  });

  it('suppresses a printed effective type ability while retaining a granted one', () => {
    const source = commander024();
    const granted = {
      ...source.abilities[0]!,
      id: 'granted-effective-event-type',
    };
    source.tempAbilities = [granted];
    source.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    const target = purpleCharacter('suppression-target');
    const G = stateWith(source, target, 'hand');

    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    source.tempAbilities = [];
    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });
  it('keeps all Commander cards and non-qualifying cards out of the added event match', () => {
    const source = commander024();
    const commander = purpleCharacter('other-commander', 'Commander');
    const G = stateWith(source, commander, 'hand');

    expect(matchesRestrictions(commander, { type: 'event' }, { G, playerId: '0' })).toBe(false);

    const blueCharacter = createTestCard({ ...purpleCharacter('blue-character'), color: 'blue' });
    G.playerField.hand = [blueCharacter];
    expect(matchesRestrictions(blueCharacter, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });

  it('uses the original hand zone when consuming a matching next-play discount after normal character placement', () => {
    const source = commander024();
    const fixtureAO = purpleCharacter('fixtureAO');
    const G = stateWith(source, fixtureAO, 'frontLine');
    const effect = {
      type: 'playCostReduction' as const,
      reduction: { ap: 1 },
      restrictions: {
        type: 'event' as const,
        zones: ['hand' as const],
        excludeTriggerTypes: ['special' as const, 'final' as const],
      },
      sourceCardId: source.gameCardId,
      playerId: '0',
      duration: 'turn' as const,
      useLimit: 1,
      appliesTo: ['play' as const],
    };

    expect(matchesRestrictions(fixtureAO, { type: 'event' }, { G, playerId: '0' })).toBe(false);
    expect(matchesPlayCostReduction(G, fixtureAO, effect, '0', 'hand')).toBe(true);
  });
  it('applies a turn-scoped effective-type field effect only to its controller and listed zones', () => {
    const target = purpleCharacter('temporary-target');
    const opponentTarget = purpleCharacter('opponent-temporary-target');
    const G = createTestGameState({
      playerField: createTestField({ hand: [target] }),
      playerTwoField: createTestField({ hand: [opponentTarget] }),
      fieldEffects: [
        {
          type: 'effectiveCardType',
          effectiveType: 'event',
          restrictions: { color: ['purple'], type: 'character', excludeName: 'Commander' },
          targetZones: [
            'hand',
            'sidelined',
            'removal',
            'frontLine',
            'energyLine',
            'deck',
            'life',
            'under',
          ],
          sourceCardId: 'movie-date',
          playerId: '0',
          duration: 'turn',
        },
      ],
    });

    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    expect(matchesRestrictions(opponentTarget, { type: 'event' }, { G, playerId: '1' })).toBe(
      false,
    );

    G.fieldEffects = [];
    expect(matchesRestrictions(target, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });

  it('does not recurse through unrelated continuous history conditions', () => {
    const changingTypeUnit = createTestCard({
      gameCardId: 'changingTypeUnit',
      type: 'character',
      abilities: [
        {
          id: 'event-history-buff',
          timing: 'continuous',
          conditions: [
            {
              type: 'historyCheck',
              value: 'playedThisTurn',
              restrictions: { type: 'event' },
            },
          ],
          actions: [{ type: 'gainKeyword', target: 'self', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [changingTypeUnit] }),
    });
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: changingTypeUnit.gameCardId,
      playerId: '0',
      cardType: 'character',
      zone: 'frontLine',
    });

    expect(matchesRestrictions(changingTypeUnit, { type: 'event' }, { G, playerId: '0' })).toBe(
      false,
    );
  });

  it('scopes abilitySourceRestrictions to matching evaluating ability sources across restrictions, play cost reduction, deck windows, and history checks', () => {
    const promoTornado = createTestCard({
      gameCardId: 'promo-tornado',
      name: 'Terrible Tornado',
      cardNumber: 'UAPR/OPM-P-001',
      color: 'yellow',
      type: 'character',
      abilities: [
        {
          id: 'UAPR/OPM-P-001-continuous-event-or-character',
          timing: 'continuous',
          conditions: [{ type: 'duringYourTurn' }, { type: 'zoneCheck', value: 'frontLine' }],
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              abilitySourceRestrictions: {
                targetField: 'self',
                color: ['yellow'],
                name: ['Terrible Tornado', 'Hellish Blizzard'],
              },
              restrictions: { type: 'character' },
              targetZones: [
                'frontLine',
                'energyLine',
                'hand',
                'deck',
                'sidelined',
                'removal',
                'life',
                'under',
              ],
            },
          ],
        },
      ],
    });
    const raidTornado = createTestCard({
      gameCardId: 'raid-tornado',
      name: 'Terrible Tornado',
      color: 'yellow',
      type: 'character',
    });
    const blizzard = createTestCard({
      gameCardId: 'blizzard',
      name: 'Hellish Blizzard',
      color: 'yellow',
      type: 'character',
    });
    const genos = createTestCard({
      gameCardId: 'genos',
      name: 'Genos',
      color: 'yellow',
      type: 'character',
    });
    const redTornado = createTestCard({
      gameCardId: 'red-tornado',
      name: 'Terrible Tornado',
      color: 'red',
      type: 'character',
    });
    const handChar = createTestCard({
      gameCardId: 'hand-char',
      name: 'Saitama',
      color: 'yellow',
      type: 'character',
    });
    const deckChar = createTestCard({
      gameCardId: 'deck-char',
      name: 'King',
      color: 'yellow',
      type: 'character',
    });

    const G = createTestGameState({
      playerId: '0',
      turnPlayerId: '0',
      playerField: createTestField({
        frontLine: [promoTornado, raidTornado, blizzard, genos],
        energyLine: [redTornado],
        hand: [handChar],
        deck: [deckChar],
      }),
    });

    // Matching yellow Terrible Tornado / Hellish Blizzard observe character as event.
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: raidTornado.gameCardId },
      ),
    ).toBe(true);
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: blizzard.gameCardId },
      ),
    ).toBe(true);

    // Non-matching sources (Genos, non-yellow Terrible Tornado, or missing sourceCardId) do not.
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: genos.gameCardId },
      ),
    ).toBe(false);
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: redTornado.gameCardId },
      ),
    ).toBe(false);
    expect(matchesRestrictions(handChar, { type: 'event' }, { G, playerId: '0' })).toBe(false);

    // Play cost reduction scoped to its sourceCardId works for raidTornado but not Genos.
    const tornadoDiscount = {
      type: 'playCostReduction' as const,
      sourceCardId: raidTornado.gameCardId,
      playerId: '0',
      reduction: { ap: 1 },
      restrictions: { type: 'event' as const, zones: ['hand' as const] },
      duration: 'turn' as const,
    };
    const genosDiscount = { ...tornadoDiscount, sourceCardId: genos.gameCardId };
    expect(matchesPlayCostReduction(G, handChar, tornadoDiscount, '0', 'hand')).toBe(true);
    expect(matchesPlayCostReduction(G, handChar, genosDiscount, '0', 'hand')).toBe(false);

    // Deck window candidate filtering and selectionSlots respect active.sourceCardId.
    G.activeResolution = {
      playerId: '0',
      turnPlayerId: '0',
      sourceCardId: blizzard.gameCardId,
      actionIndex: 0,
    };
    lookAtTopDeckHandler(
      G,
      { type: 'lookAtTopDeck', lookId: 'look-1', visibility: 'look', count: 1 },
      blizzard.gameCardId,
      '0',
    );
    const slotAction = {
      type: 'moveLookedCards' as const,
      lookId: 'look-1',
      destination: 'hand' as const,
      selectionMin: 0,
      selectionMax: 1,
      restrictions: { type: 'event' as const },
      selectionSlots: [{ type: 'event' }, { type: 'site' }] as [
        { type: 'event' },
        { type: 'site' },
      ],
    };
    expect(getMoveLookedCardsCandidateIds(G, G.activeResolution, slotAction, '0')).toEqual([
      deckChar.gameCardId,
    ]);
    expect(
      getDeckSelectionPropertyValues(
        [deckChar],
        { min: 0, max: 1, selectionSlots: slotAction.selectionSlots },
        G,
        '0',
        blizzard.gameCardId,
      ).matchingSlots,
    ).toEqual({ [deckChar.gameCardId]: [0] });

    G.activeResolution.sourceCardId = genos.gameCardId;
    expect(getMoveLookedCardsCandidateIds(G, G.activeResolution, slotAction, '0')).toEqual([]);
    expect(
      getDeckSelectionPropertyValues(
        [deckChar],
        { min: 0, max: 1, selectionSlots: slotAction.selectionSlots },
        G,
        '0',
        genos.gameCardId,
      ).matchingSlots,
    ).toEqual({ [deckChar.gameCardId]: [] });

    // playedThisTurn historyCheck respects scope across direct type, anyOf, and snapshot unique-name counts.
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: genos.gameCardId,
      playerId: '0',
      cardType: 'character',
      zone: 'frontLine',
      cardSnapshot: {
        cardNumber: genos.cardNumber,
        name: genos.name,
        type: 'character',
        affinities: genos.affinities,
      },
    });
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event' },
        },
        raidTornado.gameCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { anyOf: [{ type: 'event' }, { type: 'site' }] },
        },
        raidTornado.gameCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event', uniqueProperty: 'name' },
        },
        raidTornado.gameCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event', uniqueProperty: 'name' },
        },
        genos.gameCardId,
        '0',
      ),
    ).toBe(false);

    // Turn timing checks actual turn owner (activeResolution.turnPlayerId and G.turnPlayerId),
    // never mutating G.playerId seat ownership, and fails closed when turn owner is unknown.
    G.activeResolution.turnPlayerId = '1';
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: raidTornado.gameCardId },
      ),
    ).toBe(false);

    G.activeResolution = undefined;
    G.turnPlayerId = '1';
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: raidTornado.gameCardId },
      ),
    ).toBe(false);

    G.turnPlayerId = undefined;
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: raidTornado.gameCardId },
      ),
    ).toBe(false);

    G.turnPlayerId = '0';
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: raidTornado.gameCardId },
      ),
    ).toBe(true);

    // Mixed root + anyOf types match against the same played card's combined type set.
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'character', anyOf: [{ type: 'event' }] },
        },
        raidTornado.gameCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event', anyOf: [{ type: 'character' }], uniqueProperty: 'name' },
        },
        raidTornado.gameCardId,
        '0',
      ),
    ).toBe(true);
  });

  it('enforces abilitySourceRestrictions.zones and avoids recursion on unscoped history-gated providers', () => {
    const zoneScopedProvider = createTestCard({
      gameCardId: 'zone-scoped-provider',
      name: 'Terrible Tornado',
      color: 'yellow',
      type: 'character',
      abilities: [
        {
          id: 'zone-scoped-event',
          timing: 'continuous',
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              abilitySourceRestrictions: {
                targetField: 'self',
                name: 'Hellish Blizzard',
                zones: ['frontLine'],
              },
              restrictions: { type: 'character' },
              targetZones: ['hand', 'frontLine'],
            },
          ],
        },
      ],
    });
    const unscopedRecursiveProvider = createTestCard({
      gameCardId: 'unscoped-recursive-provider',
      name: 'Recursive Provider',
      color: 'yellow',
      type: 'character',
      abilities: [
        {
          id: 'unscoped-history-gated',
          timing: 'continuous',
          conditions: [
            {
              type: 'historyCheck',
              value: 'playedThisTurn',
              restrictions: { type: 'event' },
            },
          ],
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              restrictions: { type: 'character' },
              targetZones: ['frontLine'],
            },
          ],
        },
      ],
    });
    const frontBlizzard = createTestCard({
      gameCardId: 'front-blizzard',
      name: 'Hellish Blizzard',
      color: 'yellow',
      type: 'character',
    });
    const sidelinedBlizzard = createTestCard({
      gameCardId: 'sidelined-blizzard',
      name: 'Hellish Blizzard',
      color: 'yellow',
      type: 'character',
    });
    const handChar = createTestCard({
      gameCardId: 'hand-char-zone-test',
      name: 'Genos',
      color: 'yellow',
      type: 'character',
    });

    const G = createTestGameState({
      playerId: '0',
      turnPlayerId: '0',
      playerField: createTestField({
        frontLine: [zoneScopedProvider, unscopedRecursiveProvider, frontBlizzard],
        sidelined: [sidelinedBlizzard],
        hand: [handChar],
      }),
    });

    // Zone-scoped provider matches Hellish Blizzard on frontLine, not in sidelined.
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: frontBlizzard.gameCardId },
      ),
    ).toBe(true);
    expect(
      matchesRestrictions(
        handChar,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: sidelinedBlizzard.gameCardId },
      ),
    ).toBe(false);

    // Unscoped history-gated provider does not recurse when playedThisTurn checks scoped types.
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: frontBlizzard.gameCardId,
      playerId: '0',
      cardType: 'character',
      zone: 'frontLine',
    });
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event' },
        },
        sidelinedBlizzard.gameCardId,
        '0',
      ),
    ).toBe(false);
    expect(
      playedThisTurnHandler(
        G,
        {
          type: 'historyCheck',
          value: 'playedThisTurn',
          restrictions: { type: 'event' },
        },
        frontBlizzard.gameCardId,
        '0',
      ),
    ).toBe(true);
  });
  it.each(['Observer', 'Provider'])('bounds history recursion for scope %s', (name) => {
    const gate = {
      type: 'historyCheck' as const,
      value: 'playedThisTurn' as const,
      restrictions: { type: 'event' as const },
    };
    const provider = createTestCard({
      gameCardId: 'provider',
      name: 'Provider',
      abilities: [
        {
          id: 'history-grant',
          timing: 'continuous',
          conditions: [gate],
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              restrictions: { type: 'character' },
              abilitySourceRestrictions: { name },
              targetZones: ['hand'],
            },
          ],
        },
      ],
    });
    const observer = createTestCard({ gameCardId: 'observer', name: 'Observer' });
    const cards = Array.from({ length: 6 }, (_, i) =>
      createTestCard({ gameCardId: String(i), type: 'character' }),
    );
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider, observer], sidelined: cards }),
    });
    for (const card of cards) {
      G.turnHistory.events.push({
        type: 'playedCard',
        cardId: card.gameCardId,
        playerId: '0',
        cardType: 'character',
        zone: 'sidelined',
        originalSourceZone: 'hand',
      });
    }
    const spy = vi.spyOn(conditions, 'conditionsMet');
    try {
      expect(playedThisTurnHandler(G, gate, observer.gameCardId, '0')).toBe(false);
      const calls = () => spy.mock.calls.filter(([, item]) => item.conditions?.[0] === gate).length;
      expect(calls()).toBe(name === 'Observer' ? cards.length : 0);
      if (name === 'Provider') {
        expect(playedThisTurnHandler(G, gate, provider.gameCardId, '0')).toBe(false);
        expect(calls()).toBe(cards.length);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it.each(['hand', 'frontLine'] as const)(
    'checks %s grants at play origin and branch zones live',
    (zone) => {
      const source = createTestCard({ gameCardId: 'observer', name: 'Observer' });
      const card = createTestCard({ gameCardId: 'played', type: 'character' });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [source], sidelined: [card] }),
        fieldEffects: [
          {
            type: 'effectiveCardType',
            effectiveType: 'event',
            targetZones: [zone],
            restrictions: { type: 'character' },
            abilitySourceRestrictions: { name: 'Observer' },
            sourceCardId: source.gameCardId,
            playerId: '0',
            duration: 'turn',
          },
        ],
      });
      G.turnHistory.events.push({
        type: 'playedCard',
        cardId: card.gameCardId,
        playerId: '0',
        cardType: 'character',
        zone: 'frontLine',
        originalSourceZone: 'hand',
        cardSnapshot: {
          name: card.name,
          type: card.type,
          cardNumber: card.cardNumber,
          affinities: card.affinities,
        },
      });
      const matches = (restrictions: CardRestrictions) =>
        playedThisTurnHandler(
          G,
          { type: 'historyCheck', value: 'playedThisTurn', restrictions },
          source.gameCardId,
          '0',
        );
      expect(matches({ anyOf: [{ type: 'character', zones: ['frontLine'] }] })).toBe(false);
      expect(matches({ anyOf: [{ type: 'character', zones: ['sidelined'] }] })).toBe(true);
      expect(matches({ type: 'character', anyOf: [{ type: 'event', zones: ['frontLine'] }] })).toBe(
        false,
      );
      expect(matches({ type: 'character', anyOf: [{ type: 'event', zones: ['sidelined'] }] })).toBe(
        zone === 'hand',
      );
      expect(matches({ type: 'event', uniqueProperty: 'name' })).toBe(zone === 'hand');
      expect(
        matches({ uniqueProperty: 'name', anyOf: [{ type: 'event', zones: ['sidelined'] }] }),
      ).toBe(zone === 'hand');
      expect(
        matches({ uniqueProperty: 'name', anyOf: [{ type: 'event', zones: ['frontLine'] }] }),
      ).toBe(false);
    },
  );

  it.each(['Hellish Blizzard', 'Genos'])(
    'checks %s before offering a looked card for play',
    (name) => {
      const source = createTestCard({ gameCardId: 'source', name });
      const card = createTestCard({ gameCardId: 'looked', type: 'character' });
      const action: PlayLookedCardsAction = {
        type: 'playLookedCards',
        lookId: 'look',
        selectionMin: 0,
        selectionMax: 1,
        restrictions: { type: 'event' },
      };
      const pending = {
        playerId: '0',
        sourceCardId: source.gameCardId,
        ability: { id: 'play', timing: 'onPlayed' as const, actions: [action] },
      };
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [source], deck: [card] }),
        pendingAbilities: [pending],
        activeResolution: { ...pending, actionIndex: 0, phase: 'ITERATING_ACTIONS' },
        fieldEffects: [
          {
            type: 'effectiveCardType',
            effectiveType: 'event',
            targetZones: ['deck'],
            restrictions: { type: 'character' },
            abilitySourceRestrictions: { name: 'Hellish Blizzard' },
            sourceCardId: source.gameCardId,
            playerId: '0',
            duration: 'turn',
          },
        ],
      });
      lookAtTopDeckHandler(
        G,
        { type: 'lookAtTopDeck', lookId: 'look', visibility: 'look', count: 1 },
        source.gameCardId,
        '0',
      );
      const result = handleIteratingActions(G, pending, '0', 0);
      if (name === 'Genos') {
        expect(G.activeResolution?.validTargets ?? []).toEqual([]);
        expect(G.pendingPlayCard).toBeFalsy();
        return;
      }
      expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'orderDeckCards' });
      expect(G.activeResolution?.validTargets).toEqual([card.gameCardId]);
      expect(
        handlePlayLookedCardsStep(G, '0', G.activeResolution!, action, [card.gameCardId]),
      ).toEqual({ selectionCount: 1 });
      expect(G.pendingPlayCard?.cardId).toBe(card.gameCardId);
    },
  );
  it('allows an action condition to depend on an independent grant in the same ability', () => {
    const grant = {
      type: 'addEffectiveType' as const,
      effectiveType: 'event' as const,
      abilitySourceRestrictions: { name: 'Observer' },
    };
    const source = createTestCard({
      gameCardId: 'observer',
      name: 'Observer',
      abilities: [
        {
          id: 'two-grants',
          timing: 'continuous',
          actions: [
            { ...grant, targetZones: ['hand'], restrictions: { name: 'Alpha' } },
            {
              ...grant,
              targetZones: ['hand'],
              restrictions: { name: 'Beta' },
              conditions: [
                {
                  type: 'historyCheck',
                  value: 'playedThisTurn',
                  restrictions: { type: 'event', name: 'Alpha' },
                },
              ],
            },
          ],
        },
      ],
    });
    const alpha = createTestCard({ gameCardId: 'alpha', name: 'Alpha', type: 'character' });
    const beta = createTestCard({ gameCardId: 'beta', name: 'Beta', type: 'character' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [source, alpha], hand: [beta] }),
    });
    const matches = () =>
      matchesRestrictions(
        beta,
        { type: 'event' },
        { G, playerId: '0', sourceCardId: source.gameCardId },
      );
    expect(matches()).toBe(false);
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: alpha.gameCardId,
      playerId: '0',
      cardType: 'character',
      zone: 'frontLine',
      originalSourceZone: 'hand',
    });
    expect(matches()).toBe(true);
  });

  it.each(['duringYourTurn', 'duringOpponentsTurn'] as const)(
    'checks %s timing outside resolution',
    (timing) => {
      const source = createTestCard({
        gameCardId: 'observer',
        name: 'Observer',
        abilities: [
          {
            id: 'timed-grant',
            timing,
            actions: [
              {
                type: 'addEffectiveType',
                effectiveType: 'event',
                targetZones: ['hand'],
                restrictions: { type: 'character' },
                abilitySourceRestrictions: { name: 'Observer' },
              },
            ],
          },
        ],
      });
      const card = createTestCard({ gameCardId: 'target', type: 'character' });
      const G = createTestGameState({
        playerId: '0',
        turnPlayerId: '0',
        playerField: createTestField({ frontLine: [source], hand: [card] }),
      });
      const matches = () =>
        matchesRestrictions(
          card,
          { type: 'event' },
          { G, playerId: '0', sourceCardId: source.gameCardId },
        );
      expect(matches()).toBe(timing === 'duringYourTurn');
      G.turnPlayerId = '1';
      expect(matches()).toBe(timing === 'duringOpponentsTurn');
    },
  );
});
