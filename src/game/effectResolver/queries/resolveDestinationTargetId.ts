import { ActiveResolution, DestinationTarget } from '@core-types';

export function resolveDestinationTargetId(
  active: ActiveResolution | undefined,
  destinationTarget?: DestinationTarget,
  sourceCardId?: string,
): string | undefined {
  if (typeof destinationTarget === 'object') {
    return resolveSavedResultDestinationId(active, destinationTarget.resultKey);
  }

  const references = getDestinationReferences(active, sourceCardId);
  return references[destinationTarget ?? 'self'];
}

function getDestinationReferences(active: ActiveResolution | undefined, sourceCardId?: string) {
  return {
    causalSource: active?.context?.causeCardId,
    triggeringCard: active?.context?.triggeringCardId,
    lastChosen: active?.targets?.[0],
    lastMovedCard: active?.lastMovedCardId,
    self: sourceCardId,
    source: sourceCardId,
  };
}

function resolveSavedResultDestinationId(
  active: ActiveResolution | undefined,
  resultKey: string,
): string | undefined {
  const savedIds = active?.savedActionResults?.[resultKey];
  if (!savedIds || savedIds.length !== 1) return undefined;

  const [destinationId] = savedIds;
  return active?.consumedSavedActionResults?.[resultKey]?.includes(destinationId)
    ? undefined
    : destinationId;
}
