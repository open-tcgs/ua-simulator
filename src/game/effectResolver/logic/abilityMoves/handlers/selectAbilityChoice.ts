import {
  CardAbility,
  CardChoice,
  GameState,
  INVALID_MOVE,
  matchesActiveResolutionDecisionToken,
  ResolutionDecisionToken,
} from '@core-types';
import type { ResolutionResult } from '../../../types';
import { logger as debugLogger } from '@engine/utils';
import {
  CHOICE_CONVERSION_ACCEPT_ID,
  CHOICE_CONVERSION_DECLINE_ID,
} from '../../pendingAbility/phases/modalChoiceConversion';
import { reviseResolutionDecision } from '../../resolutionDecision';
import { buildSequentialChoiceChain } from '../../pendingAbility/choiceContinuation';
import { finalizeChoiceSelection } from '../abilityInputHandlers';
import { resolveDamagePacketChoice, type PacketChoiceResult } from '../../damagePacket';
import { finishChoice } from '../../../optionalMenu';
import { recordOptionalReadyChoice } from '../../../../moves/end';

function canSelectChoice(
  G: GameState,
  choiceId: string,
  expectedDecision?: ResolutionDecisionToken,
): boolean {
  const active = G.activeResolution;
  if (!active || (!active.ability && !active.pendingDamagePacket) || !active.choices) {
    return false;
  }

  if (!matchesActiveResolutionDecisionToken(active, G.stage ?? '', expectedDecision)) {
    return false;
  }

  // `activeResolution.choices` is the resolver's authoritative, currently
  // available subset. The registry ability can still contain a branch that
  // was filtered out by a replacement or a prior choice in this resolution.
  return active.choices.some((choice) => choice.id === choiceId);
}

function handleChoiceConversionSelection(
  active: NonNullable<GameState['activeResolution']>,
  choiceId: string,
): { initialCount: number } | typeof INVALID_MOVE {
  if (choiceId !== CHOICE_CONVERSION_ACCEPT_ID && choiceId !== CHOICE_CONVERSION_DECLINE_ID) {
    return INVALID_MOVE;
  }

  active.choiceSelectionMode =
    choiceId === CHOICE_CONVERSION_ACCEPT_ID
      ? 'choiceConversionAccepted'
      : 'choiceConversionDeclined';
  active.choices = undefined;
  active.phase = 'CHOOSING_BRANCH';

  if (active.resolutionDecision) {
    active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  }

  return { initialCount: active.lastActionResultCount || 0 };
}

// Packet choices intentionally share this native handler with ordinary choices.
// eslint-disable-next-line complexity
export function selectAbilityChoice(
  G: GameState,
  choiceId: string,
  expectedDecision?: ResolutionDecisionToken,
): PacketChoiceResult | ResolutionResult | typeof INVALID_MOVE {
  if (!canSelectChoice(G, choiceId, expectedDecision)) {
    return INVALID_MOVE;
  }

  const active = G.activeResolution!;
  const packetResult = selectDamagePacketChoice(G, choiceId, expectedDecision);
  if (packetResult !== undefined) return packetResult;
  if (active.choiceSelectionMode === 'awaitingChoiceConversion') {
    return handleChoiceConversionSelection(active, choiceId);
  }

  const ability = active.ability!;
  if (ability.minChoices === 0) return selectOptionalMenuChoice(G, ability, choiceId);
  const chosenBranch = ability.choices?.find((c) => c.id === choiceId);

  if (!chosenBranch) return INVALID_MOVE;

  if (ability.id.startsWith('system-optional-ready-')) {
    recordOptionalReadyChoice(G, active.sourceCardId!, choiceId);
  }

  if (active.choiceSelectionMode === 'chooseTwo') {
    return selectAdditionalAbilityChoice(G, ability, choiceId);
  }

  const departedChoice = activateDepartedBaseAbility(G, choiceId);
  if (departedChoice) return departedChoice;

  finalizeChoiceSelection(G, chosenBranch);

  debugLogger.debug(
    `[CHOICE] Manual selection complete: ${choiceId}. Actions queued: ${active.pendingActions?.length}`,
  );

  return { initialCount: active.lastActionResultCount || 0 };
}

function selectDamagePacketChoice(
  G: GameState,
  choiceId: string,
  expectedDecision?: ResolutionDecisionToken,
): PacketChoiceResult | ResolutionResult | typeof INVALID_MOVE | undefined {
  if (!G.activeResolution?.pendingDamagePacket) return undefined;
  return resolveDamagePacketChoice(
    G,
    choiceId,
    expectedDecision,
    G.activeResolution?.pendingDamagePacket?.kind ?? 'direct',
  );
}

