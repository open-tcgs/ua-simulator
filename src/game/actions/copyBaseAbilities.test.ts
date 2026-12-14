import { getGrantedAbilities } from '../selectors/cardRuntime';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { copyBaseAbilitiesHandler } from './copyBaseAbilities';
import {
  createTestCard,
  createTestGameState,
  createTestField,
  createTestAbility,
} from '../test/factories';
import { AbilityTiming, EffectAction } from '@core-types';

const mockTriggerAbilities = vi.fn();
vi.mock('../effectResolver/logic/triggerAbility/triggerAbilities', () => ({
  triggerAbilities: (...args: unknown[]) => mockTriggerAbilities(...args),
}));

describe('copyBaseAbilitiesHandler', () => {
  beforeEach(() => {
    mockTriggerAbilities.mockClear();
  });

  it('returns 0 if the source card is not found', () => {
    const G = createTestGameState();
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'nonexistent', '0', 0);
    expect(result).toBe(0);
  });

  it('copies only printed Mains from matching donors and preserves their non-Raid conditions', () => {
    const recipient = createTestCard({ gameCardId: 'recipient', name: 'Recipient' });
    const zoneCondition = { type: 'zoneCheck', value: 'frontLine' } as const;
    const donor = createTestCard({
      gameCardId: 'donor',
      isRaided: true,
      abilities: [
        createTestAbility({
          id: 'raid-main',
          timing: 'activateMain',
          conditions: [{ type: 'isRaided' }, zoneCondition],
          namedOPT: 'printed-main',
        }),
        createTestAbility({ id: 'on-attack', timing: 'onAttack' }),
      ],
      tempAbilities: [createTestAbility({ id: 'temporary-main', timing: 'activateMain' })],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [recipient, donor] }),
    });

    expect(
      copyBaseAbilitiesHandler(
        G,
        {
          type: 'copyBaseAbilities',
          source: 'matchingCards',
          sourceRestrictions: { sameLine: true, excludeName: 'Recipient' },
          timings: ['activateMain'],
          duration: 'turn',
        },
        recipient.gameCardId,
        '0',
        0,
      ),
    ).toBe(1);

    expect(getGrantedAbilities(recipient, G)).toEqual([
      expect.objectContaining({
        id: 'recipient-copied-donor-raid-main',
        conditions: [zoneCondition],
        namedOPT: 'printed-main',
        duration: 'turn',
      }),
    ]);
  });

  it('queues one choice wrapper from the exact captured Raid-base abilities', () => {
    const sourceCard = createTestCard({ gameCardId: 'departed-top' });
    const G = createTestGameState({ playerField: createTestField({ sidelined: [sourceCard] }) });
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      source: 'triggeringRaidBase',
      activation: 'chooseOne',
      abilityTimings: ['onPlayed', 'onSidelined'],
    };
    const onPlayed = createTestAbility({ id: 'base-played', timing: 'onPlayed' });
    const onAttack = createTestAbility({ id: 'base-attack', timing: 'onAttack' });

    const result = copyBaseAbilitiesHandler(G, action, sourceCard.gameCardId, '0', 0, {
      sourceTiming: 'onSidelined',
      triggerContext: {
        playerId: '0',
        triggeringCardId: sourceCard.gameCardId,
        previousZone: 'frontLine',
        destinationZone: 'sidelined',
        triggeringCardPreviousState: {
          isRaided: true,
          raidBaseCardId: 'base-card',
          raidBaseAbilities: [onPlayed, onAttack],
        },
      },
    });

    expect(result).toBe(1);
    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0]?.ability.choices?.map((choice) => choice.id)).toEqual([
      'base-played',
      'departed-top-decline-departed-base',
    ]);
    expect(G.pendingAbilities[0]?.ability.choices?.[0]?.actions).toEqual(onPlayed.actions);
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(0);
  });

  it('returns 0 if the source card has no cardsUnder', () => {
    const sourceCard = createTestCard({ gameCardId: 'source-1', cardsUnder: [] });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);
    expect(result).toBe(0);
  });

  it('uses default timings onPlayed and onAttack if abilityTimings is undefined', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [
        createTestAbility({ id: 'ab-played', timing: 'onPlayed' }),
        createTestAbility({ id: 'ab-attack', timing: 'onAttack' }),
        createTestAbility({ id: 'ab-block', timing: 'whenBlocking' }),
      ],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(2);
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(2);
    expect(getGrantedAbilities(sourceCard, G)?.[0].id).toBe('source-1-copied-base-ab-played');
    expect(getGrantedAbilities(sourceCard, G)?.[1].id).toBe('source-1-copied-base-ab-attack');
  });

  it('uses custom timings if abilityTimings is defined', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [
        createTestAbility({ id: 'ab-played', timing: 'onPlayed' }),
        createTestAbility({ id: 'ab-block', timing: 'whenBlocking' }),
      ],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      abilityTimings: ['whenBlocking'] as AbilityTiming[],
    };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(1);
    expect(getGrantedAbilities(sourceCard, G)?.[0].id).toBe('source-1-copied-base-ab-block');
  });

  it('uses custom timings if timings is defined', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [
        createTestAbility({ id: 'ab-main', timing: 'activateMain' }),
        createTestAbility({ id: 'ab-played', timing: 'onPlayed' }),
      ],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      timings: ['activateMain'] as AbilityTiming[],
    };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(1);
    expect(getGrantedAbilities(sourceCard, G)?.[0].id).toBe('source-1-copied-base-ab-main');
  });

  it('copies matching abilities from saved result cards with unique copied ids', () => {
    const absorbedA = createTestCard({
      gameCardId: 'absorbed-a',
      abilities: [
        createTestAbility({ id: 'ab-main-a', timing: 'activateMain' }),
        createTestAbility({ id: 'ab-played-a', timing: 'onPlayed' }),
      ],
    });
    const absorbedB = createTestCard({
      gameCardId: 'absorbed-b',
      abilities: [createTestAbility({ id: 'ab-main-b', timing: 'activateMain' })],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
        removal: [absorbedA, absorbedB],
      }),
    });
    G.activeResolution = {
      savedActionResults: {
        absorbed: ['absorbed-a', 'absorbed-b'],
      },
    };
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      source: 'savedResult',
      resultKey: 'absorbed',
      timings: ['activateMain'] as AbilityTiming[],
      duration: 'turn',
    };

    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(2);
    expect(getGrantedAbilities(sourceCard, G)?.map((ability) => ability.id)).toEqual([
      'source-1-copied-absorbed-a-ab-main-a',
      'source-1-copied-absorbed-b-ab-main-b',
    ]);
    expect(getGrantedAbilities(sourceCard, G)?.map((ability) => ability.duration)).toEqual([
      'turn',
      'turn',
    ]);
  });

  it('returns 0 for saved result copying when no cards were saved', () => {
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    G.activeResolution = {
      savedActionResults: {
        absorbed: [],
      },
    };
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      source: 'savedResult',
      resultKey: 'absorbed',
      timings: ['activateMain'] as AbilityTiming[],
    };

    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(0);
    expect(getGrantedAbilities(sourceCard, G)).toEqual([]);
  });

  it('returns 0 for saved result copying when resultKey is missing', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [createTestAbility({ id: 'ab-main', timing: 'activateMain' })],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      source: 'savedResult',
      timings: ['activateMain'] as AbilityTiming[],
    };

    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(0);
    expect(getGrantedAbilities(sourceCard, G)).toEqual([]);
  });

  it('uses matching raidedCard from cardsUnder if present', () => {
    const raidedCard = createTestCard({
      gameCardId: 'raided-1',
      abilities: [createTestAbility({ id: 'ab-raided', timing: 'onPlayed' })],
    });
    const otherCard = createTestCard({
      gameCardId: 'other-1',
      abilities: [createTestAbility({ id: 'ab-other', timing: 'onPlayed' })],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      raidedCard: 'raided-1',
      cardsUnder: [raidedCard, otherCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(getGrantedAbilities(sourceCard, G)?.[0].id).toBe('source-1-copied-base-ab-raided');
  });

  it('falls back to the last card in cardsUnder if raidedCard is not matched', () => {
    const raidedCard = createTestCard({
      gameCardId: 'raided-1',
      abilities: [createTestAbility({ id: 'ab-raided', timing: 'onPlayed' })],
    });
    const otherCard = createTestCard({
      gameCardId: 'other-1',
      abilities: [createTestAbility({ id: 'ab-other', timing: 'onPlayed' })],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      raidedCard: 'nonexistent',
      cardsUnder: [raidedCard, otherCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(getGrantedAbilities(sourceCard, G)?.[0].id).toBe('source-1-copied-base-ab-other');
  });

  it('avoids adding duplicate copies if already in tempAbilities', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [createTestAbility({ id: 'ab-played', timing: 'onPlayed' })],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
      tempAbilities: [
        createTestAbility({
          id: 'source-1-copied-base-ab-played',
          timing: 'onPlayed',
          duration: 'permanent',
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = { type: 'copyBaseAbilities', target: 'self' };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(0);
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(1);
  });

  it('triggers onPlayed abilities if triggerCopiedOnPlayed is true', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [
        createTestAbility({ id: 'ab-played', timing: 'onPlayed' }),
        createTestAbility({ id: 'ab-attack', timing: 'onAttack' }),
      ],
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
      cardsUnder: [baseCard],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'self',
      triggerCopiedOnPlayed: true,
    };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(2);
    expect(mockTriggerAbilities).toHaveBeenCalledTimes(1);
    expect(mockTriggerAbilities).toHaveBeenCalledWith(
      G,
      'onPlayed',
      {
        playerId: '0',
        sourceCardId: 'source-1',
        specificAbilityId: 'source-1-copied-base-ab-played',
      },
      undefined,
    );
  });

  it('attaches copied abilities to target card when action.target is specified', () => {
    const baseCard = createTestCard({
      gameCardId: 'base-1',
      abilities: [createTestAbility({ id: 'ab-main', timing: 'activateMain' })],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-1',
    });
    const sourceCard = createTestCard({
      gameCardId: 'source-1',
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard, targetCard],
      }),
    });
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['target-1'],
      savedActionResults: {
        'donor-key': ['base-1'],
      },
    };
    G.playerField.removal = [baseCard];

    const action: EffectAction = {
      type: 'copyBaseAbilities',
      target: 'lastChosen',
      source: 'savedResult',
      resultKey: 'donor-key',
      timings: ['activateMain'],
    };
    const result = copyBaseAbilitiesHandler(G, action, 'source-1', '0', 0);

    expect(result).toBe(1);
    expect(getGrantedAbilities(targetCard, G)).toHaveLength(1);
    expect(getGrantedAbilities(targetCard, G)?.[0].id).toBe('target-1-copied-base-1-ab-main');
    expect(getGrantedAbilities(sourceCard, G)).toHaveLength(0);
  });
});
