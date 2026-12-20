import { describe, expect, it } from 'vitest';
import { createTestField, createTestGameState } from '../test/factories';
import { modifyChoiceSelectionModeHandler } from './modifyChoiceSelectionMode';
import { finalizeEndTurn } from '../moves/end';

describe('modifyChoiceSelectionModeHandler', () => {
  it('creates a turn-scoped choice selection mode override field effect', () => {
    const G = createTestGameState();

    modifyChoiceSelectionModeHandler(
      G,
      {
        type: 'modifyChoiceSelectionMode',
        from: 'chooseOne',
        to: 'chooseAll',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
      'leader',
      '0',
    );

    expect(G.fieldEffects).toEqual([
      {
        type: 'choiceSelectionModeOverride',
        id: 'choice-conversion:1',
        from: 'chooseOne',
        to: 'chooseAll',
        restrictions: { color: ['purple'] },
        sourceCardId: 'leader',
        playerId: '0',
        duration: 'turn',
      },
    ]);
  });

  it('is removed by end-turn field effect cleanup', () => {
    const G = createTestGameState({
      playerField: createTestField({ hand: [] }),
      playerTwoField: createTestField({ hand: [] }),
    });
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        restrictions: { color: ['purple'] },
        sourceCardId: 'leader',
        playerId: '0',
        duration: 'turn',
      },
    ];

    finalizeEndTurn(G, '0');

    expect(G.fieldEffects).toEqual([]);
  });
});
