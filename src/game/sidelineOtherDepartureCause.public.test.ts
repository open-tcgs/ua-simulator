import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import type { EffectAction } from '../types/actions/publicTypes';

const replacementId = 'protect-with-insect';
const protectedId = 'protected';

function sidelineAndDraw(targetField: 'self' | 'opponent'): EffectAction[] {
  return [
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'sidelined',
      minSelection: 1,
      maxSelection: 1,
      restrictions: { cardId: protectedId, targetField, zones: ['frontLine'] },
    },
    { type: 'draw', count: 1 },
  ];
}

function setup(redirect?: 'removal' | 'hand') {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 2);
  driver.addCard(
    createTestCard({
      abilities: [
        {
          id: replacementId,
          timing: 'duringOpponentsTurn',
          oncePerTurn: true,
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'sidelineOtherInstead',
              departureCauses: ['opponentAbility'],
              replacementRestrictions: {
                targetField: 'self',
                zones: ['frontLine'],
                affinity: 'Parasitic Insect',
              },
            },
          ],
        },
      ],
    }),
    { id: protectedId, zone: 'frontLine', player: '1' },
  );
  for (const id of ['insect', 'second-insect']) {
    driver.addCard(
      createTestCard({
        affinities: 'Parasitic Insect',
        movementReplacementRules: redirect
          ? [
              {
                id: 'self-redirect',
                effectType: 'selfSidelineToRemoval',
                appliesTo: 'self',
                fromZones: ['frontLine'],
                wouldMoveTo: 'sidelined',
                moveInsteadTo: redirect,
              },
            ]
          : [],
      }),
      {
        id,
        zone: 'frontLine',
        player: '1',
      },
    );
  }
  driver.addCard(createTestCard({ affinities: 'Parasitic Insect' }), {
    id: 'back-line-insect',
    zone: 'energyLine',
    player: '1',
  });
  driver.addCard(createTestCard(), { id: 'other-affinity', zone: 'frontLine', player: '1' });
  return driver;
}

function addOpponentEvent(driver: GameTestDriver, id: string) {
  return driver.addCard(
    createTestCard({
      type: 'event',
      abilities: [
        { id: `${id}-sideline`, timing: 'onPlayed', actions: sidelineAndDraw('opponent') },
      ],
    }),
    { id, zone: 'hand', player: '0' },
  );
}

async function playOpponentEvent(driver: GameTestDriver, event: string) {
  await driver.playCard(event, 'frontLine');
  await driver.pickTargets([protectedId], '0');
}

describe('departure cause for sidelineOtherInstead through public moves', () => {
  it('lets a defender-owned response sideline its own character during the opponent turn', async () => {
    const driver = setup();
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'defenders-response',
            timing: 'onOpponentAttackPhaseStart',
            actions: sidelineAndDraw('self'),
          },
        ],
      }),
      { zone: 'energyLine', player: '1' },
    );
    const draw = driver.addCard(createTestCard(), {
      id: 'own-effect-draw',
      zone: 'deck',
      player: '1',
    });

    await driver.endTurn('0');
    await driver.waitForActivePlayerStage('1', 'pickAbilityTarget');
    await driver.pickTargets([protectedId], '1');

    expect(driver.G.turnPlayerId).toBe('0');
    expect(driver.resolution?.pendingMoveReplacement).toBeUndefined();
    expect(driver.isInZone(protectedId, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone('insect', 'frontLine', '1')).toBe(true);
    expect(driver.isInZone(draw, 'hand', '1')).toBe(true);
    expect(driver.G.turnHistory.usedAbilities).not.toContain(replacementId);
  });

  it('offers a substitute for an opponent effect and spends the limit only on acceptance', async () => {
    const driver = setup();
    const event = addOpponentEvent(driver, 'opponent-event');
    const again = addOpponentEvent(driver, 'second-opponent-event');
    const draw = driver.addCard(createTestCard(), { id: 'opponent-effect-draw', zone: 'deck' });

    await playOpponentEvent(driver, event);
    await driver.waitForActivePlayerStage('1', 'pickMoveReplacement');
    expect(driver.resolution?.pendingMoveReplacement?.replacement.validReplacementCardIds).toEqual([
      'insect',
      'second-insect',
    ]);
    expect(driver.G.turnHistory.usedAbilities).not.toContain(replacementId);
    await driver.acceptMoveReplacement('insect', '1');

    expect(driver.isInZone(protectedId, 'frontLine', '1')).toBe(true);
    expect(driver.isInZone('insect', 'sidelined', '1')).toBe(true);
    expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    expect(driver.G.turnHistory.usedAbilities).toContain(replacementId);

    await playOpponentEvent(driver, again);
    expect(driver.resolution?.pendingMoveReplacement).toBeUndefined();
    expect(driver.isInZone(protectedId, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone('second-insect', 'frontLine', '1')).toBe(true);
  });

  it.each(['removal', 'hand'] as const)(
    'accepts only a mandatory self-removal redirect, destination %s',
    async (destination) => {
      const driver = setup(destination);
      const event = addOpponentEvent(driver, 'opponent-event');
      const draw = driver.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
      await playOpponentEvent(driver, event);
      await driver.waitForActivePlayerStage('1', 'pickMoveReplacement');
      expect((await driver.acceptMoveReplacement('insect', '1')).applied).toBe(true);
      const paid = destination === 'removal';
      expect(driver.isInZone(protectedId, paid ? 'frontLine' : 'sidelined', '1')).toBe(true);
      expect(driver.isInZone('insect', paid ? 'removal' : 'frontLine', '1')).toBe(true);
      expect(driver.isInZone('second-insect', 'frontLine', '1')).toBe(true);
      expect(driver.G.turnHistory.usedAbilities.includes(replacementId)).toBe(paid);
      expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    },
  );

  it('declines without spending the limit or moving a substitute', async () => {
    const driver = setup();
    const event = addOpponentEvent(driver, 'opponent-event');
    const draw = driver.addCard(createTestCard(), { id: 'opponent-effect-draw', zone: 'deck' });

    await playOpponentEvent(driver, event);
    await driver.waitForActivePlayerStage('1', 'pickMoveReplacement');
    await driver.declineMoveReplacement('1');

    expect(driver.isInZone(protectedId, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone('insect', 'frontLine', '1')).toBe(true);
    expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    expect(driver.G.turnHistory.usedAbilities).not.toContain(replacementId);
  });
});
