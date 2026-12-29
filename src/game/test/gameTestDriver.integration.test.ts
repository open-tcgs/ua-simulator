import { describe, expect, it, vi } from 'vitest';
import { GameTestDriver } from './gameTestDriver';

describe('GameTestDriver (Integration Mode)', () => {
  it('enforces setup-only boundaries after the first behavioral move attempt', async () => {
    const driver = new GameTestDriver(undefined, {
      setupComplete: true,
      stage: 'main',
    });

    await driver.apply();

    expect(() =>
      driver.addCard({ name: 'Still Setup' }, { zone: 'hand', id: 'target-id-2' }),
    ).not.toThrow();
    await expect(driver.skipAbility()).rejects.toThrow();

    expect(() => driver.addCard('UE11BT/RNK-1-090')).toThrow(
      'GameTestDriver setup helpers are setup-only and cannot be called after behavior has started',
    );
  });

  it('correctly seeds state from _seed into IntegrationMatch', async () => {
    const driver = new GameTestDriver();
    driver.addCard({ name: 'Hand Card' }, { zone: 'hand', id: 'hand-id' });
    driver.updateAvailableAp('0', 2);

    await driver.apply();

    // Verify state in G (which now pulls from runtime)
    expect(driver.G.playerField.hand.some((c) => c.gameCardId === 'hand-id')).toBe(true);
    expect(driver.G.playerField.apAvailable).toBe(2);

    // Verify ctx
    expect(driver.ctx.activePlayers?.['0']).toBe('main');
  });

  it('reads the live field after a hand play without mutating the seed', async () => {
    const driver = new GameTestDriver(undefined, { setupComplete: true, stage: 'main' })
      .setTurn('0')
      .setLife('0', 5)
      .setLife('1', 5)
      .updateAvailableAp('0', 1);
    driver.addCard(
      { name: 'Playable', requiredEnergy: 0, apCost: 1, type: 'character' },
      { zone: 'hand', id: 'play-me' },
    );
    await driver.apply();
    expect(driver.G.stage).toBe('main');
    expect(driver.isInZone('play-me', 'hand', '0')).toBe(true);
    expect((await driver.playCard('play-me', 'frontLine')).applied).toBe(true);
    expect(driver.isInZone('play-me', 'hand', '0')).toBe(false);
    expect(driver.field('0').frontLine.map((card) => card.gameCardId)).toContain('play-me');
    expect(driver.getSeed().playerField.hand.map((card) => card.gameCardId)).toContain('play-me');
  });

  it('tracks activePlayer separately from canonical seed player ownership', async () => {
    const driver = new GameTestDriver();
    driver.activePlayer = '1';

    expect(driver.getSeed().playerId).toBe('0');
    expect(driver.activePlayer).toBe('1');
  });

  it('allows accessing store state', async () => {
    const driver = new GameTestDriver();
    await driver.apply();

    const storeState = driver.getStoreState();
    expect(storeState.G).toBeDefined();
    expect(storeState.ctx).toBeDefined();
  });
});

it('creates distinct synthetic instances for repeated card numbers', () => {
  const driver = new GameTestDriver();
  const first = driver.addCard('MOCK-1', { zone: 'hand' });
  const second = driver.addCard('MOCK-1', { zone: 'hand' });
  expect(first).not.toBe(second);
  expect(driver.findCard(first)).toMatchObject({ cardNumber: 'MOCK-1', name: 'Test Card' });
  expect(driver.findCard(second)?.cardNumber).toBe('MOCK-1');
});

it('loads only string sources and applies overrides without mutating loaded data', () => {
  const template = { name: 'Loaded', power: 2000 };
  const loadCard = vi.fn(() => template);
  const driver = new GameTestDriver({ loadCard });
  const id = driver.addCard('X', { zone: 'hand', overrides: { power: 3000 } });
  driver.addCard({ name: 'Inline' }, { zone: 'hand' });
  driver.addEnergy('0', 2).setLife('1', 3);
  expect(loadCard).toHaveBeenCalledExactlyOnceWith('X');
  expect(driver.findCard(id)).toMatchObject({ name: 'Loaded', power: 3000 });
  expect(template.power).toBe(2000);
});
