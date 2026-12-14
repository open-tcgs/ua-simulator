import { z } from 'zod';
import { CardExistsConditionSchema } from '../rules/conditions/field/cardExists';
import { CanonicalActionBaseShape } from './base';

const fieldConditions = z.array(CardExistsConditionSchema).min(1);
export const SidelineInsteadSchema = z.strictObject({
  conditions: fieldConditions,
  with: z.literal('sideline'),
});
export const RemoveInsteadSchema = z.strictObject({
  conditions: fieldConditions,
  with: z.literal('remove'),
});

const supportedFields = new Set([
  ...Object.keys(CanonicalActionBaseShape),
  'type',
  'target',
  'restrictions',
  'replaceIf',
]);

function isSingleChoice(restrictions: unknown): boolean {
  return (
    typeof restrictions === 'object' &&
    restrictions !== null &&
    'maxSelection' in restrictions &&
    restrictions.maxSelection === 1
  );
}

/** A replacement inherits one target specification, never movement or result metadata. */
export function validateTargetReplacement(action: Record<string, unknown>, ctx: z.RefinementCtx) {
  if (!action.replaceIf) return;
  const supported = Object.keys(action).every(
    (key) =>
      supportedFields.has(key) ||
      (key === 'destinationZone' &&
        action.type === 'moveToZone' &&
        action.destinationZone === 'hand') ||
      (key === 'duration' && action.type === 'preventBlocking' && action.duration === 'turn'),
  );
  if (
    !supported ||
    action.target !== 'choice' ||
    !isSingleChoice(action.restrictions) ||
    action.isInteractive === false
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['replaceIf'],
      message:
        'Replacement requires an interactive choice with shared restrictions and no action-specific modifiers.',
    });
  }
}
