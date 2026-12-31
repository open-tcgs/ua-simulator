import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState, RequiredEnergyReductionScope } from '@core-types';
import { logger } from '@engine/utils';
import { evaluateCardPassives } from './evaluatePassiveEffects';
import { evaluateCrossCardEnergyReductions } from './evaluateCrossCardEnergyReductions';
import type { ReduceRequiredEnergyAction } from '../../../types/actions/reduceRequiredEnergy';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { getTurnPlayerId } from './getTurnPlayerId';
import { combineAttribute, evaluateAttributeRead } from '../../attributes/evaluation';
import { collectResolvedEnergyModifiers } from '../../attributes/resolvedFieldAttributes';

export const getEffectiveRequiredEnergy = (
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId?: string,
  requiredEnergyScope: RequiredEnergyReductionScope | 'field' = 'play',
  raidBaseCardId?: string,
): number => {
  const activeTurnPlayerId = turnPlayerId ?? getTurnPlayerId(G) ?? G.turnPlayerId;
  return evaluateAttributeRead(
    G,
    {
      attribute: 'requiredEnergy',
      cardId: card.gameCardId,
      scope: JSON.stringify([playerId, activeTurnPlayerId, requiredEnergyScope, raidBaseCardId]),
    },
    () =>
      evaluateRequiredEnergy(
        G,
        card,
        playerId,
        activeTurnPlayerId,
        requiredEnergyScope,
        raidBaseCardId,
      ),
  );
};

function evaluateRequiredEnergy(
  G: GameState,
  card: CardInstance,
  playerId: string,
  activeTurnPlayerId: string | undefined,
  requiredEnergyScope: RequiredEnergyReductionScope | 'field',
  raidBaseCardId?: string,
): number {
  const raidBase =
    requiredEnergyScope === 'raid' && raidBaseCardId
      ? findChosenRaidBase(G, playerId, raidBaseCardId)
      : undefined;
  const { energyReduction: selfReduction } = evaluateCardPassives(
    G,
    card,
    playerId,
    activeTurnPlayerId,
    (action) =>
      action.type === 'reduceRequiredEnergy' &&
      (requiredEnergyScope !== 'field' || (!action.appliesTo && !action.raidBase)) &&
      matchesChosenRaidBase(G, action, raidBase, playerId, card.gameCardId),
    requiredEnergyScope === 'field' ? 'play' : requiredEnergyScope,
  );

  const { energyReduction: crossCardReduction } = evaluateCrossCardEnergyReductions(
    G,
    card,
    playerId,
    activeTurnPlayerId,
    requiredEnergyScope,
    raidBaseCardId,
  );

  const { field: fieldReduction } = collectResolvedEnergyModifiers(G, card, 'modifyRequiredEnergy');

  const printed = resolveCardDefinition(card).requiredEnergy;
  const required = combineAttribute('requiredEnergy', printed, [
    -selfReduction,
    -crossCardReduction,
    -fieldReduction,
  ]);

  if (required !== printed) {
    logger.debug(
      `[COST] ${resolveCardDefinition(card).name} (${card.gameCardId}): printed ${printed}, effective ${required}`,
    );
  }

  return required;
}

function findChosenRaidBase(G: GameState, playerId: string, cardId: string) {
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine].find((base) => base?.gameCardId === cardId);
}

function matchesChosenRaidBase(
  G: GameState,
  action: ReduceRequiredEnergyAction,
  base: CardInstance | undefined,
  playerId: string,
  sourceCardId: string,
): boolean {
  if (!action.raidBaseRestrictions) return true;
  return (
    !!base &&
    matchesRestrictions(base, action.raidBaseRestrictions, {
      G,
      playerId,
      sourceCardId,
      skipProtectionCheck: true,
    })
  );
}
