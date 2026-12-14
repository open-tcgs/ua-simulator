import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { applyRaid } from '../../atoms/raid';
import { getRaidStackPlayTargets } from './getRaidStackPlayTargets';

describe('getRaidStackPlayTargets', () => {
  it('resolves the original base of a stepped Raid independently of private attachments', () => {
    const G = createTestGameState();
    const unrelated = createTestCard({ gameCardId: 'unrelated', visibility: 'private' });
    const base = createTestCard({ gameCardId: 'base', cardsUnder: [unrelated] });
    const middle = applyRaid(createTestCard({ gameCardId: 'middle' }), base);
    const host = applyRaid(createTestCard({ gameCardId: 'host' }), middle);
    G.playerField.frontLine = [host];

    expect(
      getRaidStackPlayTargets(G, { type: 'playCard', target: 'sourceRaidBase' }, 'host', '0'),
    ).toEqual(['base']);
    const action = { type: 'playCard', target: 'sourceRaidBase' } as const;
    expect(
      getRaidStackPlayTargets(G, { ...action, restrictions: { zones: ['under'] } }, 'host', '0'),
    ).toEqual(['base']);
    expect(
      getRaidStackPlayTargets(
        G,
        { ...action, zones: ['sidelined'], restrictions: { zones: ['under'] } },
        'host',
        '0',
      ),
    ).toEqual([]);
  });

  it('resolves only the captured departed base while it is still available', () => {
    const G = createTestGameState();
    const base = createTestCard({ gameCardId: 'base' });
    G.playerField.sidelined = [createTestCard({ gameCardId: 'unrelated' }), base];
    const action = { type: 'playCard', target: 'departedRaidBase' } as const;
    const trigger = {
      playerId: '0',
      previousZone: 'frontLine',
      triggeringCardId: 'host',
      triggeringCardPreviousState: { isRaided: true, raidBaseCardId: 'base' },
    };
    expect(getRaidStackPlayTargets(G, action, 'host', '0', trigger)).toEqual(['base']);
    expect(
      getRaidStackPlayTargets(
        G,
        { ...action, zones: ['sidelined'], restrictions: { zones: ['under'] } },
        'host',
        '0',
        trigger,
      ),
    ).toEqual(['base']);
    expect(
      getRaidStackPlayTargets(
        G,
        { ...action, restrictions: { zones: ['under'] } },
        'host',
        '0',
        trigger,
      ),
    ).toEqual([]);
    expect(getRaidStackPlayTargets(G, action, 'unrelated-host', '0', trigger)).toEqual([]);
    G.playerField.sidelined.pop();
    G.playerField.hand.push(base);
    expect(getRaidStackPlayTargets(G, action, 'host', '0', trigger)).toEqual([]);
  });
});
