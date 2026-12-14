import { z } from 'zod';

/** Interactive targeting taxes can reserve a fixed positive number of hand cards. */
export function validTargetingTaxCount(cost: {
  sidelineCount?: number;
  dynamicSidelineCount?: unknown;
  placeFromHandToSideline?: boolean;
  discardRestrictions?: unknown;
}): boolean {
  if (cost.dynamicSidelineCount !== undefined) return false;
  const count = cost.sidelineCount;
  return (
    count === undefined ||
    (!!(cost.placeFromHandToSideline || cost.discardRestrictions) &&
      Number.isSafeInteger(count) &&
      count > 0)
  );
}

export const SidelineCountCostShape = {
  sidelineCount: z.number().optional(),
};
