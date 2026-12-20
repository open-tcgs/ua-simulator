import { CardCondition } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { executeActions } from '../execute';
import { conditionsMet } from '../queries';
import { combatPairMatchHandler } from './combatPairMatch';

describe('combatPairMatchHandler', () => {
  it('rejects when combat context is missing either participant', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
    };

    expect(combatPairMatchHandler(G, condition, attacker.gameCardId, '0')).toBe(false);
    expect(
      combatPairMatchHandler(G, condition, attacker.gameCardId, '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
      }),
    ).toBe(false);
    expect(
      combatPairMatchHandler(G, condition, attacker.gameCardId, '0', {
        playerId: '0',
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
  });

  it('rejects when either combat participant cannot be found', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
    };

    expect(
      combatPairMatchHandler(G, condition, attacker.gameCardId, '0', {
        playerId: '0',
        attackerCardId: 'missing-attacker',
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
    expect(
      combatPairMatchHandler(G, condition, attacker.gameCardId, '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: 'missing-blocker',
      }),
    ).toBe(false);
  });

  it('matches a source attacker blocked by a card chosen by that source this turn', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'fixtureBY-source', name: 'SampleCK SampleCL' });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker', name: 'Chosen Blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: [blocker.gameCardId] }],
      attacker.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
      blockerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, attacker.gameCardId, '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(true);
  });

  it('rejects when the chosen blocker blocks a different attacker', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'fixtureBY-source', name: 'SampleCK SampleCL' });
    const otherAttacker = createTestCard({ gameCardId: 'other-attacker' });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker' });
    G.playerField.frontLine = [source, otherAttacker];
    G.playerTwoField.frontLine = [blocker];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: [blocker.gameCardId] }],
      source.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
      blockerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, source.gameCardId, '0', {
        playerId: '0',
        attackerCardId: otherAttacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
  });

  it('rejects when this source is blocked by an unchosen blocker', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'fixtureBY-source', name: 'SampleCK SampleCL' });
    const chosen = createTestCard({ gameCardId: 'chosen-blocker' });
    const unchosen = createTestCard({ gameCardId: 'unchosen-blocker' });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [chosen, unchosen];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: [chosen.gameCardId] }],
      source.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
      blockerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, source.gameCardId, '0', {
        playerId: '0',
        attackerCardId: source.gameCardId,
        blockerCardId: unchosen.gameCardId,
      }),
    ).toBe(false);
  });

  it('rejects when the blocker was chosen by a different source', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'fixtureBY-source', name: 'SampleCK SampleCL' });
    const otherSource = createTestCard({ gameCardId: 'other-source' });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker' });
    G.playerField.frontLine = [source, otherSource];
    G.playerTwoField.frontLine = [blocker];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: [blocker.gameCardId] }],
      otherSource.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: 'source',
      blockerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, source.gameCardId, '0', {
        playerId: '0',
        attackerCardId: source.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
  });

  it('matches an attacker chosen by the source this turn', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const attacker = createTestCard({ gameCardId: 'chosen-attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [source, blocker];
    G.playerTwoField.frontLine = [attacker];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'opponentChoice', chosenTargets: [attacker.gameCardId] }],
      source.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attackerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, source.gameCardId, '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(true);
  });

  it('rejects an attacker chosen by a different source', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const otherSource = createTestCard({ gameCardId: 'other-source' });
    const attacker = createTestCard({ gameCardId: 'chosen-attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [source, otherSource, attacker];
    G.playerTwoField.frontLine = [blocker];

    executeActions(
      G,
      [{ type: 'chooseTarget', target: 'choice', chosenTargets: [attacker.gameCardId] }],
      otherSource.gameCardId,
      '0',
    );

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attackerChosenBySourceThisTurn: true,
    };

    expect(
      combatPairMatchHandler(G, condition, source.gameCardId, '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
  });

  it('can match attacker and blocker restrictions from combat context', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', name: 'SampleBL SampleBM' });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 2500 });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: { name: 'SampleBL SampleBM' },
      blocker: { bpMax: 3000 },
    };

    expect(
      combatPairMatchHandler(G, condition, 'source-card', '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(true);
  });

  it('matches Raided and non-Raided attacker restrictions from combat context', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', isRaided: false });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    const context = {
      playerId: '0',
      attackerCardId: attacker.gameCardId,
      blockerCardId: blocker.gameCardId,
    };

    expect(
      combatPairMatchHandler(
        G,
        { type: 'combatPairMatch', attacker: { isRaided: false } },
        'source-card',
        '0',
        context,
      ),
    ).toBe(true);
    expect(
      combatPairMatchHandler(
        G,
        { type: 'combatPairMatch', attacker: { isRaided: true } },
        'source-card',
        '0',
        context,
      ),
    ).toBe(false);
    expect(
      conditionsMet(
        G,
        { conditions: [{ type: 'combatPairMatch', attacker: { isRaided: false } }] },
        'source-card',
        '0',
        context,
      ),
    ).toBe(true);
  });

  it('rejects combat participant restriction mismatches', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', name: 'SampleBL SampleBM' });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 3500 });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    const condition: CardCondition = {
      type: 'combatPairMatch',
      attacker: { name: 'SampleBL SampleBM' },
      blocker: { bpMax: 3000 },
    };

    expect(
      combatPairMatchHandler(G, condition, 'source-card', '0', {
        playerId: '0',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
      }),
    ).toBe(false);
  });
});
