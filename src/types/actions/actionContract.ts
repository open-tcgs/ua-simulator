import { z } from 'zod';

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined;
}

function validateTargetIdentifier(action: unknown, context: z.RefinementCtx): void {
  const target = field(action, 'target');
  const requiredKey =
    target === 'targetGroup'
      ? 'targetGroup'
      : target === 'savedResult' || target === 'savedResultRemainder'
        ? 'resultKey'
        : undefined;
  if (!requiredKey) return;
  const identifier = field(action, requiredKey);
  if (typeof identifier !== 'string' || !identifier.trim()) {
    context.addIssue({
      code: 'custom',
      path: [requiredKey],
      message: `${target} requires a nonempty ${requiredKey} on an action that supports that target`,
    });
  }
}

function checkBounds(min: unknown, max: unknown, path: string[], context: z.RefinementCtx): void {
  if (typeof min === 'number' && typeof max === 'number' && min > max) {
    context.addIssue({
      code: 'custom',
      path,
      message: 'minSelection must not exceed maxSelection',
    });
  }
}

function validateSelectionBounds(action: unknown, context: z.RefinementCtx): void {
  const restrictions = field(action, 'restrictions');
  const actionMin = field(action, 'minSelection');
  const actionMax = field(action, 'maxSelection');
  const restrictionMin = field(restrictions, 'minSelection');
  const restrictionMax = field(restrictions, 'maxSelection');
  checkBounds(actionMin, actionMax, ['minSelection'], context);
  checkBounds(restrictionMin, restrictionMax, ['restrictions', 'minSelection'], context);
  // The picker prefers restriction min and action max. Check mixed-location
  // bounds too; individually valid objects can form an impossible range.
  checkBounds(
    restrictionMin ?? actionMin,
    actionMax ?? restrictionMax,
    restrictionMin === undefined ? ['minSelection'] : ['restrictions', 'minSelection'],
    context,
  );
}

/** Static authoring contracts shared by canonical actions, including nested actions.
 * These validate identifiers and declared bounds, not game-state-dependent legality.
 */
export function validateActionContract(action: unknown, context: z.RefinementCtx): void {
  validateTargetIdentifier(action, context);
  validateSelectionBounds(action, context);
}
