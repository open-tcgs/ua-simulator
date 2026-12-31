import { getPrintedAbilities, resolveCardDefinition } from '../../src/game/selectors/cardDefinitionResolver';
import { canStartNormalPlay } from '../../src/game/moves/main';
import { getNormalPlayOrigin } from '../../src/game/effectResolver/queries/normalPlayOrigin';
import { isPrivateHandPick } from '../../src/game/privateHandView';
import { canPayApDraw } from '../../src/game/moves/shared';
import { getAllAbilities } from '../../src/game/selectors/cardRuntime';
import type { Ctx } from 'boardgame.io';
import type {
  ActiveResolution,
  CardInstance as Card,
  CardsUnder,
  CombatResolutionPhase,
  Field,
  GameState,
  ResolutionDecisionToken,
  Stage,
} from '@core-types';
import { getActiveResolutionDecisionToken } from '@core-types';
import {
  canEnterFieldZone,
  canPlayCard,
  canSkipBlock,
  canViewerSeeCardUnderFace,
  getOpponentField,
  getPlayerField,
  getPower,
  getRequiredBlockerIdsForCurrentAttack,
  getValidTargetsForAction,
  hasAbleMustAttackIfAbleAttacker,
  hasRaidTargets,
  isLegalBlocker,
  isLegalSnipeTarget,
} from '../../src/game/effectResolver';
import { canActivateAbility } from '../../src/game/effectResolver/queries';
import { getDeckWindowDecisionOwnerId } from '../../src/game/effectResolver/deckWindow/ownership';
import { getSelectableTargets } from '../../src/game/effectResolver/deckWindow/selectableTargets';
import {
  isLegalAttacker,
  hasTemporaryCannotAttackEffect,
} from '../../src/game/effectResolver/logic/combat/queries';
import { canActivateEndOfCombatAbility } from '../../src/game/canActivateEndOfCombatAbility';
import {
  canDeclareSnipe,
  hasGrantedKeyword,
} from '../../src/game/effectResolver/queries/cardKeywords';
import type { ScenarioPlayerId, ScenarioViewer } from '../scenario/contracts';

export interface UnderCardSummary {
  gameCardId?: string;
  cardNumber?: string;
  name?: string;
  visibility: string;
  redacted?: true;
  cardsUnder: UnderCardSummary[];
}

export interface CardSummary {
  gameCardId: string;
  cardNumber: string;
  name: string;
  type: string;
  color: string;
  bp: number | null;
  requiredEnergy: number;
  apCost: number;
  restForDuration: number;
  isRaided: boolean;
  visibility: string;
  cardsUnder: UnderCardSummary[];
}

export interface PlayerBoardSummary {
  apAvailable: number;
  energyAvailable: number;
  frontLine: CardSummary[];
  energyLine: CardSummary[];
  handCount: number;
  hand?: CardSummary[];
  deckCount: number;
  deck?: CardSummary[];
  lifeCount: number;
  life?: CardSummary[];
  sidelined: CardSummary[];
  removal: CardSummary[];
}

export interface DecisionPrompt {
  hidden?: boolean;
  reason?: string;
  stage: string;
  decisionOwnerId: string;
  expectedDecision?: ResolutionDecisionToken;
  legalMoves: string[];
  details?: Record<string, unknown>;
}

export interface GetDecisionResult {
  scenarioId: string;
  stateId: number;
  viewer: ScenarioViewer;
  phase: string;
  stage: string;
  turn: number;
  turnPlayerId: string;
  decisionOwnerId: string;
  activePlayers: Record<string, string> | null;
  gameOver: unknown;
  resolutionDecisionToken?: ResolutionDecisionToken;
  pendingPlacementDecisionToken?: ResolutionDecisionToken;
  prompt: DecisionPrompt;
  boardSummary: {
    '0': PlayerBoardSummary;
    '1': PlayerBoardSummary;
  };
}

export interface GetDecisionInput {
  scenarioId: string;
  authoritativeState: GameState;
  viewerState: GameState;
  ctx: Ctx;
  stateId: number;
  viewer: ScenarioViewer;
}

const LIFE_TARGETING_PHASES = new Set<CombatResolutionPhase>([
  'LIFE_TARGETING',
  'UNBLOCKED_LIFE_TARGETING',
  'IMPACT_LIFE_TARGETING',
]);

