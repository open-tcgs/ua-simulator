import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import type { PlayedCardEvent } from '../../../types/gameEvent/playedCard';
import { PlayedCardEventSchema } from '../../../types/gameEvent/playedCard';
import { historyCheckHandler } from './historyCheck';
import type { ConditionBranch } from './types';

function played(overrides: Partial<PlayedCardEvent> = {}): PlayedCardEvent {
  return {
    type: 'playedCard',
    cardId: 'played',
    zone: 'frontLine',
    playerId: '0',
    cardType: 'character',
    isRaid: false,
    provenance: { category: 'ability', sourceCardId: 'source', sourcePlayerId: '0' },
    cardSnapshot: { cardNumber: 'TEST-001', name: 'Mentor', type: 'character' },
    ...overrides,
  };
}

const abilityPlay = {
  type: 'historyCheck',
  value: 'abilityPlayedOrRaidedCharacterThisTurn',
} as const;
const namedRaid: ConditionBranch<'historyCheck'> = {
  type: 'historyCheck',
  value: 'completedRaidThisTurn',
  sourceRestrictions: { name: ['Apprentice', 'Mentor'] },
};

const phaseRaid: ConditionBranch<'historyCheck'> = {
  type: 'historyCheck',
  value: 'completedRaidThisTurn',
  phase: 'attack',
};

