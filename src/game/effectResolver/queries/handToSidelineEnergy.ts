import { optionalCardDefinition, resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { AbilityCost, CardInstance, CardRestrictions, GameState } from '@core-types';
import type { RequiredEnergyProfile } from '../../../types/card/requiredEnergyProfile';
import type { ResolutionResult } from '../types';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { matchesRestrictions } from './matchesRestrictions';
import { reviseResolutionDecision } from '../logic/resolutionDecision';

export function getHandToSidelineEnergyProfiles(
  G: GameState,
  card: CardInstance,
  playerId: string,
): RequiredEnergyProfile[] {
  const container = findCardContainer(G, card.gameCardId);
  if (container?.zone !== 'hand') return [];

  const metadata = resolveCardDefinition(card).handToSidelineRequiredEnergy;
  if (!metadata || container.playerId !== playerId) {
    return [{ requiredEnergy: resolveCardDefinition(card).requiredEnergy, color: resolveCardDefinition(card).color }];
  }

  return [{ requiredEnergy: resolveCardDefinition(card).requiredEnergy, color: resolveCardDefinition(card).color }, metadata.alternate];
}

export function getSelectedHandToSidelineProfile(
  G: GameState,
  cardId: string,
  playerId: string,
): RequiredEnergyProfile | undefined {
  const selected = G.activeResolution?.handToSidelineEnergyProfiles?.[cardId];
  if (selected) return selected;
  const card = findCardById(G, cardId);
  return card ? getHandToSidelineEnergyProfiles(G, card, playerId)[0] : undefined;
}

/** Candidate admission considers both profiles; payment confirmation supplies
 * the per-instance choice through activeResolution. */
export function matchesHandToSidelineRestrictions(
  G: GameState,
  card: CardInstance,
  restrictions: CardRestrictions | undefined,
  sourceCardId: string,
  playerId: string,
  { isAreaEffect }: { isAreaEffect?: boolean } = {},
): boolean {
  const context = { G, sourceCardId, playerId, isAreaEffect };
  const selected = G.activeResolution?.handToSidelineEnergyProfiles?.[card.gameCardId];
  if (!selected && !getOwnHandAlternate(G, card.gameCardId, playerId)) {
    return matchesRestrictions(card, restrictions, context);
  }
  const profiles = selected ? [selected] : getHandToSidelineEnergyProfiles(G, card, playerId);
  return profiles.some((profile) =>
    profileMatchesRestrictions(card, profile, restrictions, context),
  );
}

function profileMatchesRestrictions(
  card: CardInstance,
  profile: RequiredEnergyProfile,
  restrictions: CardRestrictions | undefined,
  context: { G: GameState; sourceCardId: string; playerId: string; isAreaEffect?: boolean },
): boolean {
  if (!matchesProfileColorAndEnergy(profile, restrictions)) return false;
  const profileCard = { ...card, requiredEnergy: profile.requiredEnergy, color: profile.color };
  if (restrictions?.anyOf?.length) {
    if (
      !matchesRestrictions(
        profileCard,
        withoutAnyOf(withoutProfileRestrictions(restrictions)),
        context,
      )
    )
      return false;
    return restrictions.anyOf.some((branch) =>
      profileMatchesRestrictions(card, profile, branch, context),
    );
  }
  return matchesRestrictions(profileCard, withoutProfileRestrictions(restrictions), context);
}

function matchesProfileColorAndEnergy(
  profile: RequiredEnergyProfile,
  restrictions: CardRestrictions | undefined,
): boolean {
  if (!restrictions) return true;
  if (restrictions.color) {
    const colors = Array.isArray(restrictions.color) ? restrictions.color : [restrictions.color];
    if (!colors.includes(profile.color)) return false;
  }
  if (restrictions.energyMin !== undefined && profile.requiredEnergy < restrictions.energyMin)
    return false;
  if (restrictions.energyMax !== undefined && profile.requiredEnergy > restrictions.energyMax)
    return false;
  return true;
}

function withoutProfileRestrictions(
  restrictions: CardRestrictions | undefined,
): CardRestrictions | undefined {
  return restrictions
    ? { ...restrictions, color: undefined, energyMin: undefined, energyMax: undefined }
    : undefined;
}

function withoutAnyOf(restrictions: CardRestrictions | undefined): CardRestrictions | undefined {
  if (!restrictions) return undefined;
  return { ...restrictions, anyOf: undefined };
}

function getSelectedIds(selectedCardId?: string | string[]): string[] {
  return Array.isArray(selectedCardId) ? selectedCardId : selectedCardId ? [selectedCardId] : [];
}

function getOwnHandAlternate(
  G: GameState,
  cardId: string,
  playerId: string,
): { card: CardInstance; alternate: RequiredEnergyProfile } | undefined {
  const card = findCardById(G, cardId);
  const container = card && findCardContainer(G, cardId);
  const alternate = optionalCardDefinition(card)?.handToSidelineRequiredEnergy?.alternate;
  if (
    !card ||
    !container ||
    container.zone !== 'hand' ||
    container.playerId !== playerId ||
    !alternate
  )
    return undefined;
  return { card, alternate };
}

function shouldPromptForProfile(
  G: GameState,
  card: CardInstance,
  alternate: RequiredEnergyProfile,
  restrictions: CardRestrictions | undefined,
  sourceCardId: string,
  playerId: string,
  groupEnergyMinimum: number | undefined,
): boolean {
  if (groupEnergyMinimum !== undefined) return true;
  const printed = { requiredEnergy: resolveCardDefinition(card).requiredEnergy, color: resolveCardDefinition(card).color };
  return (
    profileMatchesRestrictions(card, printed, restrictions, { G, sourceCardId, playerId }) !==
    profileMatchesRestrictions(card, alternate, restrictions, { G, sourceCardId, playerId })
  );
}

function getProfileDecisionCandidate(
  G: GameState,
  active: NonNullable<GameState['activeResolution']>,
  cardId: string,
  restrictions: CardRestrictions | undefined,
  sourceCardId: string,
  playerId: string,
  groupEnergyMinimum: number | undefined,
): { card: CardInstance; alternate: RequiredEnergyProfile } | undefined {
  if (active.handToSidelineEnergyProfiles?.[cardId]) return undefined;
  const candidate = getOwnHandAlternate(G, cardId, playerId);
  if (!candidate) return undefined;
  if (
    !shouldPromptForProfile(
      G,
      candidate.card,
      candidate.alternate,
      restrictions,
      sourceCardId,
      playerId,
      groupEnergyMinimum,
    )
  )
    return undefined;
  return candidate;
}

/** Pause only when the alternate profile can change this payment's outcome. */
export function prepareHandToSidelineEnergyDecision(
  G: GameState,
  cost: AbilityCost,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): ResolutionResult | undefined {
  if (!cost.placeFromHandToSideline && !cost.discardRestrictions) return;
  const active = G.activeResolution;
  if (!active || active.playerId !== playerId) return;
  if (active.pendingHandToSidelineEnergyDecision) {
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
  }
  const selectedIds = getSelectedIds(selectedCardId);
  const groupEnergyMinimum = cost.discardRestrictions?.selectionRequiredEnergyMin;
  for (const cardId of selectedIds) {
    const candidate = getProfileDecisionCandidate(
      G,
      active,
      cardId,
      cost.discardRestrictions,
      sourceCardId,
      playerId,
      groupEnergyMinimum,
    );
    if (!candidate) continue;
    const { alternate } = candidate;
    active.pendingHandToSidelineEnergyDecision = {
      cardId,
      actionIndex: active.actionIndex ?? 0,
      playerId,
      alternate,
    };
    active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
  }
}

function getValidDecisionCard(
  G: GameState,
  playerId: string,
):
  | {
      active: NonNullable<GameState['activeResolution']>;
      decision: NonNullable<
        NonNullable<GameState['activeResolution']>['pendingHandToSidelineEnergyDecision']
      >;
      card: CardInstance;
    }
  | undefined {
  const active = G.activeResolution;
  const decision = active?.pendingHandToSidelineEnergyDecision;
  if (!isCurrentDecision(active, decision, playerId)) return undefined;
  if (!active) return undefined;
  const card = findCardById(G, decision.cardId);
  if (!isOwnHandCard(G, card, decision.cardId, playerId)) return undefined;
  return { active, decision, card };
}

function isCurrentDecision(
  active: GameState['activeResolution'],
  decision:
    | NonNullable<NonNullable<GameState['activeResolution']>['pendingHandToSidelineEnergyDecision']>
    | undefined,
  playerId: string,
): decision is NonNullable<
  NonNullable<GameState['activeResolution']>['pendingHandToSidelineEnergyDecision']
> {
  return (
    !!active &&
    !!decision &&
    decision.playerId === playerId &&
    (active.actionIndex ?? 0) === decision.actionIndex
  );
}

function isOwnHandCard(
  G: GameState,
  card: CardInstance | null | undefined,
  cardId: string,
  playerId: string,
): card is CardInstance {
  const container = card && findCardContainer(G, cardId);
  return !!card && !!container && container.zone === 'hand' && container.playerId === playerId;
}

export function resolveHandToSidelineEnergyDecision(
  G: GameState,
  playerId: string,
  accept: boolean,
): boolean {
  const context = getValidDecisionCard(G, playerId);
  if (!context) return false;
  const { active, decision, card } = context;
  const profile = accept
    ? decision.alternate
    : { requiredEnergy: resolveCardDefinition(card).requiredEnergy, color: resolveCardDefinition(card).color };
  active.handToSidelineEnergyProfiles = {
    ...(active.handToSidelineEnergyProfiles ?? {}),
    [decision.cardId]: profile,
  };
  active.pendingHandToSidelineEnergyDecision = undefined;
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return true;
}
