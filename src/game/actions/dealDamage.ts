import { DealDamageAction, GameState } from '@core-types';
import { selectLifeDamage, stageLifeDamage } from '../movement/life';
import { getFieldCharacterDamageDealer } from '../effectResolver/queries/getFieldCharacterDamageDealer';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { getOpponentField, getPlayerField } from '../effectResolver/queries';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';
import {
  applyDirectDamagePacket,
  beginDirectDamagePacket,
} from '../effectResolver/logic/damagePacket';
import { markAbilityUsed } from '../effectResolver/mutators/markAbilityUsed';
import { reviseResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import {
  getDamageLifeCards,
  getDamageLifeSelectionCount,
} from '../effectResolver/queries/damageLifeSelection';

export const dealDamageHandler = (
  G: GameState,
  action: DealDamageAction,
  _sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const count = action.count ?? 1;
  const field =
    action.target === 'self' ? getPlayerField(G, playerId) : getOpponentField(G, playerId);
  const damagedPlayerId = action.target === 'self' ? playerId : playerId === '0' ? '1' : '0';
  const resumed = resumeDirectDamagePacket(G, action, _sourceCardId, playerId);
  if (resumed !== undefined) return resumed;
  const packetResult = beginDirectDamagePacket(G, damagedPlayerId, count, {
    kind: 'ability',
    sourceCardId: _sourceCardId,
    playerId,
    initialCount: _lastCount,
    context: ctx?.triggerContext,
  });
  if (typeof packetResult !== 'number') return packetResult;
  const selection = promptForDamageLife(G, action, playerId);
  if (selection) return selection;
  const dealer = getFieldCharacterDamageDealer(G, playerId, _sourceCardId);
  const revealed = stageLifeDamage(
    G,
    field,
    selectLifeDamage(field, count, action.chosenTargets),
    damagedPlayerId,
    'ability',
    dealer,
  );
  revealed.forEach((card) =>
    triggerAbilities(
      G,
      'onTrigger',
      { playerId: damagedPlayerId, sourceCardId: card.gameCardId },
      ctx,
      [card],
      true,
    ),
  );

  return revealed.length;
};

function promptForDamageLife(
  G: GameState,
  action: DealDamageAction,
  playerId: string,
): ResolutionResult | undefined {
  const active = G.activeResolution;
  if (
    action.target === 'self' ||
    !active?.ability ||
    !G.pendingAbilities.length ||
    action.chosenTargets
  )
    return;
  const life = getDamageLifeCards(G, action, playerId);
  if (life.length <= getDamageLifeSelectionCount(G, action, playerId)) return;
  active.validTargets = life.map((card) => card.gameCardId);
  active.targets = [];
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId };
}

// eslint-disable-next-line complexity
function resumeDirectDamagePacket(
  G: GameState,
  action: DealDamageAction,
  sourceCardId: string,
  playerId: string,
): number | ResolutionResult | undefined {
  const packet = G.activeResolution?.pendingDamagePacket;
  if (
    !packet ||
    packet.kind !== 'direct' ||
    packet.status !== 'ready' ||
    packet.caller.kind !== 'ability' ||
    packet.caller.sourceCardId !== sourceCardId ||
    packet.caller.playerId !== playerId
  )
    return undefined;
  const selection = promptForDamageLife(G, action, playerId);
  if (selection) return selection;
  const removed = applyDirectDamagePacket(G, packet, action.chosenTargets);
  if (removed > 0 && packet.reservedProvider?.ability) {
    markAbilityUsed(G, packet.reservedProvider.ability, packet.recipientPlayerId);
  }
  G.activeResolution!.pendingDamagePacket = undefined;
  if (!packet.hadActiveResolution) G.activeResolution = undefined;
  return removed;
}
