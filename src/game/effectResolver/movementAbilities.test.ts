import { createTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { resolveEffect } from './logic';
import { createTestGameState } from '../test/factories';
import { moveToZoneHandler } from '../actions/moveToZone';

function setupMovementTest() {
  const G = createTestGameState();
  return { G };
}

describe('Movement Abilities', () => {
  describe('moveToZone: otherLine', () => {
    it('should move from front line to energy line', () => {
      const { G } = setupMovementTest();
      const card = { ...createTestCard({ color: 'purple' }), gameCardId: 'test-card' };
      G.playerField.frontLine = [card];

      const action = {
        type: 'moveToZone' as const,
        target: 'self' as const,
        destinationZone: 'otherLine' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'test-card', '0');

      expect(G.playerField.frontLine).not.toContain(card);
      expect(G.playerField.energyLine).toContain(card);
    });

    it('should move from energy line to front line', () => {
      const { G } = setupMovementTest();
      const card = { ...createTestCard({ color: 'purple' }), gameCardId: 'test-card' };
      G.playerField.energyLine = [card];

      const action = {
        type: 'moveToZone' as const,
        target: 'self' as const,
        destinationZone: 'otherLine' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'test-card', '0');

      expect(G.playerField.energyLine).not.toContain(card);
      expect(G.playerField.frontLine).toContain(card);
    });

    it('does not move immobile characters between lines', () => {
      const { G } = setupMovementTest();
      const card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'test-card',
        keywords: { immobile: { name: 'immobile' as const, value: 1 } },
      };
      G.playerField.frontLine = [card];

      const action = {
        type: 'moveToZone' as const,
        target: 'self' as const,
        destinationZone: 'otherLine' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'test-card', '0');

      expect(G.playerField.frontLine).toContain(card);
      expect(G.playerField.energyLine).not.toContain(card);
    });
  });

  describe('swap action', () => {
    it('should swap two characters between front and energy line', () => {
      const { G } = setupMovementTest();
      const cardA = { ...createTestCard({ color: 'yellow' }), gameCardId: 'card-a', name: 'A' };
      const cardB = { ...createTestCard({ color: 'purple' }), gameCardId: 'card-b', name: 'B' };

      G.playerField.frontLine = [cardA];
      G.playerField.energyLine = [cardB];

      const action = {
        type: 'swap' as const,
        target: 'choice' as const,
        chosenTargets: ['card-a', 'card-b'],
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'card-a', '0');

      expect(G.playerField.frontLine.some((c) => c?.gameCardId === 'card-b')).toBe(true);
      expect(G.playerField.energyLine.some((c) => c?.gameCardId === 'card-a')).toBe(true);
      expect(G.playerField.frontLine.some((c) => c?.gameCardId === 'card-a')).toBe(false);
      expect(G.playerField.energyLine.some((c) => c?.gameCardId === 'card-b')).toBe(false);
    });

    it('should swap two characters in the same line (shifting positions)', () => {
      const { G } = setupMovementTest();
      const cardA = { ...createTestCard({ color: 'yellow' }), gameCardId: 'card-a', name: 'A' };
      const cardB = { ...createTestCard({ color: 'purple' }), gameCardId: 'card-b', name: 'B' };

      G.playerField.frontLine = [cardA, cardB];

      const action = {
        type: 'swap' as const,
        target: 'choice' as const,
        chosenTargets: ['card-a', 'card-b'],
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'card-a', '0');

      expect(G.playerField.frontLine[0]?.gameCardId).toBe('card-b');
      expect(G.playerField.frontLine[1]?.gameCardId).toBe('card-a');
    });
  });

  describe('moveToZone: under', () => {
    it('should move a card from sideline to under the source card (self)', () => {
      const { G } = setupMovementTest();
      const sourceCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'source-id' };
      const sidelineCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'sideline-id',
        name: 'Sideline Card',
      };

      G.playerField.frontLine = [sourceCard];
      G.playerField.sidelined = [sidelineCard];

      const action = {
        type: 'moveToZone' as const,
        target: 'choice' as const,
        chosenTargets: ['sideline-id'],
        destinationZone: 'under' as const,
        destinationCardId: 'self' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'source-id', '0');

      expect(G.playerField.sidelined).not.toContain(sidelineCard);
      expect(sourceCard.cardsUnder).toBeDefined();
      expect(sourceCard.cardsUnder?.some((c) => c.gameCardId === 'sideline-id')).toBe(true);
    });

    it('should move a card from sideline to under a specifically targeted card', () => {
      const { G } = setupMovementTest();
      const sourceCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'source-id' };
      const targetCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'target-id',
        name: 'Target',
      };
      const sidelineCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'sideline-id',
        name: 'Sideline Card',
      };

      G.playerField.frontLine = [sourceCard, targetCard];
      G.playerField.sidelined = [sidelineCard];

      const action = {
        type: 'moveToZone' as const,
        target: 'choice' as const,
        chosenTargets: ['sideline-id'],
        destinationZone: 'under' as const,
        destinationCardId: 'target-id' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'source-id', '0');

      expect(G.playerField.sidelined).not.toContain(sidelineCard);
      expect(targetCard.cardsUnder).toBeDefined();
      expect(targetCard.cardsUnder?.some((c) => c.gameCardId === 'sideline-id')).toBe(true);
    });

    it('should move a card from sideline to under self when destinationCardId is omitted', () => {
      const { G } = setupMovementTest();
      const sourceCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'source-id' };
      const sidelineCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'sideline-id' };

      G.playerField.frontLine = [sourceCard];
      G.playerField.sidelined = [sidelineCard];

      const action = {
        type: 'moveToZone' as const,
        target: 'choice' as const,
        chosenTargets: ['sideline-id'],
        destinationZone: 'under' as const,
      };
      const ability = {
        id: 'test',
        timing: 'onPlayed' as const,
        actions: [action],
        description: '',
      };

      resolveEffect(G, ability, 'source-id', '0');

      expect(sourceCard.cardsUnder?.some((c) => c.gameCardId === 'sideline-id')).toBe(true);
    });
  });

  it('uses the selected host for an under move when destinationCardId is lastChosen', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const selectedHost = createTestCard({ gameCardId: 'selected-host' });
    const attachment = createTestCard({ gameCardId: 'attachment' });
    G.playerField.frontLine = [source, selectedHost];
    G.playerField.sidelined = [attachment];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      targetHistory: [[selectedHost.gameCardId]],
    };

    moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        target: 'choice',
        chosenTargets: [attachment.gameCardId],
        destinationZone: 'under',
        destinationCardId: 'lastChosen',
      },
      source.gameCardId,
      '0',
      0,
    );

    expect(selectedHost.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      attachment.gameCardId,
    ]);
    expect(source.cardsUnder).toEqual([]);
  });
});
