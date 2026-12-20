import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { lookAtTopDeckHandler } from '../../actions/lookAtTopDeck';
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

    expect(matchesRestrictions(changingTypeUnit, { type: 'event' }, { G, playerId: '0' })).toBe(false);
  });
});