describe('completed play and Raid history', () => {
  const distinctHilltopCondition: ConditionBranch<'historyCheck'> = {
    type: 'historyCheck',
    value: 'playedThisTurn',
    operator: '>=',
    count: 3,
    restrictions: {
      affinity: 'Team Hilltop Lodge',
      uniqueProperty: 'name',
    },
  };

  it('counts distinct play-time names even when duplicate events use different card ids', () => {
    const G = createTestGameState();
    G.turnHistory.events = [
      played({
        cardId: 'fixtureBM-1',
        cardSnapshot: {
          cardNumber: 'QAO-027',
          name: 'SampleBT SampleBU',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
      played({
        cardId: 'fixtureBM-2',
        cardSnapshot: {
          cardNumber: 'QAO-028',
          name: 'SampleBT SampleBU',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
      played({
        cardId: 'fixtureEI',
        cardSnapshot: {
          cardNumber: 'QAO-032',
          name: 'SampleEZ SampleFA',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
    ];

    expect(historyCheckHandler(G, distinctHilltopCondition, 'observer', '0')).toBe(false);
  });

  it('uses captured affinity and name after played cards leave live lookup', () => {
    const G = createTestGameState();
    G.turnHistory.events = ['SampleBT SampleBU', 'SampleEZ SampleFA', 'Tsuruno SampleFB'].map((name, index) =>
      played({
        cardId: `played-${index}`,
        cardSnapshot: {
          cardNumber: `MMM-${index}`,
          name,
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
    );

    expect(historyCheckHandler(G, distinctHilltopCondition, 'observer', '0')).toBe(true);
  });

  it('preserves raw event counting when uniqueProperty is absent', () => {
    const G = createTestGameState();
    for (const cardId of ['copy-1', 'copy-2', 'copy-3']) {
      G.playerField.frontLine.push(
        createTestCard({
          gameCardId: cardId,
          name: 'SampleBT SampleBU',
          affinities: 'Team Hilltop Lodge',
        }),
      );
    }
    G.turnHistory.events = [
      played({
        cardId: 'copy-1',
        cardSnapshot: {
          cardNumber: 'QAO-027',
          name: 'SampleBT SampleBU',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
      played({
        cardId: 'copy-2',
        cardSnapshot: {
          cardNumber: 'QAO-028',
          name: 'SampleBT SampleBU',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
      played({
        cardId: 'copy-3',
        cardSnapshot: {
          cardNumber: 'QAO-029',
          name: 'SampleBT SampleBU',
          type: 'character',
          affinities: 'Team Hilltop Lodge',
        },
      }),
    ];

    expect(
      historyCheckHandler(
        G,
        { ...distinctHilltopCondition, restrictions: { affinity: 'Team Hilltop Lodge' } },
        'observer',
        '0',
      ),
    ).toBe(true);
  });

  it.each([false, true])(
    'counts a successful controller ability play (Raid=%s) after the card disappears',
    (isRaid) => {
      const G = createTestGameState();
      G.turnHistory.events = [played({ isRaid })];
      expect(historyCheckHandler(G, abilityPlay, 'observer', '0')).toBe(true);
      expect(historyCheckHandler(G, abilityPlay, 'observer', '1')).toBe(false);
    },
  );

  it.each([false, true])('does not count a rule play (Raid=%s) as an ability play', (isRaid) => {
    const G = createTestGameState();
    G.turnHistory.events = [
      played({ isRaid, provenance: { category: 'rule', sourcePlayerId: '0' } }),
    ];
    expect(historyCheckHandler(G, abilityPlay, 'observer', '0')).toBe(false);
  });

  it.each(['1', undefined])(
    'does not credit an opponent or unknown ability actor (%s)',
    (sourcePlayerId) => {
      const G = createTestGameState();
      G.turnHistory.events = [played({ provenance: { category: 'ability', sourcePlayerId } })];
      expect(historyCheckHandler(G, abilityPlay, 'observer', '0')).toBe(false);
    },
  );

  it('does not count site plays or an opponent controlled character', () => {
    const G = createTestGameState();
    G.turnHistory.events = [played({ cardType: 'site', cardSnapshot: undefined })];
    expect(historyCheckHandler(G, abilityPlay, 'observer', '0')).toBe(false);
    G.turnHistory.events = [played({ playerId: '1' })];
    expect(historyCheckHandler(G, abilityPlay, 'observer', '0')).toBe(false);
  });

  it.each(['Apprentice', 'Mentor'])(
    'recognizes a completed normal Raid by %s from its snapshot',
    (name) => {
      const G = createTestGameState();
      G.turnHistory.events = [
        played({
          isRaid: true,
          provenance: { category: 'rule' },
          cardSnapshot: { cardNumber: 'TEST-001', name, type: 'character' },
        }),
      ];
      expect(historyCheckHandler(G, namedRaid, 'observer', '0')).toBe(true);
    },
  );

  it('matches aliases captured at completion without relying on the live card', () => {
    const G = createTestGameState();
    G.turnHistory.events = [
      played({
        isRaid: true,
        cardSnapshot: {
          cardNumber: 'TEST-001',
          name: 'Other',
          aliases: ['Mentor'],
          type: 'character',
        },
      }),
    ];
    expect(historyCheckHandler(G, namedRaid, 'observer', '0')).toBe(true);
  });

  it('rejects another name, ordinary play, opponent Raid, and a trigger activation without successful Raid', () => {
    const G = createTestGameState();
    for (const event of [
      played({
        isRaid: true,
        cardSnapshot: { cardNumber: 'TEST-001', name: 'SampleAZ', type: 'character' },
      }),
      played(),
      played({ isRaid: true, playerId: '1' }),
    ]) {
      G.turnHistory.events = [event];
      expect(historyCheckHandler(G, namedRaid, 'observer', '0')).toBe(false);
    }
    G.turnHistory.events = [];
    expect(historyCheckHandler(G, namedRaid, 'observer', '0')).toBe(false);
  });

  it('treats disabled instance exclusion like an unfiltered free Raid', () => {
    const G = createTestGameState();
    const freeRaid: ConditionBranch<'historyCheck'> = {
      type: 'historyCheck',
      value: 'completedRaidThisTurn',
      apCostPaid: 0,
    };
    const unrestricted = { ...freeRaid, sourceRestrictions: { excludeSource: false } };
    G.turnHistory.events = [played({ cardId: 'raid', isRaid: true, apCostPaid: 0 })];
    for (const source of ['raid', 'observer']) {
      expect(historyCheckHandler(G, freeRaid, source, '0')).toBe(true);
      expect(historyCheckHandler(G, unrestricted, source, '0')).toBe(true);
    }
  });

  it('compares recorded IDs without requiring a snapshot or a live card', () => {
    const G = createTestGameState();
    const otherRaid: ConditionBranch<'historyCheck'> = {
      ...namedRaid,
      sourceRestrictions: { excludeSource: true },
    };
    G.turnHistory.events = [played({ cardId: 'gone', isRaid: true, cardSnapshot: undefined })];
    expect(historyCheckHandler(G, otherRaid, 'observer', '0')).toBe(true);
    expect(historyCheckHandler(G, otherRaid, 'gone', '0')).toBe(false);
    expect(historyCheckHandler(G, namedRaid, 'observer', '0')).toBe(false);
  });

  it('matches payment and another instance on the same completed Raid, from any zone', () => {
    const G = createTestGameState();
    const freeRaid: ConditionBranch<'historyCheck'> = {
      ...namedRaid,
      apCostPaid: 0,
      sourceRestrictions: { name: 'Mentor', excludeSource: true },
    };
    G.turnHistory.events = [
      played({ isRaid: true, apCostPaid: 1 }),
      played({ apCostPaid: 0 }),
      played({ isRaid: true, apCostPaid: 0, playerId: '1' }),
      played({ isRaid: true, apCostPaid: 0, cardId: 'observer' }),
      played({
        isRaid: true,
        apCostPaid: 0,
        cardSnapshot: { cardNumber: 'TEST-002', name: 'Other', type: 'character' },
      }),
      played({ isRaid: true }),
    ];
    expect(historyCheckHandler(G, freeRaid, 'observer', '0')).toBe(false);
    expect(historyCheckHandler(G, { ...freeRaid, apCostPaid: 1 }, 'observer', '0')).toBe(true);
    G.turnHistory.events.push(played({ isRaid: true, originalSourceZone: 'hand', apCostPaid: 0 }));
    expect(historyCheckHandler(G, { ...freeRaid, operator: '==', count: 1 }, 'observer', '0')).toBe(
      true,
    );
    G.turnHistory.events.push(played({ isRaid: true, originalSourceZone: 'life', apCostPaid: 0 }));
    expect(historyCheckHandler(G, { ...freeRaid, operator: '==', count: 2 }, 'observer', '0')).toBe(
      true,
    );
  });

  it('filters completed Raid by its captured completion phase and fails closed when absent', () => {
    const G = createTestGameState();
    G.turnHistory.events = [played({ isRaid: true, phase: 'main' })];
    expect(historyCheckHandler(G, phaseRaid, 'observer', '0')).toBe(false);
    G.turnHistory.events = [played({ isRaid: true, phase: 'attack' })];
    expect(historyCheckHandler(G, phaseRaid, 'observer', '0')).toBe(true);
    G.turnHistory.events = [played({ isRaid: true })];
    expect(historyCheckHandler(G, phaseRaid, 'observer', '0')).toBe(false);
  });

  it('binds ability-play history to the exact character instance', () => {
    const G = createTestGameState();
    const condition: ConditionBranch<'historyCheck'> = {
      type: 'historyCheck',
      value: 'abilityPlayedExactInstanceThisTurn',
    };
    G.turnHistory.events = [played({ cardId: 'other' })];
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(false);
    G.turnHistory.events = [played({ cardId: 'source' })];
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(true);
    G.turnHistory.events = [
      played({ cardId: 'source', isRaid: true, provenance: { category: 'rule' } }),
    ];
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(false);
  });

  it('counts repeated plays of one source across the turn even with a trigger context', () => {
    const G = createTestGameState();
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'source' }));
    const condition: ConditionBranch<'historyCheck'> = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'deck',
      restrictions: { cardId: 'source' },
      count: 2,
    };
    G.turnHistory.events = [
      played({ cardId: 'source', originalSourceZone: 'deck' }),
      played({ cardId: 'source', originalSourceZone: 'deck' }),
    ];
    const context = { playerId: '0', triggeringCardId: 'source', playedCardOccurrence: 1 };
    expect(historyCheckHandler(G, condition, 'source', '0', context)).toBe(true);
    expect(
      historyCheckHandler(G, { ...condition, countMode: 'sourcePlay' }, 'source', '0', context),
    ).toBe(false);
  });

  it.each(['deck', 'hand'] as const)(
    'checks source origin for each play, starting in %s',
    (first) => {
      const G = createTestGameState();
      G.playerField.frontLine.push(createTestCard({ gameCardId: 'source' }));
      const condition: ConditionBranch<'historyCheck'> = {
        type: 'historyCheck',
        value: 'playedThisTurn',
        countMode: 'sourcePlay',
        from: 'deck',
        restrictions: { cardId: 'source' },
      };
      // Both plays are caused by abilities. Only the recorded origin distinguishes them.
      G.turnHistory.events = [
        played({ cardId: 'source', originalSourceZone: first }),
        played({ cardId: 'other', originalSourceZone: 'deck' }),
        played({ cardId: 'source', originalSourceZone: first === 'deck' ? 'hand' : 'deck' }),
      ];
      const check = (playedCardOccurrence: number) =>
        historyCheckHandler(G, condition, 'source', '0', {
          playerId: '0',
          triggeringCardId: 'source',
          playedCardOccurrence,
        });
      expect(check(0)).toBe(first === 'deck');
      expect(check(1)).toBe(false);
      expect(check(2)).toBe(first === 'hand');
      expect(check(3)).toBe(false);
      expect(historyCheckHandler(G, condition, 'source', '0')).toBe(false);
    },
  );

  it('uses the triggering play occurrence when an instance is played more than once', () => {
    const G = createTestGameState();
    const condition: ConditionBranch<'historyCheck'> = {
      type: 'historyCheck',
      value: 'abilityPlayedExactInstanceThisTurn',
    };
    const context = { playerId: '0', triggeringCardId: 'source' };
    G.turnHistory.events = [
      played({ cardId: 'source' }),
      played({ cardId: 'source', provenance: { category: 'rule' } }),
      played({ cardId: 'other' }),
    ];

    expect(
      historyCheckHandler(G, condition, 'source', '0', { ...context, playedCardOccurrence: 0 }),
    ).toBe(true);
    expect(
      historyCheckHandler(G, condition, 'source', '0', { ...context, playedCardOccurrence: 1 }),
    ).toBe(false);
    expect(
      historyCheckHandler(G, condition, 'source', '0', { ...context, playedCardOccurrence: 2 }),
    ).toBe(false);
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(true);
  });

  it('fails closed for snapshot restrictions not represented by the event', () => {
    const G = createTestGameState();
    G.turnHistory.events = [played({ isRaid: true })];
    expect(
      historyCheckHandler(
        G,
        {
          ...namedRaid,
          sourceRestrictions: { name: 'Mentor', energyMin: 99 },
        },
        'observer',
        '0',
      ),
    ).toBe(false);
  });

  it('preserves legacy events while validating new provenance and identity fields', () => {
    expect(PlayedCardEventSchema.safeParse(played()).success).toBe(true);
    expect(
      PlayedCardEventSchema.safeParse({
        type: 'playedCard',
        cardId: 'old',
        zone: 'frontLine',
        playerId: '0',
        cardType: 'character',
      }).success,
    ).toBe(true);
    expect(
      PlayedCardEventSchema.safeParse(
        played({ provenance: { category: 'ability', sourcePlayerId: '0' } }),
      ).success,
    ).toBe(true);
  });
});
