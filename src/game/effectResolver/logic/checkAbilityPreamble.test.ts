import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { checkAbilityPreamble } from './checkAbilityPreamble';
import {
  createTestAbility,
  createTestGameState,
  createTestCard,
  createTestField,
} from '../../test/factories';

describe('checkAbilityPreamble', () => {
  const createInitialState = (): GameState =>
    createTestGameState({
      playerField: createTestField({
        energyAvailable: 0,
        apAvailable: 0,
      }),
      turnHistory: {
        canApDraw: true,
        canMoveCards: true,
        sidelinedThisTurn: false,
        cardsSidelinedByAbility: [],
        opponentSidelinedThisTurn: false,
        attackCount: {},
        blockCount: {},
        events: [],
        usedAbilities: [],
        usedNamedAbilities: [],
        processedEventCount: 0,
      },
      playerId: '0',
    });

  const sourceCardId = 'source-1';
  const playerId = '0';

  it('should return true for ability without special conditions/costs', () => {
    const G = createInitialState();
    const ability = createTestAbility({ id: 'a1' });
    expect(checkAbilityPreamble(G, ability, sourceCardId, playerId)).toBe(true);
  });

  it('should return false if OPT ability was already used', () => {
    const G = createInitialState();
    const ability = createTestAbility({ id: 'a1', oncePerTurn: true });
    G.turnHistory.usedAbilities = ['a1'];
    expect(checkAbilityPreamble(G, ability, sourceCardId, playerId)).toBe(false);
  });

  it('should mark OPT as used if dryRun is false', () => {
    const G = createInitialState();
    const ability = createTestAbility({ id: 'a1', oncePerTurn: true });
    checkAbilityPreamble(G, ability, sourceCardId, playerId, false);
    expect(G.turnHistory.usedAbilities).toContain('a1');
  });

  it('should NOT mark OPT as used if dryRun is true', () => {
    const G = createInitialState();
    const ability = createTestAbility({ id: 'a1', oncePerTurn: true });
    checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
    expect(G.turnHistory.usedAbilities).not.toContain('a1');
  });

  describe('namedOPT', () => {
    it('should return false if named OPT was already used for player', () => {
      const G = createInitialState();
      const ability = createTestAbility({ id: 'a1', namedOPT: 'Cha Hae-in' });
      G.turnHistory.usedNamedAbilities = [`${playerId}:Cha Hae-in`];
      expect(checkAbilityPreamble(G, ability, sourceCardId, playerId)).toBe(false);
    });

    it('should mark named OPT as used if dryRun is false', () => {
      const G = createInitialState();
      const ability = createTestAbility({ id: 'a1', namedOPT: 'Cha Hae-in' });
      checkAbilityPreamble(G, ability, sourceCardId, playerId, false);
      expect(G.turnHistory.usedNamedAbilities).toContain(`${playerId}:Cha Hae-in`);
    });

    it('should NOT mark named OPT as used if dryRun is true', () => {
      const G = createInitialState();
      const ability = createTestAbility({ id: 'a1', namedOPT: 'Cha Hae-in' });
      checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(G.turnHistory.usedNamedAbilities).not.toContain(`${playerId}:Cha Hae-in`);
    });
  });

  describe('dryRun (Validation) mode', () => {
    it('should return false if conditions are not met', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cond-1',
        conditions: [{ type: 'energyCheck', operator: '>=', value: 10 }],
      });

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(false);
    });

    it('should return true if conditions are met', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cond-1',
        conditions: [{ type: 'energyCheck', operator: '>=', value: 2 }],
      });
      G.playerField.energyAvailable = 3;

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(true);
    });

    it('should return false if AP cost cannot be paid', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-1',
        cost: { ap: 2 },
      });
      G.playerField.apAvailable = 1;

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(false);
    });

    it('should return true if AP cost can be paid', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-1',
        cost: { ap: 1 },
      });
      G.playerField.apAvailable = 1;

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(true);
    });

    it('should return false if resting cost cannot be paid (already rested)', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-rest',
        cost: { resting: true },
      });
      G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 1 })];

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(false);
    });

    it('should return true if resting cost can be paid (active)', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-rest',
        cost: { resting: true },
      });
      G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 0 })];

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(true);
    });

    it('should return false if interactive cost (discard) has no valid targets', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-discard',
        cost: { discardRestrictions: { type: 'site' } },
      });
      G.playerField.hand = [createTestCard({ type: 'character' })];

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(false);
    });

    it('should return true if interactive cost (discard) has valid targets', () => {
      const G = createInitialState();
      const ability = createTestAbility({
        id: 'cost-discard',
        cost: { discardRestrictions: { type: 'character' } },
      });
      G.playerField.hand = [createTestCard({ type: 'character' })];

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(true);
    });
  });

  describe('card zone validation', () => {
    it('should return false if activateMain card is in sidelined and has no sidelined condition', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.sidelined = [card];

      const ability = createTestAbility({
        id: 'a1',
        timing: 'activateMain',
      });

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId);
      expect(result).toBe(false);
    });

    it('should return true if activateMain card is in sidelined and has explicit sideline condition', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.sidelined = [card];

      const ability = createTestAbility({
        id: 'a1',
        timing: 'activateMain',
        conditions: [{ type: 'zoneCheck', value: 'sidelined' }],
      });

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId);
      expect(result).toBe(true);
    });

    it('should return true if activateMain card is on frontline', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.frontLine = [card];

      const ability = createTestAbility({
        id: 'a1',
        timing: 'activateMain',
      });

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId);
      expect(result).toBe(true);
    });

    it('should return true for other timings (like onSidelined) when card is in sidelined', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.sidelined = [card];

      const ability = createTestAbility({
        id: 'a1',
        timing: 'onSidelined',
      });

      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId);
      expect(result).toBe(true);
    });
  });

  describe('onPlayed frontline condition deferral during trigger collection', () => {
    it('defers positive frontline zoneCheck for a raided card in energyLine during trigger collection', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId, isRaided: true });
      G.playerField.energyLine = [card];

      const ability = createTestAbility({
        id: 'onPlayed-frontline',
        timing: 'onPlayed',
        conditions: [{ type: 'isRaided' }, { type: 'zoneCheck', value: 'frontLine' }],
      });

      const result = checkAbilityPreamble(
        G,
        ability,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(result).toBe(true);
    });

    it('rejects frontline zoneCheck during execution time (no isTriggerCollection flag) even if dryRun is true', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId, isRaided: true });
      G.playerField.energyLine = [card];

      const ability = createTestAbility({
        id: 'onPlayed-frontline',
        timing: 'onPlayed',
        conditions: [{ type: 'isRaided' }, { type: 'zoneCheck', value: 'frontLine' }],
      });

      // Simulating execution check (e.g. shouldDryRunPreamble)
      const result = checkAbilityPreamble(G, ability, sourceCardId, playerId, true);
      expect(result).toBe(false);
    });

    it('rejects frontline zoneCheck for non-raided cards in energyLine during trigger collection', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId, isRaided: false });
      G.playerField.energyLine = [card];

      const ability = createTestAbility({
        id: 'onPlayed-frontline',
        timing: 'onPlayed',
        conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
      });

      const result = checkAbilityPreamble(
        G,
        ability,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(result).toBe(false);
    });

    it('rejects during trigger collection if another unrelated condition fails', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId, isRaided: true });
      G.playerField.energyLine = [card];
      G.playerField.energyAvailable = 2;

      const ability = createTestAbility({
        id: 'onPlayed-frontline-high-energy',
        timing: 'onPlayed',
        conditions: [
          { type: 'isRaided' },
          { type: 'zoneCheck', value: 'frontLine' },
          { type: 'energyCheck', operator: '>=', value: 10 },
        ],
      });

      const result = checkAbilityPreamble(
        G,
        ability,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(result).toBe(false);
    });

    it('does not defer negated or count-based zoneChecks during trigger collection', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId, isRaided: true });
      G.playerField.energyLine = [card];

      const negatedAbility = createTestAbility({
        id: 'onPlayed-not-frontline',
        timing: 'onPlayed',
        conditions: [{ type: 'zoneCheck', value: 'energyLine', operator: '!=' }],
      });

      const resultNegated = checkAbilityPreamble(
        G,
        negatedAbility,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(resultNegated).toBe(false);

      const countAbility = createTestAbility({
        id: 'onPlayed-frontline-count',
        timing: 'onPlayed',
        conditions: [{ type: 'zoneCheck', value: 'frontLine', count: 2 }],
      });

      const resultCount = checkAbilityPreamble(
        G,
        countAbility,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(resultCount).toBe(false);
    });
  });

  describe('onTrigger raid energyCheck deferral during trigger collection', () => {
    it('defers energyCheck for an onTrigger raid ability during trigger collection', () => {
      const G = createInitialState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.resolution = [card];

      const raidAbility = createTestAbility({
        id: 'onTrigger-raid',
        timing: 'onTrigger',
        triggerType: 'raid',
        actions: [{ type: 'raid', target: 'choice' }],
        conditions: [{ type: 'energyCheck', operator: '>=', value: 4 }],
      });

      // Player has 0 energy, so conditionsMet normally fails
      const resultCollection = checkAbilityPreamble(
        G,
        raidAbility,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
        { isTriggerCollection: true },
      );
      expect(resultCollection).toBe(true);

      // During execution (no isTriggerCollection), energyCheck is enforced
      const resultExecution = checkAbilityPreamble(
        G,
        raidAbility,
        sourceCardId,
        playerId,
        true,
        undefined,
        undefined,
      );
      expect(resultExecution).toBe(false);
    });
  });
});
