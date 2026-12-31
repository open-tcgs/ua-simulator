import { embeddedTestCard } from '../test/factories';
import { describe, expect, it } from 'vitest';
import { CardRestrictions, EffectAction, GameState } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { executeActions } from './execute';
import { applyBpRangeModifiers } from './bpRangeModifiers';
import { getValidTargetsForAction } from './queries';
import { finalizeEndTurn } from '../moves/end';

function createBpRangeState(): GameState {
  return createTestGameState({
    playerId: '0',
    playerField: createTestField({
      frontLine: [createTestCard({ gameCardId: 'source', type: 'character', power: 3000 })],
      deck: [createTestCard({ gameCardId: 'deck-card' })],
    }),
    playerTwoField: createTestField({
      frontLine: [
        createTestCard({ gameCardId: 'target-3000', type: 'character', power: 3000 }),
        createTestCard({ gameCardId: 'target-6000', type: 'character', power: 6000 }),
        createTestCard({ gameCardId: 'target-7000', type: 'character', power: 7000 }),
      ],
    }),
  });
}

function addBpRangeModifiers(G: GameState, amounts: number[]) {
  amounts.forEach((amount, index) => {
    G.fieldEffects.push({
      type: 'bpRangeModifier',
      amount,
      sourceCardId: `fixtureAD-${index}`,
      playerId: '0',
      duration: 'turn',
      useLimit: 1,
    });
  });
}

function addBpRangeAura(G: GameState, amount = 1000) {
  const source = G.playerField.frontLine[0];
  if (!source) throw new Error('missing aura source');
  embeddedTestCard(source).abilities = [
    {
      id: 'aura',
      timing: 'continuous',
      conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
      actions: [{ type: 'modifyBpRange', amount }],
    },
  ];
}

const sideline2000Action: EffectAction = {
  type: 'sideline',
  target: 'opponentChoice',
  restrictions: {
    type: 'character',
    zones: ['frontLine'],
    bpMax: 2000,
  },
};

const sideline5000Action: EffectAction = {
  ...sideline2000Action,
  restrictions: { ...sideline2000Action.restrictions, bpMax: 5000 },
};

