import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
import { logger } from '@engine/utils';
import { findCardContainer, type FindCardContainerResults } from './findCardContainer';
import { evaluateCardPassives } from './evaluatePassiveEffects';
import { getActiveBpStatModifierAmount } from '../passiveFieldEffects';
import {
  combineAttribute,
  evaluateAttributeRead,
  type AttributeRead,
} from '../../attributes/evaluation';
import { resolvedBpDelta } from '../../attributes/resolvedFieldAttributes';
import {
  getGameCardId,
  getTemporaryBp,
  isCardAbilitiesSuppressed,
} from '../../selectors/cardRuntime';

interface PowerBreakdown {
  printed: number | null;
  resolved: number;
  selfAura: number;
  fieldAura: number;
  legacyCycle?: readonly AttributeRead[];
}

export function getPower(
  card: CardInstance,
  G?: GameState,
  playerId?: string,
  turnPlayerId?: string,
): number {
  return evaluatePower(card, G, playerId, turnPlayerId);
}

export function getPowerBreakdown(
  card: CardInstance,
  G: GameState,
  playerId?: string,
  turnPlayerId?: string,
) {
  const breakdown: PowerBreakdown = {
    printed: resolveCardDefinition(card).power,
    resolved: 0,
    selfAura: 0,
    fieldAura: 0,
  };
  const value = evaluatePower(card, G, playerId, turnPlayerId, breakdown);
  return { ...breakdown, value };
}

function evaluatePower(
  card: CardInstance,
  G?: GameState,
  playerId?: string,
  turnPlayerId?: string,
  breakdown?: PowerBreakdown,
): number {
  const resolved = resolvedBpDelta(G, card);
  const basePower = (resolveCardDefinition(card).power ?? 0) + resolved;
  if (breakdown) breakdown.resolved = resolved;

  if (!G) {
    logSuppression(card, basePower, G);
    return basePower;
  }

  const container = findCardContainer(G, getGameCardId(card));
  const ownerId = container?.playerId ?? playerId;
  if (!ownerId) {
    return basePower;
  }

  const activeTurnPlayerId = getActiveTurnPlayerId(G, ownerId, turnPlayerId);

  if (!isEffectiveFieldZone(G, container)) return basePower;

  return evaluateAttributeRead(
    G,
    { attribute: 'bp', cardId: getGameCardId(card) },
    () => evaluateFieldPower(G, card, ownerId, activeTurnPlayerId, basePower, breakdown),
    // Preserve the reference's re-entry basis for mutually dependent BP
    // passives. This includes the opposing-field mirror characterized in #881.
    () => basePower,
    breakdown &&
      ((path) => {
        breakdown.legacyCycle ??= path;
      }),
  );
}

function evaluateFieldPower(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  turnPlayerId: string,
  basePower: number,
  breakdown?: PowerBreakdown,
): number {
  const { bpBonus } = evaluateCardPassives(G, card, ownerId, turnPlayerId, ['modifyBP']);
  const fieldBonus = getActiveBpStatModifierAmount(G, card, turnPlayerId);
  const finalPower = combineAttribute('bp', basePower, [bpBonus, fieldBonus]);
  if (breakdown) {
    breakdown.selfAura = bpBonus;
    breakdown.fieldAura = fieldBonus;
  }
  logSuppression(card, basePower, G);
  logPowerAudit(card, basePower, bpBonus + fieldBonus, finalPower);
  return finalPower;
}

function logSuppression(card: CardInstance, power: number, G?: GameState) {
  if (isCardAbilitiesSuppressed(card, G)) {
    logger.debug(`[BP] ${resolveCardDefinition(card).name} (${card.gameCardId}): Abilities suppressed. BP=${power}`);
  }
}

function isEffectiveFieldZone(G: GameState, container: FindCardContainerResults): boolean {
  if (!container) return false;
  if (container.zone === 'frontLine' || container.zone === 'energyLine') return true;
  // A card tucked under a unit that is on the field is not itself a field
  // character — its zone stays 'under' for targeting/combat — but it does
  // have an effective BP: field passives (modifyBP) and field bonuses
  // evaluate as if it were on its parent's zone. This keeps BP matching
  // (e.g. cardsUnderCount bpMin), UI, and combat in agreement without
  // persisting a derived snapshot on the instance (see #342).
  // Only one level of nesting is resolved: a card under a card that is
  // itself under another card is not found by findCardContainer, so it
  // falls back to base+temp BP.
  if (container.zone === 'under' && container.parentCardId) {
    const parentZone = findCardContainer(G, container.parentCardId)?.zone;
    return parentZone === 'frontLine' || parentZone === 'energyLine';
  }
  return false;
}

function logPowerAudit(card: CardInstance, base: number, bonus: number, final: number) {
  if (bonus !== 0 || getTemporaryBp(card) > 0) {
    logger.debug(
      `[BP] ${resolveCardDefinition(card).name} (${card.gameCardId}): ${base} (base+temp) + ${bonus} (passives) = ${final}`,
    );
  }
}

function getActiveTurnPlayerId(G: GameState, ownerId: string, turnPlayerId?: string): string {
  return (
    turnPlayerId ??
    G.combatState?.attackerId ??
    G.activeResolution?.turnPlayerId ??
    G.turnPlayerId ??
    G.activeResolution?.playerId ??
    ownerId
  );
}
