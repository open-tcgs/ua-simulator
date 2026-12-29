import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('committed field ready responses', () => {
  it('resolves a start-phase response before the normal draw and opens Main once', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3);
    const unit = driver.addCard(
      createTestCard({
        restForDuration: 1,
        abilities: [
          {
            id: 'ready-respond',
            timing: 'onBecameActive',
            actions: [{ type: 'draw', count: 2 }],
          },
        ],
      }),
      { id: 'unit', zone: 'frontLine', player: '1' },
    );
    for (const id of ['a', 'b', 'c', 'd']) {
      driver.addCard(createTestCard(), { id, zone: 'deck', player: '1' });
    }

    expect((await driver.advanceTurn('0')).applied).toBe(true);
    await driver.waitForActivePlayerStage('1', 'main');
    const events = driver.G.turnHistory.events;
    const ready = events.filter((event) => event.type === 'cardBecameActive');
    expect(ready).toMatchObject([{ cardId: unit, playerId: '1', phase: 'start' }]);
    expect(events.filter((event) => event.type === 'cardsDrawn')).toMatchObject([
      { reason: 'ability', count: 2 },
      { reason: 'turnStart', count: 1 },
    ]);
  });

  it('waits for an interactive ready response before drawing or opening Main', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3);
    const unit = driver.addCard(
      createTestCard({
        restForDuration: 1,
        abilities: [
          {
            id: 'choose-response',
            timing: 'onBecameActive',
            actions: [],
            choices: [
              { id: 'draw', description: 'Draw one card.', actions: [{ type: 'draw', count: 1 }] },
              {
                id: 'leave',
                description: 'Sideline this unit.',
                actions: [{ type: 'sideline', target: 'self' }],
              },
            ],
          },
        ],
      }),
      { id: 'interactive-ready', zone: 'energyLine', player: '1' },
    );
    driver.addCard(createTestCard(), { id: 'normal-draw', zone: 'deck', player: '1' });

    await driver.advanceTurn('0');
    await driver.waitForActivePlayerStage('1', 'pickAbilityChoice');
    expect(driver.G.turnHistory.events.some((event) => event.type === 'cardsDrawn')).toBe(false);
    await driver.pickChoice('leave', '1');
    await driver.waitForActivePlayerStage('1', 'main');

    expect(driver.isInZone(unit, 'sidelined', '1')).toBe(true);
    expect(
      driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn'),
    ).toMatchObject([{ reason: 'turnStart', count: 1 }]);
  });

  it('resolves an end-phase ready response before handing over the turn', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3);
    const unit = driver.addCard(
      createTestCard({
        restForDuration: 1,
        abilities: [
          {
            id: 'end-ready-response',
            timing: 'onBecameActive',
            actions: [],
            choices: [
              { id: 'stay', description: 'Stay.', actions: [] },
              {
                id: 'leave',
                description: 'Sideline this unit.',
                actions: [{ type: 'sideline', target: 'self' }],
              },
            ],
          },
        ],
      }),
      { id: 'end-ready', zone: 'frontLine', player: '0' },
    );

    await driver.advanceTurn('0');
    await driver.waitForActivePlayerStage('0', 'pickAbilityChoice');
    expect(driver.ctx.currentPlayer).toBe('0');
    await driver.pickChoice('leave', '0');
    await driver.waitForActivePlayerStage('1', 'main');
    expect(driver.isInZone(unit, 'sidelined', '0')).toBe(true);
  });

  it('attributes an effect ready to its source and emits only the committed transition', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3).updateAvailableAp('0', 3);
    const unit = driver.addCard(
      createTestCard({
        requiredEnergy: 0,
        abilities: [
          {
            id: 'ready-on-entry',
            timing: 'onPlayed',
            actions: [
              { type: 'switchState', target: 'self', state: 'active' },
              { type: 'switchState', target: 'self', state: 'active' },
            ],
          },
          {
            id: 'react-to-ready',
            timing: 'onBecameActive',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'effect-ready', zone: 'hand', player: '0' },
    );
    driver.addCard(createTestCard(), { id: 'draw', zone: 'deck', player: '0' });

    await driver.playCard(unit, 'frontLine');

    const events = driver.G.turnHistory.events;
    expect(events.filter((event) => event.type === 'cardBecameActive')).toMatchObject([
      { cardId: unit, playerId: '0', phase: 'main', causeCardId: unit, causePlayerId: '0' },
    ]);
    expect(events.filter((event) => event.type === 'cardsDrawn')).toMatchObject([
      { reason: 'ability', count: 1 },
    ]);
  });

  it('resolves a combat ready response without applying unblocked damage twice', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3);
    const attacker = driver.addCard(
      createTestCard({
        restForDuration: 0,
        keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
        abilities: [
          {
            id: 'draw-when-ready',
            timing: 'onBecameActive',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'repeat-attacker', zone: 'frontLine', player: '0' },
    );
    driver.addCard(createTestCard(), { id: 'reward', zone: 'deck', player: '0' });

    await driver.resolveDirectAttack(attacker, 0);
    await driver.waitForActivePlayerStage('0', 'combat');

    expect(driver.field('1').life).toHaveLength(2);
    const events = driver.G.turnHistory.events;
    expect(events.filter((event) => event.type === 'battleResolved')).toMatchObject([
      { result: 'notBlocked' },
    ]);
    expect(events.filter((event) => event.type === 'cardBecameActive')).toMatchObject([
      { cardId: attacker, phase: 'attack' },
    ]);
    expect(events.filter((event) => event.type === 'cardsDrawn')).toMatchObject([
      { reason: 'ability', count: 1 },
    ]);
  });

  it('does not emit a ready event when maintenance only decrements the rest counter', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 3).setLife('1', 3);
    driver.addCard(createTestCard({ restForDuration: 2 }), {
      id: 'resting-unit',
      zone: 'frontLine',
      player: '1',
    });
    driver.addCard(createTestCard(), { id: 'deck-card', zone: 'deck', player: '1' });

    await driver.advanceTurn('0');
    expect(driver.findCard('resting-unit')?.restForDuration).toBe(1);
    expect(driver.G.turnHistory.events.some((event) => event.type === 'cardBecameActive')).toBe(
      false,
    );
  });
});

