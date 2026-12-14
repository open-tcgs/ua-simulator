import { describe, it, expect, vi } from 'vitest';
import { suppressAbilitiesHandler } from './suppressAbilities';
import type { SuppressAbilitiesAction } from '@core-types';
import * as queries from '../effectResolver/queries';
import { createTestCard, createTestGameState } from '../test/factories';
import { projectLegacyResolvedEffects } from '../attributes/projectLegacyResolvedAttributes';

vi.mock('../effectResolver/queries', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver/queries')>(
    '../effectResolver/queries',
  );
  return {
    ...actual,
    resolveTargetIds: vi.fn(),
    findCardById: vi.fn(),
    findCardContainer: vi.fn(),
  };
});

describe('suppressAbilitiesHandler', () => {
  it('sets abilitiesSuppressed = true when no value is provided', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = { type: 'suppressAbilities', target: 'choice' };
    const card = createTestCard({ gameCardId: 'c1' });

    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.abilitiesSuppressed).toBe(true);
    expect(projected.suppressedTimings).toEqual([]);
    expect(card.abilitiesSuppressed).toBe(false);
    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'abilitySuppression',
        targetMode: 'card',
        targetCardId: 'c1',
        duration: 'turn',
      }),
    );
  });

  it('sets suppressedTimings when value is an array of timings', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = {
      type: 'suppressAbilities',
      target: 'choice',
      suppressedTimings: ['duringYourTurn', 'onAttack'],
    };
    const card = createTestCard({ gameCardId: 'c1' });

    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.abilitiesSuppressed).toBe(false);
    expect(projected.suppressedTimings).toEqual(['duringYourTurn', 'onAttack']);
  });

  it('appends to existing suppressedTimings', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = {
      type: 'suppressAbilities',
      target: 'choice',
      suppressedTimings: ['onAttack'],
    };
    const card = createTestCard({ gameCardId: 'c1', suppressedTimings: ['duringYourTurn'] });

    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.suppressedTimings).toEqual(['duringYourTurn', 'onAttack']);
  });

  it('records timed blanket suppression without mutating legacy flags', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = {
      type: 'suppressAbilities',
      target: 'choice',
      duration: 'turn',
    };
    const card = createTestCard({ gameCardId: 'c1' });

    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.abilitiesSuppressed).toBe(false);
    expect(projected.suppressionEffects).toEqual([
      {
        duration: 'turn',
        suppressedTimings: undefined,
        sourceCardId: 'source',
        playerId: 'p1',
      },
    ]);
  });

  it('records untilStartOfNextTurn timing suppression without mutating legacy timing fields', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = {
      type: 'suppressAbilities',
      target: 'choice',
      duration: 'untilStartOfNextTurn',
      suppressedTimings: ['continuous'],
    };
    const card = createTestCard({ gameCardId: 'c1' });

    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.abilitiesSuppressed).toBe(false);
    expect(projected.suppressedTimings).toEqual([]);
    expect(projected.suppressionEffects).toEqual([
      {
        duration: 'untilStartOfNextTurn',
        suppressedTimings: ['continuous'],
        sourceCardId: 'source',
        playerId: 'p1',
      },
    ]);
  });

  it('records target owner for exact attack phase duration without changing legacy flags', () => {
    const G = createTestGameState();
    const action: SuppressAbilitiesAction = {
      type: 'suppressAbilities',
      target: 'choice',
      duration: 'untilEndOfTargetOwnersNextAttackPhase',
      scope: 'base',
    };
    const card = createTestCard({ gameCardId: 'c1' });
    vi.mocked(queries.resolveTargetIds).mockReturnValue(['c1']);
    vi.mocked(queries.findCardById).mockReturnValue(card);
    vi.mocked(queries.findCardContainer).mockReturnValue({
      container: [card],
      playerId: 'target-owner',
      zone: 'frontLine',
    });

    G.playerField.frontLine = [card];
    suppressAbilitiesHandler(G, action, 'source', 'p1', 0);
    const [projected] = projectLegacyResolvedEffects(G).playerField.frontLine;
    expect(card.suppressionEffects ?? []).toEqual([]);

    expect(projected.abilitiesSuppressed).toBe(false);
    expect(projected.suppressionEffects).toEqual([
      {
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
        scope: 'base',
        suppressedTimings: undefined,
        sourceCardId: 'source',
        playerId: 'p1',
        targetOwner: 'target-owner',
      },
    ]);
  });
});