function activateDepartedBaseAbility(
  G: GameState,
  choiceId: string,
): { initialCount: number } | undefined {
  const pending = G.pendingAbilities[0];
  const marker = pending?.departedBaseAbilityChoices;
  const selected = marker?.candidates.find((candidate) => candidate.id === choiceId);
  if (!pending || !marker || !selected) return undefined;

  const activatedAbility: CardAbility = {
    ...selected,
    id: selected.id,
    actions: selected.actions.map((action) => ({ ...action })),
  };
  const initialCount = G.activeResolution?.lastActionResultCount || 0;
  pending.ability = activatedAbility;
  pending.departedBaseAbilityChoices = undefined;
  pending.costPaid = false;
  pending.preambleChecked = false;
  pending.originalCost = activatedAbility.cost;
  G.activeResolution = undefined;
  return { initialCount };
}

function selectOptionalMenuChoice(
  G: GameState,
  ability: CardAbility,
  choiceId: string,
): { initialCount: number } | typeof INVALID_MOVE {
  const active = G.activeResolution!;
  const { selectedChoiceIds: selected, choiceSelectionLimit: limit } = active;
  if (!selected || !limit || !ability.choices) return INVALID_MOVE;
  if (selected.length >= limit) return INVALID_MOVE;
  const finished = choiceId === finishChoice.id;
  const ids = finished ? selected : [...selected, choiceId];
  // Bandai Q2473/Q2474: distinct options, resolved from the top down.
  const branches = ability.choices.filter((branch) => ids.includes(branch.id));
  if (branches.length !== ids.length) return INVALID_MOVE;
  if (!finished && ids.length < limit) return continueChoiceSelection(active, choiceId, ids);
  finalizeChoiceSelection(G, buildOptionalMenuBranch(branches));
  return { initialCount: active.lastActionResultCount ?? 0 };
}

function buildOptionalMenuBranch(branches: CardChoice[]): CardChoice {
  return branches.length ? buildMultiChoiceBranch(branches) : { ...finishChoice, actions: [] };
}

function selectAdditionalAbilityChoice(
  G: GameState,
  ability: CardAbility,
  choiceId: string,
): { initialCount: number } | typeof INVALID_MOVE {
  const active = G.activeResolution!;
  const selectedChoiceIds = active.selectedChoiceIds ?? [];
  if (selectedChoiceIds.includes(choiceId)) return INVALID_MOVE;

  const nextSelectedChoiceIds = [...selectedChoiceIds, choiceId];
  if (needsAnotherChoice(active, nextSelectedChoiceIds))
    return continueChoiceSelection(active, choiceId, nextSelectedChoiceIds);

  const selectedBranches = getSelectedChoiceBranches(ability, nextSelectedChoiceIds);
  if (!selectedBranches) return INVALID_MOVE;

  finalizeChoiceSelection(G, buildMultiChoiceBranch(selectedBranches));
  debugLogger.debug(
    `[CHOICE] Manual choose-two selection complete: ${nextSelectedChoiceIds.join(', ')}. Actions queued: ${G.activeResolution?.pendingActions?.length}`,
  );

  return { initialCount: G.activeResolution?.lastActionResultCount || 0 };
}

function needsAnotherChoice(
  active: NonNullable<GameState['activeResolution']>,
  selectedChoiceIds: string[],
): boolean {
  return selectedChoiceIds.length < (active.choiceSelectionLimit ?? 2);
}

function continueChoiceSelection(
  active: NonNullable<GameState['activeResolution']>,
  choiceId: string,
  selectedChoiceIds: string[],
): { initialCount: number } {
  active.selectedChoiceIds = selectedChoiceIds;
  active.choices = active.choices?.filter((choice) => choice.id !== choiceId);
  if (active.resolutionDecision) {
    active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  }
  return { initialCount: active.lastActionResultCount || 0 };
}

function getSelectedChoiceBranches(
  ability: CardAbility,
  choiceIds: string[],
): CardChoice[] | undefined {
  const selectedBranches = choiceIds
    .map((id) => ability.choices?.find((choice) => choice.id === id))
    .filter((choice): choice is CardChoice => !!choice);

  return selectedBranches.length === choiceIds.length ? selectedBranches : undefined;
}

function buildMultiChoiceBranch(chosenBranches: CardChoice[]): CardChoice {
  const hasContinuation = chosenBranches.some((choice) => choice.choices?.length || choice.cost);
  if (hasContinuation) {
    return {
      ...buildSequentialChoiceChain(chosenBranches),
      id: chosenBranches.map((choice) => choice.id).join('+'),
      description: chosenBranches.map((choice) => choice.description).join(' + '),
    };
  }

  return {
    id: chosenBranches.map((choice) => choice.id).join('+'),
    description: chosenBranches.map((choice) => choice.description).join(' + '),
    actions: chosenBranches.flatMap((choice) => choice.actions),
    namedOPTsToMark: chosenBranches.flatMap((choice) => choice.namedOPTsToMark ?? []),
  };
}
