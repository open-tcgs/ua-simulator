import { resolveCardDefinition } from './selectors/cardDefinitionResolver';
import type { GameState } from '../types/gameState/state';
import type { Field } from '../types/gameState/field';
import type { CardInstance } from './atoms/runtimeCard';
import { hiddenCardBack } from './privateLookView';

function canReserve(card: CardInstance): boolean {
  return (
    !!card.cardsUnder?.some(canReserve) ||
    !!resolveCardDefinition(card).abilities?.some(
      (ability) =>
        'actions' in ability && ability.actions?.some((a) => a.type === 'reveal' && a.keepHidden),
    )
  );
}
function hasReservationSource(field: Field) {
  return [
    field.frontLine,
    field.energyLine,
    field.hand,
    field.deck,
    field.life,
    field.sidelined,
    field.removal,
  ].some((zone) => zone.some(canReserve));
}
export function isPrivateHandPick({ G }: { G: GameState }) {
  const active = G.activeResolution;
  const action = active?.ability?.actions[active.actionIndex ?? 0];
  return action?.type === 'reveal' && action.keepHidden === 1;
}
function reservationResultKey(active: NonNullable<GameState['activeResolution']>) {
  const reveal = active.ability?.actions.find((a) => a.type === 'reveal' && a.keepHidden === 1);
  return reveal?.type === 'reveal' ? reveal.saveResultAs : undefined;
}
function visibleHandIds(G: GameState, controller: string) {
  const active = G.activeResolution;
  if (!active || active.playerId !== controller || isPrivateHandPick({ G }))
    return new Set<string>();
  const key = reservationResultKey(active);
  if (key) return new Set(active.savedActionResults?.[key] ?? []);
  // Ordinary whole-hand follow-ups still display their legal candidates.
  return new Set(active.validTargets ?? []);
}
function getController(G: GameState, first: boolean) {
  return first ? (G.playerTwoId ?? '1') : (G.playerId ?? '0');
}
function needsMask(G: GameState, controller: string, first: boolean) {
  if (G.activeResolution?.playerId === controller && reservationResultKey(G.activeResolution))
    return true;
  return (
    G.resolution.some(canReserve) || hasReservationSource(first ? G.playerTwoField : G.playerField)
  );
}
export function redactHandReservation(G: GameState, viewer: string | null): GameState {
  let result = G;
  for (const key of ['playerField', 'playerTwoField'] as const) {
    const first = key === 'playerField';
    const controller = getController(G, first);
    if (viewer !== null && viewer !== controller) continue;
    const active = G.activeResolution;
    const privatePick = active?.playerId === controller && isPrivateHandPick({ G });
    if (!needsMask(G, controller, first)) continue;
    const visible = visibleHandIds(G, controller);
    const field = G[key];
    const hand = field.hand.map((card, i) =>
      visible.has(card.gameCardId) ? card : hiddenCardBack(i, 'hand'),
    );
    result = { ...result, [key]: { ...field, hand } };
    if (privatePick)
      result.activeResolution = {
        ...active!,
        targets: undefined,
        validTargets: undefined,
        selectedTargets: undefined,
      };
  }
  return result;
}
