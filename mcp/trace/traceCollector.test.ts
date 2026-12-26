import { it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../scenario/factories';
import { lookAtTopDeckHandler } from '../../src/game/actions/lookAtTopDeck';
import { buildTraceEntry, projectTraceEntryForViewer } from './traceCollector';
it('keeps the second seat as owner when life moves into resolution', () => {
  const beforeG = createTestGameState();
  const card = createTestCard();
  beforeG.playerTwoField.life = [card];
  const afterG = structuredClone(beforeG);
  afterG.playerTwoField.life = [];
  afterG.resolution = [card];
  const entry = buildTraceEntry({
    beforeG,
    afterG,
    stepIndex: 0,
    move: 'attack',
    args: [],
    playerId: '0',
    beforeStateId: 0,
    afterStateId: 1,
    accepted: true,
  });
  expect(entry.diffs.zoneTransitions).toMatchObject([
    { fromPlayerId: '1', fromZone: 'life', toPlayerId: '1', toZone: 'resolution' },
  ]);
});

it('redacts private window identifiers in a paused trace for the non-viewing resolver', () => {
  const beforeG = createTestGameState({ playerId: '0', playerTwoId: '1' });
  beforeG.playerTwoField.deck = [
    createTestCard({ gameCardId: 'window-secret', visibility: 'hidden' }),
  ];
  lookAtTopDeckHandler(
    beforeG,
    {
      type: 'lookAtTopDeck',
      lookId: 'other-look',
      visibility: 'look',
      viewer: 'opponent',
      deckOwner: 'opponent',
      count: 1,
    },
    'source',
    '0',
  );
  const afterG = structuredClone(beforeG);
  const entry = buildTraceEntry({
    beforeG,
    afterG,
    stepIndex: 1,
    move: 'orderCards',
    args: [{ lookId: 'other-look', order: ['window-secret'] }],
    playerId: '1',
    beforeStateId: 1,
    afterStateId: 1,
    accepted: false,
  });
  const args = (viewer: '0' | '1') =>
    projectTraceEntryForViewer(entry, viewer, { beforeG, afterG, decisionOwnerId: '1' }).observed
      .args;
  expect(args('0')).toEqual([{ lookId: '[REDACTED]', order: ['[REDACTED]'] }]);
  expect(args('1')).toEqual(entry.observed.args);
});
