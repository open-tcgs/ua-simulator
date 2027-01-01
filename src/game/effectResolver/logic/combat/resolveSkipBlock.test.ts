import { describe, it, expect } from 'vitest';
import { resolveSkipBlock } from './resolveSkipBlock';
import { createTestCard, createTestGameState, createTestCombatState } from '../../../test/factories';
import { resolveCombatTriggers } from './resolveCombatTriggers';
import { orchestration } from '../../../moves/triggerOrdering';

describe('resolveSkipBlock', () => {
  it('should resolve unblocked attack, reveal life, and trigger abilities', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const lifeCard = createTestCard({ gameCardId: 'life1' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    resolveSkipBlock(G, '0', ['0', '1']);

    expect(G.playerTwoField.life).toHaveLength(0);
    expect(G.playerTwoField.sidelined).toContain(lifeCard); // damageLife moves to sidelined by default
    expect(G.combatState?.targetedLife).toHaveLength(0);
    expect(G.combatState?.lifeToTarget).toBe(0);
  });

  it('should handle onTrigger abilities from revealed life', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const lifeCard = createTestCard({
      gameCardId: 'life1',
      abilities: [{ id: 'trigger', timing: 'onTrigger', actions: [] }],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveSkipBlock(G, '0', ['0', '1']);

    expect(result.abilitiesTriggered).toBe(true);
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.lifeTriggerWindows[0].unresolvedGroups).toHaveLength(1);
    expect(G.lifeTriggerWindows[0].unresolvedGroups[0].abilities[0].ability.id).toBe('trigger');
  });

  it.each([
    { label: 'Final before Special', firstSourceCardId: 'final-life' },
    { label: 'Special before Final', firstSourceCardId: 'special-life' },
  ])(
    'resolves simultaneous life triggers one group at a time and preserves Final at zero life ($label)',
    ({ firstSourceCardId }) => {
      const attacker = createTestCard({ gameCardId: 'attacker' });
      const finalCard = createTestCard({
        gameCardId: 'final-life',
        abilities: [
          {
            id: 'final-trigger',
            timing: 'onTrigger',
            triggerType: 'final',
            conditions: [{ type: 'lifeCount', operator: '==', value: 0 }],
            actions: [{ type: 'draw', destinationZone: 'life', count: 1 }],
          },
        ],
      });
      const specialCard = createTestCard({
        gameCardId: 'special-life',
        abilities: [
          {
            id: 'special-trigger',
            timing: 'onTrigger',
            triggerType: 'special',
            actions: [],
          },
        ],
      });
      const lifeSeed = createTestCard({ gameCardId: 'life-seed' });
      const G = createTestGameState();
      G.playerField.frontLine = [attacker];
      G.playerTwoField.life = [finalCard, specialCard];
      G.playerTwoField.deck = [lifeSeed];
      G.combatState = {
        attackerIndex: 0,
        attackerId: '0',
        blockerIndex: null,
        targetedLife: [0, 1],
        lifeToTarget: 2,
        targetedPlayer: '1',
        snipeTargetIndex: null,
        attackerZone: 'frontLine',
      };

      resolveSkipBlock(G, '0', ['0', '1']);

      expect(G.playerTwoField.life).toHaveLength(0);
      const window = G.lifeTriggerWindows[0];
      expect(window.unresolvedGroups.map((group) => group.sourceCardId)).toEqual([
        'final-life',
        'special-life',
      ]);
      expect(resolveCombatTriggers(G, '0')).toMatchObject({
        status: 'WAITING_FOR_INPUT',
        stage: 'orderTriggers',
        playerId: '1',
      });

      const groupId = window.unresolvedGroups.find(
        (group) => group.sourceCardId === firstSourceCardId,
      )?.id;
      expect(groupId).toBeDefined();
      orchestration.chooseTriggerOrder(G, '1', { batchId: window.id, groupId: groupId! });

      const order =
        firstSourceCardId === 'final-life'
          ? ['final-trigger', 'special-trigger']
          : ['special-trigger', 'final-trigger'];
      let next = resolveCombatTriggers(G, '1');
      for (const triggerId of order) {
        expect(next).toMatchObject({
          status: 'WAITING_FOR_INPUT',
          stage: 'resolveAbilities',
          playerId: '1',
        });
        expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
        expect(G.activeResolution?.ability?.id).toBe(triggerId);
        // The resolver only advances from the prompt when the defender uses it.
        next = resolveCombatTriggers(G, '1');
      }
      expect(next).toMatchObject({ status: 'COMPLETE' });
      expect(G.playerTwoField.life.map((card) => card.gameCardId)).toEqual(['life-seed']);
    },
  );

  it('queues observer onSidelined abilities when no-trigger life cards are damaged', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const observer = createTestCard({
      gameCardId: 'observer',
      abilities: [
        {
          id: 'life-to-sideline-observer',
          timing: 'onSidelined',
          conditions: [
            { type: 'isNotSource' },
            { type: 'zoneCheck', value: 'frontLine' },
            { type: 'zoneCheck', checkProperty: 'previousZone', value: 'life' },
            { type: 'triggeringCardMatch', restrictions: { hasAnyTrigger: false } },
          ],
          actions: [{ type: 'modifyBP', target: 'self', amount: 2000, duration: 'turn' }],
        },
      ],
    });
    const lifeCard = createTestCard({ gameCardId: 'life-no-trigger', abilities: [] });
    const G = createTestGameState();
    G.playerId = '0';
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [observer];
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveSkipBlock(G, '0', ['0', '1']);

    expect(result.abilitiesTriggered).toBe(true);
    expect(G.triggerBuffer.map((trigger) => trigger.ability.id)).toContain(
      'life-to-sideline-observer',
    );
  });

  it('suppresses matching life damage trigger types from the attacker passive', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'suppress-active-damage-triggers',
          timing: 'continuous',
          suppressTriggerTypesOnDamage: ['active'],
          actions: [],
        },
      ],
    });
    const lifeCard = createTestCard({
      gameCardId: 'life1',
      abilities: [
        {
          id: 'active-trigger',
          timing: 'onTrigger',
          triggerType: 'active',
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveSkipBlock(G, '0', ['0', '1']);

    expect(result.abilitiesTriggered).toBe(false);
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.playerTwoField.sidelined).toContainEqual(lifeCard);
  });

  it('does not suppress other life damage trigger types', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'suppress-active-damage-triggers',
          timing: 'continuous',
          suppressTriggerTypesOnDamage: ['active'],
          actions: [],
        },
      ],
    });
    const lifeCard = createTestCard({
      gameCardId: 'life1',
      abilities: [
        {
          id: 'draw-trigger',
          timing: 'onTrigger',
          triggerType: 'draw',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveSkipBlock(G, '0', ['0', '1']);

    expect(result.abilitiesTriggered).toBe(true);
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.lifeTriggerWindows[0].unresolvedGroups).toHaveLength(1);
    expect(G.lifeTriggerWindows[0].unresolvedGroups[0].abilities[0].ability.id).toBe(
      'draw-trigger',
    );
  });

  it('should handle double attack restand', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 1,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    resolveSkipBlock(G, '0', ['0', '1']);

    expect(attacker.keywords?.doubleAttack?.value).toBe(1);
    expect(attacker.restForDuration).toBe(0); // Restood by doubleAttack
  });

  it('should reset combat state if no abilities triggered', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
    });

    const result = resolveSkipBlock(G, '0', ['0', '1']);

    expect(result.abilitiesTriggered).toBe(false);
  });

  it('makes damaged Life cards public while their triggers wait in Resolution', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const lifeCard = createTestCard({
      gameCardId: 'life1',
      visibility: 'hidden',
      abilities: [
        {
          id: 'trigger-1',
          timing: 'onTrigger',
          actions: [{ type: 'draw' }],
          optional: true, // Requires interaction, leaves card in resolution
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [lifeCard, createTestCard({ visibility: 'hidden' })];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    resolveSkipBlock(G, '0', ['0', '1']);

    expect(G.resolution).toMatchObject([{ gameCardId: 'life1', visibility: 'public' }]);
    expect(G.playerTwoField.life).toMatchObject([{ visibility: 'hidden' }]);
  });

  it('should set battleResult to notBlocked', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
    });

    resolveSkipBlock(G, '0', ['0', '1']);

    expect(G.combatState?.battleResult).toBe('notBlocked');
  });

  it('does not trigger onSidelined when a card with onTrigger and onSidelined is damaged from life to sideline', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const lifeCard = createTestCard({
      gameCardId: 'life-trigger-card',
      name: 'SampleET',
      abilities: [
        {
          id: 'mock-onTrigger-active',
          timing: 'onTrigger',
          triggerType: 'active',
          actions: [{ type: 'draw', count: 1 }],
        },
        {
          id: 'mock-onSidelined',
          timing: 'onSidelined',
          conditions: [{ type: 'triggeringCardIsSource' }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'def-unit' })];
    G.playerTwoField.life = [lifeCard];
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'extra-deck-card' }),
      createTestCard({ gameCardId: 'trigger-draw' }),
    ];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    resolveSkipBlock(G, '0', ['0', '1']);

    expect(G.playerTwoField.life).toHaveLength(0);
    expect(resolveCombatTriggers(G, '1')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '1',
    });
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
    expect(G.activeResolution?.ability?.id).toBe('mock-onTrigger-active');
    expect(resolveCombatTriggers(G, '1')).toMatchObject({ status: 'COMPLETE' });

    // Only the accepted life trigger drew a card, not the On Sidelined ability.
    expect(G.playerTwoField.hand.map((c) => c.gameCardId)).toEqual(['trigger-draw']);
    expect(G.playerTwoField.deck.map((c) => c.gameCardId)).toEqual(['extra-deck-card']);
    // Card finishes in sidelined
    expect(G.playerTwoField.sidelined.map((c) => c.gameCardId)).toContain('life-trigger-card');

    // onSidelined ability did NOT queue into pendingAbilities or triggerBuffer
    const hasSidelinedAbility = [...G.pendingAbilities, ...G.triggerBuffer].some(
      (p) => p.ability.timing === 'onSidelined',
    );
    expect(hasSidelinedAbility).toBe(false);
  });
});
