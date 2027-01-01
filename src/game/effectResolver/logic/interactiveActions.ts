import { InteractiveAction } from '../queries/actionLike';
import { isRaidStackPlayTarget } from '../../../types/actions/playCard';

const ALWAYS_INTERACTIVE_TYPES: string[] = [
  'raid',
  'declareAffinity',
  'moveLookedCards',
  'playLookedCards',
  'chooseLookedCardsDestination',
];

function isPlayActionType(type: string): boolean {
  return type === 'playCard';
}

const INTERACTIVE_TARGETS = ['choice', 'opponentChoice', 'opponentDecision'];

function isExcludedAction(action: InteractiveAction): boolean {
  const target = 'target' in action ? action.target : undefined;
  const restrictions = 'restrictions' in action ? action.restrictions : undefined;
  return restrictions?.name === 'AP' || target === 'lastChosen' || target === 'self';
}

function hasInteractiveTarget(action: InteractiveAction): boolean {
  const target = 'target' in action ? action.target : undefined;
  return !!target && INTERACTIVE_TARGETS.includes(target);
}

function isFixedRaidStackPlay(action: InteractiveAction): boolean {
  return action.type === 'playCard' && 'target' in action && isRaidStackPlayTarget(action.target);
}

/** Some actions pause for input without asking for a card target. */
export function actionNeedsResolution(action: InteractiveAction): boolean {
  return (
    action.type === 'chooseScalar' ||
    // Even automatic placement must retain named reveal results through the ability.
    action.type === 'lookAtTopDeck' ||
    action.type === 'playCard' ||
    isInteractiveAction(action) ||
    (action.type === 'moveToZone' &&
      'destinationZone' in action &&
      ['frontLine', 'energyLine', 'otherLine'].includes(String(action.destinationZone)))
  );
}

export function isInteractiveAction(action: InteractiveAction): boolean {
  if (isFixedRaidStackPlay(action)) return false;
  if (action.isInteractive !== undefined) return action.isInteractive;
  const { type } = action;

  if (isPlayActionType(type) || ALWAYS_INTERACTIVE_TYPES.includes(type)) return true;
  if (type === 'draw' && action.drawChoice) return true;
  if (type === 'placeRemainingLookedCards') return action.orderMode === 'chooseOrder';
  if (isExcludedAction(action)) return false;

  return hasInteractiveTarget(action);
}
