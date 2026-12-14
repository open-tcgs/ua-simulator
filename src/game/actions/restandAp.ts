import { GameState, RestandApAction } from '@core-types';
import { getPlayerField } from '../effectResolver/queries';
import { isAbilityApReadyBlocked } from '../effectResolver/queries/isAbilityApReadyBlocked';
import { updateApAvailable } from '../atoms';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';

function getReadyableApIndices(G: GameState, playerId: string): number[] {
  if (isAbilityApReadyBlocked(G, playerId)) return [];
  const field = getPlayerField(G, playerId);
  return field.apLine
    .map((ap, index) => (ap.isUsed && ap.isAvailable ? index : -1))
    .filter((index) => index >= 0);
}

function getSelectionMin(action: RestandApAction): number {
  return action.selectionMin ?? 0;
}

function getSelectionMax(action: RestandApAction): number {
  return action.selectionMax ?? action.count ?? 1;
}

function shouldPromptForApSelection(action: RestandApAction): boolean {
  return (
    getSelectionMin(action) === 0 &&
    (action.selectionMin !== undefined || action.selectionMax !== undefined)
  );
}

function selectedApIndicesAreValid(
  selectedIndices: number[],
  validIndices: number[],
  action: RestandApAction,
): boolean {
  const validIndexSet = new Set(validIndices);
  const uniqueSelected = new Set(selectedIndices);
  return (
    uniqueSelected.size === selectedIndices.length &&
    selectedIndices.every((index) => validIndexSet.has(index)) &&
    selectedIndices.length >= getSelectionMin(action) &&
    selectedIndices.length <= getSelectionMax(action)
  );
}

function promptForApSelection(
  G: GameState,
  action: RestandApAction,
  playerId: string,
): ResolutionResult {
  const validIndices = getReadyableApIndices(G, playerId);
  if (G.activeResolution) {
    G.activeResolution.validApIndices = validIndices;
    G.activeResolution.selectedApIndices = undefined;
  }
  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'pickApTarget',
    playerId,
  };
}

function resolveSelectedApRestand(G: GameState, action: RestandApAction, playerId: string): number {
  const selectedIndices = G.activeResolution?.selectedApIndices ?? [];
  const validIndices = getReadyableApIndices(G, playerId);
  if (!selectedApIndicesAreValid(selectedIndices, validIndices, action)) {
    return 0;
  }

  const field = getPlayerField(G, playerId);
  for (const index of selectedIndices) {
    const ap = field.apLine[index];
    if (ap?.isUsed && ap.isAvailable) {
      ap.isUsed = false;
    }
  }
  if (G.activeResolution) {
    G.activeResolution.validApIndices = undefined;
    G.activeResolution.selectedApIndices = undefined;
  }
  updateApAvailable(field);
  return selectedIndices.length;
}

function resolveApRestand(G: GameState, action: RestandApAction, playerId: string): number {
  const field = getPlayerField(G, playerId);
  const requested = action.selectionMax ?? action.count ?? 1;
  let restood = 0;
  for (const ap of field.apLine) {
    if (ap.isUsed && ap.isAvailable && restood < requested) {
      ap.isUsed = false;
      restood++;
    }
  }
  updateApAvailable(field);
  return restood;
}

export const restandApHandler = (
  G: GameState,
  action: RestandApAction,
  _sourceCardId: string,
  playerId: string,
  _lastCount: number,
  _ctx?: ResolverContext,
): number | ResolutionResult => {
  if (getReadyableApIndices(G, playerId).length === 0) return 0;
  if (shouldPromptForApSelection(action) && !G.activeResolution?.selectedApIndices) {
    return promptForApSelection(G, action, playerId);
  }

  if (shouldPromptForApSelection(action)) {
    return resolveSelectedApRestand(G, action, playerId);
  }

  return resolveApRestand(G, action, playerId);
};
