import { CardAbilitySchema } from '@core-types';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestGameState, createTestCard, createTestAbility } from '../../../test/factories';
import { handleAbilityActivation } from './handleAbilityActivation';
import * as queueMutator from '../../mutators/queueAbilityInstance';
import { recordPublicReveal } from '../../mutators/recordPublicReveal';

vi.mock('../../queries');
vi.mock('../../mutators/queueAbilityInstance');
vi.mock('../../mutators/recordPublicReveal');

describe('handleAbilityActivation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should queue ability if optional', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: true, actions: [] });

    handleAbilityActivation(G, card, ability, '0', 'onPlayed', { playerId: '0' });

    expect(queueMutator.queueAbilityInstance).toHaveBeenCalled();
  });

  it('should execute immediately if not optional and no interaction needed', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: false, actions: [] });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );

    expect(executeActions).toHaveBeenCalled();
    expect(queueMutator.queueAbilityInstance).not.toHaveBeenCalled();
  });

  it('should record public reveal for immediate onTrigger triggers', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: false, actions: [] });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onTrigger',
      { playerId: '0' },
      { executeActions },
    );

    expect(recordPublicReveal).toHaveBeenCalledWith(G, 'c1', '0', 'trigger', 'onTrigger');
  });

  it('should record an abilityActivated event for immediate onTrigger triggers', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: false, actions: [] });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onTrigger',
      { playerId: '0' },
      { executeActions },
    );

    expect(G.turnHistory.events).toContainEqual({
      type: 'abilityActivated',
      abilityId: 'a1',
      playerId: '0',
      timing: 'onTrigger',
      sourceCardId: 'c1',
    });
  });

  it('should NOT record public reveal for onPlayed triggers', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: false, actions: [] });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );

    expect(recordPublicReveal).not.toHaveBeenCalled();
  });

  it('should use buffer if requested', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: true, actions: [] });

    handleAbilityActivation(G, card, ability, '0', 'onPlayed', { playerId: '0' }, undefined, true);

    expect(G.triggerBuffer).toHaveLength(1);
  });

  it('should return ResolutionResult if executeActions interrupts', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: false, actions: [] });
    const interrupt = {
      status: 'WAITING_FOR_INPUT' as const,
      stage: 'pickFieldReplacement' as const,
      playerId: '0',
    };
    const executeActions = vi.fn().mockReturnValue(interrupt);

    const result = handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );

    expect(result).toEqual(interrupt);
  });

  it('should set trigger-card default destination from context destinationZone', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: true, actions: [] });
    const context = { playerId: '0', destinationZone: 'removal' };

    handleAbilityActivation(G, card, ability, '0', 'onTrigger', context);

    const lastCall = vi.mocked(queueMutator.queueAbilityInstance).mock.calls[0][1];
    expect(lastCall.defaultDestinationZone).toBe('removal');
  });

  it('should not treat movement destinationZone as pending cleanup destination', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({ id: 'a1', optional: true, actions: [] });
    const context = { playerId: '0', previousZone: 'frontLine', destinationZone: 'sidelined' };

    handleAbilityActivation(G, card, ability, '0', 'onSidelined', context);

    const lastCall = vi.mocked(queueMutator.queueAbilityInstance).mock.calls[0][1];
    expect(lastCall.defaultDestinationZone).toBeUndefined();
  });

  it('should set played event default destination from context destinationZone', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'event-1', type: 'event' });
    const ability = createTestAbility({ id: 'a1', optional: true, actions: [] });
    const context = { playerId: '0', destinationZone: 'removal' };

    handleAbilityActivation(G, card, ability, '0', 'onPlayed', context);

    const lastCall = vi.mocked(queueMutator.queueAbilityInstance).mock.calls[0][1];
    expect(lastCall.defaultDestinationZone).toBe('removal');
  });

  it('should default a choice-targeted Raid trigger to hand', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'raid-card' });
    const ability = createTestAbility({
      id: 'raid-trigger',
      timing: 'onTrigger',
      triggerType: 'raid',
      actions: [
        {
          type: 'raid',
          target: 'choice',
          restrictions: {
            matchesRaidSource: true,
            zones: ['frontLine', 'energyLine'],
          },
        },
      ],
    });

    handleAbilityActivation(G, card, ability, '0', 'onTrigger', { playerId: '0' });

    const pending = vi.mocked(queueMutator.queueAbilityInstance).mock.calls[0][1];
    expect(pending.defaultDestinationZone).toBe('hand');
  });

  it('should mark ability as used even when executing immediately', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const card = createTestCard({ gameCardId: 'c1' });
    const ability = createTestAbility({
      id: 'a1',
      optional: false,
      actions: [],
      namedOPT: 'Test Card',
    });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );

    expect(G.turnHistory.usedNamedAbilities).toContain('0:Test Card');
  });

  it('should queue dynamic modifyBP when a move replacement could intercept BP-to-zero sideline', () => {
    const G = createTestGameState({ activeResolution: undefined });
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'replacement-source',
        abilities: [
          {
            id: 'replacement',
            timing: 'duringYourTurn',
            actions: [
              {
                type: 'replacementEffect',
                effectType: 'sidelineHandCardInstead',
                restrictions: { zones: ['hand'] },
              },
            ],
          },
        ],
      }),
    ];
    const card = createTestCard({ gameCardId: 'source' });
    const ability = createTestAbility({
      id: 'dynamic-bp',
      optional: false,
      actions: [{ type: 'modifyBP', target: 'choice' } as never],
    });
    const executeActions = vi.fn();

    handleAbilityActivation(
      G,
      card,
      ability,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );

    expect(queueMutator.queueAbilityInstance).toHaveBeenCalled();
    expect(executeActions).not.toHaveBeenCalled();
  });

  it('reserves once-per-turn usage when queueing mandatory bpIncreased triggers', () => {
    const G = createTestGameState({
      activeResolution: { playerId: '0', sourceCardId: 'source', phase: 'ITERATING_ACTIONS' },
    });
    const card = createTestCard({ gameCardId: 'source' });
    const ability = createTestAbility({
      id: 'bp-increased-opt',
      timing: 'bpIncreased',
      oncePerTurn: true,
      optional: false,
      actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
    });

    handleAbilityActivation(G, card, ability, '0', 'bpIncreased', {
      playerId: '0',
      triggeringCardId: 'source',
    });

    expect(G.turnHistory.usedAbilities).toContain('bp-increased-opt');
    expect(queueMutator.queueAbilityInstance).toHaveBeenCalledWith(
      G,
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'bp-increased-opt', oncePerTurn: undefined }),
      }),
    );
  });

  it('reserves once-per-turn usage when queueing mandatory bpDecreased triggers', () => {
    const G = createTestGameState({
      activeResolution: { playerId: '0', sourceCardId: 'source', phase: 'ITERATING_ACTIONS' },
    });
    const card = createTestCard({ gameCardId: 'source' });
    const ability = createTestAbility({
      id: 'bp-decreased-opt',
      timing: 'bpDecreased',
      oncePerTurn: true,
      optional: false,
      actions: [{ type: 'modifyBP', target: 'self', amount: -500 }],
    });

    handleAbilityActivation(G, card, ability, '0', 'bpDecreased', {
      playerId: '0',
      triggeringCardId: 'source',
    });

    expect(G.turnHistory.usedAbilities).toContain('bp-decreased-opt');
    expect(queueMutator.queueAbilityInstance).toHaveBeenCalledWith(
      G,
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'bp-decreased-opt', oncePerTurn: undefined }),
      }),
    );
  });
});