describe('battle-bound defender stay', () => {
  it.each(['pay', 'decline', 'snipe'] as const)(
    'limits the paid stay to an accepted block response (%s)',
    async (mode) => {
      const accept = mode === 'pay';
      const driver = new GameTestDriver();
      driver.setTurn('0').setLife('0', 3).setLife('1', 3);
      const defender = driver.addCard(
        {
          power: 2000,
          restForDuration: 0,
          abilities: [
            {
              id: 'hold-ground',
              timing: 'whenBlocking',
              conditions: [{ type: 'combatPairMatch', blocker: 'source' }],
              optional: true,
              confirmOptionalBeforeActions: true,
              actions: [],
              choices: [
                {
                  id: 'commit-stay',
                  description: 'Discard one card to hold position.',
                  cost: { placeFromHandToSideline: true, sidelineCount: 1 },
                  actions: [{ type: 'replacementEffect', effectType: 'battleLossStaysSelf' }],
                },
              ],
            },
          ],
        },
        { id: 'defender', zone: 'frontLine', player: '1' },
      );
      const resource = driver.addCard(createTestCard(), {
        id: 'resource',
        zone: 'hand',
        player: '1',
      });
      const attacker = driver.addCard(
        {
          power: 2000,
          restForDuration: 0,
          keywords: { snipe: { name: 'snipe', value: 1 } },
        },
        {
          id: 'attacker',
          zone: 'frontLine',
          player: '0',
        },
      );
      driver.getSeed().fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'battleLossToHand',
        sourceCardId: attacker,
        playerId: '0',
        duration: 'turn',
      });

      if (mode === 'snipe') {
        await driver.snipeAttack(attacker, '0');
        await driver.selectSnipeTarget(defender, '0');
        expect(driver.resolution).toBeUndefined();
      } else {
        await driver.attack(attacker, '0');
        await driver.targetLife(0);
        await driver.declareBlock(defender, '1');
        await driver.confirmOptional(accept, '1');
      }
      if (accept) {
        await driver.pickTarget(resource, '1');
        await driver.confirmAbilityTargets('1');
      }

      expect(driver.isInZone(resource, 'sidelined', '1')).toBe(accept);
      expect(driver.isInZone(defender, accept ? 'frontLine' : 'hand', '1')).toBe(true);
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({ type: 'battleResolved', result: 'win' }),
      );
      expect(driver.G.combatState.battleLossStayCardId).toBeUndefined();
    },
  );
});
