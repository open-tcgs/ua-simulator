import { describe, expect, it } from 'vitest';
import {
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../../../game/test/factories';
import { directReturnedRaidBaseRestrictionHandler } from '../../../../game/effectResolver/conditions/directReturnedRaidBaseRestriction';

const condition = {
  type: 'directReturnedRaidBaseRestriction' as const,
  restrictions: { energyMax: 2, zones: ['sidelined'] as ['sidelined'] },
};

describe('directReturnedRaidBaseRestriction', () => {
  it('checks only the event-captured direct base in its post-split sideline zone', () => {
    const directBase = createTestCard({ gameCardId: 'direct-base', requiredEnergy: 2 });
    const unrelated = createTestCard({ gameCardId: 'unrelated', requiredEnergy: 1 });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [directBase, unrelated] }),
    });

    expect(
      directReturnedRaidBaseRestrictionHandler(G, condition, 'returned-top', '0', {
        playerId: '0',
        returnedTopId: 'returned-top',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toBe(true);
    expect(
      directReturnedRaidBaseRestrictionHandler(G, condition, 'returned-top', '0', {
        playerId: '0',
        returnedTopId: 'returned-top',
        directBaseId: unrelated.gameCardId,
        directBaseResultingZone: 'removal',
        wasRaidTopReturnReplacement: true,
      }),
    ).toBe(false);
    expect(
      directReturnedRaidBaseRestrictionHandler(G, condition, 'returned-top', '0', {
        playerId: '0',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
      }),
    ).toBe(false);

    G.playerField.sidelined = [unrelated];
    G.playerTwoField.sidelined = [directBase];
    expect(
      directReturnedRaidBaseRestrictionHandler(G, condition, 'returned-top', '0', {
        playerId: '0',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toBe(false);
  });
});
