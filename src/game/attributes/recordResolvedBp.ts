import type { GameState } from '@core-types';
import type { ResolvedCardAttribute } from '../../types/gameState/fieldEffects/resolvedCardAttribute';

type BpRecord = Omit<
  Extract<ResolvedCardAttribute, { attribute: 'bp' }>,
  'type' | 'attribute' | 'clearedOnMove'
>;

export function recordResolvedBp(G: GameState, effect: BpRecord): void {
  G.fieldEffects.push({ type: 'resolvedCardAttribute', attribute: 'bp', ...effect });
}
