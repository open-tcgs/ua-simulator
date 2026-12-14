import type { CardChoice, GameState, PendingAbility } from '@core-types';
import { FINISH_CHOICE_SELECTION } from '../../types/abilities/choiceCount';
import { reviseResolutionDecision } from './logic/resolutionDecision';
import type { ResolutionResult } from './types';

export const finishChoice = { id: FINISH_CHOICE_SELECTION, description: 'Finish choosing.' };

export function startOptionalMenu(
  G: GameState,
  pending: PendingAbility,
  validChoices: CardChoice[],
  currentCount: number,
): ResolutionResult {
  const active = G.activeResolution!;
  const { ability } = pending;
  const upgrade = ability.choiceCountUpgrade;
  const payment = upgrade && active.completedActionResults?.[upgrade.resultKey];
  const paid = payment?.kind === 'sideline' && payment.entries.length === 1;
  const max = paid && upgrade ? upgrade.maxChoices : (ability.maxChoices ?? 1);
  const selected = active.selectedChoiceIds ?? [];
  const remaining = validChoices.filter((c) => !selected.includes(c.id));
  active.choices = [
    ...remaining.map(({ id, description }) => ({ id, description })),
    { ...finishChoice },
  ];
  active.ability = ability;
  active.phase = 'CHOOSING_BRANCH';
  active.choiceSelectionLimit = Math.min(max, validChoices.length);
  active.selectedChoiceIds = selected;
  active.lastActionResultCount = currentCount;
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice', playerId: pending.playerId };
}
