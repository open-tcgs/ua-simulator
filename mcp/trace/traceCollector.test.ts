import { it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../scenario/factories';
import { buildTraceEntry } from './traceCollector';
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
