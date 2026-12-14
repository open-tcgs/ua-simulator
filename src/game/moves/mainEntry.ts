import type { GameState } from '@core-types';
import { triggerAbilities } from '../effectResolver';
import { getAllAbilities } from '../selectors/cardRuntime';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { setTurnPhase } from '../turnPhase';

type MainEntryAction = NonNullable<
  Extract<GameState['postResolutionAction'], { type: 'mainPhaseStart' }>['next']
>;

export function isOpeningMainWindow(G: GameState): boolean {
  return G.turnPhase === 'draw' || G.turnPhase === 'movement';
}

export function canOfferMainEntry(G: GameState, playerId: string): boolean {
  if (G.stage !== 'main' || !isOpeningMainWindow(G)) return false;
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine].some((card) =>
    getAllAbilities(card, G).some((ability) => ability.timing === 'onMainPhaseStart'),
  );
}

/** A valid first Main action waits for phase-entry triggers, then is revalidated. */
export function beginMainForAction(
  G: GameState,
  playerId: string,
  next?: MainEntryAction,
): boolean {
  if (!isOpeningMainWindow(G)) return false;
  setTurnPhase(G, 'main');
  triggerAbilities(
    G,
    'onMainPhaseStart',
    { playerId, turnPlayerId: playerId, phase: 'main' },
    [],
    true,
  );
  if (G.triggerBuffer.length === 0 && G.pendingAbilities.length === 0) return false;
  G.postResolutionAction = {
    type: 'mainPhaseStart',
    playerId,
    status: 'resolving',
    ...(next ? { next } : {}),
  };
  return true;
}
