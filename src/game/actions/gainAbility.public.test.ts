import { executeActions } from '../effectResolver/execute';
import { getGrantedAbilities } from '../selectors/cardRuntime';
import { describe, expect, it } from 'vitest';
import { gainAbilityHandler } from './gainAbility';
import { createTestCard, createTestGameState } from '../test';
import { GameTestDriver } from '../test/gameTestDriver';
import { getPower } from '../effectResolver/queries/getPower';
import { processEndOfTurn } from '../moves/end';
import { orchestration as startTurn } from '../moves/start';
import type { GainAbilityAction } from '../../types/actions/families';

describe('gainAbility field effects', () => {
  it('grants a live front-line aura and preserves an earlier keyword removal from the same card', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
    const source = driver.addCard(
      createTestCard({
        power: 3500,
        abilities: [
          {
            id: 'on-play-aura',
            timing: 'onPlayed',
            actions: [
              {
                type: 'removeKeyword',
                target: 'opponentFrontLine',
                keyword: 'impact',
                duration: 'turn',
              },
              {
                type: 'gainAbility',
                target: 'self',
                duration: 'turn',
                grantedAbility: {
                  id: 'front-line-aura',
                  timing: 'continuous',
                  actions: [
                    {
                      type: 'modifyBP',
                      target: 'all',
                      amount: 500,
                      restrictions: {
                        targetField: 'self',
                        zones: ['frontLine'],
                        type: 'character',
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
      { zone: 'hand' },
    );
    const ally = driver.addCard(createTestCard({ power: 2000 }), { zone: 'frontLine' });
    const energyAlly = driver.addCard(createTestCard({ power: 2000 }), { zone: 'energyLine' });
    const laterAlly = driver.addCard(createTestCard({ power: 2000 }), { zone: 'hand' });
    const opponent = driver.addCard(
      createTestCard({ power: 2000, keywords: { impact: { name: 'impact', value: 1 } } }),
      { zone: 'frontLine', player: '1' },
    );

    await driver.playCard(source, 'frontLine');

    expect(driver.getPower(source)).toBe(4000);
    expect(driver.getPower(ally)).toBe(2500);
    expect(driver.getPower(energyAlly)).toBe(2000);
    expect(driver.getPower(opponent)).toBe(2000);
    expect(driver.getImpactValue(opponent)).toBe(0);
    expect(driver.G.fieldEffects).toContainEqual(
      expect.objectContaining({ type: 'keywordRemoval', sourceCardId: source, duration: 'turn' }),
    );

    await driver.playCard(laterAlly, 'frontLine');
    expect(driver.getPower(laterAlly)).toBe(2500);
    expect(driver.getPower(ally)).toBe(2500);

    await driver.advanceTurn();
    expect(driver.getPower(ally)).toBe(2000);
    expect(driver.getPower(laterAlly)).toBe(2000);
    expect(driver.getImpactValue(opponent)).toBe(1);
    expect(
      driver.G.fieldEffects.some(
        (effect) => effect.type === 'statModifier' && effect.sourceCardId === source,
      ),
    ).toBe(false);
  });

  it('keeps overlapping grant lifetimes independent when an area BP ability is granted again', () => {
    const source = createTestCard({ power: 3500 });
    const G = createTestGameState();
    G.playerField.frontLine = [source];
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'self',
      duration: 'turn',
      grantedAbility: {
        id: 'repeatable-aura',
        timing: 'continuous',
        actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
      },
    };

    gainAbilityHandler(G, action, source.gameCardId, '0');
    gainAbilityHandler(G, { ...action, duration: 'untilStartOfNextTurn' }, source.gameCardId, '0');
    expect(getPower(source, G)).toBe(4500);

    processEndOfTurn(G.playerField, G.playerTwoField, G);
    expect(getPower(source, G)).toBe(4000);

    gainAbilityHandler(G, action, source.gameCardId, '0');
    expect(getPower(source, G)).toBe(4500);
  });

  it('expires an opposing grant on the recipient turn even after the source leaves', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'recipient' });
    G.playerTwoField.energyLine = [target];
    const ability = { id: 'recipient-clock', timing: 'continuous', actions: [] } as const;
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: ['recipient'],
      duration: 'untilStartOfNextTurn',
      grantedAbility: { ...ability, actions: [] },
    };
    expect(gainAbilityHandler(G, action, 'departed-source', '0')).toBe(1);

    startTurn.processStartOfTurn(G, '0', 2);
    expect(getGrantedAbilities(target, G)).toHaveLength(1);
    startTurn.processStartOfTurn(G, '1', 3);
    expect(getGrantedAbilities(target, G)).toHaveLength(0);
  });
});

describe('gainAbilityHandler resultCountMode', () => {
  it('returns granted count by default', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: ['target'],
      grantedAbility: {
        id: 'granted-draw',
        timing: 'onAttack',
        actions: [{ type: 'draw', count: 1 }],
      },
    };
    const result = gainAbilityHandler(G, action, 'source', '0', 3);
    expect(result).toBe(1);
    expect(getGrantedAbilities(target, G)).toHaveLength(1);
    expect(target.tempAbilities ?? []).toEqual([]);
    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'resolvedAbilityGrant',
        targetCardId: 'target',
        sourceCardId: 'source',
        ability: { id: 'granted-draw', timing: 'onAttack', actions: [{ type: 'draw', count: 1 }] },
      }),
    );
  });

  it('gives each recipient an independent identity for a once-per-turn ability', () => {
    const G = createTestGameState();
    const first = createTestCard({ gameCardId: 'first', type: 'character' });
    const second = createTestCard({ gameCardId: 'second', type: 'character' });
    G.playerField.frontLine = [first, second];
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: ['first', 'second'],
      grantedAbility: {
        id: 'granted-draw',
        timing: 'onAttack',
        oncePerTurn: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    };
    expect(gainAbilityHandler(G, action, 'source', '0')).toBe(2);
    expect(getGrantedAbilities(first, G)?.[0]?.id).not.toBe(getGrantedAbilities(second, G)[0]?.id);
  });

  it('preserves incoming count when resultCountMode is preserve', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: ['target'],
      resultCountMode: 'preserve',
      grantedAbility: {
        id: 'granted-draw',
        timing: 'onAttack',
        actions: [{ type: 'draw', count: 1 }],
      },
    };
    const result = gainAbilityHandler(G, action, 'source', '0', 3);
    // Ability is still granted, but return value is preserved from previous sideline count
    expect(result).toBe(3);
    expect(getGrantedAbilities(target, G)).toHaveLength(1);
  });

  it('preserves incoming count even when no ability granted (no valid target)', () => {
    const G = createTestGameState();
    // No card with id 'missing' exists, so grantedCount stays 0 — preserve must still return lastCount
    const action: GainAbilityAction = {
      type: 'gainAbility',
      target: 'choice',
      chosenTargets: ['missing'],
      resultCountMode: 'preserve',
      grantedAbility: {
        id: 'granted-draw',
        timing: 'onAttack',
        actions: [{ type: 'draw', count: 1 }],
      },
    };
    const result = gainAbilityHandler(G, action, 'source', '0', 2);
    expect(result).toBe(2);
  });

  it('sequential preserve chain does not mask zero-count semantics for caller gates', () => {
    for (const count of [0, 1, 2, 3]) {
      const G = createTestGameState();
      const target = createTestCard({ gameCardId: 'target' });
      G.playerField.frontLine = [target];
      const grants: GainAbilityAction[] = [1, 2, 3].map((value) => ({
        type: 'gainAbility',
        target: 'self',
        resultCountMode: 'preserve',
        executeIfCount: { operator: '>=', value },
        grantedAbility: {
          id: 'draw-' + value,
          timing: 'onAttack',
          actions: [{ type: 'draw', count: 1 }],
        },
      }));
      expect(executeActions(G, grants, 'target', '0', count)).toBe(count);
      expect(getGrantedAbilities(target, G).map((ability) => ability.id)).toEqual(
        ['draw-1', 'draw-2', 'draw-3'].slice(0, count),
      );
    }
  });
});
