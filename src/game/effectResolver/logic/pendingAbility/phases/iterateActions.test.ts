import { embeddedTestCard } from '../../../../test/factories';
import { CardAbility, ChooseLookedCardsDestinationAction, PendingAbility } from '@core-types';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleIteratingActions } from './iterateActions';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import * as queries from '../../../queries';
import * as execute from '../../../execute';

vi.mock('../../../queries', async () => {
  const actual = await vi.importActual('../../../queries');
  return {
    ...actual,
    checkCondition: vi.fn(),
    getValidTargetsForAction: vi.fn(),
    getPlayerField: vi.fn(),
    findCardContainer: vi.fn(),
    matchesRestrictions: vi.fn(),
  };
});

vi.mock('../../../execute', () => ({
  executeActions: vi.fn(),
}));

describe('handleIteratingActions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  it('should execute non-interactive actions and finish', () => {
    const G = createTestGameState();
    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [{ type: 'draw' as const, targetPlayer: 'self' as const, count: 1 }],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(execute.executeActions).mockReturnValue(1);

    handleIteratingActions(G, pending, '0', 0);

    expect(execute.executeActions).toHaveBeenCalled();
    expect(G.activeResolution).toBeUndefined(); // Should have finished
    expect(G.pendingAbilities.length).toBe(0);
  });

  it('returns to branch selection after pre-choice actions finish', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed',
      actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
      choices: [
        { id: 'c1', description: 'Choice 1', actions: [{ type: 'draw', count: 2 }] },
        { id: 'c2', description: 'Choice 2', actions: [{ type: 'draw', count: 3 }] },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      executingPreChoiceActions: true,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(execute.executeActions).mockReturnValue(1);

    handleIteratingActions(G, pending, '0', 0);

    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.activeResolution?.phase).toBe('CHOOSING_BRANCH');
    expect(G.activeResolution?.preChoiceActionsComplete).toBe(true);
    expect(G.activeResolution?.executingPreChoiceActions).toBe(false);
    expect(G.activeResolution?.lastActionResultCount).toBe(1);
  });

  it('should return WAITING_FOR_INPUT for interactive actions', () => {
    const G = createTestGameState();
    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [{ type: 'sideline' as const, target: 'choice' as const }],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['c1']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution.actionIndex).toBe(0); // Index doesn't advance until executed
    expect(G.activeResolution.validTargets).toEqual(['c1']);
  });

  it('preserves the captured last-moved current BP while pausing for target selection', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'captured-bp-follow-up',
      timing: 'onPlayed',
      actions: [
        {
          type: 'sideline',
          target: 'opponentChoice',
          count: 1,
          restrictions: {
            zones: ['frontLine'],
            targetField: 'opponent',
            dynamicBpMax: { source: 'lastMovedCard', attribute: 'currentBp' },
          },
        },
      ],
    };
    const pending: PendingAbility = { playerId: '0', sourceCardId: 's1', ability };
    G.pendingAbilities = [pending];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      lastMovedCardId: 'sacrificed-card',
      lastMovedCardCurrentBp: 5000,
    };

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['at-captured-bp']);

    const result = handleIteratingActions(G, pending, '0', 1);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution?.lastMovedCardCurrentBp).toBe(5000);
    expect(G.activeResolution?.validTargets).toEqual(['at-captured-bp']);
  });

  it('should auto-resolve a single-target lastMovedCard follow-up playCard action', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [
        {
          type: 'playCard' as const,
          target: 'choice' as const,
          zones: ['sidelined'],
          restrictions: { cardId: 'lastMovedCard' as const },
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['blink-target']);
    vi.mocked(execute.executeActions).mockReturnValue(1);

    handleIteratingActions(G, pending, '0', 0);

    expect(execute.executeActions).toHaveBeenCalledWith(
      G,
      [expect.objectContaining({ type: 'playCard', chosenTargets: ['blink-target'] })],
      's1',
      '0',
      0,
      undefined,
    );
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities.length).toBe(0);
  });

  it('prompts before resolving an optional single-target lastMovedCard playCard action', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed',
      actions: [
        {
          type: 'playCard',
          target: 'choice',
          minSelection: 0,
          maxSelection: 1,
          zones: ['sidelined'],
          restrictions: { cardId: 'lastMovedCard' },
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['blink-target']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution?.validTargets).toEqual(['blink-target']);
    expect(execute.executeActions).not.toHaveBeenCalled();
  });

  it('prompts for a selectable subset when playCard targets a saved result with maxSelection', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onSidelined',
      actions: [
        {
          type: 'playCard',
          target: 'savedResult',
          resultKey: 'chosen',
          maxSelection: 2,
          playState: 'resting',
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      savedActionResults: { chosen: ['fixtureAA', 'fixtureEF', 'fixtureBR'] },
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['fixtureAA', 'fixtureEF', 'fixtureBR']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution?.validTargets).toEqual(['fixtureAA', 'fixtureEF', 'fixtureBR']);
    expect(execute.executeActions).not.toHaveBeenCalled();
  });

  it('uses a zero result count when an interactive playCard step has no valid targets so a fallback branch can open', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 's1' });
    G.playerField.life = [sourceCard];
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onTrigger',
      actions: [
        { type: 'draw', targetPlayer: 'self', count: 1 },
        { type: 'playCard', target: 'choice', zones: ['hand'] },
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'sidelined',
          count: 1,
          executeIfCount: { operator: '==', value: 0 },
        },
      ],
    };
    G.pendingAbilities = [
      { playerId: '0', sourceCardId: 's1', ability, defaultDestinationZone: 'sidelined' },
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(execute.executeActions).mockReturnValue(1);
    vi.mocked(queries.getValidTargetsForAction)
      .mockReturnValueOnce([])
      .mockReturnValueOnce(['discard-me']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(execute.executeActions).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution?.actionIndex).toBe(2);
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
    expect(G.activeResolution?.validTargets).toEqual(['discard-me']);
    expect(G.playerField.sidelined).not.toContain(sourceCard);
  });

  it('should skip actions if condition fails', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed',
      actions: [
        {
          type: 'draw',
          targetPlayer: 'self',
          count: 1,
          conditions: [{ type: 'cardExists' }],
        },
        { type: 'draw', targetPlayer: 'self', count: 1 },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.checkCondition).mockReturnValue(false); // First action fails
    vi.mocked(execute.executeActions).mockReturnValue(1);

    handleIteratingActions(G, pending, '0', 0);

    expect(execute.executeActions).toHaveBeenCalledTimes(1); // Only the second action
    expect(G.activeResolution).toBeUndefined();
  });

  it('should return WAITING_FOR_INPUT if revealedCards exist', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      revealedCards: [createTestCard({ gameCardId: 'c1' })],
    };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderDeckCards',
      playerId: '0',
    });
  });

  it('should return WAITING_FOR_INPUT with opponent playerId for opponentDecision', () => {
    const G = createTestGameState();
    G.playerId = '0';
    G.playerTwoId = '1';

    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [{ type: 'sideline' as const, target: 'opponentDecision' as const }],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['c1']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '1', // Opponent of '0'
    });
  });

  it('assigns a deck-window decision to the persisted deck owner and preserves the default resolver owner', () => {
    const G = createTestGameState();
    const ownedAction: ChooseLookedCardsDestinationAction = {
      type: 'chooseLookedCardsDestination' as const,
      lookId: 'opponent-window',
      choices: ['top', 'sidelined'],
      decisionOwner: 'deckOwner' as const,
    };
    const defaultAction: ChooseLookedCardsDestinationAction = {
      type: 'chooseLookedCardsDestination' as const,
      lookId: 'controller-window',
      choices: ['top', 'sidelined'],
    };
    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [ownedAction, defaultAction],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      deckWindows: {
        'opponent-window': {
          lookId: 'opponent-window',
          deckOwnerId: '1',
          visibility: 'reveal',
          sourceZone: 'deck',
          cards: [createTestCard({ gameCardId: 'opponent-card' })],
          exposedCardIds: ['opponent-card'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['opponent-card'],
          orderedBucketResults: [],
        },
        'controller-window': {
          lookId: 'controller-window',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [createTestCard({ gameCardId: 'controller-card' })],
          exposedCardIds: ['controller-card'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['controller-card'],
          orderedBucketResults: [],
        },
      },
    };

    expect(handleIteratingActions(G, G.pendingAbilities[0]!, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderDeckCards',
      playerId: '1',
    });

    G.activeResolution!.actionIndex = 1;
    expect(handleIteratingActions(G, G.pendingAbilities[0]!, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderDeckCards',
      playerId: '0',
    });
  });

  it('should return ResolutionResult if executeActions interrupts', () => {
    const G = createTestGameState();
    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [{ type: 'draw' as const, targetPlayer: 'self' as const, count: 1 }],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    const interrupt = {
      status: 'WAITING_FOR_INPUT' as const,
      stage: 'pickFieldReplacement' as const,
      playerId: '0',
    };
    vi.mocked(execute.executeActions).mockReturnValue(interrupt);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual(interrupt);
    expect(G.activeResolution.actionIndex).toBe(0); // Index should NOT advance if interrupted
    expect(G.pendingAbilities.length).toBe(1); // Still pending
  });

  it('should trigger orderDeckCards for playLookedCards using valid targets from the active deck window', () => {
    const G = createTestGameState();
    const matchingCard = createTestCard({ gameCardId: 'looked-1', type: 'character' });
    const nonMatchingCard = createTestCard({ gameCardId: 'looked-2', type: 'event' });
    const ability = {
      id: 'a1',
      timing: 'onPlayed' as const,
      actions: [
        {
          type: 'playLookedCards' as const,
          lookId: 'look-1',
          selectionMin: 0,
          selectionMax: 1,
          restrictions: { type: 'character' as const },
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      deckWindows: {
        'look-1': {
          lookId: 'look-1',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [matchingCard, nonMatchingCard],
          exposedCardIds: ['looked-1', 'looked-2'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['looked-1', 'looked-2'],
          orderedBucketResults: [],
        },
      },
    };
    const pending = G.pendingAbilities[0];
    vi.mocked(queries.matchesRestrictions).mockImplementation(
      (card, restrictions) => embeddedTestCard(card).type === restrictions?.type,
    );

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderDeckCards',
      playerId: '0',
    });
    expect(queries.getValidTargetsForAction).not.toHaveBeenCalled();
    expect(G.activeResolution?.validTargets).toEqual(['looked-1']);
    expect(queries.matchesRestrictions).toHaveBeenCalledWith(
      matchingCard,
      { type: 'character' },
      { G, playerId: '0', sourceCardId: 's1', skipProtectionCheck: true },
    );
  });

  it('uses a zero result count when playLookedCards has no valid targets so follow-up actions can continue', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed',
      actions: [
        {
          type: 'playLookedCards',
          lookId: 'look-1',
          selectionMin: 0,
          selectionMax: 1,
          restrictions: { type: 'character' },
        },
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'sidelined',
          count: 1,
          executeIfCount: { operator: '==', value: 0 },
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
      deckWindows: {
        'look-1': {
          lookId: 'look-1',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [createTestCard({ gameCardId: 'looked-1', type: 'event' })],
          exposedCardIds: ['looked-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['looked-1'],
          orderedBucketResults: [],
        },
      },
    };
    const pending = G.pendingAbilities[0];

    vi.mocked(queries.matchesRestrictions).mockReturnValue(false);
    vi.mocked(queries.getValidTargetsForAction).mockReturnValue(['fallback-target']);

    const result = handleIteratingActions(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
    expect(G.activeResolution?.validTargets).toEqual(['fallback-target']);
  });

  it('resets lastActionResultCount to 0 when an interactive action has no valid targets, blocking count-gated follow-up actions', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'a1',
      timing: 'onPlayed',
      actions: [
        {
          type: 'draw',
          targetPlayer: 'self',
          count: 1,
        },
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'removal',
          count: 1,
        },
        {
          type: 'triggerAbility',
          abilityTiming: 'onTrigger',
          target: 'lastMovedCard',
          executeIfCount: { operator: '>=', value: 1 },
        },
      ],
    };
    G.pendingAbilities = [{ playerId: '0', sourceCardId: 's1', ability }];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      ability,
      actionIndex: 0,
    };
    const pending = G.pendingAbilities[0];

    // Action 0 (draw 1) returns count 1
    vi.mocked(execute.executeActions).mockReturnValue(1);
    // Action 1 (moveToZone) has no valid targets
    vi.mocked(queries.getValidTargetsForAction).mockReturnValue([]);

    handleIteratingActions(G, pending, '0', 0);

    // executeActions should only have been called for Action 0 (draw), NOT for Action 2 (triggerAbility)
    expect(execute.executeActions).toHaveBeenCalledTimes(1);
    expect(G.activeResolution).toBeUndefined(); // Completed all actions
  });
});
