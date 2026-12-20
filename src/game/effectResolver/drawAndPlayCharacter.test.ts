import { Card, GameState, getActiveResolutionDecisionToken } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { triggerAbilities } from '../effectResolver';
import { createDrawAndPlayCharacterAbility, createSidelineAndTriggerOnPlayedAbility } from '../abilities';
import { handleResolutionResult } from '../stages/ability.utils';
import { resolvePendingAbilityQueue, getPlayerField } from '../effectResolver';
import { pickTargetMoves } from '../stages/ability';
import { sharedMoves } from '../stages/sharedMoves';
import { createTestEvents, createTestCtx, createTestGameState } from '../test/factories';

describe('SampleEM - Multi-Step Resolution', () => {
  it('should resolve the full sequence: Sideline -> Sidelined Trigger -> Spear Triggered When Played -> Nested Played Trigger', () => {
    const G = createTestGameState();
    const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'], activePlayers: {} });

    const events = createTestEvents({
      setStage: (stage: string) => {
        G.stage = stage as NonNullable<GameState['stage']>;
      },
    });

    // 1. Setup SampleEM
    const spearId = 'spear-1';
    const spear: Card = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: spearId,
      name: 'SampleEM',
      abilities: [
        createDrawAndPlayCharacterAbility(spearId),
        createSidelineAndTriggerOnPlayedAbility(spearId),
      ],
    };

    // 2. Setup Sidelined Trigger Card
    const sidelinedTriggerId = 'sidelined-trigger-1';
    const sidelinedTriggerCard: Card = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: sidelinedTriggerId,
      name: 'Sidelined Trigger Card',
      abilities: [
        {
          id: 'draw-on-sidelined',
          timing: 'onSidelined',
          description: 'When Sidelined: Draw 1',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    // 3. Setup Nested Played Trigger Card (in Hand)
    const nestedPlayedTriggerId = 'nested-played-trigger-1';
    const nestedPlayedTriggerCard: Card = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: nestedPlayedTriggerId,
      name: 'Nested Played Trigger Card',
      abilities: [
        {
          id: 'draw-on-played',
          timing: 'onPlayed',
          description: 'When Played: Draw 1',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    const field = getPlayerField(G, '0');
    field.frontLine = [spear, sidelinedTriggerCard];
    field.hand = [nestedPlayedTriggerCard];

    // --- STEP 1: Activate Spear AM ---
    triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: spearId });

    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toContain('sideline-and-trigger-played');

    // Start resolution
    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).toBe('pickAbilityTarget');

    // --- STEP 2: Select target to sideline ---
    pickTargetMoves.pickAbilityTarget(
      { G },
      sidelinedTriggerId,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );

    // confirmAbilityTargets will:
    // 1. Execute sideline action
    // 2. moveCard calls triggerAbilities('onSidelined')
    // 3. Simple 'draw-on-sidelined' resolves immediately! (+1 hand)
    // 4. sidelineHandler returns.
    // 5. executeActions moves to next action: triggerAbility('onPlayed')
    // 6. triggerAbilityHandler calls triggerAbilities('onPlayed')
    // 7. Spear's 'onPlayed' IS interactive, so it pushes to pendingAbilities.
    // 8. resolvePendingAbilityQueue is called recursively.
    // 9. It starts resolving the new top ability (Spear's onPlayed).
    // 10. First action of onPlayed is 'draw 1'. Resolves immediately! (+1 hand)
    // 11. Second action of onPlayed is the hand-sourced playCard action. QUEUES!
    pickTargetMoves.confirmAbilityTargets(
      { G, ctx, events },
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );

    // Hand size: 1 (initial) + 1 (Sidelined) + 1 (Spear action 1) = 3
    expect(getPlayerField(G, '0').hand.length).toBe(3);

    // Assert Sidelined
    expect(getPlayerField(G, '0').sidelined.map((c) => c.gameCardId)).toContain(sidelinedTriggerId);

    // Spear's When Played should be at the front of pendingAbilities now.
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toContain('draw-and-play-character');
    expect(G.activeResolution?.actionIndex).toBe(1); // Second action (playCard) is pending

    // --- STEP 3: Select Nested Played Trigger Card to play ---
    // The previous resolvePendingAbilityQueue call landed us in 'pickAbilityTarget' stage for playCard
    expect(G.stage).toBe('pickAbilityTarget');
    sharedMoves.selectAndPlayCard(
      { G, events, ctx },
      nestedPlayedTriggerId,
      'frontLine',
      undefined,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );

    // Assert Played
    expect(getPlayerField(G, '0').frontLine.map((c) => c.gameCardId)).toContain(
      nestedPlayedTriggerId,
    );
    expect(getPlayerField(G, '0').hand.map((c) => c.gameCardId)).not.toContain(
      nestedPlayedTriggerId,
    );

    // --- STEP 4: Verify Nested Played Trigger is resolved ---
    // playCardLogic calls triggerAbilities('onPlayed') which pushes to pending.
    // Since it's simple (Draw 1), resolvePendingAbilityQueue will execute it immediately if called.
    // selectAndPlayCard calls resolvePendingAbilityQueue at the end.

    // Final Hand Size check:
    // Started with 1 (Nested)
    // Sidelined trigger: +1
    // Spear Played action 1: +1
    // Play Nested: -1 (it leaves hand)
    // Nested Played: +1
    // Total = 1 + 1 + 1 - 1 + 1 = 3
    expect(getPlayerField(G, '0').hand.length).toBe(3);

    expect(G.pendingAbilities.length).toBe(0);
  });
});
