import type { GameState, TurnPhase } from '@core-types';

function resolveDecisionPhase(G: GameState): TurnPhase {
  if (G.postResolutionAction?.type === 'endTurn')
    return G.postResolutionAction.status === 'resolvingAttackPhaseEnd' ? 'attack' : 'end';
  if (G.postResolutionAction?.type === 'attackPhaseEnd') return 'attack';
  // Target/optional decision stages temporarily replace the combat stage.
  // A live attack still owns movement events produced by those decisions.
  return G.combatState?.attackerIndex != null || G.combatState?.attackerId != null
    ? 'attack'
    : 'main';
}

function resolveContinuationPhase(G: GameState): TurnPhase | undefined {
  const action = G.postResolutionAction;
  switch (action?.type) {
    case 'startReady':
    case 'openDrawWindow':
      return 'start';
    case 'mainPhaseStart':
      return 'main';
    case 'mainPhaseEnd':
      return action.status === 'resolvingAttackPhaseStart' ? 'attack' : 'main';
    case 'endTurn':
    case 'attackPhaseEnd':
      return resolveDecisionPhase(G);
    default:
      return undefined;
  }
}

export function resolveTurnPhase(G: GameState): TurnPhase {
  const continuationPhase = resolveContinuationPhase(G);
  if (continuationPhase) return continuationPhase;
  if (G.turnPhase !== undefined) return G.turnPhase === 'draw' ? 'start' : G.turnPhase;
  return resolveStagePhase(G);
}

function resolveStagePhase(G: GameState): TurnPhase {
  switch (G.stage) {
    case 'setup':
    case 'start':
    case 'movement':
    case 'main':
    case 'end':
      return G.stage;
    case 'combat':
    case 'block':
      return 'attack';
    case 'removeCardsFromHand':
      return 'end';
    default:
      return resolveDecisionPhase(G);
  }
}

/** Keep the old availability flags as projections for clients and legacy state readers. */
export function setTurnPhase(G: GameState, phase: NonNullable<GameState['turnPhase']>) {
  G.turnPhase = phase;
  G.turnHistory.canApDraw = phase === 'draw';
  G.turnHistory.canMoveCards = phase === 'draw' || phase === 'movement';
}

export function canUseDrawWindow(G: GameState): boolean {
  return G.turnPhase === undefined ? G.turnHistory.canApDraw : G.turnPhase === 'draw';
}

export function canUseMovementWindow(G: GameState): boolean {
  return G.turnPhase === undefined
    ? G.turnHistory.canMoveCards
    : G.turnPhase === 'movement' || G.turnPhase === 'draw';
}

/** Close the optional draw window while retaining the legacy movement allowance. */
export function closeDrawWindow(G: GameState) {
  if (G.turnPhase === 'draw') setTurnPhase(G, 'movement');
  else G.turnHistory.canApDraw = false;
}
