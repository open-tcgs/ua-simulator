import { describe, it, expect } from 'vitest';
import { canActivateAbility } from './canActivateAbility';
import { createTestGameState, createTestCard, createTestAbility } from '../../test/factories';
import type { CardAbility } from '../../../types/actions/publicTypes';

describe('canActivateAbility query', () => {
  const playerId = '0';
  const sourceCardId = 'source-1';

  it('preflights a saved movement source before committing a mandatory choice', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: sourceCardId,
        keywords: { immobile: { name: 'immobile', value: 1 } },
      }),
    ];
    const ability = createTestAbility({
      timing: 'activateMain',
      actions: [],
      choices: [
        {
          id: 'move',
          description: 'Move a character',
          requireLegalFirstTarget: true,
          actions: [
            {
              type: 'chooseTarget',
              target: 'choice',
              resultKey: 'source',
              restrictions: {
                targetField: 'self',
                zones: ['frontLine'],
                minSelection: 1,
                maxSelection: 1,
              },
            },
            {
              type: 'lineMove',
              target: 'choice',
              mode: 'moveOrSwap',
              restrictions: {
                targetField: 'self',
                zones: ['frontLine'],
                savedResultKey: 'source',
                minSelection: 1,
                maxSelection: 1,
              },
            },
          ],
        },
      ],
    });
    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(false);
    ability.choices?.push({
      id: 'draw',
      description: 'Draw',
      actions: [{ type: 'draw', count: 1 }],
    });
    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(true);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  it.each([0, 1])('requires a copy donor when the minimum is %s', (minSelection) => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId })];
    const ability = createTestAbility({
      id: 'copy-opt',
      timing: 'activateMain',
      oncePerTurn: true,
      actions: [
        {
          type: 'gainAbility',
          target: 'self',
          isInteractive: true,
          restrictions: { excludeSource: true, zones: ['frontLine'], minSelection },
          deriveFromSource: {
            target: 'choice',
            abilityTiming: 'activateMain',
            costIncludes: { ap: 1 },
          },
        },
      ],
    });

    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(minSelection === 0);
    G.playerField.frontLine.push(
      createTestCard({
        gameCardId: 'donor',
        abilities: [createTestAbility({ timing: 'activateMain', cost: { ap: 1 } })],
      }),
    );
    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(true);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  describe('instance-scoped choice admission', () => {
    const choice = {
      id: 'once',
      description: 'Draw a card.',
      oncePerTurn: true,
      actions: [{ type: 'draw', count: 1 }],
    } as const;

    function createMenuState(overrides: Partial<CardAbility> = {}) {
      const ability = createTestAbility({
        id: 'instance-menu',
        timing: 'activateMain',
        actions: [],
        choices: [{ ...choice, actions: [...choice.actions] }],
        ...overrides,
      });
      const G = createTestGameState();
      G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 0 })];
      const usedKey = `${playerId}:choice:${JSON.stringify([sourceCardId, ability.id])}:${JSON.stringify(choice.id)}`;
      G.turnHistory.usedNamedAbilities = [usedKey];
      return { G, ability, usedKey };
    }

    it('uses the committed copy, ability and choice identity without spending or recording anything', () => {
      const { G, ability, usedKey } = createMenuState();
      expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(false);
      expect(canActivateAbility(G, { ...ability, id: 'other-menu' }, sourceCardId, playerId)).toBe(
        true,
      );
      expect(G.turnHistory.usedNamedAbilities).toEqual([usedKey]);
      expect(G.playerField.frontLine[0].restForDuration).toBe(0);
    });

    it('rejects an exhausted named menu before its opening target selection', () => {
      const { G, ability } = createMenuState({
        actions: [
          {
            type: 'chooseTarget',
            target: 'choice',
            restrictions: { minSelection: 1, zones: ['frontLine'] },
          },
        ],
        resolveActionsBeforeChoice: true,
        choices: ['first', 'second'].map((id) => ({
          ...choice,
          id,
          oncePerTurn: false,
          namedOPTsToMark: [id],
          actions: [...choice.actions],
        })),
      });
      G.turnHistory.usedNamedAbilities = ['0:first'];
      expect(canActivateAbility(G, ability, sourceCardId, '0')).toBe(true);
      G.turnHistory.usedNamedAbilities.push('0:second');
      expect(canActivateAbility(G, ability, sourceCardId, '0')).toBe(false);
      const opponentSource = 'opponent-menu-source';
      G.playerTwoField.frontLine = [createTestCard({ gameCardId: opponentSource })];
      expect(canActivateAbility(G, ability, opponentSource, '1')).toBe(true);
      expect(G.turnHistory.usedNamedAbilities).toEqual(['0:first', '0:second']);
    });

    it.each<{ name: string; overrides: Partial<CardAbility> }>([
      { name: 'optional activation', overrides: { optional: true } },
      {
        name: 'an optional fallback',
        overrides: {
          optional: true,
          optionalFallback: { description: 'Draw a card.', actions: [{ type: 'draw', count: 1 }] },
        },
      },
      { name: 'root actions', overrides: { actions: [{ type: 'draw', count: 1 }] } },
      {
        name: 'pre-choice actions',
        overrides: { resolveActionsBeforeChoice: true, actions: [{ type: 'draw', count: 1 }] },
      },
      { name: 'a choose-all variant', overrides: { chooseAllIf: [{ type: 'always' }] } },
      {
        name: 'a no-choice continuation',
        overrides: {
          noValidChoiceContinuation: { ...choice, id: 'continue', actions: [...choice.actions] },
        },
      },
      {
        name: 'an unlimited branch',
        overrides: {
          choices: [
            { ...choice, actions: [...choice.actions] },
            { ...choice, id: 'unlimited', oncePerTurn: false, actions: [...choice.actions] },
          ],
        },
      },
      {
        name: 'a still-unused choice that permits zero eligible cards',
        overrides: {
          choices: [
            { ...choice, actions: [...choice.actions] },
            {
              id: 'up-to-one',
              description: 'Play up to one card from hand.',
              oncePerTurn: true,
              actions: [
                {
                  type: 'playCard',
                  target: 'choice',
                  zones: ['hand'],
                  minSelection: 0,
                  maxSelection: 1,
                },
              ],
            },
          ],
        },
      },
    ])('preserves admission with $name', ({ overrides }) => {
      const { G, ability } = createMenuState(overrides);
      expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(true);
    });
  });

  it('requires a legal partner for a mandatory one-card swap without marking it used', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId })];
    G.playerField.energyLine = [
      createTestCard({ gameCardId: 'prohibited-partner', canMoveToFrontLine: false }),
    ];
    const ability = createTestAbility({
      id: 'swap-opt',
      timing: 'activateMain',
      oncePerTurn: true,
      actions: [
        {
          type: 'swap',
          target: 'choice',
          restrictions: {
            zones: ['energyLine'],
            targetField: 'self',
            minSelection: 1,
            maxSelection: 1,
          },
        },
      ],
    });

    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(false);
    G.playerField.energyLine.push(createTestCard({ gameCardId: 'legal-partner' }));
    expect(canActivateAbility(G, ability, sourceCardId, playerId)).toBe(true);
    expect(G.turnHistory.usedAbilities).toEqual([]);
  });

  it('should return true for a basic ability with no cost or conditions', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({ id: 'a1' });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false when the source card abilities are suppressed', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId, abilitiesSuppressed: true });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({ id: 'suppressed-1', timing: 'activateMain' });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return false when the source card suppresses the ability timing', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId, suppressedTimings: ['activateMain'] });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({ id: 'suppressed-timing-1', timing: 'activateMain' });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });
  it('should return false if Once-Per-Turn ability was already used', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({ id: 'opt-1', oncePerTurn: true });
    G.turnHistory.usedAbilities = ['opt-1'];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if Once-Per-Turn ability was NOT yet used', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({ id: 'opt-1', oncePerTurn: true });
    G.turnHistory.usedAbilities = [];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false if conditions are not met', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cond-1',
      conditions: [{ type: 'energyCheck', operator: '>=', value: 10 }],
    });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if conditions are met', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cond-1',
      conditions: [{ type: 'energyCheck', operator: '>=', value: 2 }],
    });
    G.playerField.energyAvailable = 3;

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false if AP cost cannot be paid', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cost-1',
      cost: { ap: 2 },
    });
    G.playerField.apAvailable = 1;

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if AP cost can be paid', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cost-1',
      cost: { ap: 1 },
    });
    G.playerField.apAvailable = 1;

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false if resting cost cannot be paid (already rested)', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'cost-rest',
      cost: { resting: true },
    });
    G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 1 })];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if resting cost can be paid (active)', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'cost-rest',
      cost: { resting: true },
    });
    G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 0 })];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false if interactive cost (discard) has no valid targets', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cost-discard',
      cost: { discardRestrictions: { type: 'site' } },
    });
    G.playerField.hand = [createTestCard({ type: 'character' })];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if interactive cost (discard) has valid targets', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];
    const ability = createTestAbility({
      id: 'cost-discard',
      cost: { discardRestrictions: { type: 'character' } },
    });
    G.playerField.hand = [createTestCard({ type: 'character' })];

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  it('should return false if activateMain has a mandatory choice action with no legal targets', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];

    const ability = createTestAbility({
      id: 'target-required',
      timing: 'activateMain',
      actions: [
        {
          type: 'gainKeyword',
          target: 'choice',
          keyword: 'impact',
          restrictions: { name: 'SampleCG SampleCH', targetField: 'self' },
        },
      ],
    });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(false);
  });

  it('should return true if activateMain has a mandatory choice action with legal targets', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    const target = createTestCard({ gameCardId: 'fixtureBU-1', name: 'SampleCG SampleCH' });
    G.playerField.frontLine = [card, target];

    const ability = createTestAbility({
      id: 'target-required',
      timing: 'activateMain',
      actions: [
        {
          type: 'gainKeyword',
          target: 'choice',
          keyword: 'impact',
          restrictions: { name: 'SampleCG SampleCH', targetField: 'self' },
        },
      ],
    });

    const result = canActivateAbility(G, ability, sourceCardId, playerId);
    expect(result).toBe(true);
  });

  describe('card zone validation integration', () => {
    it('should return false if activateMain card is in sidelined and does not have sideline condition', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.sidelined = [card];

      const ability = createTestAbility({ timing: 'activateMain' });

      const result = canActivateAbility(G, ability, sourceCardId, playerId);
      expect(result).toBe(false);
    });

    it('should return true if activateMain card is in sidelined and has sideline condition', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: sourceCardId });
      G.playerField.sidelined = [card];

      const ability = createTestAbility({
        timing: 'activateMain',
        conditions: [{ type: 'zoneCheck', value: 'sidelined' }],
      });

      const result = canActivateAbility(G, ability, sourceCardId, playerId);
      expect(result).toBe(true);
    });
  });
});
