import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from './test';
import { PreventBlockingActionSchema } from '../types/actions/preventBlocking';
import { BlockingRestrictionFieldEffectSchema } from '../types/gameState/fieldEffects/blockingRestriction';
import { preventBlockingHandler } from './actions/preventBlocking';
import { isLegalBlocker } from './effectResolver/queries/isLegalBlocker';
import { checkCardMatch } from './effectResolver/queries/checkCardMatch';

const attackerRestrictions = { name: { type: 'regex', value: 'Deviluke' } } as const;
const restriction = {
  type: 'preventBlocking' as const,
  targetCardIds: ['blocked'],
  duration: 'turn' as const,
  attackerRestrictions,
};
describe('attacker-filtered block restrictions', () => {
  it('persists a typed filter and combines it with the first-attack scope', () => {
    const G = createTestGameState();
    const blocked = createTestCard({ gameCardId: 'blocked', restForDuration: 0 });
    const named = createTestCard({ gameCardId: 'named', name: 'Lala Satalin Deviluke' });
    G.playerTwoField.frontLine = [blocked];
    G.playerField.frontLine = [createTestCard({ gameCardId: 'other' }), named];
    const combat = {
      ...G.combatState,
      attackerId: '0',
      attackerIndex: 0,
      attackerZone: 'frontLine' as const,
      attackerCardId: 'named',
      targetedPlayer: '1',
    };
    preventBlockingHandler(
      G,
      PreventBlockingActionSchema.parse({
        ...restriction,
        blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
      }),
      'source',
      '0',
    );
    expect(
      BlockingRestrictionFieldEffectSchema.parse(G.fieldEffects[0]).attackerRestrictions,
    ).toEqual(attackerRestrictions);
    G.turnHistory.attackCountByPlayer = { '0': 1 };
    expect(isLegalBlocker(G, blocked, '1', combat)).toBe(false);
    expect(isLegalBlocker(G, blocked, '1', { ...combat, attackerCardId: 'other' })).toBe(true);
    expect(isLegalBlocker(G, blocked, '1', { ...combat, attackerCardId: 'missing' })).toBe(true);
    G.turnHistory.attackCountByPlayer = { '0': 2 };
    expect(isLegalBlocker(G, blocked, '1', combat)).toBe(true);
  });
  it('does not turn an attack-specific grant into a blanket restriction for payoffs', () => {
    const G = createTestGameState();
    const blocked = createTestCard({ gameCardId: 'blocked' });
    preventBlockingHandler(G, restriction, 'source', '0');
    expect(
      checkCardMatch(blocked, { hasActionRestriction: { kinds: ['block'] } }, { G, playerId: '0' }),
    ).toBe(false);
  });
  it('rejects a forged block and allows the recipient to block a different attacker', async () => {
    const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
    d.setTurn('0').setLife('0', 5).setLife('1', 5);
    const add = (id: string, name: string, player: '0' | '1') =>
      d.addCard(
        createTestCard({
          name,
          gameCardId: id,
          restForDuration: 0,
          power: player === '1' ? 5000 : 1000,
        }),
        { id, zone: 'frontLine', player },
      );
    const named = add('named', 'Lala Deviluke', '0');
    const other = add('other', 'Rito', '0');
    const blocked = add('blocked', 'Blocked', '1');
    const legal = add('legal', 'Legal', '1');
    const source = d.addCard(
      createTestCard({
        abilities: [{ id: 'restrict', timing: 'activateMain', actions: [restriction] }],
      }),
      { zone: 'energyLine' },
    );
    await d.activateMainAbility(source, 'restrict');
    await d.attack(named, '0');
    await d.targetLife(0, '1');
    await expect(d.declareBlock(blocked, '1')).rejects.toThrow();
    expect((await d.declareBlock(legal, '1')).applied).toBe(true);
    await d.attack(other, '0');
    await d.targetLife(0, '1');
    expect((await d.declareBlock(blocked, '1')).applied).toBe(true);
  });
});
