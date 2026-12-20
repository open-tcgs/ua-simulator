import { PlaceUnderAction } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { placeUnderTargetHandler } from './placeUnder';
import { PlaceUnderActionSchema } from '../../types/actions/placeUnder';
import { getSavedActionResult } from './saveActionResult';
import { hasNullifyImpact } from '../effectResolver/queries/cardKeywords';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from '../effectResolver/logic/abilityMoves/moveReplacement';

describe('placeUnder action', () => {
  it.each([true, false])('revalidates the exact cause over a stale selection, live=%s', (live) => {
    const G = createTestGameState();
    const decoy = createTestCard({ gameCardId: 'decoy' });
    const host = createTestCard({ gameCardId: 'raider' });
    G.playerField.frontLine = [decoy];
    G.playerField[live ? 'energyLine' : 'sidelined'] = [host];
    G.playerField.hand = [createTestCard({ gameCardId: 'payment' })];
    G.activeResolution = {
      context: { playerId: '0', triggeringCardId: 'base', causeCardId: 'raider' },
      placeUnderTargetDestinationId: 'decoy',
    };
    const action = PlaceUnderActionSchema.parse({
      type: 'placeUnder',
      target: 'choice',
      chosenTargets: ['payment'],
      sourceRestrictions: { zones: ['hand'] },
      destinationRestrictions: { zones: ['energyLine', 'frontLine', 'sidelined'] },
      destinationTarget: 'causalSource',
    });
    expect(placeUnderTargetHandler(G, action, 'base', '0', 0)).toBe(live ? 1 : 0);
    expect(decoy.cardsUnder ?? []).toEqual([]);
    expect(G.playerField.hand).toHaveLength(live ? 0 : 1);
    expect((host.cardsUnder ?? []).map((card) => card.gameCardId)).toEqual(live ? ['payment'] : []);
  });

  it('requires a nonblank saved-result key', () => {
    expect(
      PlaceUnderActionSchema.safeParse({
        type: 'placeUnder',
        sourceRestrictions: { zones: ['hand'] },
        destinationRestrictions: { zones: ['frontLine'] },
        saveResultAs: '  ',
      }).success,
    ).toBe(false);
    expect(
      PlaceUnderActionSchema.safeParse({
        type: 'placeUnder',
        sourceRestrictions: { zones: ['hand'] },
        destinationRestrictions: { zones: ['frontLine'] },
        saveResultAs: 'placed-host',
      }).success,
    ).toBe(true);
  });

  it.each(['choice', 'self'] as const)(
    'rejects an unsaved %s source at execution',
    (sourceMode) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source-card' });
      const host = createTestCard({ gameCardId: 'host' });
      G.playerField.frontLine = [source, host];
      G.activeResolution = {
        sourceCardId: 'source-card',
        targets: [],
        savedActionResults: { attachment: ['another-instance'] },
      };

      const action: PlaceUnderAction = {
        type: 'placeUnder',
        ...(sourceMode === 'self'
          ? { sourceTarget: 'self' }
          : { target: 'choice', chosenTargets: ['source-card'] }),
        sourceRestrictions: { zones: ['frontLine'], savedResultKey: 'attachment' },
        destinationRestrictions: { zones: ['frontLine'], cardId: 'host' },
      };

      expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(0);
      expect(G.activeResolution.placeUnderTargetSourceIds).toBeUndefined();
      expect(host.cardsUnder ?? []).toEqual([]);
    },
  );

  it('rechecks the source parent after the attachment selection', () => {
    const G = createTestGameState();
    const attachment = createTestCard({ gameCardId: 'attachment', visibility: 'private' });
    const source = createTestCard({ gameCardId: 'source-host', cardsUnder: [attachment] });
    const site = createTestCard({ gameCardId: 'site', type: 'site' });
    const destination = createTestCard({ gameCardId: 'destination' });
    G.playerField.frontLine = [source, destination];
    G.playerField.energyLine = [site];
    G.activeResolution = { sourceCardId: 'destination' };
    const action = PlaceUnderActionSchema.parse({
      type: 'placeUnder',
      target: 'choice',
      chosenTargets: ['attachment'],
      sourceRestrictions: { zones: ['under'] },
      parentRestrictions: { type: 'character' },
      destinationRestrictions: { zones: ['frontLine'], cardId: 'destination' },
    });
    expect(placeUnderTargetHandler(G, action, 'destination', '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });

    source.cardsUnder = [];
    site.cardsUnder = [attachment];
    expect(
      placeUnderTargetHandler(
        G,
        { ...action, chosenTargets: ['destination'] },
        'destination',
        '0',
        0,
      ),
    ).toEqual({ status: 'INVALID', playerId: '0' });
    expect(destination.cardsUnder).toEqual([]);
    expect(site.cardsUnder).toEqual([attachment]);
  });

  it('requires a saved self source to still be in the allowed zone', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    G.playerField.sidelined = [source];
    G.playerField.frontLine = [createTestCard({ gameCardId: 'host' })];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: [],
      savedActionResults: { attachment: ['source-card'] },
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      sourceRestrictions: { zones: ['hand'], savedResultKey: 'attachment' },
      destinationRestrictions: { zones: ['frontLine'] },
    };

    expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(0);
    expect(G.playerField.sidelined).toContain(source);
  });

  it.each(['missing result', 'stale instance', 'wrong zone', 'different restriction result'])(
    'rejects an explicitly bound host with %s',
    (failure) => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source-card' });
      const host = createTestCard({ gameCardId: 'host' });
      G.playerField.hand = [source];
      if (failure === 'wrong zone') G.playerField.energyLine = [host];
      else G.playerField.frontLine = [host];
      G.activeResolution = {
        sourceCardId: 'source-card',
        targets: [],
        savedActionResults: {
          allowed: [failure === 'different restriction result' ? 'another-host' : 'host'],
          ...(failure === 'missing result'
            ? {}
            : { bound: [failure === 'stale instance' ? 'departed-host' : 'host'] }),
        },
      };

      const action: PlaceUnderAction = {
        type: 'placeUnder',
        sourceTarget: 'self',
        sourceRestrictions: {},
        destinationTarget: { type: 'savedResult', resultKey: 'bound' },
        destinationRestrictions: { zones: ['frontLine'], savedResultKey: 'allowed' },
      };

      expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(0);
      expect(G.playerField.hand).toContain(source);
      expect(host.cardsUnder ?? []).toEqual([]);
    },
  );

  it('atomically flattens a selected host private group under the resolving source', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const host = createTestCard({
      gameCardId: 'selected-host',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-a', visibility: 'private' }),
        createTestCard({ gameCardId: 'face-up-base', visibility: 'public' }),
        createTestCard({ gameCardId: 'private-b', visibility: 'private' }),
      ],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = { sourceCardId: 'source-card', targets: ['selected-host'] };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['selected-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      transferMode: 'privateGroup',
    };

    expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(1);
    expect(source.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'selected-host',
      'private-a',
      'private-b',
    ]);
    expect(host.cardsUnder?.map((card) => card.gameCardId)).toEqual(['face-up-base']);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['source-card']);
  });

  it('records only the selected host after a successful private-group transfer', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const host = createTestCard({
      gameCardId: 'selected-host',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-a', visibility: 'private' }),
        createTestCard({ gameCardId: 'private-b', visibility: 'private' }),
      ],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = { sourceCardId: 'source-card', targets: ['selected-host'] };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['selected-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      transferMode: 'privateGroup',
      saveResultAs: 'placed-host',
    };

    expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(1);
    expect(getSavedActionResult(G, 'placed-host')).toEqual(['selected-host']);
  });

  it('counts zero and saves nothing when the selected card never arrives under the host', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    G.playerField.frontLine = [source];
    G.activeResolution = { sourceCardId: 'source-card', targets: ['missing-host'] };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['missing-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      saveResultAs: 'placed-host',
    };

    expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toBe(0);
    expect(getSavedActionResult(G, 'placed-host')).toEqual([]);
  });

  it('does not record the host when an accepted under-card replacement keeps it on the field', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const replacementAbility = createTestAbility({
      id: 'host-protection',
      timing: 'continuous',
      actions: [{ type: 'replacementEffect', effectType: 'underCardSidelineInstead' }],
    });
    const host = createTestCard({
      gameCardId: 'selected-host',
      abilities: [replacementAbility],
      cardsUnder: [createTestCard({ gameCardId: 'replacement-card', visibility: 'private' })],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = {
      playerId: '0',
      turnPlayerId: '0',
      actionIndex: 0,
      phase: 'ITERATING_ACTIONS',
      sourceCardId: 'source-card',
      targets: ['selected-host'],
    };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['selected-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      transferMode: 'privateGroup',
      saveResultAs: 'placed-host',
    };

    expect(placeUnderTargetHandler(G, action, 'source-card', '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickMoveReplacement',
    });
    G.isResolving = true;
    acceptMoveReplacement(G, '0', 'replacement-card', G.activeResolution?.resolutionDecision);
    G.isResolving = false;

    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain('selected-host');
    expect(getSavedActionResult(G, 'placed-host')).toEqual([]);
    expect(
      G.turnHistory.events.some(
        (event) =>
          event.type === 'movedToZone' && event.cardId === 'selected-host' && event.to === 'under',
      ),
    ).toBe(false);
  });

  it('records one host only after a declined under-card replacement actually moves it under', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const replacementAbility = createTestAbility({
      id: 'host-protection',
      timing: 'continuous',
      actions: [{ type: 'replacementEffect', effectType: 'underCardSidelineInstead' }],
    });
    const host = createTestCard({
      gameCardId: 'selected-host',
      abilities: [replacementAbility],
      cardsUnder: [createTestCard({ gameCardId: 'replacement-card', visibility: 'private' })],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = {
      playerId: '0',
      turnPlayerId: '0',
      actionIndex: 0,
      phase: 'ITERATING_ACTIONS',
      sourceCardId: 'source-card',
      targets: ['selected-host'],
    };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['selected-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      transferMode: 'privateGroup',
      saveResultAs: 'placed-host',
    };

    placeUnderTargetHandler(G, action, 'source-card', '0', 0);
    G.isResolving = true;
    declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);
    G.isResolving = false;

    expect(source.cardsUnder?.map((card) => card.gameCardId)).toContain('selected-host');
    expect(getSavedActionResult(G, 'placed-host')).toEqual(['selected-host']);
  });

  it('does not record a host whose departure is redirected away from under', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const host = createTestCard({
      gameCardId: 'selected-host',
      abilities: [
        createTestAbility({
          id: 'redirect-host',
          timing: 'continuous',
          actions: [],
          departureReplacement: {
            destinationZone: 'hand',
            excludedDestinations: [],
            sourceOwner: 'opponent',
          },
        }),
      ],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = { sourceCardId: 'source-card', targets: ['selected-host'] };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['selected-host'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      saveResultAs: 'placed-host',
    };

    placeUnderTargetHandler(G, action, 'source-card', '0', 0, { resolvingPlayerId: '1' });

    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('selected-host');
    expect(getSavedActionResult(G, 'placed-host')).toEqual([]);
  });

  it('sends a real Raid base aside while transferring private attachments', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'raid-source' });
    const host = createTestCard({
      gameCardId: 'raid-top',
      isRaided: true,
      raidedCard: 'raid-base',
      cardsUnder: [
        createTestCard({ gameCardId: 'raid-base', visibility: 'public' }),
        createTestCard({ gameCardId: 'raid-private', visibility: 'private' }),
      ],
    });
    G.playerField.frontLine = [source, host];
    G.activeResolution = { sourceCardId: 'raid-source', targets: ['raid-top'] };
    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['raid-top'],
      sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
      destinationTarget: 'source',
      visibility: 'private',
      transferMode: 'privateGroup',
    };

    expect(placeUnderTargetHandler(G, action, 'raid-source', '0', 0)).toBe(1);
    expect(source.cardsUnder?.map((card) => card.gameCardId)).toEqual(['raid-top', 'raid-private']);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['raid-base']);
    expect(source.cardsUnder?.[0]?.isRaided).toBe(false);
  });

  it('uses the ability source as the source card and prompts for a destination', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const destination = createTestCard({ gameCardId: 'chosen-target', name: 'Prototype 13' });

    G.playerField.frontLine = [source, destination];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: [],
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      sourceRestrictions: { zones: ['frontLine'] },
      destinationRestrictions: {
        name: 'Prototype 13',
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
      },
      visibility: 'hidden',
    };

    const result = placeUnderTargetHandler(G, action, 'source-card', '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution.placeUnderTargetSourceIds).toEqual(['source-card']);
    expect(G.activeResolution.validTargets).toEqual(['chosen-target']);
  });

  it('keeps the resolving source eligible alongside an SampleBY host', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source-card',
      name: 'SampleBX SampleCA SampleCB',
    });
    const exAidHost = createTestCard({
      gameCardId: 'ex-aid-host',
      name: 'SampleBX SampleBY',
    });
    G.playerField.frontLine = [source, exAidHost];
    G.activeResolution = { sourceCardId: 'source-card', targets: [] };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      sourceRestrictions: { zones: ['frontLine'] },
      destinationRestrictions: {
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
        anyOf: [
          { isSource: true },
          { type: 'character', name: { type: 'regex', value: 'SampleBY' } },
        ],
      },
      visibility: 'hidden',
    };

    const result = placeUnderTargetHandler(G, action, 'source-card', '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution.validTargets).toEqual(['source-card', 'ex-aid-host']);
  });

  it('places the ability source under the selected destination', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const destination = createTestCard({
      gameCardId: 'chosen-target',
      name: 'Prototype 13',
      abilities: [
        {
          id: 'hidden-card-nullify-impact',
          timing: 'continuous',
          conditions: [
            {
              type: 'cardsUnderCount',
              operator: '>=',
              value: 1,
              restrictions: { visibility: 'hidden' },
            },
          ],
          actions: [{ type: 'gainKeyword', target: 'self', keyword: 'nullifyImpact' }],
        },
      ],
    });

    G.playerField.frontLine = [source, destination];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: ['chosen-target'],
      placeUnderTargetSourceIds: ['source-card'],
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      chosenTargets: ['chosen-target'],
      sourceRestrictions: { zones: ['frontLine'] },
      destinationRestrictions: {
        name: 'Prototype 13',
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
      },
      visibility: 'hidden',
    };

    const result = placeUnderTargetHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.frontLine.map((card) => card?.gameCardId)).toEqual(['chosen-target']);
    expect(destination.cardsUnder?.map((card) => card.gameCardId)).toEqual(['source-card']);
    expect(destination.cardsUnder?.[0].visibility).toBe('private');
    expect(hasNullifyImpact(destination, G, '0')).toBe(true);
    expect(destination.tempKeywords.nullifyImpact).toBeUndefined();
  });

  it('can mark the selected destination as raided after placing the source under it', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const destination = createTestCard({
      gameCardId: 'chosen-target',
      name: 'SampleAU SampleAV',
      raidTargets: ['SampleAU SampleAV'],
    });

    G.playerField.frontLine = [source, destination];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: ['chosen-target'],
      placeUnderTargetSourceIds: ['source-card'],
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      chosenTargets: ['chosen-target'],
      sourceRestrictions: { zones: ['frontLine'] },
      destinationRestrictions: {
        name: 'SampleAU SampleAV',
        hasRaid: true,
        isRaided: false,
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
      },
      visibility: 'public',
      markDestinationRaided: true,
    };

    const result = placeUnderTargetHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(1);
    expect(destination.isRaided).toBe(true);
    expect(destination.raidedCard).toBe('source-card');
    expect(destination.cardsUnder?.map((card) => card.gameCardId)).toEqual(['source-card']);
    expect(destination.cardsUnder?.[0].visibility).toBe('public');
  });

  it('can resolve a last-chosen destination without a stored dynamic destination id', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const destination = createTestCard({
      gameCardId: 'chosen-target',
      name: 'SampleAP',
      raidTargets: ['SampleAP'],
    });

    G.playerField.frontLine = [source, destination];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: ['chosen-target'],
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      sourceTarget: 'self',
      sourceRestrictions: { zones: ['frontLine'] },
      destinationTarget: 'lastChosen',
      destinationRestrictions: {
        name: 'SampleAP',
        hasRaid: true,
        isRaided: false,
        zones: ['frontLine'],
        targetField: 'self',
        excludeSource: true,
      },
      visibility: 'public',
      markDestinationRaided: true,
    };

    const result = placeUnderTargetHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.frontLine.map((card) => card?.gameCardId)).toEqual(['chosen-target']);
    expect(destination.isRaided).toBe(true);
    expect(destination.raidedCard).toBe('source-card');
    expect(destination.cardsUnder?.map((card) => card.gameCardId)).toEqual(['source-card']);
    expect(destination.cardsUnder?.[0].visibility).toBe('public');
  });

  it('places selected hand cards under a stored dynamic destination', () => {
    const G = createTestGameState();
    const destination = createTestCard({ gameCardId: 'chosen-target', affinities: 'Sample Line' });
    const source = createTestCard({ gameCardId: 'hand-card' });

    G.playerField.frontLine = [destination];
    G.playerField.hand = [source];
    G.activeResolution = {
      sourceCardId: 'event-source',
      targets: ['hand-card'],
      placeUnderTargetDestinationId: 'chosen-target',
    };

    const action: PlaceUnderAction = {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      chosenTargets: ['hand-card'],
      sourceRestrictions: { zones: ['hand'] },
      destinationRestrictions: {
        affinity: 'Sample Line',
        zones: ['frontLine', 'energyLine'],
      },
      destinationTarget: 'lastChosen',
      visibility: 'hidden',
    };

    const result = placeUnderTargetHandler(G, action, 'event-source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand).toHaveLength(0);
    expect(destination.cardsUnder).toHaveLength(1);
    expect(destination.cardsUnder![0].gameCardId).toBe('hand-card');
    expect(destination.cardsUnder![0].visibility).toBe('private');
    expect(G.activeResolution.placeUnderTargetDestinationId).toBeUndefined();
  });
});
