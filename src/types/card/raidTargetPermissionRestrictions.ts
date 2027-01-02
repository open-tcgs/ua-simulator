import { z } from 'zod';

/**
 * Restriction fields a \`raidTarget\` permission may use to describe the Raid
 * source. Each is evaluated by the normal card filter pipeline (or by the
 * permission's existing name/hasRaid checks). Selection, cost and other
 * non-filter fields are rejected during card validation.
 */
export const RAID_TARGET_PERMISSION_RESTRICTION_FIELDS = new Set([
  'name',
  'excludeName',
  'type',
  'color',
  'affinity',
  'affinityOtherThan',
  'notAffinity',
  'hasAnyAffinity',
  'hasRaid',
  'excludeRaid',
  'cardNumber',
  'cardId',
  'energyMin',
  'energyMax',
  'baseRequiredEnergyMin',
  'baseRequiredEnergyMax',
  'bpMin',
  'bpMax',
  'baseBpMin',
  'baseBpMax',
  'apMin',
  'apMax',
  'hasTriggerType',
  'excludeTriggerTypes',
  'hasAnyTrigger',
  'anyOf',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function checkRaidTargetRestrictions(
  restrictions: unknown,
  path: (string | number)[],
  context: z.RefinementCtx,
): void {
  if (!isRecord(restrictions)) return;
  for (const [key, value] of Object.entries(restrictions)) {
    if (value === undefined) continue;
    if (!RAID_TARGET_PERMISSION_RESTRICTION_FIELDS.has(key)) {
      context.addIssue({
        code: 'custom',
        path: [...path, key],
        message: 'raidTarget permission restrictions do not support "' + key + '"',
      });
      continue;
    }
    if (key === 'anyOf' && Array.isArray(value)) {
      value.forEach((branch, index) =>
        checkRaidTargetRestrictions(branch, [...path, 'anyOf', index], context),
      );
    }
  }
}

function walk(value: unknown, path: (string | number)[], context: z.RefinementCtx): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => walk(entry, [...path, index], context));
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === 'replacementEffect' && value.effectType === 'raidTarget') {
    checkRaidTargetRestrictions(value.restrictions, [...path, 'restrictions'], context);
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'restrictions' && value.type === 'replacementEffect' && value.effectType === 'raidTarget')
      continue;
    walk(child, [...path, key], context);
  }
}

/** Rejects raidTarget permission restrictions the Raid permission matcher cannot evaluate. */
export function validateRaidTargetPermissionRestrictions(
  card: unknown,
  context: z.RefinementCtx,
): void {
  if (!isRecord(card)) return;
  walk(card.abilities, ['abilities'], context);
  walk(card.tempAbilities, ['tempAbilities'], context);
}