function summarizeUnderCards(
  cards: CardsUnder[] | undefined,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioViewer,
): UnderCardSummary[] {
  return (cards ?? []).map((card) => {
    const canSee = viewer === 'developer' || canViewerSeeCardUnderFace(card, ownerId, viewer);
    const cardsUnder = summarizeUnderCards(card.cardsUnder, ownerId, viewer);
    if (!canSee) {
      return { visibility: card.visibility ?? 'hidden', redacted: true as const, cardsUnder };
    }
    return {
      gameCardId: card.gameCardId,
      cardNumber: card.cardNumber,
      name: resolveCardDefinition(card).name,
      visibility: card.visibility ?? 'public',
      cardsUnder,
    };
  });
}

function summarizeCard(
  G: GameState,
  card: Card,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioViewer,
): CardSummary {
  const bp = resolveCardDefinition(card).type === 'character' ? getPower(card, G, ownerId) : (resolveCardDefinition(card).power ?? null);
  return {
    gameCardId: card.gameCardId,
    cardNumber: card.cardNumber,
    name: resolveCardDefinition(card).name,
    type: resolveCardDefinition(card).type,
    color: resolveCardDefinition(card).color,
    bp,
    requiredEnergy: resolveCardDefinition(card).requiredEnergy ?? 0,
    apCost: resolveCardDefinition(card).apCost ?? 0,
    restForDuration: card.restForDuration ?? 0,
    isRaided: Boolean(card.isRaided),
    visibility: card.visibility ?? 'public',
    cardsUnder: summarizeUnderCards(card.cardsUnder, ownerId, viewer),
  };
}

function summarizePlayerBoard(
  G: GameState,
  field: Field,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioViewer,
): PlayerBoardSummary {
  const isDev = viewer === 'developer';
  const showHand = isDev || viewer === ownerId;
  const mapCards = (cards: Card[]) => cards.map((c) => summarizeCard(G, c, ownerId, viewer));

  return {
    apAvailable: field.apAvailable,
    energyAvailable: field.energyAvailable,
    frontLine: mapCards(field.frontLine),
    energyLine: mapCards(field.energyLine),
    handCount: field.hand.length,
    ...(showHand ? { hand: mapCards(field.hand) } : {}),
    deckCount: field.deck.length,
    ...(isDev ? { deck: mapCards(field.deck) } : {}),
    lifeCount: field.life.length,
    ...(isDev ? { life: mapCards(field.life) } : {}),
    sidelined: mapCards(field.sidelined),
    removal: mapCards(field.removal),
  };
}

function resolveStageOwnerFromCtx(ctx: Ctx, stage: string): string | undefined {
  const entries = Object.entries(ctx.activePlayers ?? {});
  const exact = entries.find(([, playerStage]) => playerStage === stage);
  if (exact) return exact[0];
  return entries.find(([, playerStage]) => playerStage !== 'idle')?.[0];
}

function resolveFallbackOwner(G: GameState, ctx: Ctx): string {
  if (G.activeResolution?.playerId) return G.activeResolution.playerId;
  if (G.pendingPlayCard?.playerId) return G.pendingPlayCard.playerId;
  if (G.pendingAbilities[0]?.playerId) return G.pendingAbilities[0].playerId;
  return ctx.currentPlayer;
}

const DIRECT_OWNER_STAGE = new Set(['block', 'orderTriggers', 'orderDeckCards', 'drawChoice']);

function resolveSpecialStageOwner(G: GameState, ctx: Ctx, stage: string): string | undefined {
  if (stage === 'block') {
    return resolveStageOwnerFromCtx(ctx, 'block') ?? (G.combatState.attackerId === '0' ? '1' : '0');
  }
  const fallback = resolveFallbackOwner(G, ctx);
  if (stage === 'orderTriggers') return G.triggerBufferPlayerId ?? fallback;
  if (stage === 'orderDeckCards') return getDeckWindowDecisionOwnerId(G, fallback);
  return G.activeResolution?.drawChoice?.decisionOwnerId;
}

export function resolveDecisionOwnerId(G: GameState, ctx: Ctx, stage: string): string {
  if (DIRECT_OWNER_STAGE.has(stage)) {
    const special = resolveSpecialStageOwner(G, ctx, stage);
    if (special) return special;
  }
  return resolveStageOwnerFromCtx(ctx, stage) ?? resolveFallbackOwner(G, ctx);
}

