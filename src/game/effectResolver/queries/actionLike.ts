import type { CardAbility, TopDeckAction } from '@core-types';

export type AbilityAction = CardAbility['actions'][number];
export type AbilityActionType = AbilityAction['type'];
export type QueryActionType = AbilityActionType | TopDeckAction['type'];
export type ActionConditions = AbilityAction['conditions'];

export type CanonicalAction = AbilityAction | TopDeckAction;

export type ActionByType<Type extends CanonicalAction['type']> = Extract<
  CanonicalAction,
  { type: Type }
>;

export type ActionWithField<
  Field extends PropertyKey,
  Action extends CanonicalAction = CanonicalAction,
> = Action extends CanonicalAction ? (Field extends keyof Action ? Action : never) : never;

export type ValueAction = Extract<
  AbilityAction,
  {
    type:
      | 'gainEnergyGeneration'
      | 'gainKeyword'
      | 'modifyBP'
      | 'modifyFrontLineLimit'
      | 'playCard'
      | 'reducePlayCost'
      | 'reduceRequiredEnergy'
      | 'switchState';
  }
>;

export type CountAction =
  | ActionWithField<'count'>
  | ActionWithField<'dynamicCount'>
  | ActionWithField<'conditionalCount'>;

export type RestrictionAction =
  | ActionWithField<'restrictions'>
  | ActionWithField<'conditionalRestrictions'>;

export type TargetAction = ActionWithField<'target'>;

export type GroupedTargetAction = TargetAction & ActionWithField<'targetGroups'>;

export type InteractiveAction = CanonicalAction;

export function hasActionField<Action extends CanonicalAction, Field extends PropertyKey>(
  action: Action,
  field: Field,
): action is Action & ActionWithField<Field> {
  return field in action;
}

export function withActionFields<Action extends CanonicalAction>(
  action: Action,
  updates: Partial<Action>,
): Action {
  return { ...action, ...updates };
}