describe('automatic departure replacement continuation', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['sidelineSourceInstead', 'sidelineRaidBaseInstead'] as const)(
    'queues fixed self-sideline before %s can interrupt it',
    (effectType) => {
      const G = createTestGameState({ activeResolution: undefined });
      G.playerField.frontLine = [
        createTestCard({
          gameCardId: 'replacement-provider',
          abilities: [
            CardAbilitySchema.parse({
              id: 'replacement',
              timing: 'continuous',
              actions: [
                {
                  type: 'replacementEffect',
                  effectType,
                  optional: true,
                  departureDestinations: ['sidelined'],
                  excludeDepartureKinds: ['bpReductionToZero'],
                  protectedRestrictions: { targetField: 'self', zones: ['energyLine'] },
                  ...(effectType === 'sidelineRaidBaseInstead'
                    ? { onSuccess: { actions: [{ type: 'draw', count: 1 }] } }
                    : {}),
                },
              ],
            }),
          ],
        }),
      ];
      const source = createTestCard({ gameCardId: 'scheduled-source' });
      const ability = createTestAbility({
        id: 'scheduled-retirement',
        timing: 'onMainPhaseEnd',
        optional: false,
        actions: [{ type: 'sideline', target: 'self' }],
      });
      const executeActions = vi.fn();
      handleAbilityActivation(
        G,
        source,
        ability,
        '0',
        'onMainPhaseEnd',
        { playerId: '0' },
        { executeActions },
      );
      expect(queueMutator.queueAbilityInstance).toHaveBeenCalledTimes(1);
      expect(executeActions).not.toHaveBeenCalled();
    },
  );

  it('keeps fixed self-sideline immediate when no replacement is present', () => {
    const G = createTestGameState({ activeResolution: undefined });
    const source = createTestCard({ gameCardId: 'scheduled-source' });
    const ability = createTestAbility({
      id: 'scheduled-retirement',
      timing: 'onMainPhaseEnd',
      optional: false,
      actions: [{ type: 'sideline', target: 'self' }],
    });
    const executeActions = vi.fn();
    handleAbilityActivation(
      G,
      source,
      ability,
      '0',
      'onMainPhaseEnd',
      { playerId: '0' },
      { executeActions },
    );
    expect(queueMutator.queueAbilityInstance).not.toHaveBeenCalled();
    expect(executeActions).toHaveBeenCalledTimes(1);
  });
});
