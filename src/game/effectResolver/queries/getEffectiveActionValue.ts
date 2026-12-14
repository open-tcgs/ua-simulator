import { GameState } from '@core-types';
import { conditionsMet } from './conditions';
import { findCardById } from './findCardById';
import { resolveDynamicValue } from './resolveDynamicValue';
import { resolveDynamicCount } from './resolveDynamicCount';
import { TriggerContext } from '../types';
import { ValueAction } from './actionLike';

type EffectiveActionValue =
  | number
  | NonNullable<Extract<ValueAction, { type: 'gainKeyword' }>['keyword']>
  | Extract<ValueAction, { type: 'reducePlayCost' }>['reduction']
  | Extract<ValueAction, { type: 'playCard' }>['playState']
  | Extract<ValueAction, { type: 'switchState' }>['state']
  | undefined;

function getBaseActionValue(action: ValueAction): EffectiveActionValue {
  switch (action.type) {
    case 'gainKeyword':
      return action.keyword;
    case 'gainEnergyGeneration':
    case 'modifyBP':
    case 'modifyFrontLineLimit':
    case 'reduceRequiredEnergy':
      return action.amount;
    case 'playCard':
      return action.playState;
    case 'reducePlayCost':
      return action.reduction;
    case 'switchState':
      return action.state;
  }
}

function getMatchingConditionalValue(
  G: GameState,
  action: ValueAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): EffectiveActionValue {
  if (!('conditionalValue' in action) || !action.conditionalValue) {
    return undefined;
  }
  let matchedValue: EffectiveActionValue = undefined;
  for (const entry of action.conditionalValue) {
    if (conditionsMet(G, entry, sourceCardId, playerId, context)) {
      matchedValue = entry.value;
    }
  }
  return matchedValue;
}

function getLastMovedCardDynamicValue(G: GameState, action: ValueAction): number | undefined {
  if (action.type !== 'modifyBP' || action.dynamicValue?.source !== 'lastMovedCard') {
    return undefined;
  }
  const lastMovedCardId = G.activeResolution?.lastMovedCardId;
  if (!lastMovedCardId) {
    return undefined;
  }
  const card = findCardById(G, lastMovedCardId);
  if (!card) {
    return undefined;
  }
  return resolveDynamicValue(card, action.dynamicValue.attribute, action.dynamicValue.multiplier);
}

function getDynamicCountValue(
  G: GameState,
  action: ValueAction,
  playerId: string,
  sourceCardId: string,
): number | undefined {
  if (!('dynamicCount' in action) || !action.dynamicCount) {
    return undefined;
  }
  return resolveDynamicCount(G, playerId, action.dynamicCount, sourceCardId);
}

export function getEffectiveActionValue(
  G: GameState,
  action: ValueAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): EffectiveActionValue {
  const dynamicCountValue = getDynamicCountValue(G, action, playerId, sourceCardId);
  if (dynamicCountValue !== undefined) {
    return dynamicCountValue;
  }

  const lastMovedValue = getLastMovedCardDynamicValue(G, action);
  if (lastMovedValue !== undefined) {
    return lastMovedValue;
  }

  const conditionalValue = getMatchingConditionalValue(G, action, sourceCardId, playerId, context);
  if (conditionalValue !== undefined) {
    return conditionalValue;
  }

  return getBaseActionValue(action);
}
