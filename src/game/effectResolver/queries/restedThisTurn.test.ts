import { describe, expect, it } from 'vitest';
import type { CardRestrictions } from '../../../types/rules/restrictions/schema';
import type { CardRestedEvent } from '../../../types/gameEvent/cardRested';
import { createTestCard, createTestGameState } from '../../test/factories';
import { checkCardMatch } from './cardMatch/pipeline';

function restEvent(overrides: Partial<CardRestedEvent> = {}): CardRestedEvent {
  return {
    type: 'cardRested',
    cardId: 'target',
    causeCardId: 'effect',
    playerId: '0',
    reason: 'ability',
    zoneChangeCause: {
      category: 'ability',
      sourceCardId: 'effect',
      sourcePlayerId: '0',
    },
    ...overrides,
  };
}

describe('candidate rest-history provenance', () => {
  it('filters each candidate independently and uses any qualifying event this turn', () => {
    const G = createTestGameState();
    const own = createTestCard({ gameCardId: 'target', restForDuration: 0 });
    const other = createTestCard({ gameCardId: 'other', restForDuration: 1 });
    G.turnHistory.events.push(
      restEvent(),
      restEvent({ cardId: 'other', zoneChangeCause: { category: 'ability', sourcePlayerId: '1' } }),
      restEvent({ zoneChangeCause: { category: 'ability', sourcePlayerId: '1' } }),
    );
    const restrictions: CardRestrictions = { restedThisTurn: { sourceOwner: 'self' } };
    expect(checkCardMatch(own, restrictions, { G, playerId: '0' })).toBe(true);
    expect(checkCardMatch(other, restrictions, { G, playerId: '0' })).toBe(false);
  });

  it('evaluates self/opponent relative to the ability controller, including player 1', () => {
    const G = createTestGameState({ playerId: '0' });
    const card = createTestCard({ gameCardId: 'target' });
    G.turnHistory.events.push(restEvent());
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '1' }),
    ).toBe(false);
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'opponent' } }, { G, playerId: '1' }),
    ).toBe(true);
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'opponent' } }, { G, playerId: '0' }),
    ).toBe(false);
    G.turnHistory.events = [
      restEvent({ zoneChangeCause: { category: 'ability', sourcePlayerId: '1' } }),
    ];
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '1' }),
    ).toBe(true);
  });

  it('accepts an own ability-cost rest and preserves the history when already active', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target', restForDuration: 0 });
    G.turnHistory.events.push(
      restEvent({
        reason: 'cost',
        zoneChangeCause: { category: 'cost', sourcePlayerId: '0' },
      }),
    );
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '0' }),
    ).toBe(true);
  });

  it('filters to ability effects when a cause is specified', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target' });
    const restrictions = { restedThisTurn: { sourceOwner: 'self', cause: 'ability' } } as const;
    const context = { G, playerId: '0' };
    G.turnHistory.events.push(
      restEvent({ reason: 'cost', zoneChangeCause: { category: 'cost', sourcePlayerId: '0' } }),
      restEvent({ zoneChangeCause: { category: 'ability', sourcePlayerId: '1' } }),
    );
    expect(checkCardMatch(card, restrictions, context)).toBe(false);
    G.turnHistory.events.push(restEvent());
    expect(checkCardMatch(card, restrictions, context)).toBe(true);
  });

  const rejected: Array<{ label: string; event: Partial<CardRestedEvent> }> = [
    {
      label: 'opponent effect',
      event: { zoneChangeCause: { category: 'ability', sourcePlayerId: '1' } },
    },
    {
      label: 'opponent ability cost',
      event: {
        reason: 'cost',
        zoneChangeCause: { category: 'cost', sourcePlayerId: '1', sourceAbilityId: 'cost' },
      },
    },
    { label: 'missing provenance', event: { zoneChangeCause: undefined } },
    { label: 'missing controller', event: { zoneChangeCause: { category: 'ability' } } },
    {
      label: 'battle',
      event: { reason: 'battle', zoneChangeCause: { category: 'battle', sourcePlayerId: '0' } },
    },
  ];
  it.each(rejected)('rejects $label history', ({ event }) => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target' });
    G.turnHistory.events.push(restEvent(event));
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '0' }),
    ).toBe(false);
  });

  it('requires history and controller context for the provenance-aware form', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target' });
    expect(checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } })).toBe(false);
    expect(checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G })).toBe(false);
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '0' }),
    ).toBe(false);
    G.turnHistory.events.push(restEvent());
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '0' }),
    ).toBe(true);
    G.turnHistory.events = [];
    expect(
      checkCardMatch(card, { restedThisTurn: { sourceOwner: 'self' } }, { G, playerId: '0' }),
    ).toBe(false);
  });

  it('preserves boolean true/false behavior and permissive legacy queries without state', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target' });
    expect(checkCardMatch(card, { restedThisTurn: true })).toBe(true);
    expect(checkCardMatch(card, { restedThisTurn: false })).toBe(true);
    expect(checkCardMatch(card, { restedThisTurn: false }, { G })).toBe(true);
    G.turnHistory.events.push(restEvent({ reason: 'battle', zoneChangeCause: undefined }));
    expect(checkCardMatch(card, { restedThisTurn: true }, { G })).toBe(true);
    expect(checkCardMatch(card, { restedThisTurn: false }, { G })).toBe(false);
  });
});
