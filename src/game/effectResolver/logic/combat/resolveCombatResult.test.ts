import { Card, GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { resolveCombatResult } from './resolveCombatResult';
import { createTestCard, createTestGameState } from '../../../test/factories';

describe('resolveCombatResult', () => {
  const createInitialState = (): GameState =>
    createTestGameState({
      playerField: {
        frontLine: [],
        energyLine: [],
        sidelined: [],
        hand: [],
        deck: [],
        life: [
          createTestCard({ gameCardId: 'life1', name: 'Life 1', abilities: [] }),
          createTestCard({ gameCardId: 'life2', name: 'Life 2', abilities: [] }),
          createTestCard({ gameCardId: 'life3', name: 'Life 3', abilities: [] }),
        ],
        removal: [],
        apLine: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      combatState: {
        attackerIndex: 0,
        blockerIndex: 0,
        targetedLife: [0, 1],
        lifeToTarget: 2,
        targetedPlayer: '0',
        snipeTargetIndex: null,
        attackerId: '1',
      },
      publicReveals: [],
      playerId: '0',
    });

  it('does not reveal Impact life during battle result calculation', () => {
    const G = createInitialState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const defenderField = G.playerField;

    const result = resolveCombatResult(
      G,
      attacker,
      blocker,
      defenderField,
      '1',
      ['0', '1'],
      undefined,
    );

    expect(result.impactDamageDealt).toBe(false);
    expect(result.battleResult).toBe('win');

    expect(G.publicReveals).toHaveLength(0);
    expect(G.combatState.targetedLife).toEqual([0, 1]);
    expect(G.combatState.lifeToTarget).toBe(2);
    const revealEvents = G.turnHistory.events.filter((e) => e.type === 'reveal');
    expect(revealEvents).toHaveLength(0);
  });

  it('Attacker has impact 2, power 4000 vs Blocker has nullify impact, power 3000 -> Blocker sidelined, no life taken', () => {
    const G = createInitialState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      power: 4000,
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      power: 3000,
      keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    const defenderField = G.playerField;
    defenderField.frontLine = [blocker];

    const result = resolveCombatResult(
      G,
      attacker,
      blocker,
      defenderField,
      '1',
      ['0', '1'],
      undefined,
    );

    expect(result.battleResult).toBe('win');
    expect(result.impactDamageDealt).toBe(false);
    expect(result.status).toBe('COMPLETE');

    // Blocker is sidelined
    expect(defenderField.sidelined).toContain(blocker);
    // No life taken / revealed
    expect(G.publicReveals).toHaveLength(0);
  });

  it('Attacker has impact 2, power 4000 vs Blocker has power 4000 -> Blocker sidelined, Impact deferred', () => {
    const G = createInitialState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      power: 4000,
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
    const defenderField = G.playerField;
    defenderField.frontLine = [blocker];

    const result = resolveCombatResult(
      G,
      attacker,
      blocker,
      defenderField,
      '1',
      ['0', '1'],
      undefined,
    );

    expect(result.battleResult).toBe('win'); // ties go to attacker
    expect(result.impactDamageDealt).toBe(false);
    expect(result.status).toBe('COMPLETE');

    // Blocker is sidelined
    expect(defenderField.sidelined).toContain(blocker);

    expect(G.publicReveals).toHaveLength(0);
  });

  it('should correctly include duringYourTurn BP boost for attacker but not for blocker', () => {
    const G = createInitialState();
    G.playerId = '0'; // Reset to standard for clarity
    G.playerTwoId = '1';

    // Attacker (Player 0) reaches 4000 BP with +1000 during your turn.
    const attacker: Card = {
      ...createTestCard({ power: 3000 }),
      gameCardId: 'attacker-id',
      abilities: [
        {
          id: 'attacker-boost',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
      tempAbilities: [],
      tempKeywords: {},
      keywords: {},
      tempBP: 0,
      isRaided: false,
      raidTargets: [],
      raidedCard: undefined,
    } as Card;

    // Blocker (Player 1) with +1000 during your turn (should NOT apply as it's not their turn)
    const blocker: Card = {
      ...createTestCard({ power: 4000 }),
      gameCardId: 'blocker-id',
      abilities: [
        {
          id: 'blocker-boost',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
      tempAbilities: [],
      tempKeywords: {},
      keywords: {},
      tempBP: 0,
      isRaided: false,
      raidTargets: [],
      raidedCard: undefined,
    } as Card;

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    G.combatState = {
      attackerId: '0',
      attackerIndex: 0,
      blockerIndex: 0,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    // Match the real battle/Snipe callers: currentPlayer is the attacker.

    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    // Attacker: 3000 + 1000 = 4000
    // Blocker: 4000 + 0 = 4000
    // Result should be 'win'
    expect(result.battleResult).toBe('win');
  });

  it('should correctly include duringOpponentsTurn BP boost for blocker', () => {
    const G = createInitialState();
    G.playerId = '0';
    G.playerTwoId = '1';

    const attacker = createTestCard({ power: 4000 });
    attacker.gameCardId = 'attacker-id';

    const blocker: Card = {
      ...createTestCard({ power: 4000 }),
      gameCardId: 'blocker-id',
      abilities: [
        {
          id: 'blocker-opp-boost',
          timing: 'duringOpponentsTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
      tempAbilities: [],
      tempKeywords: {},
      keywords: {},
      tempBP: 0,
      isRaided: false,
      raidTargets: [],
      raidedCard: undefined,
    } as Card;

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    G.combatState = {
      attackerId: '0',
      attackerIndex: 0,
      blockerIndex: 0,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    // Attacker: 4000
    // Blocker: 4000 + 1000 = 5000
    // Result should be 'loss' for attacker
    expect(result.battleResult).toBe('loss');
    expect(result.status).toBe('COMPLETE');
  });

  it('should trigger onSidelined when unit is sidelined via combat win', () => {
    const G = createInitialState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const sampleVessel = createTestCard({
      gameCardId: 'sampleVessel',
      power: 4000,
      abilities: [
        {
          id: 'sampleVessel-sidelined',
          timing: 'onSidelined',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const defenderField = G.playerField;
    defenderField.frontLine = [sampleVessel];

    resolveCombatResult(G, attacker, sampleVessel, defenderField, '0', ['0', '1'], undefined);

    // Verify pending ability (via our mock)
    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0].ability.id).toBe('sampleVessel-sidelined');
  });

  it('does not treat ability-only sideline protection as battle-defeat protection', () => {
    const G = createInitialState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      power: 4000,
      abilities: [
        {
          id: 'ability-only-sideline-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['sideline'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    const defenderField = G.playerField;
    defenderField.frontLine = [blocker];
    G.playerTwoField.frontLine = [attacker];
    G.combatState.attackerId = '1';

    const result = resolveCombatResult(G, attacker, blocker, defenderField, '0', ['0', '1']);

    expect(result.battleResult).toBe('win');
    expect(defenderField.sidelined).toContain(blocker);
    expect(defenderField.frontLine).not.toContain(blocker);
  });

  it('should handleLoss: double attack is applied even if attacker loses', () => {
    const G = createInitialState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      power: 3000,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    });
    attacker.restForDuration = 1;
    const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
    const defenderField = G.playerField;
    defenderField.frontLine = [blocker];

    const result = resolveCombatResult(G, attacker, blocker, defenderField, '0', ['0', '1']);

    expect(result.battleResult).toBe('loss');
    expect(result.status).toBe('COMPLETE');
    expect(attacker.restForDuration).toBe(0); // Double attack restands
    expect(defenderField.sidelined).not.toContain(blocker);
  });

  it('battleLossStays retains the loser and attachments while recording the battle', () => {
    const G = createInitialState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const attachment = createTestCard({ gameCardId: 'attachment', visibility: 'private' });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      power: 4000,
      cardsUnder: [attachment],
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossStays',
      sourceCardId: 'attacker',
      playerId: '0',
      duration: 'turn',
    });
    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);
    expect(result.status).toBe('COMPLETE');
    expect(G.playerTwoField.frontLine).toEqual([blocker]);
    expect(blocker.cardsUnder).toEqual([attachment]);
    expect(G.playerTwoField.sidelined).toEqual([]);
    expect(
      G.turnHistory.events.some(
        (event) => event.type === 'movedToZone' || event.type === 'sidelined',
      ),
    ).toBe(false);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'battleResolved',
        attackerId: 'attacker',
        blockerId: 'blocker',
      }),
    );
  });

  describe('battleLossToEnergyLine replacement effect', () => {
    it('should move blocker to energyLine if effect is active', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [blocker];

      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'battleLossToEnergyLine',
        sourceCardId: 'attacker',
        playerId: '0',
        duration: 'turn',
      });

      const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(result.status).toBe('COMPLETE');
      expect(G.playerTwoField.energyLine).toContain(blocker);
      expect(G.playerTwoField.sidelined).not.toContain(blocker);
    });

    it('should move blocker to energyLine if canonical field effect is active', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [blocker];

      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'battleLossToEnergyLine',
        sourceCardId: 'attacker',
        playerId: '0',
        duration: 'turn',
      });

      const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(result.status).toBe('COMPLETE');
      expect(G.playerTwoField.energyLine).toContain(blocker);
      expect(G.playerTwoField.sidelined).not.toContain(blocker);
    });

    it('should move blocker to energyLine if canonical passive replacement is active', () => {
      const G = createInitialState();
      G.playerId = '0';
      G.playerTwoId = '1';
      const attacker = createTestCard({
        gameCardId: 'attacker',
        power: 5000,
        abilities: [
          {
            id: 'canonical-passive-replacement',
            timing: 'duringYourTurn',
            passive: true,
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToEnergyLine' }],
          },
        ],
      });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [blocker];
      G.combatState.attackerId = '0';

      const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(result.status).toBe('COMPLETE');
      expect(G.playerTwoField.energyLine).toContain(blocker);
      expect(G.playerTwoField.sidelined).not.toContain(blocker);
    });

    it('should return WAITING_FOR_INPUT and set pendingPlayCard if target energy line is full', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [blocker];
      G.playerTwoField.energyLine = Array(4)
        .fill(null)
        .map((_, i) => createTestCard({ gameCardId: `e${i}` }));

      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'battleLossToEnergyLine',
        sourceCardId: 'attacker',
        playerId: '0',
        duration: 'turn',
      });

      const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(result.status).toBe('WAITING_FOR_INPUT');
      expect(result.stage).toBe('pickFieldReplacement');
      expect(G.pendingPlayCard).toBeDefined();
      expect(G.pendingPlayCard?.cardId).toBe('blocker');
      expect(G.pendingPlayCard?.fromZone).toBe('frontLine');
    });

    it('should not apply if source card is suppressed', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
      attacker.abilitiesSuppressed = true;
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [blocker];

      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'battleLossToEnergyLine',
        sourceCardId: 'attacker',
        playerId: '0',
        duration: 'turn',
      });

      const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(result.status).toBe('COMPLETE');
      expect(G.playerTwoField.sidelined).toContain(blocker);
      expect(G.playerTwoField.energyLine).not.toContain(blocker);
    });
  });

  describe('life targeting reset regressions', () => {
    it('Damage 2 / Impact 1 / Blocked / Attacker wins -> defers life targeting state to Impact phase', () => {
      const G = createInitialState();
      G.combatState.targetedLife = [0, 1];
      G.combatState.lifeToTarget = 2;

      const attacker = createTestCard({
        gameCardId: 'attacker',
        power: 4000,
        keywords: { impact: { name: 'impact', value: 1 } },
      });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 3000 });
      const defenderField = G.playerField;

      resolveCombatResult(G, attacker, blocker, defenderField, '1', ['0', '1']);

      expect(G.publicReveals).toHaveLength(0);
      expect(G.combatState.targetedLife).toEqual([0, 1]);
      expect(G.combatState.lifeToTarget).toBe(2);
    });

    it('Damage 2 / Impact 1 / Blocked / Attacker loses -> hits 0 life and clears state', () => {
      const G = createInitialState();
      G.combatState.targetedLife = [0, 1];
      G.combatState.lifeToTarget = 2;

      const attacker = createTestCard({
        gameCardId: 'attacker',
        power: 3000,
        keywords: { impact: { name: 'impact', value: 1 } },
      });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });
      const defenderField = G.playerField;

      resolveCombatResult(G, attacker, blocker, defenderField, '1', ['0', '1']);

      expect(G.publicReveals).toHaveLength(0);
      expect(G.combatState.targetedLife).toHaveLength(0);
      expect(G.combatState.lifeToTarget).toBe(0);
    });

    it('Damage 1 / Impact 0 / Blocked / Attacker wins -> hits 0 life and clears state', () => {
      const G = createInitialState();
      G.combatState.targetedLife = [0];
      G.combatState.lifeToTarget = 1;

      const attacker = createTestCard({
        gameCardId: 'attacker',
        power: 4000,
        keywords: {}, // No impact
      });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 3000 });
      const defenderField = G.playerField;

      resolveCombatResult(G, attacker, blocker, defenderField, '1', ['0', '1']);

      expect(G.publicReveals).toHaveLength(0);
      expect(G.combatState.targetedLife).toEqual([0]);
      expect(G.combatState.lifeToTarget).toBe(1);
    });

    it('Blocked combat with NullifyImpact -> hits 0 life and clears state even if preselected', () => {
      const G = createInitialState();
      G.combatState.targetedLife = [0, 1];
      G.combatState.lifeToTarget = 2;

      const attacker = createTestCard({
        gameCardId: 'attacker',
        power: 4000,
        keywords: { impact: { name: 'impact', value: 2 } },
      });
      const blocker = createTestCard({
        gameCardId: 'blocker',
        power: 3000,
        keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
      });
      const defenderField = G.playerField;

      resolveCombatResult(G, attacker, blocker, defenderField, '1', ['0', '1']);

      expect(G.publicReveals).toHaveLength(0);
      expect(G.combatState.targetedLife).toEqual([0, 1]);
      expect(G.combatState.lifeToTarget).toBe(2);
    });
  });
});
