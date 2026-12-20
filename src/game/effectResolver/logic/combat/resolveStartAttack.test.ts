import { describe, it, expect, vi } from 'vitest';
import { resolveStartAttack } from './resolveStartAttack';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { orchestration as startOrchestration } from '../../../moves/start';

describe('resolveStartAttack', () => {
  it('should initialize combat state and trigger onAttack', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', power: 3000, restForDuration: 0 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard(), createTestCard()];

    const executeActions = vi.fn();

    G.combatState.attackerIndex = 0;
    const result = resolveStartAttack(G, '0');

    expect(result.invalid).toBeFalsy();
    expect(attacker.restForDuration).toBe(1);
    expect(G.turnHistory.attackCount['attacker']).toBe(1);
    expect(G.combatState?.attackerIndex).toBe(0);
    expect(G.combatState?.lifeToTarget).toBe(1); // Default damage is 1
    expect(G.combatState?.targetedPlayer).toBe('1');
    expect(executeActions).not.toHaveBeenCalled(); // No triggers defined on attacker
  });

  it('should handle invalid attacker (rested)', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 1 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];

    G.combatState.attackerIndex = 0;
    const result = resolveStartAttack(G, '0');
    expect(result.invalid).toBe(true);
    expect(G.turnHistory.attackCount).toEqual({});
    expect(G.turnHistory.attackCountByPlayer).toEqual({});
    expect(G.turnHistory.events).toEqual([]);
  });

  it('blocks attackers with a matching temporary attacking restriction until the source player next starts a turn', () => {
    const attacker = createTestCard({ gameCardId: 'restricted-attacker', restForDuration: 0 });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [attacker];
    G.playerTwoField.life = [createTestCard()];
    G.fieldEffects.push({
      type: 'attackingRestriction',
      targetCardIds: ['restricted-attacker'],
      sourceCardId: 'fixtureEJ',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
    });

    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    expect(resolveStartAttack(G, '1').invalid).toBe(true);

    startOrchestration.processStartOfTurn(G, '0', 3);
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';

    expect(resolveStartAttack(G, '1').invalid).toBeFalsy();
    expect(attacker.restForDuration).toBe(1);
  });

  it('blocks the fifth attack by the owning player under a player-wide limit', () => {
    const attacker = createTestCard({ gameCardId: 'limited-attacker', restForDuration: 0 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [createTestCard()];
    G.turnHistory.attackCountByPlayer = { '0': 4 };
    G.fieldEffects.push({
      type: 'attackingRestriction',
      sourceCardId: 'attackModifierActor',
      playerId: '0',
      playerAttackLimit: 4,
      duration: 'turn',
    });
    G.combatState.attackerIndex = 0;

    expect(resolveStartAttack(G, '0').invalid).toBe(true);

    G.turnHistory.attackCountByPlayer['0'] = 3;
    expect(resolveStartAttack(G, '0').invalid).toBe(false);
  });

  it('captures the committed count and active status when declaring from a legacy turn', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'active-on-second-team-attack',
          timing: 'continuous',
          conditions: [
            { type: 'attackCount', targetField: 'self', operator: '==', value: 2 },
            { type: 'restCheck', operator: '==', value: 0 },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.turnHistory.attackCountByPlayer = undefined;
    G.turnHistory.events.push({
      type: 'attackDeclared',
      attackerId: 'ally',
      playerId: '0',
      cardSnapshot: { cardNumber: 'test', name: 'Ally', type: 'character' },
    });

    expect(resolveStartAttack(G, '0').invalid).toBe(false);
    expect(G.turnHistory.attackCountByPlayer).toEqual({ '0': 2 });
    expect(G.turnHistory.attackCount[attacker.gameCardId]).toBe(1);
    expect(G.combatState.lifeToTarget).toBe(2);
    expect(attacker.restForDuration).toBe(1);
  });

  it('should not use Impact when deciding whether normal damage skips targeting', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [createTestCard(), createTestCard()];

    G.combatState.attackerIndex = 0;
    const result = resolveStartAttack(G, '0');
    expect(result.skipTargeting).toBe(false);
    expect(G.combatState?.lifeToTarget).toBe(1);
    expect(G.combatState?.targetedLife).toEqual([]);
  });

  it('initializes combat with base damage after Damage X is removed', () => {
    const attacker = createTestCard({
      gameCardId: 'damage-x-attacker',
      restForDuration: 0,
      damage: 1,
      keywords: { damageX: { name: 'damageX', value: 2 } },
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [attacker] },
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        life: [
          createTestCard({ gameCardId: 'defender-life-1' }),
          createTestCard({ gameCardId: 'defender-life-2' }),
        ],
      },
      fieldEffects: [
        {
          type: 'keywordRemoval',
          targetMode: 'restriction',
          keyword: 'damageX',
          targetRestrictions: { targetField: 'opponent', zones: ['frontLine'], type: 'character' },
          sourceCardId: 'damage-remover',
          playerId: '1',
          duration: 'turn',
        },
      ],
    });
    G.combatState.attackerIndex = 0;

    const result = resolveStartAttack(G, '0');

    expect(result.invalid).toBeFalsy();
    expect(G.combatState.lifeToTarget).toBe(1);
    expect(result.skipTargeting).toBe(false);
  });

  it('should respect force block and cant be blocked keywords', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      keywords: {
        forceBlock: { name: 'forceBlock', value: 1 },
        cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax', value: 3000 },
      },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];

    G.combatState.attackerIndex = 0;
    resolveStartAttack(G, '0');

    expect(G.combatState?.forceBlockActive).toBe(true);
    expect(G.combatState?.cantBeBlockedBpLessEqual).toBe(3000);
  });

  it('re-evaluates continuous keyword grants before initializing combat state', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      name: 'SampleAH',
      restForDuration: 0,
      abilities: [
        {
          id: 'continuous-unblockable',
          timing: 'continuous',
          description: 'Cannot be blocked by 4000 or more BP while sideline has 10 cards',
          conditions: [{ type: 'sidelineCount', operator: '>=', value: 10 }],
          actions: [{ type: 'gainKeyword', keyword: 'cantBeBlockedBpMin', count: 4000 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerField.sidelined = Array.from({ length: 10 }, (_, index) =>
      createTestCard({ gameCardId: `sideline-${index}` }),
    );

    G.combatState.attackerIndex = 0;
    resolveStartAttack(G, '0');

    expect(G.combatState?.cantBeBlockedBpGreaterEqual).toBe(4000);
  });

  it('captures required-energy unblockable keyword grants before block declaration', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'continuous-energy-unblockable',
          timing: 'continuous',
          description:
            'Cannot be blocked by characters with 4 or more required energy while raided',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'gainKeyword', keyword: 'cantBeBlockedEnergyMin', count: 4 }],
        },
      ],
      isRaided: true,
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];

    G.combatState.attackerIndex = 0;
    resolveStartAttack(G, '0');

    expect(G.combatState?.cantBeBlockedEnergyGreaterEqual).toBe(4);
  });

  it('uses history-gated Damage (2) when combat starts', () => {
    const attacker = createTestCard({
      gameCardId: 'history-gated-attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'history-gated-damage',
          timing: 'duringYourTurn',
          conditions: [
            {
              type: 'historyCheck',
              value: 'movedToZoneThisTurn',
              targetField: 'self',
              restrictions: { type: 'character' },
              from: 'sidelined',
              cause: 'ability',
            },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const playedCharacter = createTestCard({ gameCardId: 'played-from-sideline' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker, playedCharacter];
    G.playerTwoField.life = [createTestCard(), createTestCard(), createTestCard()];
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: playedCharacter.gameCardId,
      playerId: '0',
      from: 'sidelined',
      to: 'frontLine',
      phase: 'main',
      zoneChangeCause: { category: 'ability', sourceCardId: attacker.gameCardId },
    });

    G.combatState.attackerIndex = 0;
    resolveStartAttack(G, '0');

    expect(G.combatState.lifeToTarget).toBe(2);
  });

  it('uses normal Damage (1) when movement history does not match', () => {
    const attacker = createTestCard({
      gameCardId: 'history-gated-attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'history-gated-damage',
          timing: 'duringYourTurn',
          conditions: [
            {
              type: 'historyCheck',
              value: 'movedToZoneThisTurn',
              targetField: 'self',
              restrictions: { type: 'character' },
              from: 'sidelined',
              cause: 'ability',
            },
          ],
          actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2 }],
        },
      ],
    });
    const handPlayedCharacter = createTestCard({ gameCardId: 'played-from-hand' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker, handPlayedCharacter];
    G.playerTwoField.life = [createTestCard(), createTestCard(), createTestCard()];
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: handPlayedCharacter.gameCardId,
      playerId: '0',
      from: 'hand',
      to: 'frontLine',
      phase: 'main',
    });

    G.combatState.attackerIndex = 0;
    resolveStartAttack(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
  });

  describe('attackFromEnergyLine', () => {
    it('should allow energy line card with keyword to attack', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        restForDuration: 0,
        keywords: { attackFromEnergyLine: { name: 'attackFromEnergyLine', value: 1 } },
      });
      const G = createTestGameState();
      G.playerField.energyLine = [attacker];
      G.playerField.life = [createTestCard()];

      G.combatState.attackerIndex = 0;
      G.combatState.attackerZone = 'energyLine';
      const result = resolveStartAttack(G, '0');

      expect(result.invalid).toBeFalsy();
      expect(attacker.restForDuration).toBe(1);
      expect(G.combatState?.attackerZone).toBe('energyLine');
    });

    it('should NOT allow energy line card without keyword to attack', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        restForDuration: 0,
      });
      const G = createTestGameState();
      G.playerField.energyLine = [attacker];

      G.combatState.attackerIndex = 0;
      G.combatState.attackerZone = 'energyLine';
      const result = resolveStartAttack(G, '0');

      expect(result.invalid).toBe(true);
    });

    it('should still allow front line card to attack normally (default zone)', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        restForDuration: 0,
      });
      const G = createTestGameState();
      G.playerField.frontLine = [attacker];
      G.playerField.life = [createTestCard()];

      G.combatState.attackerIndex = 0;
      // G.combatState.attackerZone defaults to undefined / frontLine in logic
      const result = resolveStartAttack(G, '0');

      expect(result.invalid).toBeFalsy();
      expect(attacker.restForDuration).toBe(1);
    });

    it('should handle out of bounds index or missing card', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [];

      G.combatState.attackerIndex = 0;
      const result = resolveStartAttack(G, '0');

      expect(result.invalid).toBe(true);
    });
  });
});
