import { z } from 'zod';

/** Multiple replacement declarations have no supported precedence contract. */
export function validateNameReplacementCount(card: unknown, context: z.RefinementCtx): void {
  if (!card || typeof card !== 'object') return;
  const declared = 'abilities' in card && Array.isArray(card.abilities) ? card.abilities : [];
  const temporary =
    'tempAbilities' in card && Array.isArray(card.tempAbilities) ? card.tempAbilities : [];
  const replacements = [...declared, ...temporary].filter(
    (ability) =>
      ability &&
      typeof ability === 'object' &&
      'nameReplacement' in ability &&
      ability.nameReplacement !== undefined,
  );
  if (replacements.length > 1)
    context.addIssue({
      code: 'custom',
      path: ['abilities'],
      message:
        'A card supports at most one nameReplacement declaration; multiple replacement precedence is not supported',
    });
}
