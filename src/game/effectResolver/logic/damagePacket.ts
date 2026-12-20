import { INVALID_MOVE, matchesActiveResolutionDecisionToken } from '@core-types';
import type { CardInstance } from '../../atoms/runtimeCard';
import type { GameState } from '../../../types/gameState/state';
import type { ResolutionDecisionToken } from '../../../types/gameState/resolution/resolutionDecision';
import { selectLifeDamage, stageLifeDamage } from '../../movement/life';
import { getFieldCharacterDamageDealer } from '../queries/getFieldCharacterDamageDealer';
import { triggerAbilities } from './triggerAbility';
import { filterSuppressedLifeDamageTriggers } from './combat/lifeDamageTriggers';
import { getDamageReplacementProviders } from '../queries/damageReplacement';
import { findCardById, getPlayerField } from '../queries';
import { markAbilityUsed } from '../mutators/markAbilityUsed';
import { createResolutionDecision } from './resolutionDecision';
import type {
  DamagePacketCaller,
  PendingDamagePacket,
} from '../../../types/gameState/resolution/pendingDamagePacket';
import type { ResolutionResult } from '../types';

const USE_SUFFIX = ':use';
const DECLINE_SUFFIX = ':decline';
export type PacketChoiceResult = { initialCount: number };

function packetResumeCount(packet: PendingDamagePacket): number {
  return packet.caller.kind === 'ability' ? packet.caller.initialCount : 0;
}

function packetChoiceId(packetId: string, providerId: string, suffix: string): string {
  return `damage-packet:${packetId}:${providerId}${suffix}`;
}

function getPacketChoices(packet: PendingDamagePacket) {
  const provider = packet.providers[packet.providerIndex];
  if (!provider) return [];
  return [
    {
      id: packetChoiceId(packet.packetId, provider.sourceCardId, USE_SUFFIX),
      description: 'Use damage replacement',
      actions: [],
    },
    {
      id: packetChoiceId(packet.packetId, provider.sourceCardId, DECLINE_SUFFIX),
      description: 'Take normal damage',
      actions: [],
    },
  ];
}

function getPacketPlayer(packet: PendingDamagePacket): string {
  return packet.recipientPlayerId;
}

function setPacketPrompt(G: GameState, packet: PendingDamagePacket): ResolutionResult {
  const active =
    G.activeResolution ??
    (G.activeResolution = {
      playerId: packet.recipientPlayerId,
      phase: 'CHOOSING_BRANCH',
      resolutionDecision: createResolutionDecision(),
    });
  active.choices = getPacketChoices(packet);
  active.resolutionDecision ??= createResolutionDecision();
  active.playerId = getPacketPlayer(packet);
  packet.status = 'offered';
  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'pickAbilityChoice',
    playerId: packet.recipientPlayerId,
  };
}

function snapshotActiveResolution(G: GameState): PendingDamagePacket['originalActive'] {
  const active = G.activeResolution;
  if (!active) return undefined;
  return {
    phase: active.phase,
    playerId: active.playerId,
    choices: active.choices,
    selectedChoiceId: active.selectedChoiceId,
    selectedChoiceIds: active.selectedChoiceIds,
    choiceSelectionMode: active.choiceSelectionMode,
    choiceSelectionLimit: active.choiceSelectionLimit,
  };
}

export function beginDirectDamagePacket(
  G: GameState,
  recipientPlayerId: string,
  count: number,
  caller: Extract<DamagePacketCaller, { kind: 'ability' }>,
): number | ResolutionResult {
  return beginDamagePacket(G, 'direct', recipientPlayerId, count, caller);
}

export function beginCombatDamagePacket(
  G: GameState,
  kind: 'combatLife' | 'impact',
  recipientPlayerId: string,
  count: number,
  caller: Extract<DamagePacketCaller, { kind: 'combatLife' | 'impact' }>,
): number | ResolutionResult {
  return beginDamagePacket(G, kind, recipientPlayerId, count, caller);
}

function beginDamagePacket(
  G: GameState,
  kind: PendingDamagePacket['kind'],
  recipientPlayerId: string,
  count: number,
  caller: DamagePacketCaller,
): number | ResolutionResult {
  const providers = getDamageReplacementProviders(G, recipientPlayerId, count);
  if (providers.length === 0) return count;
  const packet: PendingDamagePacket = {
    packetId: createResolutionDecision().decisionId,
    kind,
    recipientPlayerId,
    originalCount: count,
    currentCount: count,
    providerIndex: 0,
    providers,
    caller,
    status: 'offered',
    hadActiveResolution: !!G.activeResolution,
    originalActive: snapshotActiveResolution(G),
  };
  (G.activeResolution ??= {}).pendingDamagePacket = packet;
  return setPacketPrompt(G, packet);
}

function providerIsStillEligible(G: GameState, packet: PendingDamagePacket): boolean {
  const provider = packet.providers[packet.providerIndex];
  if (!provider) return false;
  const card = findCardById(G, provider.sourceCardId);
  if (!card) return false;
  return getDamageReplacementProviders(G, packet.recipientPlayerId, packet.currentCount).some(
    (candidate) =>
      candidate.sourceCardId === provider.sourceCardId &&
      candidate.abilityId === provider.abilityId,
  );
}

