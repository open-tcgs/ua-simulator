import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type { GameState } from '../../types/gameState/state';
import type { DeclareAffinityAction } from '../../types/actions/declareAffinity';
import type { ResolutionResult } from '../effectResolver/types';
import { collectDistinctAffinities } from '@engine/utils/cards';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';

export function declareAffinityHandler(
  G: GameState,
  action: DeclareAffinityAction,
  _sourceCardId: string,
  playerId: string,
): number | ResolutionResult {
  const active = G.activeResolution;
  if (!active) return 0;

  const field = getPlayerField(G, playerId);
  const affinities = collectDistinctAffinities(
    [...field.frontLine, ...field.energyLine].map((card) => resolveCardDefinition(card).affinities),
    action.tokenContains,
  );
  if (affinities.length === 0) return 0;

  active.scalarChoice = {
    resultKey: action.resultKey,
    options: affinities.map((_, index) => index + 1),
    affinityOptions: affinities,
  };
  return { status: 'WAITING_FOR_INPUT', stage: 'chooseScalar', playerId };
}