describe('bpRangeModifier field effects', () => {
  it('keeps off-field choices outside a field grant and spends each side separately', () => {
    const G = createBpRangeState();
    G.playerTwoField.sidelined.push(
      createTestCard({ gameCardId: 'gone', type: 'character', power: 3000 }),
    );
    executeActions(
      G,
      [
        { type: 'modifyNextBpRange', amount: 1000, targetField: 'self' },
        { type: 'modifyNextBpRange', amount: 1000, targetField: 'opponent' },
      ],
      'source',
      '0',
    );
    const offField: EffectAction = {
      type: 'chooseTarget',
      target: 'opponentChoice',
      count: 1,
      restrictions: { type: 'character', zones: ['sidelined'], bpMax: 2000 },
    };
    expect(getValidTargetsForAction(G, offField, '0', 'source')).not.toContain('gone');
    executeActions(
      G,
      [
        {
          ...offField,
          restrictions: { ...offField.restrictions, bpMax: 3000 },
          chosenTargets: ['gone'],
        },
      ],
      'source',
      '0',
    );
    expect(G.fieldEffects).toHaveLength(2);
    const ally: EffectAction = {
      type: 'chooseTarget',
      target: 'choice',
      count: 1,
      restrictions: { type: 'character', zones: ['frontLine'], bpMax: 2000 },
    };
    expect(getValidTargetsForAction(G, ally, '0', 'source')).toContain('source');
    executeActions(G, [{ ...ally, chosenTargets: ['source'] }], 'source', '0');
    expect(G.fieldEffects).toEqual([expect.objectContaining({ targetField: 'opponent' })]);
    expect(getValidTargetsForAction(G, sideline2000Action, '0', 'source')).toContain('target-3000');
    executeActions(G, [{ ...sideline2000Action, chosenTargets: ['target-3000'] }], 'source', '0');
    expect(G.fieldEffects).toHaveLength(0);
  });
  it('spends only the next-use layer when stacked with a turn-long grant', () => {
    const G = createBpRangeState();
    executeActions(
      G,
      [
        { type: 'modifyNextBpRange', amount: 1000, duration: 'turn', useLimit: 'unlimited' },
        { type: 'modifyNextBpRange', amount: 1000, duration: 'turn' },
      ],
      'source',
      '0',
    );
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-7000');
    executeActions(G, [{ ...sideline5000Action, chosenTargets: ['target-7000'] }], 'source', '0');
    expect(G.fieldEffects).toEqual([
      expect.objectContaining({ type: 'bpRangeModifier', useLimit: 'unlimited' }),
    ]);
    expect(applyBpRangeModifiers(G, { bpMax: 5000 }, '0', 'source').bpMax).toBe(6000);
    expect(applyBpRangeModifiers(G, { bpMax: 5000 }, '1', 'other').bpMax).toBe(5000);
    finalizeEndTurn(G, '0');
    expect(applyBpRangeModifiers(G, { bpMax: 5000 }, '0', 'source').bpMax).toBe(5000);
  });

  it('applies a controller-owned continuous BP range aura at query time', () => {
    const G = createBpRangeState();
    addBpRangeAura(G);

    const validTargets = getValidTargetsForAction(G, sideline5000Action, '0', 'source');

    expect(validTargets).toContain('target-3000');
    expect(validTargets).toContain('target-6000');
    expect(validTargets).not.toContain('target-7000');
    expect(G.fieldEffects.filter((effect) => effect.type === 'bpRangeModifier')).toHaveLength(0);
  });

  it('keeps continuous auras active for repeated choices and drops them when the source leaves', () => {
    const G = createBpRangeState();
    addBpRangeAura(G);

    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-6000');
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-6000');

    const source = G.playerField.frontLine[0];
    if (!source) throw new Error('missing aura source');
    G.playerField.frontLine.splice(0, 1);
    G.playerField.energyLine.push(source);
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).not.toContain(
      'target-6000',
    );
    G.playerField.energyLine.pop();
    G.playerField.frontLine.unshift(source);
    source.restForDuration = 1;
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-6000');
    source.abilitiesSuppressed = true;
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).not.toContain(
      'target-6000',
    );
  });

  it('only applies auras from the evaluating controller and supports lower and dynamic bounds', () => {
    const G = createBpRangeState();
    addBpRangeAura(G);
    const opponentSource = G.playerTwoField.frontLine[0];
    if (!opponentSource) throw new Error('missing opponent source');
    embeddedTestCard(opponentSource).abilities = [
      {
        id: 'opponent-aura',
        timing: 'continuous',
        actions: [{ type: 'modifyBpRange', amount: 1000 }],
      },
    ];

    const lower = applyBpRangeModifiers(G, { bpMin: 4000 }, '0', 'source');
    expect(lower.bpMin).toBe(5000);
    expect(applyBpRangeModifiers(G, { bpMin: 4000 }, '1', 'source').bpMin).toBe(5000);
    G.activeResolution = { lastMovedCardId: 'target-6000' } as GameState['activeResolution'];
    expect(
      applyBpRangeModifiers(
        G,
        {
          bpMax: 5000,
          dynamicBpMax: { source: 'lastMovedCard', attribute: 'power', multiplier: 1 },
        },
        '0',
        'source',
      ).bpMax,
    ).toBe(6000);
  });

  it('does not apply a non-Raid-gated aura before Raid', () => {
    const G = createBpRangeState();
    const source = G.playerField.frontLine[0];
    if (!source) throw new Error('missing aura source');
    embeddedTestCard(source).abilities = [
      {
        id: 'raid-aura',
        timing: 'continuous',
        conditions: [{ type: 'isRaided' }],
        actions: [{ type: 'modifyBpRange', amount: 1000 }],
      },
    ];
    expect(applyBpRangeModifiers(G, { bpMax: 5000 }, '0', 'source').bpMax).toBe(5000);
    source.isRaided = true;
    expect(applyBpRangeModifiers(G, { bpMax: 5000 }, '0', 'source').bpMax).toBe(6000);
  });

  it('adjusts BP ranges nested in anyOf branches while preserving unrelated branches', () => {
    const G = createBpRangeState();
    addBpRangeAura(G);
    const restrictions: CardRestrictions = {
      type: 'character' as const,
      anyOf: [
        { bpMax: 2500 },
        { bpMin: 4500 },
        { name: 'SampleAD SampleAE' },
        { anyOf: [{ bpMax: 2000 }, { color: ['red' as const] }] },
      ],
    };
    const effective = applyBpRangeModifiers(G, restrictions, '0', 'source');
    expect(effective.anyOf?.[0].bpMax).toBe(3500);
    expect(effective.anyOf?.[1].bpMin).toBe(5500);
    expect(effective.anyOf?.[2]).toEqual({ name: 'SampleAD SampleAE' });
    expect(effective.anyOf?.[3].anyOf?.[0].bpMax).toBe(3000);
    expect(effective.anyOf?.[3].anyOf?.[1]).toEqual({ color: ['red'] });
  });

  it('stacks continuous auras with temporary modifiers while preserving temporary consumption', () => {
    const G = createBpRangeState();
    addBpRangeAura(G);
    addBpRangeModifiers(G, [1000]);

    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-7000');
    executeActions(G, [{ ...sideline5000Action, chosenTargets: ['target-7000'] }], 'source', '0');
    expect(G.fieldEffects.filter((effect) => effect.type === 'bpRangeModifier')).toHaveLength(0);
    expect(getValidTargetsForAction(G, sideline5000Action, '0', 'source')).toContain('target-6000');
  });

  it('respects scope filters on continuous BP range modifiers', () => {
    const G = createBpRangeState();
    const source = G.playerField.frontLine[0];
    if (!source) throw new Error('missing aura source');
    embeddedTestCard(source).abilities = [
      {
        id: 'scoped-aura',
        timing: 'continuous',
        actions: [
          {
            type: 'modifyBpRange',
            amount: 1000,
            scope: { sourceKind: 'colorTrigger', sourceColor: 'red' },
          },
        ],
      },
    ];

    const redColorTriggerCard = createTestCard({
      gameCardId: 'red-trigger-card',
      color: 'red',
      abilities: [{ id: 'trig', timing: 'onTrigger', triggerType: 'color', actions: [] }],
    });
    const greenColorTriggerCard = createTestCard({
      gameCardId: 'green-trigger-card',
      color: 'green',
      abilities: [{ id: 'trig', timing: 'onTrigger', triggerType: 'color', actions: [] }],
    });
    G.playerField.hand.push(redColorTriggerCard, greenColorTriggerCard);

    // Resolving a red color trigger matches scope and gets the buff
    G.activeResolution = {
      sourceCardId: 'red-trigger-card',
      ability: redColorTriggerCard.abilities![0],
      playerId: '0',
    } as unknown as NonNullable<GameState['activeResolution']>;
    expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'red-trigger-card').bpMax).toBe(3500);

    // Resolving a green color trigger fails color scope
    G.activeResolution = {
      sourceCardId: 'green-trigger-card',
      ability: greenColorTriggerCard.abilities![0],
      playerId: '0',
    } as unknown as NonNullable<GameState['activeResolution']>;
    expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'green-trigger-card').bpMax).toBe(2500);

    // Resolving a non-trigger ability on the red card fails trigger scope
    G.activeResolution = {
      sourceCardId: 'red-trigger-card',
      ability: { id: 'on-play', timing: 'onPlayed', actions: [] },
      playerId: '0',
    } as unknown as NonNullable<GameState['activeResolution']>;
    expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'red-trigger-card').bpMax).toBe(2500);

    // Without a resolving ability, fails closed
    G.activeResolution = undefined;
    expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'red-trigger-card').bpMax).toBe(2500);
    expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'source').bpMax).toBe(2500);
  });

  describe('sourceKind: "ability" scope and resolution correlation', () => {
    function setupAbilityScopeState() {
      const G = createBpRangeState();
      const source = G.playerField.frontLine[0];
      if (!source) throw new Error('missing aura source');
      embeddedTestCard(source).abilities = [
        {
          id: 'ability-scoped-aura',
          timing: 'continuous',
          actions: [
            {
              type: 'modifyBpRange',
              amount: 1000,
              scope: { sourceKind: 'ability' },
            },
          ],
        },
      ];
      const actorCard = createTestCard({ gameCardId: 'actor-card' });
      G.playerField.hand.push(actorCard);
      return { G, actorCard };
    }

    it('matches active non-trigger abilities', () => {
      const { G } = setupAbilityScopeState();
      G.activeResolution = {
        sourceCardId: 'actor-card',
        ability: { id: 'act-main', timing: 'activateMain', actions: [] },
        playerId: '0',
      } as unknown as NonNullable<GameState['activeResolution']>;

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(3500);

      G.activeResolution = {
        sourceCardId: 'actor-card',
        ability: { id: 'on-play', timing: 'onPlayed', actions: [] },
        playerId: '0',
      } as unknown as NonNullable<GameState['activeResolution']>;

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(3500);
    });

    it('does not match onTrigger abilities', () => {
      const { G } = setupAbilityScopeState();
      G.activeResolution = {
        sourceCardId: 'actor-card',
        ability: { id: 'trig', timing: 'onTrigger', actions: [] },
        playerId: '0',
      } as unknown as NonNullable<GameState['activeResolution']>;

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(2500);
    });

    it('fails closed when activeResolution is undefined', () => {
      const { G } = setupAbilityScopeState();
      G.activeResolution = undefined;

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(2500);
    });

    it('supports head-of-queue pre-initialization during optional check', () => {
      const { G } = setupAbilityScopeState();
      G.activeResolution = {
        sourceCardId: 'actor-card',
        phase: 'AWAITING_OPTIONAL_CONFIRM',
        playerId: '0',
      } as unknown as NonNullable<GameState['activeResolution']>;
      G.pendingAbilities = [
        {
          sourceCardId: 'actor-card',
          ability: { id: 'on-play', timing: 'onPlayed', actions: [] },
          playerId: '0',
        } as unknown as GameState['pendingAbilities'][number],
      ];

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(3500);
    });

    it('isolates queue position 1+ from sniffing', () => {
      const { G } = setupAbilityScopeState();
      // Case 1: activeResolution is undefined, but target card is at pendingAbilities[1]
      G.activeResolution = undefined;
      G.pendingAbilities = [
        {
          sourceCardId: 'other-card',
          ability: { id: 'other-ability', timing: 'onPlayed', actions: [] },
          playerId: '0',
        } as unknown as GameState['pendingAbilities'][number],
        {
          sourceCardId: 'actor-card',
          ability: { id: 'on-play', timing: 'onPlayed', actions: [] },
          playerId: '0',
        } as unknown as GameState['pendingAbilities'][number],
      ];

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(2500);

      // Case 2: activeResolution exists for actor-card but pendingAbilities[0] is other-card
      G.activeResolution = {
        sourceCardId: 'actor-card',
        phase: 'AWAITING_OPTIONAL_CONFIRM',
        playerId: '0',
      } as unknown as NonNullable<GameState['activeResolution']>;

      expect(applyBpRangeModifiers(G, { bpMax: 2500 }, '0', 'actor-card').bpMax).toBe(2500);
    });
  });

  it('adds 1000 to the next BP range choice', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000]);

    const validTargets = getValidTargetsForAction(G, sideline2000Action, '0', 'source');

    expect(validTargets).toContain('target-3000');
    expect(validTargets).not.toContain('target-6000');
  });

  it('stacks all active modifiers for the next BP range choice and consumes them together', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000, 1000, 1000, 1000]);

    const validTargets = getValidTargetsForAction(G, sideline2000Action, '0', 'source');

    expect(validTargets).toContain('target-6000');
    expect(validTargets).not.toContain('target-7000');

    executeActions(G, [{ ...sideline2000Action, chosenTargets: ['target-6000'] }], 'source', '0');

    expect(G.fieldEffects.filter((effect) => effect.type === 'bpRangeModifier')).toHaveLength(0);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toContain('target-6000');
  });

  it('preserves the bonus when a BP-range choice confirms no targets', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000]);

    executeActions(G, [{ ...sideline2000Action, chosenTargets: [] }], 'source', '0');

    expect(getValidTargetsForAction(G, sideline2000Action, '0', 'source')).toContain('target-3000');
  });

  it('uses the printed BP range for effects that apply to all matching characters', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000]);

    executeActions(
      G,
      [
        {
          ...sideline2000Action,
          target: 'all',
          restrictions: { ...sideline2000Action.restrictions, targetField: 'opponent' },
        },
      ],
      'source',
      '0',
    );

    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toContain('target-3000');
    expect(getValidTargetsForAction(G, sideline2000Action, '0', 'source')).toContain('target-3000');
  });

  it('does not consume modifiers for non-BP-range actions', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000]);

    executeActions(G, [{ type: 'draw', count: 1 }], 'source', '0');

    expect(G.fieldEffects.filter((effect) => effect.type === 'bpRangeModifier')).toHaveLength(1);
  });

  it('expires unused modifiers at end of turn', () => {
    const G = createBpRangeState();
    addBpRangeModifiers(G, [1000]);

    finalizeEndTurn(G, '0');

    expect(G.fieldEffects.filter((effect) => effect.type === 'bpRangeModifier')).toHaveLength(0);
  });
});
