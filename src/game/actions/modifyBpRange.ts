import type { GameState } from '@core-types';
import type { ModifyBpRangeAction } from '../../types/actions/modifyBpRange';

// Continuous BP-range modifiers are evaluated at query time and never mutate
// field effects when encountered during action execution.
export const modifyBpRangeHandler = (_G: GameState, _action: ModifyBpRangeAction): number => 0;
