import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { AbilityTiming, CardAbility, CardInstance, GameState } from '@core-types';
import { getPlayerField, getValidTargetsForAction, hasRaidTargets } from '../../queries';
import { isRaidPrerequisitesMet } from '../../queries/checkRaidPrerequisites';
import { settleFailedLifeRaid } from '../../../movement/movement';
import { recordPublicReveal } from '../../mutators/recordPublicReveal';
import { hasGrantedRaidTargetAbility } from '@engine/utils';
import { hasLifeRaidEnergy } from '../abilityMoves/raid/raidDecision';

/**
 * Result of a trigger pre-validation check.
 */
export type PreValidationResult = { valid: true } | { valid: false; handled: true };

/**
 * Type for trigger pre-validator functions.
 */
export type TriggerPreValidator = (
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
) => PreValidationResult;

function hasPendingLifeReveal(G: GameState, card: CardInstance, playerId: string): boolean {
  const active = G.activeResolution;
  return (
    active?.phase === 'AWAITING_OPTIONAL_CONFIRM' &&
    active.sourceCardId === card.gameCardId &&
    (G.publicReveals ?? []).some(
      (reveal) =>
        reveal.cardId === card.gameCardId &&
        reveal.playerId === playerId &&
        reveal.timing === 'onTrigger',
    )
  );
}

function returnFailedRaidTriggerToHand(G: GameState, card: CardInstance, playerId: string): void {
  const field = getPlayerField(G, playerId);

  // A revealed life card lives in the shared resolution zone. Record its owner
  // before moving it so findCardContainer can route the shared-zone card back
  // to that player's hand rather than defaulting to player 0.
  // The initial move already revealed an optional Life Raid before prompting.
  // Do not replay the reveal if the player takes time to choose Add to Hand.
  if (!hasPendingLifeReveal(G, card, playerId)) {
    recordPublicReveal(G, card.gameCardId, playerId, 'lifeDamage', 'onTrigger');
  }
  settleFailedLifeRaid(G, field, card);
}

/**
 * Validates the Raiding card's matching energy, including cards that also have
 * a numeric energy condition.
 */
function validateRaidEnergy(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
): PreValidationResult {
  const raidAction = ability.actions.find((a) => a.type === 'raid');
  if (!raidAction) return { valid: true };

  if (!isRaidPrerequisitesMet(G, card, playerId)) {
    returnFailedRaidTriggerToHand(G, card, playerId);
    return { valid: false, handled: true };
  }

  if (hasLifeRaidEnergy(G, card, playerId)) return { valid: true };

  // Explicit move to hand if energy check fails.
  returnFailedRaidTriggerToHand(G, card, playerId);
  return { valid: false, handled: true };
}

/**
 * Validates that mandatory raid has at least one legal target.
 */
function validateRaidTargets(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
): PreValidationResult {
  const raidAction = ability.actions.find((a) => a.type === 'raid');
  if (!raidAction) return { valid: true };

  // Mandatory Raid validation (only if not optional)
  if (ability.optional) return { valid: true };

  const validTargets =
    raidAction.target === 'choice'
      ? getValidTargetsForAction(G, raidAction, playerId, card.gameCardId)
      : (hasRaidTargets(getPlayerField(G, playerId), card, { G, playerId }) ?? []).map(
          (target) => target.gameCardId,
        );
  if (validTargets.length > 0) return { valid: true };
  if (hasTriggerRaidTargetReplacement(G, playerId, card)) return { valid: true };

  // Explicit move to hand if target validation fails.
  returnFailedRaidTriggerToHand(G, card, playerId);
  return { valid: false, handled: true };
}

function hasTriggerRaidTargetReplacement(
  G: GameState,
  playerId: string,
  raidCard: CardInstance,
): boolean {
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine].some(
    (targetCard) =>
      !targetCard.isRaided &&
      (resolveCardDefinition(targetCard).raidTargets?.length ?? 0) === 0 &&
      (resolveCardDefinition(targetCard).raidTargetRestrictions?.length ?? 0) === 0 &&
      hasGrantedRaidTargetAbility(targetCard, raidCard, { G, playerId, timing: 'onTrigger' }),
  );
}

/**
 * Registry of pre-validators by timing.
 * To add validation for a new timing, add an entry here.
 */
export const TRIGGER_PRE_VALIDATORS: Partial<Record<AbilityTiming, TriggerPreValidator[]>> = {
  onTrigger: [validateRaidEnergy, validateRaidTargets],
};

/**
 * Runs all pre-validators for the given timing. Short-circuits on first failure.
 */
export function runPreValidation(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
): PreValidationResult {
  const validators = TRIGGER_PRE_VALIDATORS[timing];
  if (!validators) return { valid: true };

  for (const validate of validators) {
    const result = validate(G, card, ability, playerId);
    if (!result.valid) return result;
  }

  return { valid: true };
}
