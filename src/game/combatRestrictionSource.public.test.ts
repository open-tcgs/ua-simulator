import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from './test';
import { preventAttackingHandler } from './actions/preventAttacking';
import { preventBlockingHandler } from './actions/preventBlocking';
import { matchesRestrictions } from './effectResolver/queries/matchesRestrictions';
import { CardRestrictionsSchema } from '../types/rules/restrictions';
import type { CardRestrictions } from '../types/rules/restrictions/schema';

const restrictions: CardRestrictions = {
  hasActionRestriction: {
    kinds: ['attack', 'block'],
    sourceRestrictions: { affinity: 'Seigi Chojin' },
  },
};

describe('combat restriction source affinity', () => {
  it('retains the authored predicate and rejects an empty list of prohibitions', () => {
    expect(CardRestrictionsSchema.parse(restrictions)).toEqual(restrictions);
    expect(CardRestrictionsSchema.safeParse({ hasActionRestriction: { kinds: [] } }).success).toBe(
      false,
    );
  });

  it.each(['attack', 'block'] as const)('retains the %s grant after its source leaves', (kind) => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target' });
    const source = createTestCard({ gameCardId: 'source', affinities: '[Seigi Chojin], [Other]' });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];
    const targetCardIds = [target.gameCardId];
    if (kind === 'attack')
      preventAttackingHandler(
        G,
        { type: 'preventAttacking', targetCardIds },
        source.gameCardId,
        '0',
      );
    else
      preventBlockingHandler(G, { type: 'preventBlocking', targetCardIds }, source.gameCardId, '0');
    G.playerField.frontLine = [];
    expect(matchesRestrictions(target, restrictions, { G })).toBe(true);
    expect(
      matchesRestrictions(
        target,
        { hasActionRestriction: { kinds: [kind === 'attack' ? 'block' : 'attack'] } },
        { G },
      ),
    ).toBe(false);
    expect(matchesRestrictions(source, restrictions, { G })).toBe(false);
    G.fieldEffects = [];
    expect(matchesRestrictions(target, restrictions, { G })).toBe(false);
  });

  it('requires a matching source, including for legacy effects, and ignores player limits', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', affinities: 'Seigi Chojin' });
    const source = createTestCard({ gameCardId: 'source', affinities: 'Other' });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];
    const grant = {
      type: 'attackingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
    } as const;
    G.fieldEffects = [{ ...grant, targetCardIds: ['target'] }];
    expect(matchesRestrictions(target, restrictions, { G })).toBe(false);
    source.affinities = 'Seigi Chojin';
    expect(matchesRestrictions(target, restrictions, { G })).toBe(true);
    // An explicit empty snapshot must not follow a later change to the source.
    G.fieldEffects = [{ ...grant, targetCardIds: ['target'], sourceAffinities: '' }];
    expect(matchesRestrictions(target, restrictions, { G })).toBe(false);
    G.fieldEffects = [{ ...grant, targetCardIds: ['target'], playerAttackLimit: 1 }];
    expect(matchesRestrictions(target, restrictions, { G })).toBe(false);
  });

  it.each(['preventAttacking', 'preventBlocking'] as const)(
    'reads a %s grant during the same public resolution',
    async (type) => {
      const driver = new GameTestDriver().setLife('0', 1).setLife('1', 5);
      const source = driver.addCard(
        createTestCard({
          affinities: 'Seigi Chojin',
          abilities: [
            {
              id: 'grant-then-check',
              timing: 'activateMain',
              description: 'Choose one of the following.',
              resolveActionsBeforeChoice: true,
              chooseAllIf: [{ type: 'lifeCount', operator: '<=', value: 1 }],
              actions: [
                {
                  type: 'chooseTarget',
                  target: 'opponentChoice',
                  resultKey: 'enemy',
                  restrictions: {
                    targetField: 'opponent',
                    type: 'character',
                    zones: ['frontLine'],
                    minSelection: 1,
                    maxSelection: 1,
                  },
                },
              ],
              choices: [
                {
                  id: 'lock',
                  description: 'Restrict the chosen character.',
                  actions: [{ type, target: 'lastChosen', duration: 'untilStartOfNextTurn' }],
                },
                {
                  id: 'payoff',
                  description: 'Sideline it if restricted.',
                  actions: [
                    {
                      type: 'sideline',
                      target: 'savedResult',
                      resultKey: 'enemy',
                      conditions: [
                        { type: 'savedResultCardMatch', resultKey: 'enemy', restrictions },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { zone: 'frontLine' },
      );
      const target = driver.addCard(createTestCard(), { zone: 'frontLine', player: '1' });
      const other = driver.addCard(createTestCard(), { zone: 'frontLine', player: '1' });
      expect((await driver.activateMainAbility(source)).applied).toBe(true);
      expect((await driver.pickTargets([target])).applied).toBe(true);
      expect(driver.isInZone(target, 'sidelined', '1')).toBe(true);
      expect(driver.isInZone(other, 'frontLine', '1')).toBe(true);
    },
  );
});
