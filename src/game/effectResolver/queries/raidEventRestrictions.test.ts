import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { checkCardMatch } from './checkCardMatch';
import { getValidPlaceUnderDestinationIds } from './getValidPlaceUnderTargetIds';
import { placeUnderTargetHandler } from '../../actions/placeUnder';
import { CardRestrictionsSchema } from '../../../types/rules/restrictions/schema';
import { PlaceUnderActionSchema } from '../../../types/actions/placeUnder';
import { GainEnergyGenerationActionSchema } from '../../../types/actions/gainEnergyGeneration';
import { gainEnergyGenerationHandler } from '../../actions/gainEnergyGeneration';

describe('Raid and departure identity restrictions', () => {
  it('matches the actual base id after stepped Raid, not the first or another named attachment', () => {
    const top = createTestCard({
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [
        createTestCard({ gameCardId: 'hidden', name: 'FixtureFU', visibility: 'private' }),
        createTestCard({ gameCardId: 'base', name: 'SampleEK', visibility: 'public' }),
      ],
    });
    expect(checkCardMatch(top, CardRestrictionsSchema.parse({ raidBaseName: 'SampleEK' }))).toBe(true);
    expect(checkCardMatch(top, { raidBaseName: 'FixtureFU' })).toBe(false);
    expect(checkCardMatch({ ...top, isRaided: false }, { raidBaseName: 'SampleEK' })).toBe(false);
  });

  it('limits departed-card choices to the event snapshot, including split stack cards', () => {
    const G = createTestGameState();
    G.activeResolution = {
      context: {
        playerId: '0',
        triggeringCardId: 'top',
        previousZone: 'frontLine',
        triggeringCardPreviousState: { cardsUnder: [createTestCard({ gameCardId: 'base' })] },
      },
    };
    const restriction = CardRestrictionsSchema.parse({ fromTriggeringDeparture: true });
    for (const id of ['top', 'base']) {
      expect(checkCardMatch(createTestCard({ gameCardId: id }), restriction, { G })).toBe(true);
    }
    expect(checkCardMatch(createTestCard({ gameCardId: 'old-casualty' }), restriction, { G })).toBe(
      false,
    );
    G.activeResolution.context = undefined;
    expect(checkCardMatch(createTestCard({ gameCardId: 'top' }), restriction, { G })).toBe(false);
  });

  it('matches only the bottommost card of a departed Raid stack', () => {
    const G = createTestGameState();
    G.activeResolution = {
      context: {
        playerId: '0',
        triggeringCardId: 'top',
        previousZone: 'frontLine',
        triggeringCardPreviousState: {
          isRaided: true,
          cardsUnder: [
            createTestCard({ gameCardId: 'base' }),
            createTestCard({ gameCardId: 'bottom' }),
          ],
        },
      },
    };
    const restriction = CardRestrictionsSchema.parse({ fromTriggeringDeparture: 'bottom' });
    for (const id of ['top', 'base', 'old-casualty']) {
      expect(checkCardMatch(createTestCard({ gameCardId: id }), restriction, { G })).toBe(false);
    }
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(true);
    const context = G.activeResolution.context!;
    context.triggeringCardPreviousState = {
      isRaided: true,
      cardsUnder: [
        createTestCard({
          gameCardId: 'base',
          cardsUnder: [createTestCard({ gameCardId: 'bottom' })],
        }),
      ],
    };
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(true);
    context.previousZone = 'hand';
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(
      false,
    );
    context.previousZone = 'energyLine';
    context.triggeringCardPreviousState = {
      isRaided: false,
      cardsUnder: [createTestCard({ gameCardId: 'bottom' })],
    };
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(
      false,
    );
    context.triggeringCardPreviousState = { isRaided: true, cardsUnder: [] };
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(
      false,
    );
    context.triggeringCardPreviousState = undefined;
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(
      false,
    );
    G.activeResolution.context = undefined;
    expect(checkCardMatch(createTestCard({ gameCardId: 'bottom' }), restriction, { G })).toBe(
      false,
    );
  });

  it('matches the captured Raid base on either field line and requires a valid departure', () => {
    const G = createTestGameState();
    const base = createTestCard({ gameCardId: 'base' });
    const attachment = createTestCard({ gameCardId: 'attachment' });
    const previous = {
      isRaided: true,
      raidBaseCardId: base.gameCardId,
      cardsUnder: [base, attachment],
    };
    const context = {
      playerId: '0',
      triggeringCardId: 'top',
      previousZone: 'frontLine',
      triggeringCardPreviousState: previous,
    };
    G.activeResolution = { context };
    const restriction = CardRestrictionsSchema.parse({ fromTriggeringDeparture: 'raidBase' });

    expect(checkCardMatch(base, restriction, { G })).toBe(true);
    expect(checkCardMatch(attachment, restriction, { G })).toBe(false);
    expect(checkCardMatch(createTestCard({ gameCardId: 'top' }), restriction, { G })).toBe(false);
    context.previousZone = 'hand';
    expect(checkCardMatch(base, restriction, { G })).toBe(false);
    context.previousZone = 'energyLine';
    expect(checkCardMatch(base, restriction, { G })).toBe(true);
    previous.isRaided = false;
    expect(checkCardMatch(base, restriction, { G })).toBe(false);
    G.activeResolution.context!.triggeringCardPreviousState = {
      isRaided: true,
      cardsUnder: [base],
    };
    expect(checkCardMatch(base, restriction, { G })).toBe(false);
  });

  it('binds attachment to the trigger host and fails closed when that host has left', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'pilot', name: 'FixtureFU' });
    const host = createTestCard({ gameCardId: 'host', name: 'SampleBE SampleBF' });
    const other = createTestCard({ gameCardId: 'other', name: 'SampleBE SampleBF' });
    G.playerField.hand = [source];
    G.playerField.frontLine = [host, other];
    G.activeResolution = {
      context: { playerId: '0', triggeringCardId: 'host' },
      placeUnderTargetDestinationId: 'other',
    };
    const action = PlaceUnderActionSchema.parse({
      type: 'placeUnder',
      target: 'choice',
      chosenTargets: ['pilot'],
      sourceRestrictions: { zones: ['hand'] },
      destinationRestrictions: { name: 'SampleBE SampleBF', zones: ['frontLine'] },
      destinationTarget: 'triggeringCard',
      visibility: 'private',
    });
    expect(getValidPlaceUnderDestinationIds(G, action, '0', 'observer')).toEqual(['host']);
    expect(placeUnderTargetHandler(G, action, 'observer', '0', 0)).toBe(1);
    expect(host.cardsUnder?.map((c) => c.gameCardId)).toEqual(['pilot']);
    expect(other.cardsUnder).toHaveLength(0);
    G.playerField.frontLine = [other];
    expect(getValidPlaceUnderDestinationIds(G, action, '0', 'observer')).toEqual([]);
    expect(placeUnderTargetHandler(G, action, 'observer', '0', 0)).toBe(0);
  });

  it('supports dynamic energy through the canonical schema and action handler', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'site',
      energyGeneration: 2,
      cardsUnder: [
        createTestCard({ visibility: 'private' }),
        createTestCard({ visibility: 'private' }),
        createTestCard({ visibility: 'public' }),
      ],
    });
    G.playerField.energyLine = [source];
    const action = GainEnergyGenerationActionSchema.parse({
      type: 'gainEnergyGeneration',
      target: 'self',
      amount: 0,
      duration: 'turn',
      dynamicCount: {
        source: 'cardsUnderCount',
        baseValue: 0,
        perCount: 1,
        restrictions: { visibility: 'private' },
      },
    });
    expect(gainEnergyGenerationHandler(G, action, 'site', '0')).toBe(1);
    expect(G.fieldEffects).toMatchObject([
      {
        type: 'resolvedCardAttribute',
        attribute: 'energyGeneration',
        targetCardId: 'site',
        amount: 2,
        duration: 'turn',
      },
    ]);
  });
});