function isEligibleAttacker(
  G: GameState,
  card: Card,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
): boolean {
  if (resolveCardDefinition(card).type !== 'character' || !isLegalAttacker(G, card, playerId)) return false;
  if (zone === 'energyLine' && !hasGrantedKeyword(card, 'attackFromEnergyLine', G, playerId))
    return false;
  return !hasTemporaryCannotAttackEffect(G, card, playerId);
}

function collectZoneAttackers(
  G: GameState,
  cards: Card[],
  playerId: string,
  zone: 'frontLine' | 'energyLine',
) {
  return cards.flatMap((card, index) =>
    isEligibleAttacker(G, card, playerId, zone)
      ? [{ cardId: card.gameCardId, index, zone, canSnipe: canDeclareSnipe(card, G, playerId) }]
      : [],
  );
}

function listLegalAttackers(G: GameState, playerId: string) {
  const field = getPlayerField(G, playerId);
  return [
    ...collectZoneAttackers(G, field.frontLine, playerId, 'frontLine'),
    ...collectZoneAttackers(G, field.energyLine, playerId, 'energyLine'),
  ];
}

function findValidRaidBases(G: GameState, field: Field, playerId: string, card: Card): string[] {
  if (!resolveCardDefinition(card).keywords?.raid) return [];
  return hasRaidTargets(field, card, { G, playerId })
    .filter((base) => {
      const targetZone = field.frontLine.includes(base) ? 'frontLine' : 'energyLine';
      if (!canEnterFieldZone(G, card, playerId, targetZone)) return false;
      return canPlayCard(G, field, card, playerId, {
        sourceZone: 'hand',
        playAsRaid: true,
        raidBaseCardId: base.gameCardId,
      });
    })
    .map((base) => base.gameCardId);
}

function evaluateCardPlayability(
  G: GameState,
  field: Field,
  playerId: string,
  card: Card,
  zone: 'hand' | 'removal',
) {
  if (getNormalPlayOrigin(G, playerId, card.gameCardId) !== zone) return null;
  const canFront = canStartNormalPlay(G, field, card, playerId, 'frontLine', zone);
  const canEnergy = canStartNormalPlay(G, field, card, playerId, 'energyLine', zone);
  const raidBases = zone === 'hand' ? findValidRaidBases(G, field, playerId, card) : [];
  if (!canFront && !canEnergy && raidBases.length === 0) return null;
  return { cardId: card.gameCardId, sourceZone: zone, canFront, canEnergy, raidBases };
}

function listLegalPlays(G: GameState, playerId: string) {
  const field = getPlayerField(G, playerId);
  const handPlays = field.hand.map((c) => evaluateCardPlayability(G, field, playerId, c, 'hand'));
  const removalPlays = field.removal.map((c) =>
    evaluateCardPlayability(G, field, playerId, c, 'removal'),
  );
  return [...handPlays, ...removalPlays].filter((entry) => entry !== null);
}

function listLegalActivations(G: GameState, playerId: string) {
  const field = getPlayerField(G, playerId);
  const cards = [
    ...field.frontLine,
    ...field.energyLine,
    ...field.sidelined,
    ...field.removal,
    ...field.hand,
  ];
  const activations: Array<{ cardId: string; abilityId: string; description: string }> = [];

  for (const card of cards) {
    const abilities = getAllAbilities(card, G);
    for (const ability of abilities) {
      if (ability.timing !== 'activateMain') continue;
      if (!canActivateAbility(G, ability, card.gameCardId, playerId)) continue;
      activations.push({
        cardId: card.gameCardId,
        abilityId: ability.id,
        description: ability.description ?? '',
      });
    }
  }
  return activations;
}

