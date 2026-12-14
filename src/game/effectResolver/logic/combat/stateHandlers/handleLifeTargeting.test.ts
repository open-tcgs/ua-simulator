import { describe, it, expect } from 'vitest';
import { handleLifeTargeting } from './handleLifeTargeting';
import { createTestGameState, createTestCard } from '../../../../test/factories';

describe('handleLifeTargeting', () => {
  it('sets targetLife and returns WAITING_FOR_INPUT if life to target > 0 and not enough targets', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [];
    G.playerTwoField.life.push(createTestCard());

    const result = handleLifeTargeting(G, '0');

    expect(G.targetLife).toBe(true);
    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: '0' });
  });

  it('advances to BLOCK_DECLARATION and resets targetLife if sufficient life is targeted', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [0];
    G.playerTwoField.life.push(createTestCard());

    const result = handleLifeTargeting(G, '0');

    expect(G.targetLife).toBe(false);
    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
    expect(result).toBeUndefined();
  });

  it('uses normal damage, not Impact, before block declaration', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-id',
      damage: 1,
      keywords: { impact: { name: 'impact', value: 3 } },
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.lifeToTarget = 3;
    G.combatState.targetedLife = [0];
    G.playerTwoField.life = [createTestCard(), createTestCard(), createTestCard()];

    handleLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
  });

  it('recalculates life targets using base damage after Damage X is removed', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'damage-x-targeting-attacker',
      damage: 1,
      keywords: { damageX: { name: 'damageX', value: 2 } },
      restForDuration: 0,
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [createTestCard({ gameCardId: 'life' })];
    G.fieldEffects.push({
      type: 'keywordRemoval',
      targetMode: 'restriction',
      keyword: 'damageX',
      targetRestrictions: { targetField: 'opponent', zones: ['frontLine'], type: 'character' },
      sourceCardId: 'damage-x-remover',
      playerId: '1',
      duration: 'turn',
    });
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.targetedLife = [];

    handleLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
    expect(G.combatState.targetedLife).toEqual([0]);
    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
  });

  it('advances to BATTLE_RESOLUTION if snipe target exists', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [0];
    G.combatState.snipeTargetIndex = 0;
    G.playerTwoField.life.push(createTestCard());

    handleLifeTargeting(G, '0');

    expect(G.combatState.phase).toBe('BATTLE_RESOLUTION');
  });

  it('advances if defender has no life cards remaining', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [];
    // defender life is empty

    handleLifeTargeting(G, '0');

    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
  });

  it('transitions to SNIPE_TARGETING and sets target flags when attacker has Snipe', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-id',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackType = 'snipe';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [];

    const defender = createTestCard({ gameCardId: 'defender-id' });
    G.playerTwoField.frontLine = [defender];

    handleLifeTargeting(G, '0');

    expect(G.combatState.phase).toBe('SNIPE_TARGETING');
    expect(G.combatState.validTargetIds).toEqual(['defender-id']);
    expect(G.targetLife).toBe(false);
    expect(G.targetUnit).toBe(true);
  });

  it('stays on the life path when the attacker has Snipe but life attack was chosen', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-id',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackType = 'life';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [];
    G.playerTwoField.life.push(createTestCard({ gameCardId: 'life-id' }));
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'defender-id' })];

    const result = handleLifeTargeting(G, '0');

    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
    expect(G.targetLife).toBe(false);
    expect(G.targetUnit).not.toBe(true);
    expect(G.combatState.targetedLife).toEqual([0]);
    expect(result).toBeUndefined();
  });

  it('does not transition to SNIPE_TARGETING and auto-advances to BATTLE_RESOLUTION when attacker has Snipe but snipe target is already selected', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-id',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.lifeToTarget = 1;
    G.combatState.targetedLife = [0];
    G.combatState.snipeTargetIndex = 0;

    const defender = createTestCard({ gameCardId: 'defender-id' });
    G.playerTwoField.frontLine = [defender];
    G.playerTwoField.life.push(createTestCard());

    handleLifeTargeting(G, '0');

    expect(G.combatState.phase).toBe('BATTLE_RESOLUTION');
    expect(G.targetLife).toBe(false);
  });

  it('defers life selection until block declaration when a two-life replacement is available', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', damage: 2 });
    const replacement = createTestCard({
      gameCardId: 'replacement',
      abilities: [
        {
          id: 'replace-life',
          timing: 'continuous',
          oncePerTurn: true,
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
          actions: [],
        },
      ],
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [replacement];
    G.playerTwoField.life = [createTestCard(), createTestCard()];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.combatState.lifeToTarget = 2;

    const result = handleLifeTargeting(G, '0');

    expect(result).toBeUndefined();
    expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
    expect(G.combatState.targetedLife).toEqual([]);
    expect(G.targetLife).toBe(false);
  });
});
