import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { moveCard, commitMoveCard } from './mutators/moveCard';
import { getValidTargetsForAction } from './queries/getValidTargetsForAction';
import { swapHandler } from '../actions/swap';

const restricted = (id: string, extra = {}) =>
  createTestCard({
    gameCardId: id,
    intrinsicMovementRestriction: { onlyByControllerAbility: true },
    ...extra,
  });

describe('intrinsic controller ability movement restriction', () => {
  it.each([
    ['frontLine', 'energyLine'],
    ['energyLine', 'frontLine'],
  ] as const)('blocks ordinary movement from %s to %s', (from, to) => {
    const G = createTestGameState();
    const card = restricted('card');
    G.playerField[from] = [card];
    moveCard(G, card.gameCardId, to);
    expect(G.playerField[from]).toContain(card);
  });

  it('allows controller ability movement and blocks opponent ability movement', () => {
    const own = createTestGameState();
    const card = restricted('card');
    own.playerField.frontLine = [card];
    moveCard(
      own,
      card.gameCardId,
      'energyLine',
      'source',
      { executeActions: () => 0, resolvingPlayerId: '0' },
      'ability',
    );
    expect(own.playerField.energyLine).toContain(card);

    const opponent = createTestGameState();
    const blocked = restricted('blocked');
    opponent.playerField.frontLine = [blocked];
    moveCard(
      opponent,
      blocked.gameCardId,
      'energyLine',
      'source',
      { executeActions: () => 0, resolvingPlayerId: '1' },
      'ability',
    );
    expect(opponent.playerField.frontLine).toContain(blocked);
  });

  it('enforces direct and commit movement provenance, while rule removal remains legal', () => {
    const G = createTestGameState();
    const direct = restricted('direct');
    const committed = restricted('committed');
    const removed = restricted('removed');
    G.playerField.frontLine = [direct, committed, removed];
    const ctx = { executeActions: () => 0, resolvingPlayerId: '1' };
    moveCard(G, direct.gameCardId, 'energyLine', 'source', ctx, 'ability');
    commitMoveCard(G, committed.gameCardId, 'energyLine', 'source', ctx, 'ability');
    commitMoveCard(G, removed.gameCardId, 'sidelined', undefined, undefined, 'battle');
    expect(G.playerField.frontLine).toContain(direct);
    expect(G.playerField.frontLine).toContain(committed);
    expect(G.playerField.sidelined).toContain(removed);
  });

  it('blocks swaps for opponent ability control and permits the controller', () => {
    const G = createTestGameState();
    const a = restricted('a');
    const b = createTestCard({ gameCardId: 'b' });
    G.playerField.frontLine = [a];
    G.playerField.energyLine = [b];
    expect(
      swapHandler(G, { type: 'swap', target: 'choice', chosenTargets: ['a', 'b'] }, 'a', '1', 0),
    ).toBe(0);
    expect(
      swapHandler(G, { type: 'swap', target: 'choice', chosenTargets: ['a', 'b'] }, 'a', '0', 0),
    ).toBe(2);
  });

  it.each([
    [undefined, true],
    ['frontLine', true],
    ['energyLine', false],
  ] as const)(
    'enforces front-line swap admission with a controller-only rule for %s',
    (zone, legal) => {
      const G = createTestGameState();
      const partner = restricted('partner', {
        canMoveToFrontLine: false,
        intrinsicMovementRestriction: {
          onlyByControllerAbility: true,
          ...(zone ? { destinationZone: zone } : {}),
        },
      });
      G.playerField.frontLine = [createTestCard({ gameCardId: 'source' })];
      G.playerField.energyLine = [partner];
      const action = {
        type: 'swap',
        target: 'choice',
        chosenTargets: ['source', 'partner'],
      } satisfies Parameters<typeof swapHandler>[1];
      expect(swapHandler(G, action, 'source', '1', 0)).toBe(0);
      expect(swapHandler(G, action, 'source', '0', 0)).toBe(legal ? 2 : 0);
      expect(G.playerField[legal ? 'frontLine' : 'energyLine']).toContain(partner);
    },
  );

  it('does not block non-line departures and filters opponent ability targets', () => {
    const G = createTestGameState();
    const card = restricted('card');
    G.playerField.frontLine = [card];
    moveCard(
      G,
      card.gameCardId,
      'hand',
      'source',
      { executeActions: () => 0, resolvingPlayerId: '1' },
      'ability',
    );
    expect(G.playerField.hand).toContain(card);

    const H = createTestGameState();
    const target = restricted('target');
    H.playerField.frontLine = [target];
    expect(
      getValidTargetsForAction(
        H,
        { type: 'moveToZone', target: 'self', destinationZone: 'otherLine' },
        '1',
        'source',
      ),
    ).not.toContain('target');
  });

  it('suppresses only printed intrinsic restrictions on the current field', () => {
    const G = createTestGameState();
    const card = restricted('card', { suppressionEffects: [{ duration: 'turn', scope: 'base' }] });
    G.playerField.frontLine = [card];
    moveCard(G, card.gameCardId, 'energyLine');
    expect(G.playerField.energyLine).toContain(card);

    const H = createTestGameState();
    const stale = restricted('stale', {
      suppressionEffects: [{ duration: 'turn', scope: 'base' }],
    });
    H.playerField.sidelined = [stale];
    moveCard(
      H,
      stale.gameCardId,
      'frontLine',
      'source',
      { executeActions: () => 0, resolvingPlayerId: '1' },
      'ability',
    );
    expect(H.playerField.frontLine).toContain(stale);
    stale.suppressionEffects = [];
    moveCard(H, stale.gameCardId, 'energyLine');
    expect(H.playerField.frontLine).toContain(stale);
  });
});

it('limits a directed intrinsic rule to movement into its authored line', () => {
  const G = createTestGameState();
  const card = restricted('directed', {
    intrinsicMovementRestriction: { onlyByControllerAbility: true, destinationZone: 'frontLine' },
  });
  G.playerField.energyLine = [card];
  const opponentAbility = { executeActions: () => 0, resolvingPlayerId: '1' };
  const controllerAbility = { executeActions: () => 0, resolvingPlayerId: '0' };

  moveCard(G, card.gameCardId, 'frontLine', 'source', opponentAbility, 'ability');
  expect(G.playerField.energyLine).toContain(card);
  moveCard(G, card.gameCardId, 'frontLine', 'source', controllerAbility, 'ability');
  expect(G.playerField.frontLine).toContain(card);
  moveCard(G, card.gameCardId, 'energyLine', 'source', opponentAbility, 'ability');
  expect(G.playerField.energyLine).toContain(card);
});