// eslint-disable-next-line complexity
function restoreActiveResolution(G: GameState, packet: PendingDamagePacket): void {
  const active = G.activeResolution;
  if (!active) return;
  const original = packet.originalActive;
  active.phase = original?.phase;
  active.playerId =
    packet.caller.kind === 'ability'
      ? packet.caller.playerId
      : (original?.playerId ?? packet.recipientPlayerId);
  active.choices = original?.choices;
  active.selectedChoiceId = original?.selectedChoiceId;
  active.selectedChoiceIds = original?.selectedChoiceIds;
  active.choiceSelectionMode = original?.choiceSelectionMode as typeof active.choiceSelectionMode;
  active.choiceSelectionLimit = original?.choiceSelectionLimit;
}

function markAcceptedProvider(G: GameState, packet: PendingDamagePacket): void {
  const provider = packet.providers[packet.providerIndex];
  if (!provider?.ability) return;
  packet.reservedProvider = provider;
}

export function resolveDirectDamagePacketChoice(
  G: GameState,
  choiceId: string,
  expectedDecision?: ResolutionDecisionToken,
): PacketChoiceResult | ResolutionResult | typeof INVALID_MOVE {
  return resolveDamagePacketChoice(G, choiceId, expectedDecision, 'direct');
}

export function resolveDamagePacketChoice(
  G: GameState,
  choiceId: string,
  expectedDecision: ResolutionDecisionToken | undefined,
  kind: PendingDamagePacket['kind'],
): PacketChoiceResult | ResolutionResult | typeof INVALID_MOVE {
  const validated = validatePacketChoice(G, choiceId, expectedDecision);
  if (validated === INVALID_MOVE) return INVALID_MOVE;
  const { packet, useId } = validated;
  if (packet.kind !== kind) return INVALID_MOVE;

  if (choiceId === useId && providerIsStillEligible(G, packet)) {
    packet.currentCount = 1;
    markAcceptedProvider(G, packet);
    packet.status = 'ready';
    restoreActiveResolution(G, packet);
    return { initialCount: packetResumeCount(packet) } as PacketChoiceResult;
  }

  packet.providerIndex += 1;
  if (packet.currentCount >= 2 && packet.providerIndex < packet.providers.length) {
    return setPacketPrompt(G, packet);
  }
  packet.status = 'ready';
  restoreActiveResolution(G, packet);
  return { initialCount: packetResumeCount(packet) } as PacketChoiceResult;
}

function validatePacketChoice(
  G: GameState,
  choiceId: string,
  expectedDecision?: ResolutionDecisionToken,
):
  | {
      packet: PendingDamagePacket;
      provider: NonNullable<PendingDamagePacket['providers'][number]>;
      useId: string;
    }
  | typeof INVALID_MOVE {
  const active = G.activeResolution;
  const packet = active?.pendingDamagePacket;
  if (!packet || packet.status !== 'offered') return INVALID_MOVE;
  if (!matchesActiveResolutionDecisionToken(active, G.stage ?? '', expectedDecision))
    return INVALID_MOVE;
  const provider = packet.providers[packet.providerIndex];
  if (!provider) return INVALID_MOVE;
  const useId = packetChoiceId(packet.packetId, provider.sourceCardId, USE_SUFFIX);
  const declineId = packetChoiceId(packet.packetId, provider.sourceCardId, DECLINE_SUFFIX);
  if (choiceId !== useId && choiceId !== declineId) return INVALID_MOVE;
  return { packet, provider, useId };
}

export function applyDirectDamagePacket(
  G: GameState,
  packet: PendingDamagePacket,
  chosenTargets?: string[],
): number {
  const field = getPlayerField(G, packet.recipientPlayerId);
  const dealer =
    packet.caller.kind === 'ability'
      ? getFieldCharacterDamageDealer(G, packet.caller.playerId, packet.caller.sourceCardId)
      : undefined;
  const revealed = stageLifeDamage(
    G,
    field,
    selectLifeDamage(field, packet.currentCount, chosenTargets),
    packet.recipientPlayerId,
    'ability',
    dealer,
  );
  revealed.forEach((card: CardInstance) =>
    triggerAbilities(
      G,
      'onTrigger',
      { playerId: packet.recipientPlayerId, sourceCardId: card.gameCardId },
      packet.caller.kind === 'ability' && packet.caller.context
        ? { triggerContext: packet.caller.context }
        : undefined,
      [filterSuppressedLifeDamageTriggers(G, card)],
      true,
      { capturedLifeSource: true },
    ),
  );
  return revealed.length;
}

export function getReadyCombatDamagePacket(
  G: GameState,
  kind: 'combatLife' | 'impact',
  recipientPlayerId: string,
): PendingDamagePacket | undefined {
  const packet = G.activeResolution?.pendingDamagePacket;
  return packet?.kind === kind &&
    packet.status === 'ready' &&
    packet.recipientPlayerId === recipientPlayerId
    ? packet
    : undefined;
}

export function completeCombatDamagePacket(
  G: GameState,
  packet: PendingDamagePacket,
  removed: number,
): void {
  if (removed > 0 && packet.reservedProvider?.ability) {
    markAbilityUsed(G, packet.reservedProvider.ability, packet.recipientPlayerId);
  }
  if (G.activeResolution?.pendingDamagePacket === packet) {
    G.activeResolution.pendingDamagePacket = undefined;
    if (!packet.hadActiveResolution) G.activeResolution = undefined;
  }
}
