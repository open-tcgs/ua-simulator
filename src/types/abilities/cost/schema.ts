import { z } from 'zod';
import { ApCostShape } from './ap';
import { DetachFromUnderCostShape } from './detachFromUnder';
import { DiscardRestrictionsCostShape } from './discardRestrictions';
import { DynamicSidelineCountCostShape } from './dynamicSidelineCount';
import { PlaceFromHandToSidelineCostShape } from './placeFromHandToSideline';
import { RemoveFromSidelineToRemovalCostShape } from './removeFromSidelineToRemoval';
import { RestingCostShape } from './resting';
import { RestTargetCostShape } from './restTarget';
import { ReturnToHandCostShape } from './returnToHand';
import { SidelineCountCostShape } from './sidelineCount';
import { SidelineSelfCostShape } from './sidelineSelf';
import { SidelineTargetCostShape } from './sidelineTarget';

export const AbilityCostSchema = z.object({
  ...ApCostShape,
  ...RestingCostShape,
  ...SidelineSelfCostShape,
  ...SidelineTargetCostShape,
  ...SidelineCountCostShape,
  ...DynamicSidelineCountCostShape,
  ...RemoveFromSidelineToRemovalCostShape,
  ...PlaceFromHandToSidelineCostShape,
  ...DiscardRestrictionsCostShape,
  ...ReturnToHandCostShape,
  ...RestTargetCostShape,
  ...DetachFromUnderCostShape,
});

export type AbilityCost = z.infer<typeof AbilityCostSchema>;
