import type { EffectAction, GameState } from '@core-types';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { getLiveRaidBase } from '../effectResolver/queries/getRaidStackPlayTargets';
import { appendSavedActionResult } from './saveActionResult';

// Snapshot the live link before stack splitting. Replacement offers can suspend
// the move, so only the attempt committing the departure publishes a result.
export function captureRaidBaseResult(
  G: GameState,
  action: EffectAction | undefined,
  cardId: string,
): (() => void) | undefined {
  if (!action || (action.type !== 'sideline' && action.type !== 'moveToZone')) return;
  const key = action.saveRaidBaseAs;
  const active = G.activeResolution;
  if (!key || !active) return;
  const base = getLiveRaidBase(G, cardId);
  if (!base?.gameCardId || base.visibility === 'private' || base.visibility === 'hidden') return;
  const baseId = base.gameCardId;
  const start = G.turnHistory.events.length;
  return () => {
    if (active !== G.activeResolution || findCardContainer(G, baseId)?.zone !== 'sidelined') return;
    const departed = G.turnHistory.events
      .slice(start)
      .some(
        (event) =>
          event.type === 'sidelined' &&
          event.cardId === cardId &&
          (event.from === 'frontLine' || event.from === 'energyLine'),
      );
    if (departed) appendSavedActionResult(G, key, baseId);
  };
}
