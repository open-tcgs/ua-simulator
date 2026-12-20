import { resolvedBpDelta } from '../../../attributes/resolvedFieldAttributes';
import { CardCondition, GameState } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { triggerAbilities } from './triggerAbilities';
import { resolveCombatTriggers } from '../../../effectResolver';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { executeActions } from '../../execute';
import * as conditions from '../../queries/conditions';

describe('triggerAbilities', () => {
  const createInitialState = (): GameState =>
    createTestGameState({
      playerField: {
        frontLine: [],
        energyLine: [],
        sidelined: [],
        hand: [],
        deck: [],
        life: [],
        removal: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
      },
      playerTwoField: {
        frontLine: [],
        energyLine: [],
        sidelined: [],
        hand: [],
        deck: [],
        life: [],
        removal: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
      },
      pendingAbilities: [],
      triggerBuffer: [],
      playerId: '0',
    });

  const createContinuousDrawObserver = ({
    abilityConditions = [],
    actionConditions = [],
  }: { abilityConditions?: CardCondition[]; actionConditions?: CardCondition[] } = {}) =>
    createTestCard({
      gameCardId: 'continuous-observer-card',
      abilities: [
        {
          id: 'continuous-observer',
          timing: 'continuous',
          conditions: abilityConditions,
          actions: [
            {
              type: 'delayedTrigger',
              abilityTiming: 'activateMain',
              abilityId: 'continuous-observer',
              duration: 'turn',
              useLimit: 1,
              conditions: actionConditions,
              triggerRestrictions: {
                targetField: 'self',
                name: 'SampleAM',
              },
              delayedAbility: {
                id: 'continuous-delayed-draw',
                timing: 'activateMain',
                actions: [{ type: 'draw', count: 1 }],
              },
            },
          ],
        },
      ],
    });

  it('should scan fields and find relevant abilities', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.frontLine = [card];

    const result = triggerAbilities(G, 'onPlayed', { playerId: '0' });
    expect(result).toBe(true);
    expect(G.pendingAbilities).toHaveLength(1);
  });

  it('deduplicates matching trigger abilities per owner and trigger event', () => {
    const G = createInitialState();
    const makeObserver = (id: string) =>
      createTestCard({
        gameCardId: id,
        abilities: [
          {
            id: `${id}-draw`,
            timing: 'onPlayed',
            triggerDeduplicationKey: 'shared-battle-win-draw',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });
    const ineligible = makeObserver('observer-ineligible');
    ineligible.abilities[0]!.conditions = [{ type: 'duringOpponentsTurn' }];
    G.playerField.frontLine = [ineligible, makeObserver('observer-a'), makeObserver('observer-b')];
    G.playerTwoField.frontLine = [makeObserver('opponent-observer')];

    triggerAbilities(G, 'onPlayed', {
      playerId: '0',
      battleResult: 'win',
    });
    expect(G.pendingAbilities).toHaveLength(2);

    G.pendingAbilities = [];
    triggerAbilities(G, 'onPlayed', {
      playerId: '0',
      battleResult: 'win',
    });
    expect(G.pendingAbilities).toHaveLength(2);
  });

  it('scans hand for end-phase triggers only when the ability opts into hand', () => {
    const G = createInitialState();
    const handAbility = createTestCard({
      gameCardId: 'hand-trigger',
      abilities: [
        {
          id: 'hand-end-trigger',
          timing: 'onEndTurnPhaseStart',
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const ordinaryFieldAbility = createTestCard({
      gameCardId: 'ordinary-hand-trigger',
      abilities: [
        {
          id: 'ordinary-end-trigger',
          timing: 'onEndTurnPhaseStart',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.hand = [handAbility, ordinaryFieldAbility];

    triggerAbilities(G, 'onEndTurnPhaseStart', { playerId: '0' });

    expect(G.pendingAbilities.map((pending) => pending.ability.id)).toEqual(['hand-end-trigger']);
  });

  it('keeps end-phase field observers active for both players', () => {
    const G = createInitialState();
    const makeObserver = (id: string) =>
      createTestCard({
        gameCardId: id,
        abilities: [{ id: `${id}-ability`, timing: 'onEndTurnPhaseStart', actions: [] }],
      });
    G.playerField.frontLine = [makeObserver('self-observer')];
    G.playerTwoField.frontLine = [makeObserver('opponent-observer')];

    triggerAbilities(G, 'onEndTurnPhaseStart', { playerId: '0' });

    expect(G.pendingAbilities.map((pending) => pending.ability.id)).toEqual([
      'self-observer-ability',
      'opponent-observer-ability',
    ]);
  });

  it('should NOT set lastPublicReveal for onPlayed abilities when queued', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.frontLine = [card];

    triggerAbilities(G, 'onPlayed', { playerId: '0' });

    expect(G.lastPublicReveal).toBeUndefined();
  });

  it('should NOT set lastPublicReveal for activateMain abilities when queued', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'activateMain', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.frontLine = [card];

    triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: 'c1' });

    expect(G.lastPublicReveal).toBeUndefined();
  });

  it('should NOT set lastPublicReveal for onSidelined abilities when queued', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'onSidelined', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.sidelined = [card];

    triggerAbilities(G, 'onSidelined', { playerId: '0', sourceCardId: 'c1' });

    expect(G.lastPublicReveal).toBeUndefined();
  });

  it('should set lastPublicReveal for onTrigger abilities', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'onTrigger', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.life = [card];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'c1' }, undefined, [card]);

    expect(G.lastPublicReveal).toBeDefined();
    expect(G.lastPublicReveal?.cardId).toBe('c1');
    expect(G.lastPublicReveal?.timing).toBe('onTrigger');
  });

  it('queues and consumes one-shot delayed ability field effects', () => {
    const G = createInitialState();
    const delayedAbility = {
      id: 'delayed-draw',
      timing: 'onCombatPhaseEnd' as const,
      actions: [{ type: 'draw' as const, count: 1 }],
    };
    const eventCard = createTestCard({
      gameCardId: 'delayed-event',
      type: 'event',
      abilities: [delayedAbility],
    });
    G.fieldEffects = [
      {
        type: 'delayedAbility',
        timing: 'onCombatPhaseEnd',
        abilityId: delayedAbility.id,
        ability: delayedAbility,
        sourceCard: eventCard,
        sourceCardId: eventCard.gameCardId,
        playerId: '0',
        duration: 'turn',
      },
    ];

    triggerAbilities(G, 'onCombatPhaseEnd', { playerId: '0' });

    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0].sourceCardId).toBe('delayed-event');
    expect(G.pendingAbilities[0].ability.id).toBe('delayed-draw');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('resolves a final trigger after multiple life cards are revealed by damage', () => {
    const G = createInitialState();
    const finalCard = createTestCard({
      gameCardId: 'final-trigger-card',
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
    const otherLifeCard = createTestCard({ gameCardId: 'other-life-card' });
    const recoveryLifeCard = createTestCard({ gameCardId: 'recovery-life-card' });

    G.playerField.life = [];
    G.playerField.deck = [recoveryLifeCard];
    G.resolution = [finalCard, otherLifeCard];

    triggerAbilities(
      G,
      'onTrigger',
      { playerId: '0', sourceCardId: finalCard.gameCardId },
      undefined,
      [finalCard, otherLifeCard],
      true,
    );

    expect(G.triggerBuffer).toHaveLength(1);
    expect(G.triggerBuffer[0].ability.id).toBe('final-trigger');

    expect(resolveCombatTriggers(G, '0')).toMatchObject({ stage: 'resolveAbilities' });
    const result = resolveCombatTriggers(G, '0');

    expect(result.status).toBe('COMPLETE');
    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['recovery-life-card']);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain('final-trigger-card');
  });

  it('should trigger onResting when a card enters resting state', () => {
    const G = createInitialState();
    const card = createTestCard({
      gameCardId: 'c1',
      abilities: [{ id: 'a1', timing: 'onResting', actions: [{ type: 'draw', count: 1 }] }],
    });
    G.playerField.frontLine = [card];

    triggerAbilities(G, 'onResting', { playerId: '0', triggeringCardId: 'c1' });

    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0].ability.id).toBe('a1');
  });

  describe('delayedTrigger field effects', () => {
    it('queues and consumes a one-shot observer when a future matching card is played', () => {
      const G = createInitialState();
      const fixtureEK = createTestCard({ gameCardId: 'fixtureEK', name: 'SampleFB' });
      const fixtureEX = createTestCard({
        gameCardId: 'fixtureEX',
        name: 'Duelist',
        affinities: '[WORLDA]',
      });

      G.playerField.frontLine = [fixtureEK, fixtureEX];

      executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            triggerRestrictions: {
              name: 'Duelist',
              affinity: 'WORLDA',
              targetField: 'self',
              type: 'character',
            },
            delayedAbility: {
              id: 'fixtureEK-delayed-draw',
              timing: 'onPlayed',
              optional: true,
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        fixtureEK.gameCardId,
        '0',
      );

      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);

      triggerAbilities(G, 'onPlayed', {
        playerId: '0',
        sourceCardId: fixtureEX.gameCardId,
      });

      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(0);
      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].ability.id).toBe('fixtureEK-delayed-draw');
      expect(G.pendingAbilities[0].sourceCardId).toBe(fixtureEK.gameCardId);

      G.pendingAbilities = [];
      executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            triggerRestrictions: { name: 'Duelist', affinity: 'WORLDA', targetField: 'self' },
            delayedAbility: {
              id: 'fixtureEK-delayed-draw',
              timing: 'onPlayed',
              optional: true,
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        fixtureEK.gameCardId,
        '0',
      );

      const fixtureEY = createTestCard({ gameCardId: 'fixtureEY', name: 'Swordswoman', affinities: '[WORLDA]' });
      G.playerField.frontLine.push(fixtureEY);

      triggerAbilities(G, 'onPlayed', {
        playerId: '0',
        sourceCardId: fixtureEY.gameCardId,
      });

      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
      expect(G.pendingAbilities).toHaveLength(0);
    });

    it('registers continuous delayedTrigger observers for the current activateMain event', () => {
      const G = createInitialState();
      const observer = createTestCard({
        gameCardId: 'observer-fixtureCU',
        name: 'SampleDG SampleDH',
        abilities: [
          {
            id: 'fixtureCU-continuous-sampleField-buff',
            timing: 'continuous',
            oncePerTurn: true,
            actions: [
              {
                type: 'delayedTrigger',
                abilityTiming: 'activateMain',
                abilityId: 'fixtureCU-continuous-sampleField-buff',
                duration: 'turn',
                useLimit: 1,
                triggerRestrictions: {
                  targetField: 'self',
                  name: 'SampleAM',
                  zones: ['frontLine', 'energyLine'],
                },
                delayedAbility: {
                  id: 'fixtureCU-delayed-sampleField-buff',
                  timing: 'activateMain',
                  actions: [
                    {
                      type: 'modifyBP',
                      target: 'all',
                      amount: 1000,
                      duration: 'turn',
                      restrictions: {
                        name: 'SampleDG SampleDH',
                        type: 'character',
                        zones: ['frontLine', 'energyLine'],
                        targetField: 'self',
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const allyFixtureCU = createTestCard({ gameCardId: 'ally-fixtureCU', name: 'SampleDG SampleDH' });
      const allyFixtureEL = createTestCard({ gameCardId: 'ally-fixtureEL', name: 'SampleFC SampleFD' });
      const opponentFixtureCU = createTestCard({
        gameCardId: 'opponent-fixtureCU',
        name: 'SampleDG SampleDH',
      });
      const sampleField = createTestCard({
        gameCardId: 'sampleField',
        name: 'SampleAM',
        type: 'site',
        abilities: [
          {
            id: 'sampleField-activate',
            timing: 'activateMain',
            actions: [],
          },
        ],
      });

      G.playerField.frontLine = [observer, allyFixtureCU, allyFixtureEL];
      G.playerField.energyLine = [sampleField];
      G.playerTwoField.frontLine = [opponentFixtureCU];

      triggerAbilities(
        G,
        'activateMain',
        { playerId: '0', sourceCardId: sampleField.gameCardId, specificAbilityId: 'sampleField-activate' },
        { executeActions },
      );

      expect(resolvedBpDelta(G, observer)).toBe(1000);
      expect(resolvedBpDelta(G, allyFixtureCU)).toBe(1000);
      expect(resolvedBpDelta(G, allyFixtureEL)).toBe(0);
      expect(resolvedBpDelta(G, opponentFixtureCU)).toBe(0);
      expect(G.turnHistory.usedAbilities).toContain('fixtureCU-continuous-sampleField-buff');

      triggerAbilities(
        G,
        'activateMain',
        { playerId: '0', sourceCardId: sampleField.gameCardId, specificAbilityId: 'sampleField-activate' },
        { executeActions },
      );

      expect(resolvedBpDelta(G, observer)).toBe(1000);
      expect(resolvedBpDelta(G, allyFixtureCU)).toBe(1000);

      G.turnHistory.usedAbilities = [];

      triggerAbilities(
        G,
        'activateMain',
        { playerId: '0', sourceCardId: sampleField.gameCardId, specificAbilityId: 'sampleField-activate' },
        { executeActions },
      );

      expect(resolvedBpDelta(G, observer)).toBe(2000);
      expect(resolvedBpDelta(G, allyFixtureCU)).toBe(2000);
    });

    it('does not evaluate conditions for continuous abilities without a direct delayedTrigger action', () => {
      const G = createInitialState();
      const conditionsMetSpy = vi.spyOn(conditions, 'conditionsMet');
      const observer = createTestCard({
        gameCardId: 'non-observer',
        name: 'Non-observer',
        abilities: [
          {
            id: 'continuous-unrelated',
            timing: 'continuous',
            conditions: [{ type: 'lifeCount', operator: '>=', value: 1 }],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
          },
          {
            id: 'continuous-observer-after-unrelated',
            timing: 'continuous',
            conditions: [{ type: 'lifeCount', operator: '>=', value: 1 }],
            actions: [
              {
                type: 'delayedTrigger',
                abilityTiming: 'activateMain',
                triggerRestrictions: {},
                delayedAbility: {
                  id: 'delayed-after-unrelated',
                  timing: 'activateMain',
                  actions: [{ type: 'draw', count: 1 }],
                },
              },
            ],
          },
        ],
      });
      const lifeCard = createTestCard({ gameCardId: 'life-card' });
      G.playerField.frontLine = [observer];
      G.playerField.life = [lifeCard];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: 'event' });

      // One source-condition and one delayedTrigger-action check; the
      // unrelated continuous ability must not contribute a third call.
      expect(conditionsMetSpy).toHaveBeenCalledTimes(2);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
      conditionsMetSpy.mockRestore();
    });

    it('marks both observer and runtime source ids for continuous delayedTrigger once-per-turn use', () => {
      const G = createInitialState();
      const observer = createTestCard({
        gameCardId: 'observer-runtime',
        name: 'Observer',
        abilities: [
          {
            id: 'observer-continuous-runtime-id',
            timing: 'continuous',
            oncePerTurn: true,
            actions: [
              {
                type: 'delayedTrigger',
                abilityTiming: 'activateMain',
                abilityId: 'observer-continuous-static-id',
                duration: 'turn',
                useLimit: 1,
                triggerRestrictions: { targetField: 'self', name: 'Switch', zones: ['energyLine'] },
                delayedAbility: {
                  id: 'observer-delayed-draw',
                  timing: 'activateMain',
                  actions: [{ type: 'draw', count: 1 }],
                },
              },
            ],
          },
        ],
      });
      const triggerSource = createTestCard({
        gameCardId: 'switch',
        name: 'Switch',
        type: 'site',
        abilities: [{ id: 'switch-main', timing: 'activateMain', actions: [] }],
      });

      G.playerField.frontLine = [observer];
      G.playerField.energyLine = [triggerSource];

      triggerAbilities(
        G,
        'activateMain',
        { playerId: '0', sourceCardId: triggerSource.gameCardId, specificAbilityId: 'switch-main' },
        { executeActions },
      );

      expect(G.turnHistory.usedAbilities).toContain('observer-continuous-static-id');
      expect(G.turnHistory.usedAbilities).toContain('observer-continuous-runtime-id');
    });

    it('registers a continuous onSidelined observer for an opponent front-line character moved to sideline', () => {
      const G = createInitialState();
      const observer = createTestCard({
        gameCardId: 'observer-fixtureAV',
        name: 'SampleBB SampleBC',
        abilities: [
          {
            id: 'fixtureAV-continuous-sideline-observer',
            timing: 'continuous',
            oncePerTurn: true,
            actions: [
              {
                type: 'delayedTrigger',
                abilityTiming: 'onSidelined',
                abilityId: 'fixtureAV-continuous-sideline-observer',
                duration: 'turn',
                useLimit: 1,
                triggerRestrictions: { type: 'character' },
                conditions: [
                  {
                    type: 'historyCheck',
                    value: 'movedToZoneThisTurn',
                    from: 'frontLine',
                    to: 'sidelined',
                    targetField: 'opponent',
                    restrictions: { type: 'character' },
                  },
                ],
                delayedAbility: {
                  id: 'fixtureAV-delayed-draw',
                  timing: 'onSidelined',
                  optional: true,
                  actions: [{ type: 'draw', count: 1 }],
                },
              },
            ],
          },
        ],
      });
      const opponentTarget = createTestCard({
        gameCardId: 'opponent-target',
        name: 'Opponent Target',
        type: 'character',
      });

      G.playerField.frontLine = [observer];
      G.playerTwoField.sidelined = [opponentTarget];
      G.turnHistory.events.push({
        type: 'movedToZone',
        cardId: opponentTarget.gameCardId,
        playerId: '1',
        from: 'frontLine',
        to: 'sidelined',
        phase: 'main',
      });

      triggerAbilities(G, 'onSidelined', {
        playerId: '1',
        triggeringCardId: opponentTarget.gameCardId,
        previousZone: 'frontLine',
        destinationZone: 'sidelined',
        previousPlayerId: '1',
        turnPlayerId: '0',
      });

      expect(G.pendingAbilities.map((pending) => pending.ability.id)).toContain(
        'fixtureAV-delayed-draw',
      );
      expect(G.pendingAbilities[0].sourceCardId).toBe(observer.gameCardId);
    });

    it('does not fire a continuous delayedTrigger observer after the source leaves field', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver();
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });

      G.playerField.frontLine = [observer, sampleField];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities.map((pending) => pending.ability.id)).toContain(
        'continuous-delayed-draw',
      );
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(0);

      G.pendingAbilities = [];
      G.playerField.frontLine = [sampleField];
      G.playerField.sidelined = [observer];
      G.fieldEffects.push({
        type: 'delayedTrigger',
        timing: 'activateMain',
        ability: {
          id: 'continuous-delayed-draw',
          timing: 'activateMain',
          actions: [{ type: 'draw', count: 1 }],
        },
        observerId: 'continuous-observer',
        sourceCardId: observer.gameCardId,
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        continuousSourceAbilityId: 'continuous-observer',
      });

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
    });

    it('suppresses printed continuous delayed triggers while retaining granted ones', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver();
      const granted = { ...observer.abilities[0]!, id: 'granted-continuous-observer' };
      observer.tempAbilities = [granted];
      observer.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });
      G.playerField.frontLine = [observer, sampleField];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: 'other-event' });

      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
      expect(G.fieldEffects.find((effect) => effect.type === 'delayedTrigger')?.observerId).toBe(
        'continuous-observer',
      );
    });

    it('does not fire a stale continuous delayedTrigger observer when source availability changes', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver();
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });

      G.playerField.frontLine = [observer, sampleField];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });
      G.pendingAbilities = [];

      observer.abilitiesSuppressed = true;
      G.fieldEffects.push({
        type: 'delayedTrigger',
        timing: 'activateMain',
        ability: {
          id: 'continuous-delayed-draw',
          timing: 'activateMain',
          actions: [{ type: 'draw', count: 1 }],
        },
        observerId: 'continuous-observer',
        sourceCardId: observer.gameCardId,
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        continuousSourceAbilityId: 'continuous-observer',
      });

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
    });

    it('does not fire a stale continuous delayedTrigger observer after losing the source ability', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver();
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });

      G.playerField.frontLine = [observer, sampleField];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });
      G.pendingAbilities = [];

      observer.abilities = [];
      G.fieldEffects.push({
        type: 'delayedTrigger',
        timing: 'activateMain',
        ability: {
          id: 'continuous-delayed-draw',
          timing: 'activateMain',
          actions: [{ type: 'draw', count: 1 }],
        },
        observerId: 'continuous-observer',
        sourceCardId: observer.gameCardId,
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        continuousSourceAbilityId: 'continuous-observer',
      });

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
    });

    it('revalidates continuous delayedTrigger action conditions before firing', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver({
        actionConditions: [{ type: 'lifeCount', operator: '>=', value: 1 }],
      });
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });
      const lifeCard = createTestCard({ gameCardId: 'life-card' });

      G.playerField.frontLine = [observer, sampleField];
      G.playerField.life = [lifeCard];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities.map((pending) => pending.ability.id)).toContain(
        'continuous-delayed-draw',
      );

      G.pendingAbilities = [];
      G.playerField.life = [];
      G.fieldEffects.push({
        type: 'delayedTrigger',
        timing: 'activateMain',
        ability: {
          id: 'continuous-delayed-draw',
          timing: 'activateMain',
          actions: [{ type: 'draw', count: 1 }],
        },
        observerId: 'continuous-observer',
        sourceCardId: observer.gameCardId,
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        continuousSourceAbilityId: 'continuous-observer',
      });

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
    });

    it('revalidates continuous delayedTrigger source ability conditions before firing', () => {
      const G = createInitialState();
      const observer = createContinuousDrawObserver({
        abilityConditions: [{ type: 'lifeCount', operator: '>=', value: 1 }],
      });
      const sampleField = createTestCard({ gameCardId: 'sampleField', name: 'SampleAM' });
      const lifeCard = createTestCard({ gameCardId: 'life-card' });

      G.playerField.frontLine = [observer, sampleField];
      G.playerField.life = [lifeCard];

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities.map((pending) => pending.ability.id)).toContain(
        'continuous-delayed-draw',
      );

      G.pendingAbilities = [];
      G.playerField.life = [];
      G.fieldEffects.push({
        type: 'delayedTrigger',
        timing: 'activateMain',
        ability: {
          id: 'continuous-delayed-draw',
          timing: 'activateMain',
          actions: [{ type: 'draw', count: 1 }],
        },
        observerId: 'continuous-observer',
        sourceCardId: observer.gameCardId,
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        continuousSourceAbilityId: 'continuous-observer',
      });

      triggerAbilities(G, 'activateMain', { playerId: '0', sourceCardId: sampleField.gameCardId });

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(1);
    });

    it('still fires one-shot delayedTrigger actions when the source is no longer on field', () => {
      const G = createInitialState();
      const fixtureEK = createTestCard({ gameCardId: 'fixtureEK', name: 'SampleFB' });
      const fixtureEX = createTestCard({ gameCardId: 'fixtureEX', name: 'Duelist' });

      G.playerField.frontLine = [fixtureEK, fixtureEX];

      executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            triggerRestrictions: { name: 'Duelist', targetField: 'self' },
            delayedAbility: {
              id: 'fixtureEK-one-shot-draw',
              timing: 'onPlayed',
              optional: true,
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        fixtureEK.gameCardId,
        '0',
      );

      G.playerField.frontLine = [fixtureEX];
      G.playerField.sidelined = [fixtureEK];

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: fixtureEX.gameCardId });

      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(0);
      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].ability.id).toBe('fixtureEK-one-shot-draw');
    });
  });

  describe('onAttackEnd (Global)', () => {
    it('should trigger for ally character when another ally attacks if it excludes source', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker' });
      const observer = createTestCard({
        gameCardId: 'observer',
        abilities: [
          {
            id: 'observer-trigger',
            timing: 'onAttackEnd',
            conditions: [
              {
                type: 'causeRestriction',
                causeRestriction: { targetField: 'self' },
              },
            ],
            actions: [{ type: 'sideline', target: 'self', restrictions: { excludeSource: true } }],
          },
        ],
      });

      G.playerField.frontLine = [attacker];
      G.playerField.energyLine = [observer];

      // Simulate attack end
      triggerAbilities(G, 'onAttackEnd', {
        playerId: '0',
        triggeringCardId: 'attacker',
        causeCardId: 'attacker',
      });

      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].sourceCardId).toBe('observer');
    });

    it('should NOT trigger for a regular onAttackEnd ability when another character attacks', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker' });
      const regular = createTestCard({
        gameCardId: 'regular',
        abilities: [
          {
            id: 'regular-trigger',
            timing: 'onAttackEnd',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });

      G.playerField.frontLine = [attacker, regular];

      // Simulate attack end
      triggerAbilities(G, 'onAttackEnd', {
        playerId: '0',
        triggeringCardId: 'attacker',
        causeCardId: 'attacker',
      });

      // Only attacker would trigger if it had an ability, but 'regular' shouldn't.
      expect(G.pendingAbilities).toHaveLength(0);
    });

    it('should NOT trigger for observer when an opponent character attacks if restricted to self', () => {
      const G = createInitialState();
      const attacker = createTestCard({ gameCardId: 'attacker' });
      const observer = createTestCard({
        gameCardId: 'observer',
        abilities: [
          {
            id: 'observer-trigger',
            timing: 'onAttackEnd',
            conditions: [
              {
                type: 'causeRestriction',
                causeRestriction: { targetField: 'self' },
              },
            ],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });
      const observerAction = observer.abilities[0].actions[0];
      if ('restrictions' in observerAction) observerAction.restrictions = { excludeSource: true };

      G.playerTwoField.frontLine = [attacker];
      G.playerField.energyLine = [observer];

      // Simulate attack end from player 1
      triggerAbilities(G, 'onAttackEnd', {
        playerId: '1',
        triggeringCardId: 'attacker',
        causeCardId: 'attacker',
      });

      expect(G.pendingAbilities).toHaveLength(0);
    });
  });

  describe('turnPlayerId propagation', () => {
    const createPlayedCard = () =>
      createTestCard({
        gameCardId: 'played-card',
        abilities: [
          { id: 'played-draw', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] },
        ],
      });

    it('fills a missing turnPlayerId from the in-progress attack', () => {
      const G = createInitialState();
      G.playerField.frontLine = [createPlayedCard()];
      G.combatState.attackerId = '1';

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'played-card' });

      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].context?.turnPlayerId).toBe('1');
    });

    it('preserves an explicit turnPlayerId', () => {
      const G = createInitialState();
      G.playerField.frontLine = [createPlayedCard()];
      G.combatState.attackerId = '1';

      triggerAbilities(G, 'onPlayed', {
        playerId: '0',
        sourceCardId: 'played-card',
        turnPlayerId: '0',
      });

      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].context?.turnPlayerId).toBe('0');
    });

    it('records undefined when no other turn evidence exists (fail-closed)', () => {
      const G = createInitialState();
      G.playerField.frontLine = [createPlayedCard()];

      triggerAbilities(G, 'onPlayed', { playerId: '1', sourceCardId: 'played-card' });

      const queued = G.pendingAbilities.find((p) => p.sourceCardId === 'played-card');
      expect(queued?.context?.turnPlayerId).toBeUndefined();
    });
  });
});
