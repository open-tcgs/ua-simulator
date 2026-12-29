import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('ability departure prevention public path', () => {
  it('prevents a qualifying own ability departure before the card leaves the field', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 5).setLife('1', 5).addEnergy('0', 1).setTurn('0');
    const protectedId = driver.addCard(
      createTestCard({
        gameCardId: 'public-ability-protected',
        restForDuration: 0,
        abilities: [
          {
            id: 'public-ability-protection',
            timing: 'continuous',
            actions: [
              {
                type: 'replacementEffect',
                effectType: 'doesNotLeaveInstead',
                departureCauses: ['ability'],
              },
            ],
          },
          {
            id: 'public-ability-departure',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'sidelined' }],
          },
        ],
      }),
      { id: 'public-ability-protected', zone: 'frontLine', player: '0' },
    );
    driver.updateResources('0');

    expect((await driver.activateMainAbility(protectedId)).applied).toBe(true);
    expect(driver.isInZone(protectedId, 'frontLine', '0')).toBe(true);
    expect(driver.isInZone(protectedId, 'sidelined', '0')).toBe(false);
  });
});
