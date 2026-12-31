import { createNativeInstance } from '../../../types/card/nativeInstance';
import { withCardDefinitions } from '../../selectors/cardDefinitionResolver';
import { copyBaseAbilitiesHandler } from '../../actions/copyBaseAbilities';
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { moveCard } from './moveCard';

function departingTop() {
  return createTestCard({
    gameCardId: 'departed-top',
    isRaided: true,
    raidedCard: 'direct-base',
    abilities: [
      createTestAbility({
        id: 'departure',
        timing: 'onSidelined',
        actions: [{ type: 'draw', count: 1 }],
      }),
    ],
  });
}

describe('committed movement departure provenance', () => {
  it('resolves a detached native base from the captured stack after serialization', () => {
    const G = createTestGameState();
    const printedTop = { ...departingTop(), cardNumber: 'TOP' };
    const printedBase = createTestCard({
      cardNumber: 'BASE',
      abilities: [
        createTestAbility({
          id: 'play',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 2 }],
        }),
      ],
    });
    const top = createNativeInstance(printedTop, 'departed-top');
    top.cardsUnder = [createNativeInstance(printedBase, 'direct-base')];
    G.playerField.frontLine = [top];
    const lookup = (key: string) =>
      key === 'TOP' ? printedTop : key === 'BASE' ? printedBase : undefined;
    withCardDefinitions(lookup, () => moveCard(G, top.gameCardId, 'sidelined'));
    const restored: typeof G = JSON.parse(JSON.stringify(G));
    const context = restored.pendingAbilities[0]?.context;
    const previous = context?.triggeringCardPreviousState;
    expect(previous?.raidBaseCardId).toBe('direct-base');
    expect(previous).not.toHaveProperty('raidBaseAbilities');
    expect(previous?.cardsUnder?.[0]).not.toHaveProperty('abilities');
    const count = withCardDefinitions(lookup, () =>
      copyBaseAbilitiesHandler(
        restored,
        {
          type: 'copyBaseAbilities',
          target: 'self',
          source: 'triggeringRaidBase',
          activation: 'chooseOne',
          abilityTimings: ['onPlayed'],
        },
        top.gameCardId,
        '0',
        0,
        { sourceTiming: 'onSidelined', triggerContext: context },
      ),
    );
    expect(count).toBe(1);
    expect(
      restored.pendingAbilities.some(({ ability }) =>
        ability.choices?.some((choice) => choice.id === 'play-direct-base'),
      ),
    ).toBe(true);
  });

  it('captures the exact direct base independently of public layers and private attachments', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'exact-base-ability',
      timing: 'onPlayed',
      actions: [{ type: 'draw', count: 2 }],
    });
    const base = createTestCard({
      gameCardId: 'direct-base',
      visibility: 'public',
      abilities: [ability],
      cardsUnder: [
        createTestCard({ gameCardId: 'older-public-base', visibility: 'public' }),
        createTestCard({ gameCardId: 'nested-private', visibility: 'private' }),
      ],
    });
    const top = departingTop();
    top.cardsUnder = [
      base,
      createTestCard({ gameCardId: 'last-hidden-attachment', visibility: 'hidden' }),
    ];
    G.playerField.frontLine = [top];
    moveCard(G, top.gameCardId, 'sidelined');
    const previous = G.pendingAbilities[0].context?.triggeringCardPreviousState;
    expect(previous).toMatchObject({
      isRaided: true,
      raidBaseCardId: 'direct-base',
      raidBaseAbilities: [{ id: 'exact-base-ability', actions: [{ type: 'draw', count: 2 }] }],
      privateUnderCardIds: ['nested-private', 'last-hidden-attachment'],
    });
    expect(top.cardsUnder).toEqual([]);
    ability.actions = [{ type: 'draw', count: 99 }];
    expect(previous?.raidBaseAbilities?.[0].actions).toEqual([{ type: 'draw', count: 2 }]);
  });

  it('captures cloned definitions through the real movement draft boundary', () => {
    const G = createTestGameState();
    const top = departingTop();
    top.cardsUnder = [
      createTestCard({
        gameCardId: 'direct-base',
        visibility: 'public',
        abilities: [
          createTestAbility({ id: 'draft-base-ability', actions: [{ type: 'draw', count: 2 }] }),
        ],
      }),
    ];
    G.playerField.frontLine = [top];
    const moved = produce(G, (draft) => {
      moveCard(draft, top.gameCardId, 'sidelined');
    });
    expect(
      moved.pendingAbilities[0].context?.triggeringCardPreviousState?.raidBaseAbilities,
    ).toEqual([
      expect.objectContaining({ id: 'draft-base-ability', actions: [{ type: 'draw', count: 2 }] }),
    ]);
    expect(G.playerField.frontLine[0].cardsUnder).toHaveLength(1);
  });

  it('does not infer a missing direct base from an arbitrary last attachment', () => {
    const G = createTestGameState();
    const top = departingTop();
    top.cardsUnder = [
      createTestCard({ gameCardId: 'unrelated-attachment', visibility: 'private' }),
    ];
    G.playerField.frontLine = [top];
    moveCard(G, top.gameCardId, 'sidelined');
    const previous = G.pendingAbilities[0].context?.triggeringCardPreviousState;
    expect(previous?.raidBaseCardId).toBeUndefined();
    expect(previous?.raidBaseAbilities).toBeUndefined();
    expect(previous?.privateUnderCardIds).toEqual(['unrelated-attachment']);
  });
});
