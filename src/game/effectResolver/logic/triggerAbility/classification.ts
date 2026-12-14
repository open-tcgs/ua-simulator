import { CardAbility, CardInstance, EffectAction } from '@core-types';

export function isGetTrigger(ability: CardAbility): boolean {
  return ability.triggerType === 'get';
}

export function isDrawTrigger(ability: CardAbility): boolean {
  return ability.triggerType === 'draw';
}

export function isActiveTrigger(ability: CardAbility): boolean {
  return ability.triggerType === 'active';
}

export function getStandardGetTriggerActions(_card: CardInstance): EffectAction[] {
  return [
    {
      type: 'moveToZone',
      target: 'self',
      destinationZone: 'hand',
    },
  ];
}
