import type { CardInstance, EffectAction, GameState, PendingAbility } from '@core-types';
import type { MoveToZoneAction } from '../../../types/actions/moveToZone';
import type { TriggerContext } from '../types';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getEffectiveCount } from './getEffectiveCount';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { matchesRestrictions } from './matchesRestrictions';
import { normalizeUnderCardRestrictions } from './underCardVisibility';
import { getTargetSelectionMinimum } from './targetSelectionMinimum';

type UnderMoveChoice = MoveToZoneAction & {
  sourceZone: 'under';
  target: 'choice' | 'opponentChoice';
};

export function isUnderMoveChoice(action: EffectAction): action is UnderMoveChoice {
  return (
    action.type === 'moveToZone' &&
    action.sourceZone === 'under' &&
    (action.target === 'choice' || action.target === 'opponentChoice')
  );
}

export function getUnderMoveSelectionBounds(
  G: GameState,
  action: UnderMoveChoice,
  {
    sourceCardId,
    playerId,
    context,
    ability,
  }: Pick<PendingAbility, 'sourceCardId' | 'playerId' | 'context'> &
    Partial<Pick<PendingAbility, 'ability'>>,
  candidateCount: number,
) {
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);
  const allowed = restrictions.allowedSelectionCounts;
  const explicitMin = restrictions.minSelection ?? action.minSelection;
  const explicitMax = restrictions.maxSelection ?? action.maxSelection;
  const effectiveCount = getEffectiveCount(G, action, sourceCardId, playerId);
  const defaultMax = effectiveCount === 'all' ? candidateCount : (effectiveCount ?? 1);
  if (allowed) {
    const counts = allowed.filter(
      (count) =>
        count >= (explicitMin ?? 0) && count <= Math.min(candidateCount, explicitMax ?? Infinity),
    );
    if (!counts.length) return undefined;
    return {
      minSelection: Math.min(...counts),
      maxSelection: Math.max(...counts),
      allowedSelectionCounts: counts,
    };
  }
  const minSelection = getTargetSelectionMinimum({ ...action, restrictions }, ability);
  const maxSelection = Math.min(candidateCount, explicitMax ?? defaultMax);
  return minSelection <= maxSelection ? { minSelection, maxSelection } : undefined;
}

export function matchesUnderMoveSelectionCount(
  bounds: ReturnType<typeof getUnderMoveSelectionBounds>,
  count: number,
): boolean {
  return (
    !!bounds &&
    count >= bounds.minSelection &&
    count <= bounds.maxSelection &&
    (bounds.allowedSelectionCounts?.includes(count) ?? true)
  );
}

export function areUnderMoveTargetsValid(
  G: GameState,
  action: UnderMoveChoice,
  targets: readonly string[],
  sourceCardId: string,
  playerId: string,
  context = G.activeResolution?.context,
): boolean {
  const valid = new Set(getValidTargetsForAction(G, action, playerId, sourceCardId, context));
  const bounds = getUnderMoveSelectionBounds(
    G,
    action,
    { sourceCardId, playerId, context, ability: G.activeResolution?.ability },
    valid.size,
  );
  return (
    matchesUnderMoveSelectionCount(bounds, targets.length) &&
    new Set(targets).size === targets.length &&
    targets.every((id) => valid.has(id))
  );
}

export function getUnderMoveHost(
  G: GameState,
  action: MoveToZoneAction,
  sourceCardId: string,
): CardInstance | undefined {
  const resolution = G.activeResolution;
  const hostId =
    action.target === 'lastChosen'
      ? (resolution?.targets?.at(-1) ?? resolution?.targetHistory?.at(-1)?.at(-1))
      : sourceCardId;
  return hostId ? (findCardById(G, hostId) ?? undefined) : undefined;
}

type UnderRestrictions = ReturnType<typeof getEffectiveRestrictions>;

function matchesAutomaticAttachment(
  G: GameState,
  card: CardInstance,
  host: CardInstance,
  restrictions: UnderRestrictions,
): boolean {
  const context = { G, sourceCardId: host.gameCardId };
  const normalized = normalizeUnderCardRestrictions(restrictions);
  if (
    matchesRestrictions(card, normalized, context) ||
    matchesRestrictions(card, restrictions, context)
  ) {
    return true;
  }

  // An earlier explicit reveal may have made a selected face-down card public.
  return (
    restrictions.visibility === 'hidden' &&
    card.visibility === 'public' &&
    (G.publicReveals ?? []).some(
      (reveal) => reveal.cardId === card.gameCardId && reveal.sourceCardId === host.gameCardId,
    ) &&
    matchesRestrictions(card, { ...normalized, visibility: 'public' }, context)
  );
}

function getPreferredRaidBase(
  G: GameState,
  host: CardInstance,
  action: MoveToZoneAction,
  restrictions: UnderRestrictions,
): string | undefined {
  const baseId = host.raidedCard;
  if (!baseId || (!action.detachBase && !restrictions.returnBaseToHand)) return undefined;
  if (!isBaseAtItsHostOrSideline(G, host.gameCardId, baseId, restrictions.returnBaseToHand)) {
    return undefined;
  }
  if (action.detachBase) return baseId;
  const base = findCardById(G, baseId);
  return base && matchesRestrictions(base, restrictions, { G, sourceCardId: host.gameCardId })
    ? baseId
    : undefined;
}

function isBaseAtItsHostOrSideline(
  G: GameState,
  hostId: string,
  baseId: string,
  returnBaseToHand?: boolean,
): boolean {
  const base = findCardContainer(G, baseId);
  if (!base) return false;
  if (base.parentCardId === hostId) return true;
  const host = findCardContainer(G, hostId);
  if (!host || base.zone !== 'sidelined' || base.playerId !== host.playerId) return false;
  // Returning a Raid top can split its base into the sideline before the leave-field effect.
  return host.zone === 'sidelined' || (returnBaseToHand === true && host.zone === 'hand');
}

/** Resolve the exact attachment IDs before committing any movement. */
export function resolveUnderMoveTargets(
  G: GameState,
  action: MoveToZoneAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  if (isUnderMoveChoice(action)) {
    const targets = action.chosenTargets ?? [];
    return areUnderMoveTargetsValid(G, action, targets, sourceCardId, playerId, context)
      ? targets
      : [];
  }
  return resolveAutomaticUnderMoveTargets(G, action, sourceCardId, playerId, context);
}

function resolveAutomaticUnderMoveTargets(
  G: GameState,
  action: MoveToZoneAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  const host = getUnderMoveHost(G, action, sourceCardId);
  if (!host) return [];
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);
  const count = getEffectiveCount(G, action, sourceCardId, playerId) ?? 1;
  const baseId = getPreferredRaidBase(G, host, action, restrictions);
  const attachments = action.detachBase
    ? []
    : (host.cardsUnder ?? [])
        .filter(
          (card) =>
            card.gameCardId !== baseId && matchesAutomaticAttachment(G, card, host, restrictions),
        )
        .map((card) => card.gameCardId)
        .reverse();
  const candidates = baseId ? [baseId, ...attachments] : attachments;
  return count === 'all' ? candidates : candidates.slice(0, count);
}
