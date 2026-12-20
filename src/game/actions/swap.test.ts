import { describe, expect, it } from 'vitest';
import { createTestCard, createTestCombatState, createTestGameState } from '../test/factories';
import { getAttacker } from '../effectResolver/queries/getAttacker';
import { swapHandler } from './swap';

describe('swap action', () => {
  it.each([1, 2])(
    'swaps the previously selected pair only if two cards were selected (%i)',
    (count) => {
      const source = createTestCard({ gameCardId: 'source' });
      const front = createTestCard({ gameCardId: 'front' });
      const energy = createTestCard({ gameCardId: 'energy' });
      const G = createTestGameState({
        activeResolution: {
          phase: 'ITERATING_ACTIONS',
          playerId: '0',
          sourceCardId: source.gameCardId,
          targetHistory: [[front.gameCardId, energy.gameCardId].slice(0, count)],
        },
      });
      G.playerField.frontLine = [source, front];
      G.playerField.energyLine = [energy];

      expect(
        swapHandler(G, { type: 'swap', target: 'lastChosen' }, source.gameCardId, '0', 0),
      ).toBe(count === 2 ? 2 : 0);
      expect(G.playerField.frontLine).toEqual([source, count === 2 ? energy : front]);
      expect(G.playerField.energyLine).toEqual([count === 2 ? front : energy]);
    },
  );

  it('reorders cards in one line without emitting a line move or rebinding the attacker', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const partner = createTestCard({ gameCardId: 'partner' });
    const G = createTestGameState({
      combatState: createTestCombatState({
        attackerId: '0',
        attackerZone: 'frontLine',
        attackerIndex: 0,
        attackerCardId: attacker.gameCardId,
      }),
    });
    G.playerField.frontLine = [attacker, partner];

    const result = swapHandler(
      G,
      { type: 'swap', target: 'choice', chosenTargets: [attacker.gameCardId, partner.gameCardId] },
      attacker.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(2);
    expect(G.playerField.frontLine).toEqual([partner, attacker]);
    expect(G.combatState.attackerIndex).toBe(0);
    expect(getAttacker(G)?.gameCardId).toBe(attacker.gameCardId);
    expect(G.turnHistory.events).toEqual([]);
    expect(G.triggerBuffer).toEqual([]);
  });

  it.each([
    { label: 'cannot move to the front line', restrictions: { canMoveToFrontLine: false } },
    {
      label: 'has a front-line movement prohibition',
      restrictions: {
        playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
      },
    },
    { label: 'is a Site', restrictions: { type: 'site' } },
  ] satisfies { label: string; restrictions: NonNullable<Parameters<typeof createTestCard>[0]> }[])(
    'leaves both cards in place when the incoming card $label',
    ({ restrictions }) => {
      const G = createTestGameState();
      const front = createTestCard({ gameCardId: 'front' });
      const partner = createTestCard({ gameCardId: 'partner', ...restrictions });
      G.playerField.frontLine = [front];
      G.playerField.energyLine = [partner];

      const result = swapHandler(
        G,
        { type: 'swap', target: 'choice', chosenTargets: [partner.gameCardId] },
        front.gameCardId,
        '0',
        0,
      );

      expect(result).toBe(0);
      expect(G.playerField.frontLine).toEqual([front]);
      expect(G.playerField.energyLine).toEqual([partner]);
    },
  );

  it('rejects a prohibited field-line swap atomically', () => {
    const G = createTestGameState();
    const swapSource = createTestCard({
      gameCardId: 'swap-source-front',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const partner = createTestCard({ gameCardId: 'partner-energy' });
    G.playerField.frontLine = [swapSource];
    G.playerField.energyLine = [partner];

    const result = swapHandler(
      G,
      { type: 'swap', target: 'choice', chosenTargets: [partner.gameCardId] },
      swapSource.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(0);
    expect(G.playerField.frontLine).toEqual([swapSource]);
    expect(G.playerField.energyLine).toEqual([partner]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it('allows a swap when the prohibited-entry card moves from Energy to Front', () => {
    const G = createTestGameState();
    const swapSource = createTestCard({
      gameCardId: 'swap-source-energy',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const partner = createTestCard({ gameCardId: 'partner-front' });
    G.playerField.energyLine = [swapSource];
    G.playerField.frontLine = [partner];

    const result = swapHandler(
      G,
      { type: 'swap', target: 'choice', chosenTargets: [partner.gameCardId] },
      swapSource.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(2);
    expect(G.playerField.frontLine).toEqual([swapSource]);
    expect(G.playerField.energyLine).toEqual([partner]);
  });

  it('records both moves together with the card owner and the ability controller', () => {
    const G = createTestGameState({ stage: 'main' });
    const front = createTestCard({
      gameCardId: 'opponent-front',
      abilities: [
        {
          id: 'opponent-front-onLineMoved',
          timing: 'onLineMoved',
          description: 'Draw if the other character has already moved to the front line.',
          conditions: [
            { type: 'isSource' },
            { type: 'triggerPhase', value: 'main' },
            {
              type: 'historyCheck',
              value: 'movedToZoneThisTurn',
              from: 'energyLine',
              to: 'frontLine',
              targetField: 'self',
            },
          ],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const energy = createTestCard({ gameCardId: 'opponent-energy' });
    G.playerTwoField.frontLine = [front];
    G.playerTwoField.energyLine = [energy];

    expect(
      swapHandler(
        G,
        { type: 'swap', target: 'choice', chosenTargets: [front.gameCardId, energy.gameCardId] },
        'caster',
        '0',
        0,
      ),
    ).toBe(2);

    const events = G.turnHistory.events.filter((event) => event.type === 'movedToZone');
    const cause = {
      category: 'ability',
      sourceCardId: 'caster',
      sourcePlayerId: '0',
      movementBatchId: expect.any(String),
    };
    expect(events).toMatchObject([
      {
        cardId: front.gameCardId,
        from: 'frontLine',
        to: 'energyLine',
        playerId: '1',
        phase: 'main',
        currentBpBeforeMove: front.power,
        zoneChangeCause: cause,
      },
      {
        cardId: energy.gameCardId,
        from: 'energyLine',
        to: 'frontLine',
        playerId: '1',
        zoneChangeCause: cause,
      },
    ]);
    expect(events[0]?.zoneChangeCause?.movementBatchId).toBe(
      events[1]?.zoneChangeCause?.movementBatchId,
    );
    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        sourceCardId: front.gameCardId,
        context: expect.objectContaining({ phase: 'main' }),
      }),
    );
  });
});