function buildMainPrompt(G: GameState, playerId: string): DecisionPrompt {
  const legalPlays = listLegalPlays(G, playerId);
  const legalActivations = listLegalActivations(G, playerId);
  const legalAttackers = listLegalAttackers(G, playerId);
  const drawAvailable = canPayApDraw(G, playerId);
  const legalMoves = ['endMain', 'concede'];
  if (!hasAbleMustAttackIfAbleAttacker(G, playerId)) legalMoves.push('forceEndTurn');

  if (drawAvailable) legalMoves.push('payApDraw');
  if (legalPlays.some((p) => p.canFront)) legalMoves.push('playToFrontLine');
  if (legalPlays.some((p) => p.canEnergy)) legalMoves.push('playToEnergy');
  if (legalPlays.some((p) => p.raidBases.length > 0)) legalMoves.push('raidCard');
  if (legalActivations.length > 0) legalMoves.push('activateMainAbility');
  if (legalAttackers.length > 0) legalMoves.push('attack');
  if (G.turnHistory.canMoveCards) legalMoves.push('moveToFrontLine', 'moveToEnergyLine');

  return {
    stage: 'main',
    decisionOwnerId: playerId,
    legalMoves,
    details: {
      canPayApDraw: drawAvailable,
      canMoveCards: G.turnHistory.canMoveCards,
      legalPlays,
      legalActivations,
      legalAttackers,
    },
  };
}

function listLegalEndOfCombatAbilities(G: GameState, ctx: Ctx, playerId: string) {
  const field = getPlayerField(G, playerId);
  const out: Array<{ cardId: string; abilityId: string }> = [];
  for (const card of [...field.frontLine, ...field.energyLine]) {
    for (const ability of getPrintedAbilities(card)) {
      if (canActivateEndOfCombatAbility(G, ctx, card.gameCardId, playerId, ability.id)) {
        out.push({ cardId: card.gameCardId, abilityId: ability.id });
      }
    }
  }
  return out;
}

function buildSnipeTargetPrompt(G: GameState, playerId: string): DecisionPrompt {
  const opponentField = getOpponentField(G, playerId);
  const zone = G.combatState?.attackerZone ?? 'frontLine';
  const index = G.combatState?.attackerIndex ?? -1;
  const attacker = getPlayerField(G, playerId)[zone]?.[index];
  const legalSnipeIndices = opponentField.frontLine
    .map((target, idx) => ({ target, idx }))
    .filter(({ target }) => attacker && isLegalSnipeTarget(G, target, attacker, playerId))
    .map(({ idx }) => idx);

  return {
    stage: 'combat',
    decisionOwnerId: playerId,
    legalMoves: ['selectSnipeTarget', 'concede'],
    details: { phase: G.combatState?.phase ?? 'SNIPE_TARGETING', legalSnipeIndices },
  };
}

function buildLifeTargetPrompt(
  G: GameState,
  playerId: string,
  phase: CombatResolutionPhase | undefined,
): DecisionPrompt {
  const legalLifeIndices = getOpponentField(G, playerId).life.map((_, index) => index);
  return {
    stage: 'combat',
    decisionOwnerId: playerId,
    legalMoves: ['targetLife', 'concede'],
    details: { phase: phase ?? 'LIFE_TARGETING', legalLifeIndices },
  };
}

function buildCombatPrompt(G: GameState, ctx: Ctx, playerId: string): DecisionPrompt {
  const combatPhase = G.combatState.phase;
  const isLifeTarget =
    Boolean(combatPhase && LIFE_TARGETING_PHASES.has(combatPhase)) || Boolean(G.targetLife);
  if (isLifeTarget) return buildLifeTargetPrompt(G, playerId, combatPhase);
  if (combatPhase === 'SNIPE_TARGETING' || G.targetUnit) return buildSnipeTargetPrompt(G, playerId);

  const legalAttackers = listLegalAttackers(G, playerId);
  const canEndCombat = !hasAbleMustAttackIfAbleAttacker(G, playerId);
  const endOfCombatAbilities = listLegalEndOfCombatAbilities(G, ctx, playerId);
  const legalMoves = ['concede'];
  if (legalAttackers.length > 0) legalMoves.push('startAttack');
  if (legalAttackers.some((a) => a.canSnipe)) legalMoves.push('startSnipeAttack');
  if (canEndCombat) legalMoves.push('endCombat', 'forceEndTurn');
  if (endOfCombatAbilities.length > 0) legalMoves.push('activateEndOfCombatAbility');
  return {
    stage: 'combat',
    decisionOwnerId: playerId,
    legalMoves,
    details: { legalAttackers, canEndCombat, endOfCombatAbilities },
  };
}

