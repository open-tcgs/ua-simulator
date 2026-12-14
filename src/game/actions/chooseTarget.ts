import { ChooseTargetAction } from '@core-types';

export function chooseTargetHandler(_G: unknown, action: ChooseTargetAction): number {
  return action.chosenTargets?.length ?? 0;
}
