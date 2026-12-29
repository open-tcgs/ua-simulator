import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, createTestField, GameTestDriver } from '../../test';
import { CardAbilitySchema } from '../../../types/actions/schemas';
import { matchesRestrictions } from './matchesRestrictions';

const override = {
  id: 'no-trigger',
  timing: 'continuous',
  actions: [],
  treatAsNoTrigger: { zones: ['hand', 'deck'] },
};

function promo() {
  return createTestCard({
    gameCardId: 'promo',
    abilities: [
      { id: 'active-trigger', timing: 'onTrigger', triggerType: 'active', actions: [] },
      CardAbilitySchema.parse(override),
    ],
  });
}

describe('zone-specific Trigger identity', () => {
  it('accepts only a continuous hand/deck declaration', () => {
    expect(CardAbilitySchema.safeParse(override).success).toBe(true);
    for (const fields of [
      { timing: 'onPlayed' },
      { treatAsNoTrigger: { zones: ['life'] } },
      { treatAsNoTrigger: { zones: [] } },
      { actions: [{ type: 'draw', count: 1 }] },
      { conditions: [{ type: 'duringYourTurn' }] },
    ])
      expect(CardAbilitySchema.safeParse({ ...override, ...fields }).success).toBe(false);
  });
  it.each(['hand', 'deck', 'life', 'sidelined', 'frontLine'] as const)(
    'checks the actual card in %s',
    (zone) => {
      const G = createTestGameState();
      const card = promo();
      G.playerTwoField[zone].push(card);
      const present = zone !== 'hand' && zone !== 'deck';
      expect(matchesRestrictions(card, { hasAnyTrigger: true }, { G })).toBe(present);
      expect(matchesRestrictions(card, { hasAnyTrigger: false }, { G })).toBe(!present);
      expect(matchesRestrictions(card, { hasTriggerType: 'active' }, { G })).toBe(present);
      expect(matchesRestrictions(card, { excludeTriggerTypes: ['active'] }, { G })).toBe(!present);
      expect(matchesRestrictions(card, { hasAnyTrigger: true })).toBe(true);
    },
  );
  it('matches in a deck window, then hand, and restores the printed Trigger after the pitch', async () => {
    const d = new GameTestDriver(undefined, { playerField: createTestField({ hand: [] }) });
    d.addCard(
      createTestCard({
        abilities: [{ id: 'draw', timing: 'onTrigger', triggerType: 'draw', actions: [] }],
      }),
      { id: 'decoy', zone: 'hand' },
    );
    d.setTurn('0').setLife('0', 5).setLife('1', 5);
    const source = d.addCard(
      createTestCard({
        abilities: [
          {
            id: 'look-and-pitch',
            timing: 'activateMain',
            actions: [
              { type: 'lookAtTopDeck', lookId: 'top', count: 1, visibility: 'look' },
              {
                type: 'moveLookedCards',
                lookId: 'top',
                destination: 'hand',
                selectionMin: 0,
                selectionMax: 1,
                restrictions: { hasAnyTrigger: false },
              },
              { type: 'placeRemainingLookedCards', lookId: 'top', destination: 'top' },
              {
                type: 'sideline',
                target: 'choice',
                count: 1,
                restrictions: {
                  zones: ['hand'],
                  hasAnyTrigger: false,
                  minSelection: 1,
                  maxSelection: 1,
                },
              },
            ],
          },
        ],
      }),
      { id: 'source', zone: 'frontLine' },
    );
    const hit = d.addCard(promo(), { id: 'hit', zone: 'deck' });
    await d.activateMainAbility(source, 'look-and-pitch');
    expect(d.resolution?.validTargets).toEqual([hit]);
    await d.orderDeck([], [hit], 'top');
    expect(d.resolution?.validTargets).toEqual([hit]);
    await d.pickTargets([hit]);
    expect(d.isInZone(hit, 'sidelined', '0')).toBe(true);
    expect(matchesRestrictions(d.findCard(hit)!, { hasTriggerType: 'active' }, { G: d.G })).toBe(
      true,
    );
  });
});
