import { describe, expect, it } from 'vitest';
import { createTestCard } from './test';
import { createTestGameState } from './test';
import { setupClient, waitForSync } from './test/test-utils';

describe('shared table flip presentation cue', () => {
  it('replicates a flip triggered by either player to both clients', async () => {
    const { p0, p1 } = await setupClient();

    expect(p0.getState()!.G.tableFlipToken).toBe(0);
    expect(p1.getState()!.G.tableFlipToken).toBe(0);

    p0.moves.flipTable();
    await waitForSync();

    expect(p0.getState()!.G.tableFlipToken).toBe(1);
    expect(p1.getState()!.G.tableFlipToken).toBe(1);

    p1.moves.flipTable();
    await waitForSync();

    expect(p0.getState()!.G.tableFlipToken).toBe(2);
    expect(p1.getState()!.G.tableFlipToken).toBe(2);
  });

  it("preserves the defender's block decision after a table flip", async () => {
    const G = createTestGameState({ stage: 'main', setupComplete: true });
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'attacker', restForDuration: 0, power: 2000 }),
    ];
    G.playerField.life = [createTestCard({ gameCardId: 'attacker-life' })];
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'blocker', restForDuration: 0, power: 1000 }),
    ];
    G.playerTwoField.life = ['first-life', 'second-life'].map((gameCardId) =>
      createTestCard({ gameCardId }),
    );
    const { p0, p1 } = await setupClient(G);

    p0.moves.attack(0, '0', 'frontLine');
    p0.moves.targetLife(0);
    await waitForSync();
    expect(p1.getState()?.ctx.activePlayers).toEqual({ '1': 'block' });

    p1.moves.flipTable();
    await waitForSync();
    expect(p0.getState()?.G.tableFlipToken).toBe(1);
    expect(p1.getState()?.ctx.activePlayers).toEqual({ '1': 'block' });

    p1.moves.declareBlock(0);
    await waitForSync();
    expect(p0.getState()?.G.playerTwoField.life).toHaveLength(2);
    expect(p0.getState()?.G.playerTwoField.sidelined.map((card) => card.gameCardId)).toContain(
      'blocker',
    );
    expect(p0.getState()?.ctx.activePlayers?.['0']).toBe('combat');
  });
});