function buildBlockPrompt(G: GameState, blockerPlayerId: string): DecisionPrompt {
  const field = getPlayerField(G, blockerPlayerId);
  const requiredIds = getRequiredBlockerIdsForCurrentAttack(G, blockerPlayerId);
  const legalBlockerIndices = field.frontLine
    .map((card, index) => ({ card, index }))
    .filter(
      ({ card }) =>
        isLegalBlocker(G, card, blockerPlayerId, G.combatState) &&
        (requiredIds.length === 0 || requiredIds.includes(card.gameCardId)),
    )
    .map(({ index }) => index);
  const allowSkip = canSkipBlock(G, blockerPlayerId);
  const legalMoves = ['concede'];
  if (legalBlockerIndices.length > 0) legalMoves.push('declareBlock');
  if (allowSkip) legalMoves.push('skipBlock');

  return {
    stage: 'block',
    decisionOwnerId: blockerPlayerId,
    legalMoves,
    details: { legalBlockerIndices, canSkipBlock: allowSkip },
  };
}

function computeValidTargetsForPrompt(
  G: GameState,
  active: ActiveResolution | undefined,
  decisionOwnerId: string,
): string[] {
  if (!active) return [];
  if (active.validTargets) return [...active.validTargets];
  if (isPrivateHandPick({ G })) return [];
  const action = active.ability?.actions?.[active.actionIndex ?? 0];
  if (!action) return [];
  return getValidTargetsForAction(
    G,
    action,
    active.playerId ?? decisionOwnerId,
    active.sourceCardId,
    active.context,
  );
}

function getBaseTargetMoves(G: GameState, actionType: string | undefined): string[] {
  if (actionType === 'raid') {
    return [
      'raidTarget',
      'pickAbilityTarget',
      'clearAbilityTargets',
      'confirmAbilityTargets',
      'concede',
    ];
  }
  if (actionType === 'lineMove') {
    return [
      'setLineMoveOutcome',
      'confirmLineMoveSelection',
      'pickAbilityTarget',
      'clearAbilityTargets',
      'concede',
    ];
  }
  if (G.pendingPlayCard && !G.pendingPlayCard.fromZone) {
    return [
      'selectTargetAndChoosePlacement',
      'pickAbilityTarget',
      'confirmAbilityTargets',
      'concede',
    ];
  }
  return ['pickAbilityTarget', 'clearAbilityTargets', 'confirmAbilityTargets', 'concede'];
}

function getTargetPromptMoves(
  G: GameState,
  active: ActiveResolution | undefined,
  actionType: string | undefined,
): string[] {
  const moves = getBaseTargetMoves(G, actionType);
  if (actionType === 'playCard' && active?.targets?.length) moves.push('selectAndPlayCard');
  if (active?.ability?.optional) moves.push('skipAbility');
  if (G.pendingPlayCard || G.pendingPrePlayEvent) moves.push('cancelPlay');
  return moves;
}

function getCurrentAction(active: ActiveResolution | undefined) {
  if (!active || !active.ability) return undefined;
  return active.ability.actions[active.actionIndex ?? 0];
}

function buildTargetDetails(
  G: GameState,
  active: ActiveResolution | undefined,
  actionType: string | null,
  validTargets: string[],
) {
  return {
    actionType,
    validTargets,
    selectedTargets: active?.targets ?? [],
    lineMoveOutcomes: active?.lineMoveOutcomes ?? [],
    pendingPrePlayEvent: G.pendingPrePlayEvent ?? null,
  };
}

function buildTargetPrompt(
  G: GameState,
  stage: Stage,
  decisionOwnerId: string,
  token: ResolutionDecisionToken | undefined,
): DecisionPrompt {
  const active = G.activeResolution;
  const validTargets = computeValidTargetsForPrompt(G, active, decisionOwnerId);
  if (stage === 'pickRaidTarget') {
    const legalMoves = ['raidTarget', 'declineRaidTrigger', 'concede'];
    if (G.pendingPlayCard) legalMoves.push('cancelPlay');
    return {
      stage,
      decisionOwnerId,
      expectedDecision: token,
      legalMoves,
      details: { validTargets, sourceCardId: active ? active.sourceCardId : null },
    };
  }
  const action = getCurrentAction(active);
  return {
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: getTargetPromptMoves(G, active, action?.type),
    details: buildTargetDetails(G, active, action ? action.type : null, validTargets),
  };
}

