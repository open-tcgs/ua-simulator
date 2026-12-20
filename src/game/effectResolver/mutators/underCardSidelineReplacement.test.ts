import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import {
  canSearchUnderCardMoveReplacement,
  getUnderCardSidelineReplacementForAbility,
  getValidUnderCardReplacementCardIds,
} from './underCardSidelineReplacement';
import { moveCard } from './moveCard';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from '../logic/abilityMoves/moveReplacement';
import { UnderCardSidelineReplacementActionSchema } from '../../../types/actions/replacementEffect';

describe('underCardSidelineReplacement', () => {
  it('accepts only implemented under-card departure filters', () => {
    expect(
      UnderCardSidelineReplacementActionSchema.safeParse({
        type: 'replacementEffect',
        effectType: 'underCardSidelineInstead',
        departureCauses: ['opponentAbility', 'opponentTrigger'],
      }).success,
    ).toBe(true);
    expect(
      UnderCardSidelineReplacementActionSchema.safeParse({
        type: 'replacementEffect',
        effectType: 'underCardSidelineInstead',
        departureCauses: ['battle'],
      }).success,
    ).toBe(false);
  });

  it('separates original departure destinations from the consumed under-card destination', () => {
    const ability = createTestAbility({
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          departureCauses: ['opponentAbility'],
          departureDestinations: ['sidelined'],
          destinationZone: 'removal',
        },
      ],
    });
    const card = createTestCard({
      gameCardId: 'host',
      abilities: [ability],
      cardsUnder: [createTestCard({ gameCardId: 'under', visibility: 'private' })],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });
    for (const toZone of ['sidelined', 'hand', 'removal']) {
      const result = getUnderCardSidelineReplacementForAbility(
        G,
        card,
        ability,
        '0',
        { zone: 'frontLine' },
        toZone,
        { category: 'ability', sourcePlayerId: '1' },
      );
      expect(Boolean(result)).toBe(toZone === 'sidelined');
      if (result) expect(result.destinationZone).toBe('removal');
    }
    for (const destinations of [[], ['frontLine'], ['resolution']]) {
      expect(
        UnderCardSidelineReplacementActionSchema.safeParse({
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          departureDestinations: destinations,
        }).success,
      ).toBe(false);
    }
  });

  it('identifies eligible zones for searching under-card move replacements', () => {
    expect(canSearchUnderCardMoveReplacement('frontLine', 'sidelined', 'c1', [])).toBe(true);
    expect(canSearchUnderCardMoveReplacement('energyLine', 'removal', 'c1', [])).toBe(true);
    expect(canSearchUnderCardMoveReplacement('hand', 'sidelined', 'c1', [])).toBe(false);
    expect(canSearchUnderCardMoveReplacement('frontLine', 'sidelined', 'c1', ['c1'])).toBe(false);
  });

  it('filters only private visibility under-cards as valid replacement candidates', () => {
    const card = createTestCard({
      gameCardId: 'parent-card',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-under', visibility: 'private' }),
        createTestCard({ gameCardId: 'public-under', visibility: 'public' }),
      ],
    });

    const validIds = getValidUnderCardReplacementCardIds(card);
    expect(validIds).toEqual(['private-under']);
  });

  it('returns replacement definition when private under-cards exist', () => {
    const ability = createTestAbility({
      id: 'gl-protection',
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          destinationZone: 'sidelined',
        },
      ],
    });

    const card = createTestCard({
      gameCardId: 'gl-host',
      abilities: [ability],
      cardsUnder: [createTestCard({ gameCardId: 'fixtureAZ-under', visibility: 'private' })],
    });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [card],
      }),
    });

    const replacement = getUnderCardSidelineReplacementForAbility(
      G,
      card,
      ability,
      '0',
      { zone: 'frontLine' },
      'sidelined',
    );

    expect(replacement).toBeDefined();
    expect(replacement?.effectType).toBe('underCardSidelineInstead');
    expect(replacement?.validReplacementCardIds).toEqual(['fixtureAZ-under']);
  });

  it('honors closed opponent ability and trigger departure provenance when requested', () => {
    const ability = createTestAbility({
      id: 'opponent-only-protection',
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          departureCauses: ['opponentAbility'],
        },
      ],
    });
    const card = createTestCard({
      gameCardId: 'host',
      abilities: [ability],
      cardsUnder: [createTestCard({ gameCardId: 'private-under', visibility: 'private' })],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });
    const getReplacement = (
      cause?: Parameters<typeof getUnderCardSidelineReplacementForAbility>[6],
    ) =>
      getUnderCardSidelineReplacementForAbility(
        G,
        card,
        ability,
        '0',
        { zone: 'frontLine' },
        'sidelined',
        cause,
      );

    expect(getReplacement({ category: 'ability', sourcePlayerId: '1' })).toBeDefined();
    expect(getReplacement({ category: 'ability', sourcePlayerId: '0' })).toBeUndefined();
    expect(getReplacement({ category: 'battle', sourcePlayerId: '1' })).toBeUndefined();
    expect(getReplacement({ category: 'cost', sourcePlayerId: '1' })).toBeUndefined();
    expect(getReplacement({ category: 'rule', sourcePlayerId: '1' })).toBeUndefined();
    expect(getReplacement({ category: 'ability' })).toBeUndefined();

    const triggerOnlyAbility = createTestAbility({
      ...ability,
      id: 'opponent-trigger-only-protection',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          departureCauses: ['opponentTrigger'],
        },
      ],
    });
    card.abilities = [triggerOnlyAbility];

    expect(
      getUnderCardSidelineReplacementForAbility(
        G,
        card,
        triggerOnlyAbility,
        '0',
        { zone: 'frontLine' },
        'sidelined',
        { category: 'ability', sourcePlayerId: '1' },
      ),
    ).toBeUndefined();
    expect(
      getUnderCardSidelineReplacementForAbility(
        G,
        card,
        triggerOnlyAbility,
        '0',
        { zone: 'frontLine' },
        'sidelined',
        { category: 'ability', sourcePlayerId: '1', timing: 'onTrigger' },
      ),
    ).toBeUndefined();
    G.activeResolution = {
      ability: createTestAbility({ id: 'actual-trigger', timing: 'onTrigger' }),
    };
    for (const sourceAbilityId of ['stale-trigger', 'actual-trigger']) {
      const result = getUnderCardSidelineReplacementForAbility(
        G,
        card,
        triggerOnlyAbility,
        '0',
        { zone: 'frontLine' },
        'sidelined',
        { category: 'ability', sourcePlayerId: '1', timing: 'onTrigger', sourceAbilityId },
      );
      expect(Boolean(result)).toBe(sourceAbilityId === 'actual-trigger');
    }
  });

  it('triggers replacement prompt on moveCard and detaches under-card upon accept', () => {
    const ability = createTestAbility({
      id: 'gl-protection',
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          destinationZone: 'sidelined',
        },
      ],
    });

    const hostCard = createTestCard({
      gameCardId: 'gl-host',
      abilities: [ability],
      cardsUnder: [
        createTestCard({ gameCardId: 'fixtureAZ-under', visibility: 'private' }),
        createTestCard({ gameCardId: 'fixtureDW-base', visibility: 'public' }),
      ],
    });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [hostCard],
      }),
      activeResolution: {
        playerId: '0',
        turnPlayerId: '0',
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        ability,
        sourceCardId: 'gl-host',
      },
    });

    // Attempting to move the host card to sidelined
    const result = moveCard(G, 'gl-host', 'sidelined', 'gl-host', undefined, 'ability');
    expect(result).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickMoveReplacement',
      playerId: '0',
    });

    // Accept replacement by selecting the private under-card
    const acceptResult = acceptMoveReplacement(
      G,
      '0',
      'fixtureAZ-under',
      G.activeResolution?.resolutionDecision,
    );
    expect(acceptResult).not.toBe('INVALID_MOVE');

    // Host card should still be on frontLine with SampleEK remaining under it
    expect(G.playerField.frontLine.map((c) => c?.gameCardId)).toContain('gl-host');
    const updatedHost = G.playerField.frontLine.find((c) => c?.gameCardId === 'gl-host');
    expect(updatedHost?.cardsUnder?.map((c) => c.gameCardId)).toEqual(['fixtureDW-base']);

    // SampleBF should be moved to sidelined
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('fixtureAZ-under');
  });

  it('moves original card when replacement is declined', () => {
    const ability = createTestAbility({
      id: 'gl-protection',
      timing: 'continuous',
      actions: [
        {
          type: 'replacementEffect',
          effectType: 'underCardSidelineInstead',
          destinationZone: 'sidelined',
        },
      ],
    });

    const hostCard = createTestCard({
      gameCardId: 'gl-host-decline',
      abilities: [ability],
      cardsUnder: [createTestCard({ gameCardId: 'fixtureAZ-under-2', visibility: 'private' })],
    });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [hostCard],
      }),
      activeResolution: {
        playerId: '0',
        turnPlayerId: '0',
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        ability,
        sourceCardId: 'gl-host-decline',
      },
    });

    moveCard(G, 'gl-host-decline', 'sidelined', 'gl-host-decline', undefined, 'ability');
    declineMoveReplacement(G, '0', G.activeResolution?.resolutionDecision);

    // Host card is now in sidelined
    expect(G.playerField.frontLine.map((c) => c?.gameCardId)).not.toContain('gl-host-decline');
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('gl-host-decline');
  });
});
