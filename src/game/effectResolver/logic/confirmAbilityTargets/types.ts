import { Stage } from '@core-types';
export type ConfirmAbilityTargetsResult =
  | { status: 'CONTINUE'; initialCount: number; playerId?: string }
  | { status: 'WAITING_FOR_INPUT'; stage: Stage; playerId: string; initialCount?: never }
  | { status: 'INVALID'; initialCount?: never; playerId?: string };
