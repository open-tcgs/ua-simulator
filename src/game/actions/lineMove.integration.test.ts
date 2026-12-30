import { expect, it } from 'vitest';
import { GameTestDriver, createTestCard } from '../test';

it('filters immobile sources and preselects the chosen character for a saved move', async () => {
  const d = new GameTestDriver();
  d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 1);
  d.addCard(createTestCard({ type: 'character' }), {
    id: 'free',
    player: '0',
    zone: 'frontLine',
  });
  d.addCard(
    createTestCard({ type: 'character', keywords: { immobile: { name: 'immobile', value: 1 } } }),
    { id: 'locked', player: '0', zone: 'frontLine' },
  );
  const event = d.addCard(
    createTestCard({
      type: 'event',
      requiredEnergy: 0,
      abilities: [
        {
          id: 'saved-move',
          timing: 'onPlayed',
          actions: [
            {
              type: 'chooseTarget',
              target: 'choice',
              resultKey: 'selected',
              restrictions: {
                targetField: 'self',
                type: 'character',
                zones: ['frontLine'],
                minSelection: 1,
                maxSelection: 1,
              },
            },
            {
              type: 'lineMove',
              target: 'choice',
              mode: 'moveOrSwap',
              allowFieldReplacement: true,
              restrictions: {
                targetField: 'self',
                zones: ['frontLine', 'energyLine'],
                savedResultKey: 'selected',
                minSelection: 1,
                maxSelection: 1,
              },
            },
          ],
        },
      ],
    }),
    { id: 'event', player: '0', zone: 'hand' },
  );
  await d.playCard(event, 'frontLine');
  expect(d.resolution?.validTargets).toEqual(['free']);
  await d.pickTargets(['free']);
  expect(d.resolution?.targets).toEqual(['free']);
  await d.confirmLineMoveSelection({
    selectedSourceIds: ['free'],
    outcomes: [{ kind: 'move', sourceId: 'free' }],
  });
  expect(d.isInZone('free', 'energyLine', '0')).toBe(true);
  expect(d.isInZone('locked', 'frontLine', '0')).toBe(true);
});