function extractDeckWindowActionHints(
  action: NonNullable<ActiveResolution['ability']>['actions'][number] | undefined,
) {
  if (!action) return {};
  return {
    destinationChoices: action.type === 'chooseLookedCardsDestination' ? action.choices : undefined,
    orderMode: 'orderMode' in action ? (action.orderMode ?? 'keep') : undefined,
    remainderDestination:
      action.type === 'placeRemainingLookedCards' ? action.destination : undefined,
  };
}

function mapDeckWindowMeta(
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string] | undefined,
) {
  if (!deckWindow) {
    return {
      visibility: null,
      sourceZone: null,
      deckOwnerId: null,
      cards: [],
      remainingCardIds: [],
      selectedCardIds: [],
    };
  }
  return {
    visibility: deckWindow.visibility,
    sourceZone: deckWindow.sourceZone,
    deckOwnerId: deckWindow.deckOwnerId,
    cards: deckWindow.cards.map((c) => ({
      gameCardId: c.gameCardId,
      cardNumber: c.cardNumber,
      name: resolveCardDefinition(c).name,
      type: resolveCardDefinition(c).type,
      power: resolveCardDefinition(c).power ?? null,
    })),
    remainingCardIds: deckWindow.remainingCardIds,
    selectedCardIds: deckWindow.selectedCardIds,
  };
}

function resolveLookId(
  active: ActiveResolution | undefined,
  action: NonNullable<ActiveResolution['ability']>['actions'][number] | undefined,
): string | undefined {
  if (action && 'lookId' in action) return action.lookId;
  return active?.activeDeckWindowId;
}

function summarizeDeckWindowDetails(
  G: GameState,
  active: ActiveResolution | undefined,
  decisionOwnerId: string,
  action: NonNullable<ActiveResolution['ability']>['actions'][number] | undefined,
) {
  const lookId = resolveLookId(active, action);
  const deckWindow = lookId && active?.deckWindows ? active.deckWindows[lookId] : undefined;
  const selectableTargets =
    active && action ? getSelectableTargets(G, active, [], decisionOwnerId, action) : [];
  return {
    lookId: lookId ?? null,
    actionType: action ? action.type : null,
    ...mapDeckWindowMeta(deckWindow),
    selectableTargets,
    ...extractDeckWindowActionHints(action),
  };
}

function buildDeckWindowPrompt(
  G: GameState,
  decisionOwnerId: string,
  token: ResolutionDecisionToken | undefined,
): DecisionPrompt {
  const active = G.activeResolution;
  const action = getCurrentAction(active);
  return {
    stage: 'orderDeckCards',
    decisionOwnerId,
    expectedDecision: token,
    legalMoves:
      action?.type === 'playLookedCards'
        ? ['resolveLookedCardPlay', 'concede']
        : ['orderCards', 'concede'],
    details: summarizeDeckWindowDetails(G, active, decisionOwnerId, action),
  };
}

function isAbilitySkippable(active: ActiveResolution | undefined): boolean {
  if (!active) return false;
  return Boolean(
    active.ability?.optional ||
    active.pendingBpReferenceDecision ||
    active.pendingHandToSidelineEnergyDecision,
  );
}

function buildResolveAbilitiesDetails(active: ActiveResolution | undefined) {
  if (!active) {
    return {
      abilityId: null,
      sourceCardId: null,
      pendingBpReferenceDecision: null,
      pendingHandToSidelineEnergyDecision: null,
    };
  }
  return {
    abilityId: active.ability ? active.ability.id : null,
    sourceCardId: active.sourceCardId,
    pendingBpReferenceDecision: active.pendingBpReferenceDecision ?? null,
    pendingHandToSidelineEnergyDecision: active.pendingHandToSidelineEnergyDecision ?? null,
  };
}

function buildResolveAbilitiesPrompt(
  G: GameState,
  decisionOwnerId: string,
  token: ResolutionDecisionToken | undefined,
  placementToken: ResolutionDecisionToken | undefined,
): DecisionPrompt {
  const active = G.activeResolution;
  if (G.pendingPlayCard && !active) {
    return {
      stage: 'resolveAbilities',
      decisionOwnerId,
      expectedDecision: placementToken,
      legalMoves: ['choosePlacement', 'cancelPlay', 'concede'],
      details: { pendingPlayCard: G.pendingPlayCard },
    };
  }
  const legalMoves = ['resolveNextAbility', 'concede'];
  if (isAbilitySkippable(active)) legalMoves.push('skipAbility');
  if (G.pendingPlayCard) legalMoves.push('cancelPlay');
  return {
    stage: 'resolveAbilities',
    decisionOwnerId,
    expectedDecision: token,
    legalMoves,
    details: buildResolveAbilitiesDetails(active),
  };
}

