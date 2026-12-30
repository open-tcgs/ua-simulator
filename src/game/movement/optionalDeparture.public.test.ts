import { it, expect } from 'vitest';
import { GameTestDriver, createTestCard } from '../test';
import { createTestField, createTestGameState, createTestTurnHistory } from '../test';
import { setupClient, waitForSync } from '../test/test-utils';
import type { GameState } from '../../types/gameState/state';
import { CardAbilitySchema } from '../../types/actions/schemas';
const replacement = CardAbilitySchema.parse({
  id: 'UA57BT/STG-1-011-continuous-optional-departure',
  timing: 'continuous',
  actions: [],
  departureReplacement: { destinationZone: 'removal', optional: true },
  conditions: [
    {
      type: 'cardExists',
      operator: '>=',
      count: 7,
      restrictions: {
        zones: ['sidelined'],
        targetField: 'self',
        name: 'Shiina Mayuri',
        color: ['blue'],
      },
    },
  ],
});
it.each([true, false])(
  'Q2379 lets seven blue Mayuri override line overflow (accept %s)',
  async (accept) => {
    const d = setup(7, '0').updateAvailableAp('0', 1);
    for (let i = 1; i < 4; i++) d.addCard(createTestCard(), { zone: 'frontLine' });
    d.addCard(createTestCard({ requiredEnergy: 0, apCost: 1 }), { id: 'incoming', zone: 'hand' });
    await d.playCard('incoming', 'frontLine');
    await d.pickFieldReplacement('okabe');
    expect(d.stage).toBe('pickMoveReplacement');
    expect(d.isInZone('okabe', 'frontLine', '0')).toBe(true);
    expect(d.field('0').apAvailable).toBe(1);
    if (accept) await d.acceptMoveReplacement('okabe', '0');
    else await d.declineMoveReplacement('0');
    expect(d.isInZone('okabe', accept ? 'removal' : 'sidelined', '0')).toBe(true);
    expect(d.isInZone('incoming', 'frontLine', '0')).toBe(true);
    expect(d.field('0').apAvailable).toBe(0);
    expect(d.G.pendingPlayCard).toBeUndefined();
  },
);
it('resumes the interrupted effect after choosing removal for a line limit', async () => {
  const d = setup(7, '0', true);
  for (let i = 1; i < 4; i++) d.addCard(createTestCard(), { zone: 'frontLine' });
  d.addCard(createTestCard(), { id: 'incoming', zone: 'sidelined' });
  d.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
  d.addCard(
    createTestCard({
      abilities: [
        {
          id: 'move',
          timing: 'activateMain',
          actions: [
            {
              type: 'moveToZone',
              target: 'choice',
              destinationZone: 'frontLine',
              minSelection: 1,
              maxSelection: 1,
              restrictions: { cardId: 'incoming', zones: ['sidelined'], targetField: 'self' },
            },
            { type: 'draw', count: 1 },
          ],
        },
      ],
    }),
    { id: 'source', zone: 'energyLine' },
  );
  await d.activateMainAbility('source');
  await d.pickTargets(['incoming']);
  await d.pickFieldReplacement('okabe');
  expect(d.stage).toBe('pickMoveReplacement');
  await d.acceptMoveReplacement('okabe', '0');
  expect(d.isInZone('okabe', 'removal', '0')).toBe(true);
  expect(d.isInZone('incoming', 'frontLine', '0')).toBe(true);
  expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  expect(d.findCard('okabe')?.cardsUnder).toEqual([]);
  for (const id of ['base', 'private']) expect(d.isInZone(id, 'sidelined', '0')).toBe(true);
});
it('carries an accepted removal through a second simultaneous displacement', async () => {
  const card = (gameCardId: string) => createTestCard({ gameCardId });
  const { p0, p1 } = await setupClient(
    createTestGameState({
      stage: 'main',
      setupComplete: true,
      turnPlayerId: '0',
      turnPhase: 'draw',
      turnHistory: createTestTurnHistory(),
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'okabe',
            limitOverflowDestination: 'sidelined',
            abilities: [replacement],
          }),
          card('two'),
          card('three'),
          card('four'),
        ],
        energyLine: [card('e1'), card('e2')],
        life: [card('life')],
        sidelined: Array.from({ length: 7 }, (_, i) =>
          createTestCard({ gameCardId: 'mayuri-' + i, name: 'Shiina Mayuri', color: 'blue' }),
        ),
      }),
      playerTwoField: createTestField({ life: [card('opponent-life')] }),
    }),
  );
  const state = (): GameState => p0.store.getState().G;
  try {
    p0.moves.moveBetweenLinesBatch(['e1', 'e2']);
    await waitForSync();
    p0.moves.replaceCard('okabe', state().pendingPlayCard?.resolutionDecision);
    await waitForSync();
    expect(state().stage).toBe('pickMoveReplacement');
    p0.moves.acceptMoveReplacement('okabe', state().activeResolution?.resolutionDecision);
    await waitForSync();
    expect(state().playerField.removal).toHaveLength(0);
    expect(state().pendingPlayCard?.lineMovementBatch?.acceptedRemovalIds).toEqual(['okabe']);
    p0.moves.replaceCard('two', state().pendingPlayCard?.resolutionDecision);
    await waitForSync();
    expect(state().playerField.removal.map((c) => c.gameCardId)).toEqual(['okabe', 'two']);
  } finally {
    p0.stop();
    p1.stop();
  }
});
function setup(count = 7, player: '0' | '1' = '1', raided = false) {
  const base = createTestCard({ gameCardId: 'base' });
  const driver = new GameTestDriver().setTurn('0').setLife('0', 5).setLife('1', 5);
  driver.addCard(
    createTestCard({
      name: 'Okabe Rintaro',
      power: 4000,
      limitOverflowDestination: 'sidelined',
      isRaided: raided,
      raidedCard: raided ? 'base' : undefined,
      cardsUnder: raided
        ? [base, createTestCard({ gameCardId: 'private', visibility: 'private' })]
        : [],
      restForDuration: 0,
      abilities: [replacement],
    }),
    { id: 'okabe', player, zone: 'frontLine' },
  );
  const mayuri = { name: 'Shiina Mayuri', color: 'blue' as const };
  for (let i = 0; i < count; i++)
    driver.addCard(createTestCard(mayuri), { player, zone: 'sidelined' });
  driver.addCard(createTestCard({ ...mayuri, color: 'red' }), { player, zone: 'sidelined' });
  driver.addCard(createTestCard({ ...mayuri, name: 'Other' }), { player, zone: 'sidelined' });
  driver.addCard(createTestCard(mayuri), { player: player === '0' ? '1' : '0', zone: 'sidelined' });
  return driver;
}
it.each([true, false])(
  'offers before losing battle and resumes once (accept %s)',
  async (accept) => {
    const d = setup();
    d.addCard(createTestCard({ power: 9000, restForDuration: 0 }), {
      player: '0',
      zone: 'frontLine',
      id: 'attacker',
    });
    await d.attack('attacker', '0');
    await d.targetLife(0, '1');
    await d.declareBlock('okabe', '1');
    expect(d.stage).toBe('pickMoveReplacement');
    expect(d.isInZone('okabe', 'frontLine', '1')).toBe(true);
    if (accept) await d.acceptMoveReplacement('okabe', '1');
    else await d.declineMoveReplacement('1');
    expect(d.isInZone('okabe', accept ? 'removal' : 'sidelined', '1')).toBe(true);
    expect(d.G.turnHistory.events.filter((e) => e.type === 'battleResolved')).toHaveLength(1);
    expect(
      d.G.turnHistory.events.filter((e) => e.type === 'movedToZone' && e.cardId === 'okabe'),
    ).toHaveLength(1);
  },
);
async function returnToHand(
  player: '0' | '1',
  count: number,
  destinationZone: 'hand' | 'removal' = 'hand',
) {
  const d = setup(count, player);
  d.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
  d.addCard(
    createTestCard({
      abilities: [
        {
          id: 'return',
          timing: 'activateMain',
          actions: [
            {
              type: 'moveToZone',
              target: 'choice',
              destinationZone,
              minSelection: 1,
              maxSelection: 1,
              restrictions: {
                zones: ['frontLine'],
                targetField: player === '0' ? 'self' : 'opponent',
                name: 'Okabe Rintaro',
              },
            },
            { type: 'draw', count: 1 },
          ],
        },
      ],
    }),
    { id: 'source', zone: 'frontLine' },
  );
  await d.activateMainAbility('source');
  await d.pickTargets(['okabe'], '0');
  return d;
}
it.each(['0', '1'] as const)(
  'offers the owner a redirect for ability departure of player %s',
  async (player) => {
    const d = await returnToHand(player, 7);
    expect(d.stage).toBe('pickMoveReplacement');
    expect(d.isInZone('okabe', 'frontLine', player)).toBe(true);
    expect(d.isInZone('draw', 'deck', '0')).toBe(true);
    await d.acceptMoveReplacement('okabe', player);
    expect(d.isInZone('okabe', 'removal', player)).toBe(true);
    expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  },
);
it('declines and resumes the original ability once', async () => {
  const d = await returnToHand('1', 7);
  await d.declineMoveReplacement('1');
  expect(d.isInZone('okabe', 'hand', '1')).toBe(true);
  expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  expect(d.resolution?.pendingMoveReplacement).toBeUndefined();
});
it('ignores wrong colors, names and opposing copies at six matches', async () => {
  const d = await returnToHand('1', 6);
  expect(d.isInZone('okabe', 'hand', '1')).toBe(true);
});
it('does not offer a redundant redirect to removal', async () => {
  const d = await returnToHand('1', 7, 'removal');
  expect(d.isInZone('okabe', 'removal', '1')).toBe(true);
  expect(d.isInZone('draw', 'hand', '0')).toBe(true);
});
