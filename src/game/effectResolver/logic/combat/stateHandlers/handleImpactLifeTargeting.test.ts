import { describe, it, expect } from 'vitest';
import { handleImpactLifeTargeting } from './handleImpactLifeTargeting';
import { createTestGameState, createTestCard } from '../../../../test/factories';
import { syncPassiveStatModifierFieldEffects } from '../../../passiveFieldEffects';
import { selectAbilityChoice } from '../../abilityMoves/handlers/selectAbilityChoice';

describe('handleImpactLifeTargeting', () => {
  it('queues a life-to-sideline observer after a non-Trigger card reaches its owner’s sideline', () => {
    const G = createTestGameState();
    const lifeCard = createTestCard({ gameCardId: 'damaged-life', abilities: [] });
    G.playerTwoField.life = [lifeCard];
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'life-observer',
        abilities: [
          {
            id: 'recover-life-card',
            timing: 'onSidelined',
            conditions: [
              { type: 'isNotSource' },
              { type: 'zoneCheck', checkProperty: 'previousZone', value: 'life' },
              {
                type: 'triggeringCardMatch',
                restrictions: { targetField: 'self', hasAnyTrigger: false },
              },
            ],
            actions: [{ type: 'moveToZone', target: 'triggeringCard', destinationZone: 'hand' }],
          },
        ],
      }),
    ];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.impactAtBattleWin = 1;

    handleImpactLifeTargeting(G, '0');

    expect(G.playerTwoField.sidelined).toContain(lifeCard);
    expect(G.triggerBuffer).toMatchObject([
      {
        ability: { id: 'recover-life-card' },
        playerId: '1',
        context: {
          triggeringCardId: 'damaged-life',
          previousZone: 'life',
          destinationZone: 'sidelined',
          previousPlayerId: '1',
          reason: 'battle',
        },
      },
    ]);
  });

  it.each([0, 2])('resolves %s earned Impact after the attacker leaves the field', (impact) => {
    const G = createTestGameState();
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'first' }),
      createTestCard({ gameCardId: 'second' }),
    ];
    G.combatState.attackerId = '0';
    G.combatState.attackerCardId = 'departed-attacker';
    G.combatState.attackerIndex = null;
    G.combatState.targetedPlayer = '1';
    G.combatState.battleResult = 'win';
    G.combatState.impactAtBattleWin = impact;
    G.combatState.targetedLife = [0, 1];

    expect(handleImpactLifeTargeting(G, '0')).toBeUndefined();
    expect(G.playerTwoField.life).toHaveLength(2 - impact);
    expect(G.turnHistory.events.filter((event) => event.type === 'lifeDamageTaken')).toEqual(
      impact > 0 ? [{ type: 'lifeDamageTaken', playerId: '1', count: impact, cause: 'impact' }] : [],
    );
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });

  it('waits for the attacker to choose Impact life targets after a block', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [createTestCard(), createTestCard(), createTestCard()];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';

    const result = handleImpactLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(2);
    expect(G.targetLife).toBe(true);
    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: '0' });
  });

  it.each([
    [2, 2],
    [3, 2],
    [1, 1],
  ])(
    'auto-targets every life card when Impact %s covers the defender’s %s remaining life (#855)',
    (impact, lifeCount) => {
      const G = createTestGameState();
      const attacker = createTestCard({
        gameCardId: 'attacker',
        keywords: { impact: { name: 'impact', value: impact } },
      });
      const lifeCards = Array.from({ length: lifeCount }, (_, index) =>
        createTestCard({
          gameCardId: `forced-life-${index}`,
          abilities: [
            {
              id: `forced-trigger-${index}`,
              timing: 'onTrigger',
              actions: [{ type: 'draw', count: 1 }],
            },
          ],
        }),
      );
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'blocker' })];
      G.playerTwoField.life = lifeCards;
      G.combatState.attackerId = '0';
      G.combatState.attackerIndex = 0;
      G.combatState.attackerZone = 'frontLine';
      G.combatState.blockerIndex = 0;
      G.combatState.targetedPlayer = '1';

      const result = handleImpactLifeTargeting(G, '0');

      expect(result).toBeUndefined();
      expect(G.targetLife).toBe(false);
      expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
      expect(G.playerTwoField.life).toHaveLength(0);
      if (lifeCount > 1) {
        expect(G.lifeTriggerWindows).toHaveLength(1);
        expect(G.lifeTriggerWindows[0].unresolvedGroups.map((group) => group.sourceCardId)).toEqual(
          lifeCards.map((card) => card.gameCardId),
        );
      }
    },
  );

  it('resolves Impact life damage once enough Impact life targets are selected', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'life-0' }),
      createTestCard({ gameCardId: 'life-1' }),
      createTestCard({ gameCardId: 'life-2' }),
    ];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.combatState.targetedLife = [0, 1];

    const result = handleImpactLifeTargeting(G, '0');

    expect(result).toBeUndefined();
    expect(G.targetLife).toBe(false);
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
    expect(G.playerTwoField.life.map((card) => card.gameCardId)).toEqual(['life-2']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['life-0', 'life-1']);
    expect(G.turnHistory.events).toContainEqual({
      type: 'lifeDamageTaken',
      playerId: '1',
      count: 2,
      cause: 'impact',
      dealer: { cardId: 'attacker', playerId: '0' },
    });
  });

  it('captures multiple Impact life triggers as one progressive life window', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const firstLife = createTestCard({
      gameCardId: 'impact-life-0',
      abilities: [
        { id: 'impact-draw', timing: 'onTrigger', actions: [{ type: 'draw', count: 1 }] },
      ],
    });
    const secondLife = createTestCard({
      gameCardId: 'impact-life-1',
      abilities: [{ id: 'impact-active', timing: 'onTrigger', actions: [] }],
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [firstLife, secondLife];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.combatState.targetedLife = [0, 1];

    handleImpactLifeTargeting(G, '0');

    expect(G.triggerBuffer).toEqual([]);
    expect(G.lifeTriggerWindows).toHaveLength(1);
    expect(G.lifeTriggerWindows[0].unresolvedGroups.map((group) => group.sourceCardId)).toEqual([
      firstLife.gameCardId,
      secondLife.gameCardId,
    ]);
  });

  it('skips Impact life targeting when the blocker has Nullify Impact', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [createTestCard(), createTestCard(), createTestCard()];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.combatState.targetedLife = [0];

    handleImpactLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(0);
    expect(G.combatState.targetedLife).toEqual([]);
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });

  it('honors a temporary Nullify Impact that the blocker had before battle removed it from the field', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blocker = createTestCard({ gameCardId: 'former-blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.sidelined = [blocker];
    G.playerTwoField.life = [createTestCard()];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerCardId = blocker.gameCardId;
    G.combatState.blockerHadTemporaryNullifyImpact = true;
    G.combatState.targetedPlayer = '1';

    handleImpactLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(0);
    expect(G.playerTwoField.life).toHaveLength(1);
  });

  it('treats printed Nullify Impact as absent when a battle-opponent removeKeyword effect applies', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      isRaided: true,
      keywords: { impact: { name: 'impact', value: 1 } },
      abilities: [
        {
          id: 'attacker-continuous-remove-nullifyImpact',
          timing: 'continuous',
          description: 'The character battling this character loses Nullify Impact.',
          conditions: [{ type: 'isRaided' }],
          actions: [
            {
              type: 'removeKeyword',
              target: 'battleOpponent',
              keyword: 'nullifyImpact',
              duration: 'attack',
            },
          ],
        },
      ],
    });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'life-0' }),
      createTestCard({ gameCardId: 'life-1' }),
    ];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.blockerCardId = 'blocker';
    G.combatState.targetedPlayer = '1';

    syncPassiveStatModifierFieldEffects(G, attacker, '0');
    const result = handleImpactLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
    expect(G.targetLife).toBe(true);
    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: '0' });
  });

  it('treats printed Nullify Impact as absent when a turn-scoped blanket removal applies', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'life-0' }),
      createTestCard({ gameCardId: 'life-1' }),
    ];
    G.fieldEffects.push({
      type: 'keywordRemoval',
      targetMode: 'restriction',
      keyword: 'nullifyImpact',
      targetRestrictions: {
        targetField: 'opponent',
        zones: ['frontLine', 'energyLine'],
        type: 'character',
      },
      sourceCardId: 'event-source',
      playerId: '0',
      duration: 'turn',
    });
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.blockerCardId = 'blocker';
    G.combatState.targetedPlayer = '1';

    const result = handleImpactLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
    expect(G.targetLife).toBe(true);
    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: '0' });
  });

  it('offers impact replacement before target selection and freezes the accepted count', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 2 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const replacement = createTestCard({
      gameCardId: 'replacement',
      abilities: [
        {
          id: 'replace-impact',
          timing: 'continuous',
          oncePerTurn: true,
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
          actions: [],
        },
      ],
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker, replacement];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'life-0' }),
      createTestCard({ gameCardId: 'life-1' }),
    ];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;
    G.combatState.blockerCardId = 'blocker';
    G.combatState.targetedPlayer = '1';

    const offered = handleImpactLifeTargeting(G, '0');
    expect(offered).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.playerTwoField.life).toHaveLength(2);
    expect(G.activeResolution?.choices?.every((choice) => !choice.id.includes('life-'))).toBe(true);

    const choice = G.activeResolution!.choices![0];
    const selected = selectAbilityChoice(G, choice.id, G.activeResolution!.resolutionDecision);
    expect(selected).toEqual({ initialCount: 0 });

    G.combatState.targetedLife = [0];
    const resolved = handleImpactLifeTargeting(G, '0');
    expect(resolved).toBeUndefined();
    expect(G.playerTwoField.life).toHaveLength(1);
    expect(G.combatState.impactDamagePacketCount).toBeUndefined();
    expect(G.turnHistory.usedAbilities).toContain('replace-impact');
  });
});
