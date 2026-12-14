import type { ResolutionDecisionToken } from '@core-types';
import { nanoid } from 'nanoid';

/** Starts a durable decision instance. IDs are generated only by the resolver. */
export function createResolutionDecision(): ResolutionDecisionToken {
  return {
    decisionId: `resolution-${nanoid(12)}`,
    revision: 0,
  };
}

/** A changed prompt retains its instance identity but invalidates old callbacks. */
export function reviseResolutionDecision(
  current: ResolutionDecisionToken | undefined,
): ResolutionDecisionToken {
  if (!current) return createResolutionDecision();
  return { ...current, revision: current.revision + 1 };
}
