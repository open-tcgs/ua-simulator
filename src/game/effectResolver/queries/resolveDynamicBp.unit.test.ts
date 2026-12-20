import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard, createTestField } from '../../test/factories';
import { resolveDynamicBp } from './resolveDynamicBp';
import { CardRestrictions } from '@core-types';

describe('resolveDynamicBp Unit Tests', () => {
  it('scales from only the matching cards saved by an earlier action', () => {
    const G = createTestGameState({
      activeResolution: { savedActionResults: { pitched: ['matching', 'nonmatching'] } },
      playerField: createTestField({
        sidelined: [
          createTestCard({ gameCardId: 'matching', affinities: 'Example' }),
          createTestCard({ gameCardId: 'nonmatching' }),
          createTestCard({ gameCardId: 'unrelated', affinities: 'Example' }),
        ],
      }),
    });
    expect(
      resolveDynamicBp(G, '0', {
        source: 'dynamicCount',
        count: {
          source: 'savedResultCount',
          resultKey: 'pitched',
          restrictions: { affinity: 'Example' },
          baseValue: 2000,
          perCount: 1000,
        },
      }),
    ).toBe(3000);
  });

  it('counts completed plays by recorded type, excluding only the latest source play', () => {
    const G = createTestGameState();
    const played = {
      type: 'playedCard' as const,
      cardType: 'event' as const,
      playerId: '0',
      zone: 'sidelined',
    };
    G.turnHistory.events.push(
      { ...played, cardId: 'replayed-source' },
      { ...played, cardId: 'other-event' },
      { ...played, cardId: 'opponent-event', playerId: '1' },
      { ...played, cardId: 'character', cardType: 'character' },
      { ...played, cardId: 'effective-event', cardType: 'character', playedAsTypes: ['event'] },
      { ...played, cardId: 'replayed-source' },
    );
    const count = {
      source: 'playedCardHistory' as const,
      cardType: 'event' as const,
      baseValue: 3000,
      perCount: 1000,
    };

    expect(resolveDynamicBp(G, '0', { source: 'dynamicCount', count })).toBe(7000);
    expect(
      resolveDynamicBp(
        G,
        '0',
        { source: 'dynamicCount', count: { ...count, excludeSourcePlay: true } },
        'replayed-source',
      ),
    ).toBe(6000);
  });

  it('applies the existing group size for a BP threshold', () => {
    const G = createTestGameState({
      playerField: createTestField({
        sidelined: Array.from({ length: 12 }, () => createTestCard()),
      }),
    });

    expect(
      resolveDynamicBp(G, '0', {
        source: 'dynamicCount',
        count: { source: 'sidelineCount', baseValue: 2000, perCount: 500, groupSize: 5 },
      }),
    ).toBe(3000);
  });

  it('sums exact saved movement BP snapshots once and excludes unrelated cards', () => {
    const G = createTestGameState({
      activeResolution: {
        savedActionResults: { removed: ['hand-a', 'hand-b', 'hand-a'] },
        savedActionResultBps: { removed: { 'hand-a': 2000, 'hand-b': 3000 } },
      },
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'unrelated-field', power: 9000 })],
        removal: [createTestCard({ gameCardId: 'unrelated-removal', power: 9000 })],
      }),
    });

    expect(resolveDynamicBp(G, '0', { source: 'savedResultBpSum', resultKey: 'removed' })).toBe(
      5000,
    );
    expect(resolveDynamicBp(G, '0', { source: 'savedResultBpSum', resultKey: 'missing' })).toBe(0);
  });
  it('uses the captured pre-move current BP for lastMovedCard.currentBp without changing printed power', () => {
    const movedCard = createTestCard({ gameCardId: 'moved-card', power: 4000 });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [movedCard] }),
      activeResolution: {
        lastMovedCardId: movedCard.gameCardId,
        lastMovedCardCurrentBp: 5500,
      },
    });

    const currentBp = resolveDynamicBp(G, '0', {
      source: 'lastMovedCard',
      attribute: 'currentBp',
    });
    const printedBp = resolveDynamicBp(G, '0', {
      source: 'lastMovedCard',
      attribute: 'power',
    });

    expect(currentBp).toBe(5500);
    expect(printedBp).toBe(4000);
  });

  it('does not fall back to printed power when the latest move has no current-BP snapshot', () => {
    const movedCard = createTestCard({ gameCardId: 'moved-card', power: 4000 });
    const G = createTestGameState({
      playerField: createTestField({ hand: [movedCard] }),
      activeResolution: { lastMovedCardId: movedCard.gameCardId },
    });

    expect(
      resolveDynamicBp(G, '0', {
        source: 'lastMovedCard',
        attribute: 'currentBp',
      }),
    ).toBe(0);
  });

  it('uses the captured pre-move required energy for lastMovedCard.requiredEnergy', () => {
    const movedCard = createTestCard({ gameCardId: 'moved-card', requiredEnergy: 3 });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [movedCard] }),
      activeResolution: {
        lastMovedCardId: movedCard.gameCardId,
        lastMovedCardCurrentRequiredEnergy: 5,
      },
    });

    const resolvedValue = resolveDynamicBp(G, '0', {
      source: 'lastMovedCard',
      attribute: 'requiredEnergy',
      multiplier: 1000,
    });

    expect(resolvedValue).toBe(5000);
  });

  it('falls back to turn history movedToZone event for lastMovedCard.requiredEnergy when activeResolution does not carry it', () => {
    const movedCard = createTestCard({ gameCardId: 'moved-card', requiredEnergy: 3 });
    const interveningCard = createTestCard({ gameCardId: 'intervening-card' });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [movedCard, interveningCard] }),
      turnHistory: {
        ...createTestGameState().turnHistory,
        events: [
          {
            type: 'movedToZone',
            cardId: movedCard.gameCardId,
            from: 'frontLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
            currentRequiredEnergyBeforeMove: 5,
          },
          {
            type: 'movedToZone',
            cardId: interveningCard.gameCardId,
            from: 'frontLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
          },
        ],
      },
      activeResolution: {
        lastMovedCardId: movedCard.gameCardId,
      },
    });

    const resolvedValue = resolveDynamicBp(G, '0', {
      source: 'lastMovedCard',
      attribute: 'requiredEnergy',
      multiplier: 1000,
    });

    expect(resolvedValue).toBe(5000);
  });

  it('should correctly resolve highestFieldBp excluding source', () => {
    const allyStrong = createTestCard({ power: 4500, gameCardId: 'ally-strong' });
    const fixtureBV = createTestCard({ gameCardId: 'fixtureBV-instance' });

    const G = createTestGameState();
    G.playerId = '0';
    G.playerField = createTestField({
      frontLine: [allyStrong, fixtureBV],
    });

    const config: NonNullable<CardRestrictions['dynamicBpMax']> = {
      baseValue: 0,
      perCount: 1,
      source: 'highestFieldBp',
      restrictions: { excludeSource: true },
    };

    const result = resolveDynamicBp(G, '0', config, 'fixtureBV-instance');
    expect(result).toBe(4500);
  });

  it('should add multiple dynamic BP sources', () => {
    const aloFront = createTestCard({
      power: 2000,
      gameCardId: 'world-a-front',
      affinities: 'WORLDA',
    });
    const aloEnergy = createTestCard({
      power: 2000,
      gameCardId: 'world-a-energy',
      affinities: 'WORLDA',
    });
    const nonAlo = createTestCard({
      power: 2000,
      gameCardId: 'non-world-a',
      affinities: 'WORLDB',
    });

    const G = createTestGameState();
    G.playerId = '0';
    G.playerField = createTestField({
      frontLine: [aloFront, nonAlo],
      energyLine: [aloEnergy],
      hand: [createTestCard({ gameCardId: 'hand-1' }), createTestCard({ gameCardId: 'hand-2' })],
    });

    const config: NonNullable<CardRestrictions['dynamicBpMax']> = {
      baseValue: 1000,
      sources: [
        {
          source: 'fieldCount',
          perCount: 500,
          restrictions: { affinity: 'WORLDA' },
        },
        {
          source: 'handCount',
          perCount: 500,
        },
      ],
    };

    const result = resolveDynamicBp(G, '0', config, 'source-card');
    expect(result).toBe(3000);
  });

  it('should add field count and under-card aggregate dynamic BP sources', () => {
    const nenBeast = createTestCard({
      gameCardId: 'spirit-beast',
      affinities: 'Spirit Beast',
      cardsUnder: [createTestCard({ gameCardId: 'hidden-under-1', visibility: 'private' })],
    });
    const parent = createTestCard({
      gameCardId: 'parent',
      cardsUnder: [
        createTestCard({ gameCardId: 'hidden-under-2', visibility: 'private' }),
        createTestCard({ gameCardId: 'public-under', visibility: 'public' }),
      ],
    });

    const G = createTestGameState();
    G.playerId = '0';
    G.playerField = createTestField({
      frontLine: [nenBeast, parent],
    });

    const config: NonNullable<CardRestrictions['dynamicBpMax']> = {
      baseValue: 0,
      sources: [
        {
          source: 'fieldCount',
          perCount: 1000,
          targetField: 'self',
          zones: ['frontLine', 'energyLine'],
          restrictions: { affinity: 'Spirit Beast' },
        },
        {
          source: 'underCardAggregate',
          perCount: 1000,
          targetField: 'self',
          parentZones: ['frontLine'],
          parentRestrictions: { type: 'character' },
          underCardRestrictions: { visibility: 'hidden' },
        },
      ],
    };

    const result = resolveDynamicBp(G, '0', config, 'source-card');
    expect(result).toBe(3000);
  });

  it('should respect under-card aggregate parent zone scoping', () => {
    const frontParent = createTestCard({
      gameCardId: 'front-parent',
      cardsUnder: [createTestCard({ gameCardId: 'front-under', visibility: 'private' })],
    });
    const energyParent = createTestCard({
      gameCardId: 'energy-parent',
      cardsUnder: [createTestCard({ gameCardId: 'energy-under', visibility: 'private' })],
    });

    const G = createTestGameState();
    G.playerId = '0';
    G.playerField = createTestField({
      frontLine: [frontParent],
      energyLine: [energyParent],
    });

    const config: NonNullable<CardRestrictions['dynamicBpMax']> = {
      baseValue: 0,
      sources: [
        {
          source: 'underCardAggregate',
          perCount: 1000,
          targetField: 'self',
          parentZones: ['frontLine'],
          parentRestrictions: { type: 'character' },
          underCardRestrictions: { visibility: 'hidden' },
        },
      ],
    };

    const result = resolveDynamicBp(G, '0', config, 'source-card');
    expect(result).toBe(1000);
  });
});
