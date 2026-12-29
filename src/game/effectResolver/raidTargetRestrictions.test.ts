import { embeddedTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCtx, createTestEvents, createTestCard } from '../test/factories';
import { pickTargetMoves } from '../stages/ability';
import { matchesRestrictions } from '../effectResolver';
import { CardColor, CardInstance } from '@core-types';

function createCard1(color: CardColor = 'purple'): CardInstance {
  return createTestCard({
    name: 'Card 1',
    cardNumber: 'UAT-01-Card1',
    color,
  });
}

describe('Duelist Raid Ability', () => {
  it('should respect excludeSource restriction', () => {
    const G = createTestGameState();
    const sourceCard = createCard1('blue');
    embeddedTestCard(sourceCard).name = 'Source';
    sourceCard.gameCardId = 'source-1';

    const targetCard = createCard1('blue');
    embeddedTestCard(targetCard).name = 'Target';
    targetCard.gameCardId = 'target-1';

    // Restriction: exclude self
    const restrictions = { excludeSource: true };

    expect(matchesRestrictions(sourceCard, restrictions, { G, sourceCardId: 'source-1' })).toBe(
      false,
    );
    expect(matchesRestrictions(targetCard, restrictions, { G, sourceCardId: 'source-1' })).toBe(
      true,
    );
  });

  it('should intercept with targeting tax (Ward)', () => {
    const G = createTestGameState();
    const events = createTestEvents();
    const ctx = createTestCtx({ currentPlayer: '0' });

    const sourceCard = createCard1('blue');
    embeddedTestCard(sourceCard).name = 'Source';
    sourceCard.gameCardId = 'source-1';
    G.playerField.hand.push(sourceCard);

    const protectedCard = createCard1('blue');
    embeddedTestCard(protectedCard).name = 'Protected';
    protectedCard.gameCardId = 'protected-1';
    // Add Ward: Discard 1 to target
    embeddedTestCard(protectedCard).abilities = [
      {
        id: 'ward-1',
        timing: 'continuous',
        passive: true,
        actions: [],
        protection: [
          {
            sources: ['ability'],
            actions: ['all'],
            sourceOwner: 'opponent',
            enforcement: { mode: 'tax', cost: { placeFromHandToSideline: true } },
          },
        ],
      },
    ];
    G.playerTwoField.frontLine.push(protectedCard);

    const costCard = createCard1('blue');
    embeddedTestCard(costCard).name = 'Cost';
    costCard.gameCardId = 'cost-1';
    G.playerField.hand.push(costCard);

    // Setup an ability resolution targeting protectedCard
    G.pendingAbilities = [
      {
        ability: {
          id: 'test-ability',
          timing: 'onPlayed',
          actions: [{ type: 'modifyBP', amount: -1000, target: 'choice' }],
        },
        sourceCardId: 'source-1',
        playerId: '0',
      },
    ];
    G.activeResolution = {
      ability: G.pendingAbilities[0].ability,
      sourceCardId: 'source-1',
      playerId: '0',
      targets: ['protected-1'],
      validTargets: ['protected-1'],
      phase: 'ITERATING_ACTIONS',
    };

    // Confirm targets - should detect tax
    pickTargetMoves.confirmAbilityTargets({ G, ctx, events });

    expect(G.activeResolution.unpaidTaxes).toBeDefined();
    expect(G.activeResolution.unpaidTaxes?.length).toBe(1);
    expect(G.activeResolution.isPayingCost).toBe(true);
    expect(G.activeResolution.targets).toEqual([]); // Targets cleared for cost selection

    // Pay the tax (pick a card to discard)
    G.activeResolution.targets = ['cost-1'];
    pickTargetMoves.confirmAbilityTargets({ G, ctx, events });

    expect(G.activeResolution).toBeUndefined();
    expect(G.playerField.hand).not.toContain(costCard);
    expect(G.playerField.sidelined).toContain(costCard);
  });
});
