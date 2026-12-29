import { FieldCountSchema } from './counts/fieldCount';
import { z } from 'zod';

export const FINISH_CHOICE_SELECTION = 'finish-choice-selection';
const menuFieldCount = z.lazy(() =>
  FieldCountSchema.refine(
    ({ restrictions }) =>
      restrictions?.targetField === undefined || restrictions.targetField === 'self',
    {
      path: ['restrictions', 'targetField'],
      message: "Menu limits count only the controller's field",
    },
  ),
);

export const ChoiceCountShape = {
  minChoices: z.literal(0).optional(),
  maxChoices: z.union([z.literal(1), z.literal(2), menuFieldCount]).optional(),
  choiceCountUpgrade: z
    .strictObject({ resultKey: z.string().min(1), maxChoices: z.literal(2) })
    .optional(),
};

export function validChooserOverride(ability: object): boolean {
  if (!('selfChoosesIf' in ability) || !ability.selfChoosesIf) return true;
  return (
    'choices' in ability &&
    Array.isArray(ability.choices) &&
    ability.choices.length >= 2 &&
    ability.choices.every((choice) => choice.choicePlayer === 'opponent')
  );
}

export function hasChoiceCount(ability: object) {
  return (
    ('minChoices' in ability && ability.minChoices !== undefined) ||
    ('maxChoices' in ability && ability.maxChoices !== undefined) ||
    ('choiceCountUpgrade' in ability && ability.choiceCountUpgrade !== undefined)
  );
}

// The ability schema is recursive. This check runs after its fields have parsed.
export function validChoiceCount(ability: object): boolean {
  if (!hasChoiceCount(ability)) return true;
  if (
    !('minChoices' in ability) ||
    ability.minChoices !== 0 ||
    !('choices' in ability) ||
    !Array.isArray(ability.choices) ||
    !ability.choices.length
  )
    return false;
  if (ability.choices.some((choice) => choice.choicePlayer === 'opponent')) return false;
  const ids = ability.choices.map((choice) => choice.id);
  if (ids.includes(FINISH_CHOICE_SELECTION) || new Set(ids).size !== ids.length) return false;
  return validUpgrade(ability);
}

function validUpgrade(ability: object) {
  if (!('choiceCountUpgrade' in ability) || !ability.choiceCountUpgrade) return true;
  if ('maxChoices' in ability && ability.maxChoices !== undefined && ability.maxChoices !== 1)
    return false;
  if (!('resolveActionsBeforeChoice' in ability) || !ability.resolveActionsBeforeChoice)
    return false;
  if (!('actions' in ability) || !Array.isArray(ability.actions)) return false;
  const { resultKey } = ability.choiceCountUpgrade as { resultKey: string };
  const payments = ability.actions.filter((action) => action.saveResultAs === resultKey);
  if (payments.length !== 1) return false;
  const [action] = payments;
  return (
    action.type === 'sideline' &&
    action.target === 'choice' &&
    (action.count ?? 1) === 1 &&
    !action.dynamicCount &&
    action.restrictions?.zones?.length === 1 &&
    action.restrictions.zones[0] === 'hand' &&
    action.restrictions.targetField === 'self' &&
    action.restrictions.minSelection === 0 &&
    action.restrictions.maxSelection === 1
  );
}
