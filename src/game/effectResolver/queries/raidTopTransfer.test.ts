import { describe, expect, it } from 'vitest';
import type { TransferRaidTopAction } from '../../../types/actions/transferRaidTop';
import { transferRaidTopHandler } from '../../actions/transferRaidTop';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getValidRaidTopTransferTargets } from './raidTopTransfer';

function setup() {
  const G = createTestGameState();
  const name = 'Pilot';
  const base = createTestCard({ gameCardId: 'old', name });
  const top = createTestCard({
    gameCardId: 'top',
    isRaided: true,
    raidTargets: [name],
    raidedCard: base.gameCardId,
    cardsUnder: [base],
    restForDuration: 1,
  });
  const resting = createTestCard({ gameCardId: 'resting', name, restForDuration: 1 });
  const ready = createTestCard({ gameCardId: 'ready', name, restForDuration: 0 });
  G.playerField.frontLine.push(top, resting, ready);
  const action: TransferRaidTopAction = {
    type: 'transferRaidTop',
    target: 'choice',
    restrictions: { hasAttackedThisTurn: false, hasRaid: false, name },
  };
  return { G, action };
}

describe('Raid top transfer', () => {
  it('offers and transfers onto a resting non-attacker, excluding a readied attacker', () => {
    const { G, action } = setup();
    G.turnHistory.attackCount.ready = 1;
    expect(getValidRaidTopTransferTargets(G, action, 'top', '0')).toEqual(['resting']);
    expect(
      transferRaidTopHandler(G, { ...action, chosenTargets: ['resting'] }, 'top', '0', 0),
    ).toBe(1);
    expect(G.playerField.frontLine[0]).toMatchObject({ gameCardId: 'old', restForDuration: 1 });
    expect(G.playerField.frontLine[1]).toMatchObject({
      gameCardId: 'top',
      raidedCard: 'resting',
      isRaided: true,
    });
  });

  it('rechecks attack history at resolution without detaching the original base', () => {
    const { G, action } = setup();
    expect(getValidRaidTopTransferTargets(G, action, 'top', '0')).toContain('resting');
    G.turnHistory.attackCount.resting = 1;
    expect(
      transferRaidTopHandler(G, { ...action, chosenTargets: ['resting'] }, 'top', '0', 0),
    ).toBe(0);
    expect(G.playerField.frontLine[0]).toMatchObject({ gameCardId: 'top', raidedCard: 'old' });
  });

  it.each([{}, { isResting: false }, { isResting: false, hasAttackedThisTurn: false }])(
    'keeps active-only transfers for %o',
    (restrictions) => {
      const { G, action } = setup();
      action.restrictions = restrictions;
      expect(getValidRaidTopTransferTargets(G, action, 'top', '0')).toEqual(['ready']);
      expect(
        transferRaidTopHandler(G, { ...action, chosenTargets: ['resting'] }, 'top', '0', 0),
      ).toBe(0);
    },
  );
});