function buildOrderTriggersPrompt(G: GameState, decisionOwnerId: string): DecisionPrompt {
  if (G.triggerBuffer.length > 0) {
    const triggers = G.triggerBuffer
      .filter((t) => t.playerId === decisionOwnerId)
      .map((t, index) => ({
        index,
        sourceCardId: t.sourceCardId,
        abilityId: t.ability.id,
        timing: t.ability.timing,
        description: t.ability.description ?? '',
      }));
    return {
      stage: 'orderTriggers',
      decisionOwnerId,
      legalMoves: ['chooseTriggerOrder', 'concede'],
      details: { mode: 'triggerBuffer', triggers },
    };
  }
  const activeWindow = G.lifeTriggerWindows?.at(-1);
  return {
    stage: 'orderTriggers',
    decisionOwnerId,
    legalMoves: ['chooseTriggerOrder', 'concede'],
    details: {
      mode: 'lifeTriggerWindow',
      batchId: activeWindow?.id ?? null,
      groups: activeWindow?.unresolvedGroups ?? [],
    },
  };
}

function buildPickAbilityChoicePrompt(
  G: GameState,
  decisionOwnerId: string,
  token: ResolutionDecisionToken | undefined,
): DecisionPrompt {
  const active = G.activeResolution;
  const legalMoves = ['pickChoice'];
  if (active?.ability?.optional) legalMoves.push('skipAbility');
  if (G.pendingPlayCard) legalMoves.push('cancelPlay');
  legalMoves.push('concede');
  const details = active
    ? {
        choices: active.choices ?? [],
        choiceSelectionMode: active.choiceSelectionMode ?? null,
        triggerSubstitutionDecision: active.triggerSubstitutionDecision ?? null,
      }
    : { choices: [], choiceSelectionMode: null, triggerSubstitutionDecision: null };
  return {
    stage: 'pickAbilityChoice',
    decisionOwnerId,
    expectedDecision: token,
    legalMoves,
    details,
  };
}

type StagePromptArgs = {
  G: GameState;
  ctx: Ctx;
  stage: Stage;
  decisionOwnerId: string;
  token: ResolutionDecisionToken | undefined;
  placementToken: ResolutionDecisionToken | undefined;
};

const STAGE_PROMPT_BUILDERS: Partial<Record<Stage, (args: StagePromptArgs) => DecisionPrompt>> = {
  main: ({ G, decisionOwnerId }) => buildMainPrompt(G, decisionOwnerId),
  combat: ({ G, ctx, decisionOwnerId }) => buildCombatPrompt(G, ctx, decisionOwnerId),
  block: ({ G, decisionOwnerId }) => buildBlockPrompt(G, decisionOwnerId),
  end: ({ decisionOwnerId }) => ({
    stage: 'end',
    decisionOwnerId,
    legalMoves: ['endTurn', 'concede'],
  }),
  pickAbilityTarget: ({ G, stage, decisionOwnerId, token }) =>
    buildTargetPrompt(G, stage, decisionOwnerId, token),
  pickRaidTarget: ({ G, stage, decisionOwnerId, token }) =>
    buildTargetPrompt(G, stage, decisionOwnerId, token),
  pickAbilityChoice: ({ G, decisionOwnerId, token }) =>
    buildPickAbilityChoicePrompt(G, decisionOwnerId, token),
  orderDeckCards: ({ G, decisionOwnerId, token }) =>
    buildDeckWindowPrompt(G, decisionOwnerId, token),
  resolveAbilities: ({ G, decisionOwnerId, token, placementToken }) =>
    buildResolveAbilitiesPrompt(G, decisionOwnerId, token, placementToken),
  orderTriggers: ({ G, decisionOwnerId }) => buildOrderTriggersPrompt(G, decisionOwnerId),
  chooseScalar: ({ G, stage, decisionOwnerId, token }) => ({
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: ['submitScalarChoice', 'concede'],
    details: { scalarChoice: G.activeResolution?.scalarChoice ?? null },
  }),
  drawChoice: ({ G, stage, decisionOwnerId, token }) => ({
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: ['submitDrawChoice', 'concede'],
    details: { drawChoice: G.activeResolution?.drawChoice ?? null },
  }),
  pickApTarget: ({ G, stage, decisionOwnerId, token }) => ({
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: ['submitApSelection', 'confirmApRestand', 'concede'],
    details: { validApIndices: G.activeResolution?.validApIndices ?? [] },
  }),
  pickFieldReplacement: ({ G, stage, decisionOwnerId, token }) => ({
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: ['replaceCard', 'cancelReplacement', 'concede'],
    details: { validTargets: G.activeResolution?.validTargets ?? [] },
  }),
  pickMoveReplacement: ({ G, stage, decisionOwnerId, token }) => ({
    stage,
    decisionOwnerId,
    expectedDecision: token,
    legalMoves: ['acceptMoveReplacement', 'declineMoveReplacement', 'concede'],
    details: { pendingMoveReplacement: G.activeResolution?.pendingMoveReplacement ?? null },
  }),
  removeCardsFromHand: ({ G, stage, decisionOwnerId }) => ({
    stage,
    decisionOwnerId,
    legalMoves: ['removeCardFromHand', 'concede'],
    details: { handIds: getPlayerField(G, decisionOwnerId).hand.map((c) => c.gameCardId) },
  }),
};

