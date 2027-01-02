import type { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import type { EffectiveTypeMatchContext } from '../effectiveCardType';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import type { ProtectionOperationContext } from '@core-types';

/**
 * Core card matching logic context.
 * Used by matchesRestrictions and isTargetProtected to avoid circular dependencies.
 */
export type CardMatchContext = {
  G?: GameState;
  playerId?: string;
  /** Authoritative owner/controller of the card being matched, when known. */
  cardOwnerId?: string;
  /** Actual turn owner; playerId is the controller evaluating restrictions. */
  turnPlayerId?: string;
  sourceCardId?: string;
  raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
  chosenTargets?: string[];
  zone?: string;
  effectiveTypeUse?: EffectiveTypeMatchContext['use'];
  skipEffectiveType?: boolean;
  /** Play history includes both recorded and source-scoped types. */
  playedTypes?: readonly ReturnType<typeof resolveCardDefinition>['type'][];
  effectiveEnergy?: number;
  effectivePower?: number;
  effectiveName?: string;
  effectiveNameGuard?: ReadonlySet<string>;
  /** Live conditional aliases (additional names). Empty while a name replacement is active. */
  additionalNames?: readonly string[];
  /** Set when matching a recorded history snapshot, so live aliases are not re-derived. */
  recordedNames?: boolean;
  actionType?: string;
  isAreaEffect?: boolean;
  modifierAmount?: number;
  operationContext?: ProtectionOperationContext;
};

export type EvaluatorFn = (
  card: CardInstance,
  restrictions: CardRestrictions,
  context: CardMatchContext,
) => boolean;
