import { describe, expect, it } from 'vitest';
import type { CardAbility, Keyword } from '@core-types';
import { createTestCard, createTestCombatState, createTestGameState } from '../../test/factories';
import {
  getEffectiveMergedKeywordValue,
  getEffectiveMergedKeywordValues,
  hasDoubleAttack,
  hasDoubleBlock,
  hasForceBlock,
  hasNullifyImpact,
  hasSnipe,
} from './cardKeywords';
import { getDamageValue } from './getDamageValue';
import { getImpactValue } from './getImpactValue';

type PlayerId = '0' | '1';

function otherPlayer(player: PlayerId): PlayerId {
  return player === '0' ? '1' : '0';
}

function fieldFor(G: ReturnType<typeof createTestGameState>, player: PlayerId) {
  return player === '0' ? G.playerField : G.playerTwoField;
}

function makeSelfKeywordCard(
  id: string,
  timing: 'duringYourTurn' | 'duringOpponentsTurn',
  keyword: Keyword,
  count = 1,
) {
  return createTestCard({
    gameCardId: id,
    abilities: [
      {
        id: `${id}-${timing}-${keyword}`,
        timing,
        actions: [{ type: 'gainKeyword', target: 'self', keyword, count }],
      },
    ],
  });
}

describe('passive keyword queries turn-player resolution (#387)', () => {
  it.each(['0', '1'] as const)(
    'honors activeResolution.turnPlayerId over activeResolution.playerId for player %s own-turn impact',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const card = makeSelfKeywordCard('own-impact', 'duringYourTurn', 'impact', 1);
      fieldFor(G, owner).frontLine = [card];
      G.activeResolution = { playerId: owner, turnPlayerId: opponent };

      expect(getImpactValue(card, G)).toBe(0);
      expect(getImpactValue(card, G, opponent)).toBe(0);
      expect(getImpactValue(card, G, owner)).toBe(1);
    },
  );

  it.each(['0', '1'] as const)(
    'evaluates both duringYourTurn and duringOpponentsTurn self and field keyword passives for player %s',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const ownTurnCard = makeSelfKeywordCard('own-turn', 'duringYourTurn', 'snipe', 1);
      const oppTurnCard = makeSelfKeywordCard('opp-turn', 'duringOpponentsTurn', 'doubleBlock', 1);
      const auraSource = createTestCard({
        gameCardId: 'aura-source',
        abilities: [
          {
            id: 'own-turn-aura',
            timing: 'duringYourTurn',
            actions: [
              {
                type: 'gainKeyword',
                target: 'all',
                keyword: 'doubleAttack',
                count: 1,
                restrictions: { targetField: 'self', zones: ['frontLine'] },
              },
            ],
          },
          {
            id: 'opp-turn-aura',
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'gainKeyword',
                target: 'all',
                keyword: 'nullifyImpact',
                count: 1,
                restrictions: { targetField: 'self', zones: ['frontLine'] },
              },
            ],
          },
        ],
      });
      fieldFor(G, owner).frontLine = [ownTurnCard, oppTurnCard, auraSource];

      // Defender-owned resolution during opponent's turn
      G.activeResolution = { playerId: owner, turnPlayerId: opponent };
      expect(hasSnipe(ownTurnCard, G)).toBe(false);
      expect(hasDoubleBlock(oppTurnCard, G)).toBe(true);
      expect(hasDoubleAttack(ownTurnCard, G)).toBe(false);
      expect(hasNullifyImpact(oppTurnCard, G)).toBe(true);
      expect(
        getEffectiveMergedKeywordValues(ownTurnCard, ['snipe', 'doubleAttack', 'nullifyImpact'], G),
      ).toEqual([0, 0, 1]);

      // Resolution on owner's turn (even if opponent is answering a prompt)
      G.activeResolution = { playerId: opponent, turnPlayerId: owner };
      expect(hasSnipe(ownTurnCard, G)).toBe(true);
      expect(hasDoubleBlock(oppTurnCard, G)).toBe(false);
      expect(hasDoubleAttack(ownTurnCard, G)).toBe(true);
      expect(hasNullifyImpact(oppTurnCard, G)).toBe(false);
      expect(
        getEffectiveMergedKeywordValues(ownTurnCard, ['snipe', 'doubleAttack', 'nullifyImpact'], G),
      ).toEqual([1, 1, 0]);
    },
  );

  it.each(['0', '1'] as const)(
    'prefers explicit turnPlayerId over resolution, combat, and G.turnPlayerId for player %s',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const card = makeSelfKeywordCard('explicit-check', 'duringYourTurn', 'forceBlock', 1);
      fieldFor(G, owner).frontLine = [card];
      G.turnPlayerId = opponent;
      G.combatState = createTestCombatState({ attackerId: opponent, attackerIndex: 0 });
      G.activeResolution = { playerId: opponent, turnPlayerId: opponent };

      expect(hasForceBlock(card, G)).toBe(false);
      expect(hasForceBlock(card, G, owner)).toBe(true);
    },
  );

  it.each(['0', '1'] as const)(
    'prefers activeResolution.turnPlayerId when resolution context differs from combat context for grants and removals (player %s)',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const recipient = createTestCard({
        gameCardId: 'recipient',
        keywords: {
          'damage+': { name: 'damage+', value: 1 },
          impact: { name: 'impact', value: 1 },
        },
        abilities: [
          {
            id: 'own-turn-damage',
            timing: 'duringYourTurn',
            actions: [{ type: 'gainKeyword', target: 'self', keyword: 'damage+', count: 1 }],
          },
        ],
      });
      const battleRemover = createTestCard({
        gameCardId: 'battle-remover',
        abilities: [
          {
            id: 'remove-damage-own-turn',
            timing: 'duringYourTurn',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
                count: 1,
              },
            ],
          },
          {
            id: 'remove-impact-opp-turn',
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'removeKeyword',
                target: 'opponentAll',
                keyword: 'impact',
                count: 1,
                restrictions: { targetField: 'opponent', zones: ['frontLine'] },
                duration: 'permanent',
              },
            ],
          },
        ],
      });
      fieldFor(G, owner).frontLine = [recipient];
      fieldFor(G, opponent).frontLine = [battleRemover];
      G.combatState = createTestCombatState({
        attackerId: opponent,
        attackerIndex: 0,
        attackerZone: 'frontLine',
        blockerCardId: recipient.gameCardId,
        targetedPlayer: owner,
      });

      // Combat says opponent's turn, but activeResolution says owner's turn:
      // - recipient's duringYourTurn damage+ (+1 -> total damage 3) is ACTIVE
      // - battleRemover's duringYourTurn removal (owned by opponent) is INACTIVE
      // - battleRemover's duringOpponentsTurn broad impact removal (owned by opponent) is ACTIVE
      G.activeResolution = { playerId: opponent, turnPlayerId: owner };
      expect(getDamageValue(recipient, G)).toBe(3);
      expect(getImpactValue(recipient, G)).toBe(0);

      // Flip activeResolution to opponent's turn (while recipient's owner is resolving):
      // - recipient's duringYourTurn damage+ is INACTIVE (base damage 1 + printed damage+ 1 = 2)
      // - battleRemover's duringYourTurn removal (-1 damage+) is ACTIVE -> total damage 1
      // - battleRemover's duringOpponentsTurn broad impact removal is INACTIVE -> impact 1
      G.activeResolution = { playerId: owner, turnPlayerId: opponent };
      expect(getDamageValue(recipient, G)).toBe(1);
      expect(getImpactValue(recipient, G)).toBe(1);
    },
  );

  it.each(['0', '1'] as const)(
    'fails closed for both duringYourTurn and duringOpponentsTurn grants and removals when turn context is missing (player %s)',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'missing-turn-card',
        keywords: {
          'damage+': { name: 'damage+', value: 1 },
          impact: { name: 'impact', value: 1 },
        },
        abilities: [
          {
            id: 'own-turn-snipe',
            timing: 'duringYourTurn',
            actions: [{ type: 'gainKeyword', target: 'self', keyword: 'snipe', count: 1 }],
          },
          {
            id: 'opp-turn-double-block',
            timing: 'duringOpponentsTurn',
            actions: [{ type: 'gainKeyword', target: 'self', keyword: 'doubleBlock', count: 1 }],
          },
        ] satisfies CardAbility[],
      });
      const remover = createTestCard({
        gameCardId: 'missing-turn-remover',
        abilities: [
          {
            id: 'opp-turn-battle-remove',
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
                count: 1,
              },
            ],
          },
          {
            id: 'opp-turn-broad-remove',
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'removeKeyword',
                target: 'opponentAll',
                keyword: 'impact',
                count: 1,
                restrictions: { targetField: 'opponent', zones: ['frontLine'] },
                duration: 'permanent',
              },
            ],
          },
        ],
      });
      fieldFor(G, owner).frontLine = [card];
      fieldFor(G, opponent).frontLine = [remover];
      // Only activeResolution.playerId is present — no turnPlayerId, no combat attacker, no G.turnPlayerId
      G.activeResolution = { playerId: owner };
      G.combatState = createTestCombatState({
        attackerId: null,
        attackerIndex: null,
        blockerCardId: card.gameCardId,
      });

      expect(hasSnipe(card, G)).toBe(false);
      expect(hasDoubleBlock(card, G)).toBe(false);
      expect(getEffectiveMergedKeywordValue(card, 'damage+', G)).toBe(1);
      expect(getImpactValue(card, G)).toBe(1);
    },
  );

  it.each(['0', '1'] as const)(
    'falls back to live G.turnPlayerId when no explicit, resolution, or combat turn exists (player %s)',
    (owner) => {
      const opponent = otherPlayer(owner);
      const G = createTestGameState();
      const card = makeSelfKeywordCard('live-turn-card', 'duringYourTurn', 'impact', 1);
      fieldFor(G, owner).frontLine = [card];
      G.activeResolution = { playerId: owner };
      G.turnPlayerId = opponent;

      expect(getImpactValue(card, G)).toBe(0);

      G.turnPlayerId = owner;
      expect(getImpactValue(card, G)).toBe(1);
    },
  );
});
