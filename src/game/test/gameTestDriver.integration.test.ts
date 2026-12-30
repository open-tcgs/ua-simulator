import { describe, expect, it, vi } from 'vitest';
import {
  GameTestDriver,
  createIntegrationMatch,
  createApLine,
  createTestField,
  createEnergyCards,
  createBoardgameIoDeckTestAdapter,
  setupClient,
  getActiveIntegrationMatchCount,
  createTestGameState,
} from './testing';
import { withoutLocalMoves } from '../withoutLocalMoves';
import { testGame } from './testGame';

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

it('can replay setup more than once and locks setup on a rejected move', async () => {
  const match = await createIntegrationMatch(createTestGameState());
  await match.applyState({ turn: 4 });
  await match.applyState({ turn: 5 });
  expect(match.getState().turn).toBe(5);
  expect((await match.skipAbility('0')).applied).toBe(false);
  await expect(match.applyState({ turn: 6 })).rejects.toThrow('setup-only');
});

it('keeps the current turn when reapplying a player one seed', async () => {
  const driver = new GameTestDriver();
  driver.setTurn('1').setLife('0', 5).setLife('1', 5);
  await driver.apply();
  expect(driver.ctx.currentPlayer).toBe('1');
  const turn = driver.ctx.turn;
  const id = driver.addCard({ name: 'Replay' }, { player: '1', zone: 'hand' });
  await driver.apply();
  expect(driver.ctx.currentPlayer).toBe('1');
  expect(driver.ctx.turn).toBe(turn);
  expect(driver.isInZone(id, 'hand', '1')).toBe(true);
  driver.setTurn('0');
  await driver.apply();
  expect(driver.ctx.currentPlayer).toBe('0');
});

it('releases failed setup clients without disposing existing matches', async () => {
  const existing = await createIntegrationMatch();
  const before = getActiveIntegrationMatchCount();
  const game = withoutLocalMoves(testGame);
  await expect(createIntegrationMatch({ stage: 'main' }, '0', undefined, game)).rejects.toThrow(
    /forcePlayPhase/,
  );
  expect(getActiveIntegrationMatchCount()).toBe(before);
  await expect(setupClient({ setupComplete: true }, game)).rejects.toThrow(/forcePlayPhase/);
  expect(getActiveIntegrationMatchCount()).toBe(before);
  existing.dispose();
  expect(getActiveIntegrationMatchCount()).toBe(before - 1);
});

it('keeps energy IDs and AP state independent across fixture builds', () => {
  const cards = [...createEnergyCards(2), ...createEnergyCards(2, 'blue')];
  expect(new Set(cards.map((card) => card.gameCardId)).size).toBe(4);
  const apLine = createApLine();
  const first = createTestField({ apLine, apAvailable: 1 });
  const second = createTestField({ apLine, apAvailable: 2 });
  expect(first.apLine.map((ap) => ap.isAvailable)).toEqual([true, false, false]);
  expect(second.apLine.map((ap) => ap.isAvailable)).toEqual([true, true, false]);
  expect(apLine.every((ap) => !ap.isAvailable)).toBe(true);
});

it('honors the requested starting player without a state and disposes only that adapter', async () => {
  const first = await createBoardgameIoDeckTestAdapter();
  const next = await createBoardgameIoDeckTestAdapter(undefined, '1');
  expect(next.getCtx().currentPlayer).toBe('1');
  expect(getActiveIntegrationMatchCount()).toBe(2);
  next.dispose();
  next.dispose();
  expect(getActiveIntegrationMatchCount()).toBe(1);
  first.dispose();
  expect(getActiveIntegrationMatchCount()).toBe(0);
});

it('keeps simultaneous local matches synchronized independently', async () => {
  const first = await createIntegrationMatch({ stage: 'main' });
  const second = await createIntegrationMatch({ stage: 'main' });
  const other = await setupClient({ setupComplete: true });
  const last = await setupClient({ setupComplete: true });
  await first.applyState({ stage: 'pickAbilityTarget' });
  expect(first.getCtx('1').activePlayers?.['0']).toBe('pickAbilityTarget');
  expect(second.getCtx().activePlayers?.['0']).toBe('main');
  other.p0.moves.forceStage('pickAbilityTarget');
  expect(other.p1.store.getState().ctx.activePlayers?.['0']).toBe('pickAbilityTarget');
  expect(last.p1.store.getState().ctx.activePlayers?.['0']).toBe('main');
});

it('restores the active stage when replaying an explicit or default main seed', async () => {
  const match = await createIntegrationMatch({ stage: 'main' });
  for (const state of [{ stage: 'main' } as const, {}]) {
    await match.applyState({ stage: 'pickAbilityTarget' });
    expect(match.getCtx().activePlayers?.['0']).toBe('pickAbilityTarget');
    await match.applyState(state);
    expect(match.getState('0').stage).toBe('main');
    expect(match.getCtx().activePlayers?.['0']).toBe('main');
  }
});
