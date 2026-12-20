import { describe, it, expect } from 'vitest';
import { shouldTriggerAbility } from './shouldTriggerAbility';
import { Card, CardAbility } from '@core-types';
import { TriggerContext } from '../types';

describe('shouldTriggerAbility', () => {
  const mockCard = (overrides: Partial<Card> = {}): Card =>
    ({
      gameCardId: 'test-card',
      name: 'Test Card',
      abilities: [],
      ...overrides,
    }) as Card;

  const mockAbility = (overrides: Partial<CardAbility> = {}): CardAbility => ({
    id: 'test-ability',
    timing: 'onPlayed',
    actions: [],
    ...overrides,
  });

  const mockContext: TriggerContext = {
    playerId: 'p1',
  };

  it('returns true for a normal ability', () => {
    const card = mockCard();
    const ability = mockAbility();
    expect(shouldTriggerAbility(card, ability, mockContext)).toBe(true);
  });

  it('returns false if abilitiesSuppressed is true', () => {
    const card = mockCard({ abilitiesSuppressed: true });
    const ability = mockAbility();
    expect(shouldTriggerAbility(card, ability, mockContext)).toBe(false);
  });

  it('returns false if timing is suppressed', () => {
    const card = mockCard({ suppressedTimings: ['onPlayed'] });
    const ability = mockAbility({ timing: 'onPlayed' });
    expect(shouldTriggerAbility(card, ability, mockContext)).toBe(false);
  });

  it('returns true if different timing is suppressed', () => {
    const card = mockCard({ suppressedTimings: ['onAttack'] });
    const ability = mockAbility({ timing: 'onPlayed' });
    expect(shouldTriggerAbility(card, ability, mockContext)).toBe(true);
  });

  it('returns false if ability is passive (legacy flag)', () => {
    const card = mockCard();
    const ability = mockAbility({ passive: true });
    expect(shouldTriggerAbility(card, ability, mockContext)).toBe(false);
  });

  it('suppresses only the printed departure trigger for base scope', () => {
    const printedAbility = mockAbility({ id: 'printed-departure', timing: 'onSidelined' });
    const grantedAbility = mockAbility({ id: 'granted-departure', timing: 'onSidelined' });
    const card = mockCard({
      abilities: [printedAbility],
      tempAbilities: [grantedAbility],
      suppressionEffects: [{ duration: 'untilEndOfTargetOwnersNextAttackPhase', scope: 'base' }],
    });
    const context = {
      ...mockContext,
      triggeringCardId: card.gameCardId,
      previousZone: 'frontLine',
    };

    expect(shouldTriggerAbility(card, printedAbility, context)).toBe(false);
    expect(shouldTriggerAbility(card, grantedAbility, context)).toBe(true);
  });

  it('uses canonical conditions arrays for observing another card checks', () => {
    const card = mockCard({ gameCardId: 'observer' });
    const ability = mockAbility({
      conditions: [{ type: 'isNotSource' }],
    });

    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'other-card' }),
    ).toBe(true);
    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'observer' }),
    ).toBe(false);
  });

  it('uses canonical conditions arrays for trigger-source checks', () => {
    const card = mockCard({ gameCardId: 'observer' });
    const ability = mockAbility({
      conditions: [{ type: 'isSource' }],
    });

    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'observer' }),
    ).toBe(true);
    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'other-card' }),
    ).toBe(false);
  });

  it('widens delivery to other cards only for an explicit Attack End observer', () => {
    const card = mockCard({ gameCardId: 'observer' });
    const context = { ...mockContext, triggeringCardId: 'ally', attackerCardId: 'ally' };
    const ability = mockAbility({
      timing: 'onAttackEnd',
      conditions: [{ type: 'triggeringCardMatch', attackingPlayer: 'self' }],
    });

    expect(shouldTriggerAbility(card, ability, context)).toBe(true);
    expect(shouldTriggerAbility(card, { ...ability, timing: 'onAttack' }, context)).toBe(false);
    expect(
      shouldTriggerAbility(
        card,
        { ...ability, conditions: [...(ability.conditions ?? []), { type: 'isSource' }] },
        context,
      ),
    ).toBe(false);
  });

  it('treats canonical excludeSource action restrictions as observer intent', () => {
    const card = mockCard({ gameCardId: 'observer' });
    const ability = mockAbility({
      actions: [
        { type: 'reduceRequiredEnergy', target: 'self', restrictions: { excludeSource: true } },
      ],
    });

    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'other-card' }),
    ).toBe(true);
    expect(
      shouldTriggerAbility(card, ability, { ...mockContext, triggeringCardId: 'observer' }),
    ).toBe(false);
  });

  it('does not trigger a generic onSidelined ability when the card came from hand', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'hand',
      }),
    ).toBe(false);
  });

  it('allows onSidelined abilities that explicitly trigger from hand', () => {
    const card = mockCard();
    const ability = mockAbility({
      timing: 'onSidelined',
      conditions: [{ type: 'zoneCheck', checkProperty: 'previousZone', value: 'hand' }],
    });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'hand',
      }),
    ).toBe(true);
  });

  it('allows onSidelined abilities that explicitly use the fromHand trigger reason', () => {
    const card = mockCard();
    const ability = mockAbility({
      timing: 'onSidelined',
      conditions: [{ type: 'triggerReason', value: 'fromHand' }],
    });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'hand',
      }),
    ).toBe(true);
  });

  it('does not trigger a generic onSidelined ability when the card came from deck', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'deck',
      }),
    ).toBe(false);
  });

  it('does not trigger a generic onSidelined ability when the card came from life', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'life',
      }),
    ).toBe(false);
  });

  it('does not trigger a generic onSidelined ability when the card leaves sideline', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'sidelined',
        destinationZone: 'under',
      }),
    ).toBe(false);
  });

  it('allows onSidelined abilities that explicitly trigger when leaving sideline', () => {
    const card = mockCard();
    const ability = mockAbility({
      timing: 'onSidelined',
      conditions: [
        { type: 'zoneCheck', checkProperty: 'previousZone', value: 'sidelined' },
        { type: 'zoneCheck', checkProperty: 'destinationZone', value: 'hand' },
      ],
    });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'sidelined',
        destinationZone: 'hand',
      }),
    ).toBe(true);
  });

  it('does not trigger a generic onSidelined ability when the card came from resolution', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'resolution',
        destinationZone: 'sidelined',
      }),
    ).toBe(false);
  });

  it('still triggers a generic onSidelined ability when the card came from the field', () => {
    const card = mockCard();
    const ability = mockAbility({ timing: 'onSidelined' });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'frontLine',
      }),
    ).toBe(true);

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'test-card',
        previousZone: 'energyLine',
      }),
    ).toBe(true);
  });

  it('does not trigger source-gated onSidelined ability when moving from life or resolution to sideline', () => {
    const card = mockCard({ gameCardId: 'damage-trigger-card', name: 'SampleET' });
    const ability = mockAbility({
      id: 'sample-onSidelined',
      timing: 'onSidelined',
      conditions: [{ type: 'triggeringCardIsSource' }],
    });

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'damage-trigger-card',
        previousZone: 'life',
        destinationZone: 'sidelined',
      }),
    ).toBe(false);

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'damage-trigger-card',
        previousZone: 'resolution',
        destinationZone: 'sidelined',
      }),
    ).toBe(false);

    expect(
      shouldTriggerAbility(card, ability, {
        ...mockContext,
        triggeringCardId: 'damage-trigger-card',
        previousZone: 'frontLine',
        destinationZone: 'sidelined',
      }),
    ).toBe(true);
  });
});