function resolvePromptForViewer(args: StagePromptArgs, canSeePrompt: boolean): DecisionPrompt {
  if (!canSeePrompt) {
    return {
      hidden: true,
      reason: `Decision belongs to player '${args.decisionOwnerId}'.`,
      stage: args.stage,
      decisionOwnerId: args.decisionOwnerId,
      legalMoves: ['concede'],
    };
  }
  const builder = STAGE_PROMPT_BUILDERS[args.stage];
  return builder
    ? builder(args)
    : { stage: args.stage, decisionOwnerId: args.decisionOwnerId, legalMoves: ['concede'] };
}

function buildExposedTokens(
  canSeePrompt: boolean,
  activeToken: ResolutionDecisionToken | undefined,
  placementToken: ResolutionDecisionToken | undefined,
) {
  if (!canSeePrompt) return {};
  const exposed = activeToken ?? placementToken;
  return {
    ...(exposed ? { resolutionDecisionToken: exposed } : {}),
    ...(placementToken ? { pendingPlacementDecisionToken: placementToken } : {}),
  };
}

export function getDecisionSnapshot(input: GetDecisionInput): GetDecisionResult {
  const { scenarioId, authoritativeState, viewerState, ctx, stateId, viewer } = input;
  const effectiveG = viewer === 'developer' ? authoritativeState : viewerState;
  const stage = (authoritativeState.stage ?? 'main') as Stage;
  const decisionOwnerId = resolveDecisionOwnerId(authoritativeState, ctx, stage);
  const activeToken = getActiveResolutionDecisionToken(authoritativeState.activeResolution, stage);
  const placementToken = authoritativeState.pendingPlayCard?.resolutionDecision;
  const canSeePrompt = viewer === 'developer' || viewer === decisionOwnerId;

  const prompt = resolvePromptForViewer(
    {
      G: effectiveG,
      ctx,
      stage,
      decisionOwnerId,
      token: activeToken,
      placementToken,
    },
    canSeePrompt,
  );

  return {
    scenarioId,
    stateId,
    viewer,
    phase: ctx.phase ?? authoritativeState.phase,
    stage,
    turn: authoritativeState.turn,
    turnPlayerId: authoritativeState.turnPlayerId ?? ctx.currentPlayer ?? '0',
    decisionOwnerId,
    activePlayers: ctx.activePlayers ?? null,
    gameOver: ctx.gameover ?? false,
    ...buildExposedTokens(canSeePrompt, activeToken, placementToken),
    prompt,
    boardSummary: {
      '0': summarizePlayerBoard(effectiveG, effectiveG.playerField, '0', viewer),
      '1': summarizePlayerBoard(effectiveG, effectiveG.playerTwoField, '1', viewer),
    },
  };
}
