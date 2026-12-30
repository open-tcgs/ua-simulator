import { describe, it, expect } from 'vitest';
import { CardAbilitySchema } from '../../types/actions/schemas';
import { RevealActionSchema } from '../../types/actions/reveal';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import { createIntegrationMatch } from '../test/driver/integrationMatch';
import { canExecuteActionStep } from '../effectResolver/logic/confirmAbilityTargets/executeActionStep';
const actions = [
  {
    type: 'reveal',
    sourceZone: 'hand',
    target: 'opponentDecision',
    keepHidden: 1,
    restrictions: { zones: ['hand'], targetField: 'opponent', minSelection: 1, maxSelection: 1 },
    saveResultAs: 'exposed',
  },
  {
    type: 'moveToZone',
    target: 'choice',
    destinationZone: 'sidelined',
    restrictions: {
      zones: ['hand'],
      targetField: 'opponent',
      savedResultKey: 'exposed',
      minSelection: 0,
      maxSelection: 1,
    },
  },
  {
    type: 'draw',
    count: 1,
    targetPlayer: 'opponent',
    executeIfCount: { operator: '>=', value: 1 },
  },
];
const ability = CardAbilitySchema.parse({ id: 'reserve', timing: 'activateMain', actions });
function setup(count = 3) {
  const d = new GameTestDriver(undefined, {
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  d.setLife('0', 5).setLife('1', 5);
  d.addCard(createTestCard({ abilities: [ability] }), { zone: 'frontLine', id: 'source' });
  for (const id of ['exception', 'a1', 'a2'].slice(0, count))
    d.addCard(createTestCard({ name: 'private-' + id, cardNumber: 'number-' + id }), {
      zone: 'hand',
      player: '1',
      id,
    });
  d.addCard(createTestCard(), { zone: 'deck', player: '1', id: 'drawn' });
  return d;
}
describe('hand reservation', () => {
  it('requires an exact private owner decision for this reveal', () => {
    expect(RevealActionSchema.safeParse(actions[0]).success).toBe(true);
    for (const invalid of [
      { keepHidden: 2 },
      { targetGroup: 'hidden' },
      { chosenTargets: ['hidden'] },
      { saveResultAs: '' },
      { target: 'choice' },
      { count: 2 },
      { isPublic: false },
      { sourceZone: 'deck' },
      { destinationZone: 'hand' },
      { isInteractive: false },
      { restrictions: { targetField: 'self' } },
    ])
      expect(RevealActionSchema.safeParse({ ...actions[0], ...invalid }).success).toBe(false);
  });
  it('keeps the exception out of state, selection history and move logs', async () => {
    const m = await createIntegrationMatch(setup().getSeed(), '0');
    try {
      const token = (player: '0' | '1') => m.getState(player).activeResolution?.resolutionDecision;
      const start = m.getMoveLog('0').length;
      const opaque = () => {
        expect(JSON.stringify(m.getStoreState('0')).includes('exception')).toBe(false);
        expect(JSON.stringify(m.getMoveLog('0').slice(start)).includes('exception')).toBe(false);
      };
      opaque();
      expect((await m.activateMainAbility('source', '0', 'reserve')).applied).toBe(true);
      expect(m.getCtx('1').activePlayers).toEqual({ '1': 'pickAbilityTarget' });
      expect(m.getState('1').activeResolution?.validTargets).toEqual(['exception', 'a1', 'a2']);
      opaque();
      expect((await m.pickAbilityTarget('exception', '0', token('0'))).applied).toBe(false);
      expect((await m.pickAbilityTarget('exception', '1', token('1'))).applied).toBe(true);
      opaque();
      expect(m.getState('1').activeResolution?.targets).toEqual(['exception']);
      expect(
        m.getMoveLog('0').find((e) => e.action.payload.type === 'pickAbilityTarget')?.action.payload
          .args,
      ).toBeNull();
      expect(
        JSON.stringify(
          m.getMoveLog('1').filter((e) => e.action.payload.type === 'pickAbilityTarget'),
        ).includes('exception'),
      ).toBe(true);
      const stale = structuredClone(m.getState('1'));
      stale.playerTwoField.hand.shift();
      expect(canExecuteActionStep(stale, stale.pendingAbilities[0])).toBe(false);
      expect((await m.confirmAbilityTargets('1', token('1'))).applied).toBe(true);
      opaque();
      expect(m.getCtx('0').activePlayers).toEqual({ '0': 'pickAbilityTarget' });
      const a = m.getState('0').activeResolution;
      expect(a?.savedActionResults?.exposed).toEqual(['a1', 'a2']);
      expect(a?.validTargets).toEqual(['a1', 'a2']);
      expect(
        m
          .getState('0')
          .turnHistory.events.filter((e) => e.type === 'reveal')
          .map((e) => e.cardId),
      ).toEqual(['a1', 'a2']);
      expect((await m.pickAbilityTarget('exception', '0', token('0'))).applied).toBe(false);
      expect((await m.pickAbilityTarget('a1', '0', token('0'))).applied).toBe(true);
      const changed = structuredClone(m.getState('1'));
      changed.playerTwoField.hand[1] = createTestCard({ gameCardId: 'new' });
      expect(canExecuteActionStep(changed, changed.pendingAbilities[0])).toBe(false);
      changed.activeResolution!.targets = ['new'];
      expect(canExecuteActionStep(changed, changed.pendingAbilities[0])).toBe(false);
      expect((await m.confirmAbilityTargets('0', token('0'))).applied).toBe(true);
      opaque();
      expect(m.getState('1').playerTwoField.hand.map((c) => c.gameCardId)).toEqual([
        'exception',
        'a2',
        'drawn',
      ]);
      expect(m.getState('1').playerTwoField.sidelined.map((c) => c.gameCardId)).toEqual(['a1']);
      expect(m.getState('0').playerTwoField.hand.map((c) => c.cardNumber)).toEqual([
        'hidden',
        'hidden',
        'hidden',
      ]);
    } finally {
      m.dispose();
    }
  });
  it('reverses the owners and allows the controller to decline without drawing', async () => {
    const seed = setup().getSeed();
    const m = await createIntegrationMatch(
      { ...seed, playerField: seed.playerTwoField, playerTwoField: seed.playerField },
      '1',
    );
    try {
      const token = (player: '0' | '1') => m.getState(player).activeResolution?.resolutionDecision;
      expect((await m.activateMainAbility('source', '1', 'reserve')).applied).toBe(true);
      expect(m.getCtx('0').activePlayers).toEqual({ '0': 'pickAbilityTarget' });
      expect((await m.pickAbilityTarget('exception', '0', token('0'))).applied).toBe(true);
      expect(JSON.stringify(m.getStoreState('1')).includes('exception')).toBe(false);
      expect((await m.confirmAbilityTargets('0', token('0'))).applied).toBe(true);
      expect(m.getState('1').activeResolution?.validTargets).toEqual(['a1', 'a2']);
      expect((await m.confirmAbilityTargets('1', token('1'))).applied).toBe(true);
      expect(m.getState('0').playerField.hand).toHaveLength(3);
      expect(m.getState('0').playerField.deck).toHaveLength(1);
      expect(JSON.stringify(m.getStoreState('1')).includes('exception')).toBe(false);
    } finally {
      m.dispose();
    }
  });
  it.each([0, 1])('does not prompt or draw for %s card(s)', async (n) => {
    const d = setup(n);
    await d.activateMainAbility('source', 'reserve');
    expect(d.stage).toBe('main');
    expect(d.field('1').hand).toHaveLength(n);
    expect(d.field('1').deck).toHaveLength(1);
    expect(d.getStoreState('0').G.publicReveals).toEqual([]);
  });
});
