import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import {
  Card,
  CardAbility,
  CardInstance,
  CombatState,
  Field,
  FieldZone,
  GameState,
  Keyword,
  getActiveResolutionDecisionToken,
  LineMoveOutcome,
  ProtectedAction,
  RequiredEnergyReductionScope,
  ResolutionDecisionToken,
  Stage,
} from '@core-types';
import { nanoid } from 'nanoid';
import { SyntheticCardLoader, type ICardLoader } from './cardLoader';
import { testGame } from './testGame';
import { query as engineQuery } from '../effectResolver';
import {
  updateEnergyAvailable,
  calculateAvailableEnergy,
} from '../effectResolver/mutators/updateEnergyAvailable';
import {
  createTestCard,
  embeddedTestCard,
  createTestCombatState,
  createTestCtx,
  createTestGameState,
} from './builders';
import { createBoardgameIoDeckTestAdapter, DeckTestRuntimeAdapter } from './driver/runtimeAdapter';
import {
  ConfirmLineMoveSelectionArgs,
  IntegrationMoveResult,
  MatchState,
  PlayerId,
} from './driver/integrationMatch';

function getCanonicalPlayerField(G: GameState, playerId: '0' | '1'): Field {
  return playerId === '1' ? G.playerTwoField : G.playerField;
}

function getOpponentPlayerId(playerId: '0' | '1'): '0' | '1' {
  return playerId === '0' ? '1' : '0';
}

function isStageOpenForPlayer(storeState: MatchState, playerId: '0' | '1', stage: Stage): boolean {
  return storeState.G.stage === stage || storeState.ctx.activePlayers?.[playerId] === stage;
}

function buildUnsupportedWrapperGapError(methodName: string, guidance: string): Error {
  return new Error(
    `wrapper-gap: ${methodName} is not yet supported through the client-backed GameTestDriver; ${guidance}`,
  );
}

export class GameTestDriver {
  private _seed: GameState;
  private _runtime?: DeckTestRuntimeAdapter;
  private _seedDirty = true;
  private _hasStartedBehavior = false;
  private _activePlayer: '0' | '1' = '0';
  private _seedTurnPlayer: '0' | '1' = '0';

  constructor(
    private readonly loader: ICardLoader = new SyntheticCardLoader(),
    overrides?: Partial<GameState>,
    private readonly game = testGame,
  ) {
    const requestedTurnPlayer =
      (overrides?.turnPlayerId ?? overrides?.playerId) === '1' ? '1' : '0';
    this._seed = createTestGameState({
      stage: 'main',
      phase: 'play',
      setupComplete: true,
      ...overrides,
      playerId: '0',
      playerTwoId: '1',
      turnPlayerId: requestedTurnPlayer,
    });
    this._seed.activeResolution = undefined;
    this._seed.isResolving = false;
    this._activePlayer = requestedTurnPlayer;
    this._seedTurnPlayer = requestedTurnPlayer;
  }

  get G(): GameState {
    if (this._runtime && !this._seedDirty) {
      return this._runtime.getState(this._activePlayer);
    }
    return this._seed;
  }

  private getCurrentResolutionDecisionToken(
    playerId: '0' | '1',
  ): ResolutionDecisionToken | undefined {
    const state = this.getStoreState(playerId);
    const resolution = state.G.activeResolution;
    if (!resolution) return undefined;
    return getActiveResolutionDecisionToken(resolution, state.G.stage ?? '');
  }

  get ctx(): MatchState['ctx'] {
    if (this._runtime && !this._seedDirty) {
      return this._runtime.getCtx(this._activePlayer);
    }
    return createTestCtx({
      currentPlayer: this._activePlayer,
      turn: this._seed.turn || 1,
      playOrderPos: Number(this._activePlayer),
    });
  }

  getSeed(): GameState {
    return this._seed;
  }

  get runtime() {
    return this._runtime;
  }

  get hasStartedBehavior() {
    return this._hasStartedBehavior;
  }

  get activePlayer() {
    return this._activePlayer;
  }

  set activePlayer(playerId: string) {
    this._activePlayer = playerId === '1' ? '1' : '0';
  }

  getResolverPlayerId(fallback?: string): '0' | '1' {
    const candidate =
      fallback ??
      this.G.activeResolution?.playerId ??
      this.G.pendingPlayCard?.playerId ??
      this.G.pendingAbilities[0]?.playerId ??
      this._activePlayer;
    return candidate === '1' ? '1' : '0';
  }

  private markSeedDirty() {
    this._seedDirty = true;
  }

  private snapshotSeed(): GameState {
    return structuredClone(this._seed) as GameState;
  }

  /**
   * Integration setup reaches player 1 by ending player 0's seeded turn,
   * which performs player 1's ordinary draw. Synthetic card tests that start
   * directly on player 1 otherwise need to model an unrelated deck card.
   */
  private primeInitialPlayerOneDraw(): void {
    if (this._seedTurnPlayer !== '1') return;
    const field = getCanonicalPlayerField(this._seed, '1');
    if (field.deck.length > 0) return;
    field.deck.push(createTestCard({ gameCardId: `test-driver-initial-draw-${nanoid()}` }));
  }

  private createAddedCard(source: string | Partial<Card>, overrides?: Partial<Card>): Card {
    if (typeof source !== 'string') {
      return createTestCard({ ...source, ...overrides });
    }

    return createTestCard({ ...this.loader.loadCard(source), ...overrides });
  }

  private placeCardInZone(card: Card, zone: string, player: '0' | '1') {
    const field = getCanonicalPlayerField(this._seed, player);
    if (!(zone in field) || !Array.isArray(field[zone as keyof Field])) {
      throw new Error(`addCard: Invalid zone '${zone}'`);
    }
    (field[zone as keyof Field] as Card[]).push(card);
  }

  private ensureSetupAllowed() {
    if (this._hasStartedBehavior) {
      throw new Error(
        'GameTestDriver setup helpers are setup-only and cannot be called after behavior has started',
      );
    }
  }

  async apply(): Promise<void> {
    if (!this._runtime) {
      this.primeInitialPlayerOneDraw();
      this._runtime = await createBoardgameIoDeckTestAdapter(
        this.snapshotSeed(),
        this._seedTurnPlayer,
        this.game,
      );
      this._seedDirty = false;
      return;
    }

    if (!this._seedDirty) return;
    await this._runtime.applyState(this.snapshotSeed(), this._seedTurnPlayer);
    this._seedDirty = false;
  }

  private async ensureRuntime(): Promise<DeckTestRuntimeAdapter> {
    await this.apply();
    return this._runtime!;
  }

  private async beginBehavior(): Promise<DeckTestRuntimeAdapter> {
    this._hasStartedBehavior = true;
    const runtime = await this.ensureRuntime();
    return runtime;
  }

  private assertApplied(
    result: IntegrationMoveResult,
    methodName: string,
    detail?: string,
  ): IntegrationMoveResult {
    if (!result.applied) {
      const suffix = detail ? ` (${detail})` : '';
      throw new Error(`${methodName}${suffix} was illegal on the public client-backed move path`);
    }
    return result;
  }

  private getFieldIndex(
    cardId: string,
    zone: 'frontLine' | 'energyLine',
    player: '0' | '1',
  ): number {
    return this.field(player)[zone].findIndex((card) => card.gameCardId === cardId);
  }

  private resolveAttackIndex(
    cardId: string,
    player: '0' | '1',
  ): { index: number; zone: 'frontLine' | 'energyLine' } {
    const index = this.getFieldIndex(cardId, 'frontLine', player);
    if (index >= 0) {
      return { index, zone: 'frontLine' };
    }

    const energyIndex = this.getFieldIndex(cardId, 'energyLine', player);

    if (energyIndex >= 0) {
      return { index: energyIndex, zone: 'energyLine' };
    }

    throw buildUnsupportedWrapperGapError(
      `attack('${cardId}')`,
      'use a frontline attacker or migrate the scenario once a broader public attack selector exists',
    );
  }

  private resolveBlockerIndex(cardId: string, player: '0' | '1'): number {
    const index = this.getFieldIndex(cardId, 'frontLine', player);
    if (index === -1) {
      throw new Error(`declareBlock('${cardId}'): blocker not found in opponent frontLine`);
    }
    return index;
  }

  private resolveLifeIndex(lifeCard: string | number, player: '0' | '1'): number {
    if (typeof lifeCard === 'number') return lifeCard;
    const index = this.field(player).life.findIndex((card) => card.gameCardId === lifeCard);
    if (index === -1) {
      throw new Error(`targetLife('${lifeCard}'): life card not found for player ${player}`);
    }
    return index;
  }

  setTurn(player: '0' | '1'): GameTestDriver {
    this.ensureSetupAllowed();
    this._seedTurnPlayer = player;
    this._activePlayer = player;
    this._seed.turnPlayerId = player;
    this.markSeedDirty();
    return this;
  }

  updateAvailableAp(player: '0' | '1', apAvailable: number = 3): GameTestDriver {
    this.ensureSetupAllowed();
    const field = getCanonicalPlayerField(this._seed, player);
    for (let i = 0; i < field.apLine.length; i++) {
      field.apLine[i].isAvailable = i < apAvailable;
      field.apLine[i].isUsed = false;
    }
    field.apAvailable = apAvailable;
    this.markSeedDirty();
    return this;
  }

  updateUsedAp(player: '0' | '1', apUsed: number = 3): GameTestDriver {
    this.ensureSetupAllowed();
    const field = getCanonicalPlayerField(this._seed, player);
    for (let i = 0; i <= apUsed; i++) {
      if (field.apLine[i]) {
        field.apLine[i].isUsed = true;
      }
    }
    this.markSeedDirty();
    return this;
  }

  addCard(
    source: string | Partial<Card>,
    opts?: {
      id?: string;
      zone?: string;
      player?: '0' | '1';
      overrides?: Partial<Card>;
    },
  ): string {
    this.ensureSetupAllowed();
    const card = this.createAddedCard(source, opts?.overrides);

    card.gameCardId = opts?.id ?? card.gameCardId ?? nanoid();

    if (opts?.zone) {
      this.placeCardInZone(card, opts.zone, opts.player ?? '0');
    }

    this.markSeedDirty();
    return card.gameCardId;
  }

  addEnergy(player: '0' | '1', count: number, color: Card['color'] = 'yellow'): GameTestDriver {
    this.ensureSetupAllowed();
    const field = getCanonicalPlayerField(this._seed, player);
    for (let i = 0; i < count; i++) {
      field.energyLine.push(
        createTestCard({
          gameCardId: `energy-${player}-${nanoid(4)}`,
          color,
          requiredEnergy: 99,
          energyGeneration: 1,
        }),
      );
    }
    field.energyAvailable = field.energyLine.reduce(
      (sum, c) => sum + (resolveCardDefinition(c).energyGeneration || 0),
      0,
    );
    this.markSeedDirty();
    return this;
  }

  setLife(player: '0' | '1', count: number): GameTestDriver {
    this.ensureSetupAllowed();
    const field = getCanonicalPlayerField(this._seed, player);
    field.life = [];
    for (let i = 0; i < count; i++) {
      field.life.push(createTestCard({ gameCardId: `life-${player}-${i + 1}` }));
    }
    this.markSeedDirty();
    return this;
  }

  setupCombat(overrides?: Partial<CombatState>): GameTestDriver {
    this.ensureSetupAllowed();
    this._seed.combatState = createTestCombatState(overrides);
    this.markSeedDirty();
    return this;
  }

  updateResources(player?: '0' | '1'): GameTestDriver {
    this.ensureSetupAllowed();
    const targetPlayerId = player ?? this._activePlayer;
    const field = getCanonicalPlayerField(this._seed, targetPlayerId);
    updateEnergyAvailable(this._seed, field, targetPlayerId);
    this.markSeedDirty();
    return this;
  }

  getPlayCost(cardId: string): { apCost: number; energyCost: number } {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`getPlayCost: card '${cardId}' not found`);
    return engineQuery.getEffectivePlayCost(this.G, card, this._activePlayer);
  }

  getRequiredEnergy(cardId: string, scope: RequiredEnergyReductionScope = 'play'): number {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`getRequiredEnergy: card '${cardId}' not found`);
    const ownerPlayerId =
      engineQuery.findCardContainer(this.G, cardId)?.playerId ?? this._activePlayer;
    return engineQuery.getEffectiveRequiredEnergy(
      this.G,
      card,
      ownerPlayerId,
      this.ctx.currentPlayer,
      scope,
    );
  }

  getPower(cardId: string): number {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`getPower: card '${cardId}' not found`);
    return engineQuery.getPower(card, this.G, undefined, this._activePlayer);
  }

  getImpactValue(cardId: string): number {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`getImpactValue: card '${cardId}' not found`);
    return engineQuery.getImpactValue(card, this.G, this._activePlayer);
  }

  getEffectiveKeywordValue(cardId: string, keyword: Keyword): number {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`getEffectiveKeywordValue: card '${cardId}' not found`);
    return engineQuery.getEffectiveMergedKeywordValue(
      card,
      keyword,
      this.G,
      this.ctx.currentPlayer,
    );
  }

  hasEffectiveKeyword(cardId: string, keyword: Keyword): boolean {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`hasEffectiveKeyword: card '${cardId}' not found`);
    return engineQuery.hasEffectiveKeyword(card, keyword, this.G, this._activePlayer);
  }

  findCard(cardId: string): Card | null {
    const card = engineQuery.findCardById(this.G, cardId) ?? this.findDeckCard(cardId)?.card;
    return card ? embeddedTestCard(card) : null;
  }

  private findDeckCard(cardId: string) {
    for (const player of ['0', '1'] as const) {
      const card = this.field(player).deck.find((candidate) => candidate.gameCardId === cardId);
      if (card) return { card, player };
    }
  }

  getCardLocation(cardId: string): { zone: string; player: string } | null {
    const result = engineQuery.findCardContainer(this.G, cardId);
    if (result) return { zone: result.zone, player: result.playerId };
    const deckCard = this.findDeckCard(cardId);
    return deckCard ? { zone: 'deck', player: deckCard.player } : null;
  }

  isInZone(cardId: string, zone: string, player?: '0' | '1'): boolean {
    const loc = this.getCardLocation(cardId);
    if (!loc) return false;
    if (player && loc.player !== player) return false;
    return loc.zone === zone;
  }

  field(player: '0' | '1' = '0'): Field {
    const field = getCanonicalPlayerField(this.G, player);
    if (!this._runtime || this._seedDirty) return field;
    // Deck assertions verify physical order. Player views remain available via getStoreState.
    return { ...field, deck: this._runtime.getDeck(player) };
  }

  get pending() {
    return this.G.pendingAbilities;
  }

  get resolution() {
    const visibleResolution = this.G.activeResolution;
    if (!this._runtime || this._seedDirty || !visibleResolution?.playerId) {
      return visibleResolution;
    }

    // Deck windows are private to the player resolving the ability. The test
    // driver can retain the turn player's view after a defender-owned trigger,
    // so resolution helpers must query the resolver's client state instead.
    return this._runtime.getState(this.getResolverPlayerId()).activeResolution;
  }

  getDeckWindow(lookId?: string) {
    const id = lookId || this.resolution?.activeDeckWindowId;
    if (!id) return undefined;
    const deckWindows = this.resolution?.deckWindows;
    if (!deckWindows) return undefined;
    const deckWindow = deckWindows[id];
    if (deckWindow) return deckWindow;
    if (lookId === 'look-1' && this.resolution?.activeDeckWindowId) {
      return deckWindows[this.resolution.activeDeckWindowId];
    }
    return undefined;
  }

  getDeckWindowCardIds(lookId?: string): string[] {
    return (this.getDeckWindow(lookId)?.cards || []).map((c: CardInstance) => c.gameCardId);
  }

  getStoreState(player?: '0' | '1'): MatchState {
    if (this._runtime && !this._seedDirty) {
      return this._runtime.getStoreState(player as PlayerId);
    }
    return {
      G: this._seed,
      ctx: this.ctx,
      _stateID: 0,
    } as MatchState;
  }

  get stage(): Stage | undefined {
    return this.G.stage;
  }

  getAvailableEnergy(player?: '0' | '1'): number {
    const targetPlayerId = player ?? this._activePlayer;
    const field = getCanonicalPlayerField(this.G, targetPlayerId);
    return calculateAvailableEnergy(this.G, field, targetPlayerId);
  }

  canAffordAbility(
    cost: NonNullable<CardAbility['cost']>,
    cardId: string,
    player?: '0' | '1',
  ): boolean {
    const targetPlayerId = player ?? this._activePlayer;
    return engineQuery.canAffordCost(this.G, cost, cardId, targetPlayerId);
  }

  canPlayCard(cardId: string, player: '0' | '1' = '0'): boolean {
    const card = this.findCard(cardId);
    const field = this.field(player);
    if (!card) return false;
    const sourceZone = (['hand', 'frontLine', 'energyLine', 'sidelined'] as const).find((zone) =>
      field[zone].some((zoneCard) => zoneCard.gameCardId === cardId),
    );
    return engineQuery.canPlayCard(this.G, field, card, player, { sourceZone });
  }

  async waitForStage(playerId: '0' | '1', stage: Stage, timeoutMs?: number): Promise<MatchState> {
    const runtime = await this.ensureRuntime();
    return runtime.waitForStage(playerId, stage, timeoutMs);
  }

  async waitForActivePlayerStage(
    playerId: '0' | '1',
    stage: Stage,
    timeoutMs?: number,
  ): Promise<MatchState> {
    const runtime = await this.ensureRuntime();
    return runtime.waitForActivePlayerStage(playerId, stage, timeoutMs);
  }

  async playCard(
    cardId: string,
    zone: 'frontLine' | 'energyLine',
    opts?: { ignoreCost?: boolean; sourceZone?: FieldZone },
  ): Promise<IntegrationMoveResult> {
    if (opts?.ignoreCost) {
      throw new Error(
        'playCard(..., { ignoreCost: true }) is not supported; seed AP/energy instead',
      );
    }
    if (opts?.sourceZone && opts.sourceZone !== 'hand' && opts.sourceZone !== 'removal') {
      throw buildUnsupportedWrapperGapError(
        `playCard('${cardId}')`,
        'only hand or authorized removal plays are supported through the public client-backed path',
      );
    }

    const runtime = await this.beginBehavior();
    const result =
      zone === 'frontLine'
        ? await runtime.playToFrontLine(cardId, this._activePlayer)
        : await runtime.playToEnergy(cardId, this._activePlayer);
    return this.assertApplied(result, `playCard('${cardId}', '${zone}')`);
  }

  async moveBetweenLines(
    cardId: string,
    to: 'frontLine' | 'energyLine',
    player?: '0' | '1',
  ): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const result = await runtime.moveBetweenLines(cardId, to, actingPlayer);
    return this.assertApplied(result, `moveBetweenLines('${cardId}', '${to}')`);
  }

  async payApDraw(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const result = await runtime.payApDraw(actingPlayer);
    return this.assertApplied(result, `payApDraw('${actingPlayer}')`);
  }

  async raidCard(
    handCardId: string,
    targetCardId: string,
    targetZone: 'frontLine' | 'energyLine',
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const result = await runtime.raidCard(
      { handCardId, targetCardId, targetZone },
      this._activePlayer,
    );
    return this.assertApplied(
      result,
      `raidCard('${handCardId}', '${targetCardId}', '${targetZone}')`,
    );
  }

  async endTurn(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const storeState = this.getStoreState(actingPlayer);
    const result = isStageOpenForPlayer(storeState, actingPlayer, 'end')
      ? await runtime.endTurn(actingPlayer)
      : await runtime.endMain(actingPlayer);
    return this.assertApplied(result, `endTurn('${actingPlayer}')`);
  }

  async endCombat(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const result = await runtime.endCombat(actingPlayer);
    return this.assertApplied(result, `endCombat('${actingPlayer}')`);
  }

  async advanceTurn(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const label = `advanceTurn('${actingPlayer}')`;
    await runtime.primeDeckForNextTurn(actingPlayer);
    let result: IntegrationMoveResult | undefined;
    let storeState = this.getStoreState(actingPlayer);

    if (isStageOpenForPlayer(storeState, actingPlayer, 'main')) {
      result = this.assertApplied(await runtime.endMain(actingPlayer), label);
      storeState = this.getStoreState(actingPlayer);
    }

    if (isStageOpenForPlayer(storeState, actingPlayer, 'combat')) {
      result = this.assertApplied(await runtime.endCombat(actingPlayer), label);
      storeState = this.getStoreState(actingPlayer);
    }

    if (isStageOpenForPlayer(storeState, actingPlayer, 'end')) {
      result = this.assertApplied(await runtime.endTurn(actingPlayer), label);
      this._activePlayer = getOpponentPlayerId(actingPlayer);
      return result;
    }

    if (result) {
      return result;
    }

    {
      throw new Error(
        `advanceTurn('${actingPlayer}') could not find a public turn-advance move from stage '${String(
          storeState.G.stage,
        )}' / activePlayers['${actingPlayer}']='${String(
          storeState.ctx.activePlayers?.[actingPlayer],
        )}'`,
      );
    }
  }

  async pickChoice(
    choiceId: string,
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.pickChoice(
      choiceId,
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `pickChoice('${choiceId}')`);
  }

  async submitScalarChoice(value: number, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.submitScalarChoice(
      value,
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `submitScalarChoice(${value})`);
  }

  async submitDrawChoice(count: number, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.submitDrawChoice(
      count,
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `submitDrawChoice(${count})`);
  }

  async submitApSelection(indices: number[], player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.submitApSelection(
      indices,
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `submitApSelection(${indices.join(',')})`);
  }

  async confirmApRestand(accept: boolean, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this.getResolverPlayerId();
    const result = await runtime.confirmApRestand(
      accept,
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `confirmApRestand(${accept})`);
  }

  async pickTarget(
    targetId: string,
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.pickAbilityTarget(
      targetId,
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `pickTarget('${targetId}')`);
  }

  async clearTargets(
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.clearAbilityTargets(
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'clearTargets()');
  }

  async pickTargets(targetIds: string[], player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    for (const targetId of targetIds) {
      const expectedDecision = this.getCurrentResolutionDecisionToken(actingPlayer);
      this.assertApplied(
        await runtime.pickAbilityTarget(targetId, actingPlayer, expectedDecision),
        `pickTargets(...)`,
        targetId,
      );
    }
    const confirmResult = await runtime.confirmAbilityTargets(
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(confirmResult, 'confirmAbilityTargets()');
  }

  async orderDeck(
    order: string[] = [],
    selectedIds: string[] = [],
    position: 'top' | 'bottom' = 'bottom',
    opts?: {
      destinationChoice?: string;
      splitOrder?: { top: string[]; bottom: string[] };
      player?: '0' | '1';
    },
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const result = await runtime.orderCards(
      {
        order,
        selectedIds,
        position,
        splitOrder: opts?.splitOrder,
        destinationChoice: opts?.destinationChoice,
      },
      opts?.player ?? this.getResolverPlayerId(),
    );
    return this.assertApplied(result, 'orderDeck()');
  }

  async chooseTriggerOrder(
    args: { order: number[] } | { batchId: string; groupId: string } | number[],
    player?: '0' | '1',
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const payload = Array.isArray(args) ? { order: args } : args;
    const result = await runtime.chooseTriggerOrder(payload, player ?? this.getResolverPlayerId());
    return this.assertApplied(result, 'chooseTriggerOrder()');
  }

  async resolveLookedCardPlay(
    lookId: string,
    selectedCardId: string,
    placement?: 'frontLine' | 'energyLine',
    opts?: {
      remainderOrder?: string[];
      player?: '0' | '1';
      playMode?: 'play' | 'raid';
      disposition?: 'play' | 'hand';
    },
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const result = await runtime.resolveLookedCardPlay(
      {
        lookId,
        selectedCardId,
        placement,
        remainderOrder: opts?.remainderOrder,
        playMode: opts?.playMode,
        disposition: opts?.disposition,
      },
      opts?.player ?? this.getResolverPlayerId(),
    );
    return this.assertApplied(
      result,
      `resolveLookedCardPlay('${lookId}', '${selectedCardId}', '${placement ?? 'none'}')`,
    );
  }

  async pickPlacement(
    placement: 'frontLine' | 'energyLine' = 'frontLine',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const playerId = this.getResolverPlayerId();
    const pendingDecision = this.getStoreState(playerId).G.pendingPlayCard?.resolutionDecision;
    const result = await runtime.choosePlacement(
      placement,
      playerId,
      expectedDecision ?? pendingDecision,
    );
    return this.assertApplied(result, `pickPlacement('${placement}')`);
  }

  async selectAndPlayCard(
    cardId: string,
    placement: 'frontLine' | 'energyLine' = 'frontLine',
    mode?: 'play' | 'raid',
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.selectAndPlayCard(
      cardId,
      placement,
      mode,
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `selectAndPlayCard('${cardId}', '${placement}')`);
  }

  async cancelPlacement(
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const playerId = this.getResolverPlayerId();
    const pendingDecision = this.getStoreState(playerId).G.pendingPlayCard?.resolutionDecision;
    const result = await runtime.cancelPlay(playerId, expectedDecision ?? pendingDecision);
    return this.assertApplied(result, 'cancelPlacement()');
  }

  async cancelFieldReplacement(
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const playerId = this.getResolverPlayerId();
    const pendingDecision = this.getStoreState(playerId).G.pendingPlayCard?.resolutionDecision;
    const result = await runtime.cancelReplacement(playerId, expectedDecision ?? pendingDecision);
    return this.assertApplied(result, 'cancelFieldReplacement()');
  }

  async pickFieldReplacement(targetId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const playerId = player ?? this.getResolverPlayerId();
    const decision = this.getStoreState(playerId).G.pendingPlayCard?.resolutionDecision;
    const result = await runtime.replaceCard(targetId, playerId, decision);
    return this.assertApplied(result, `pickFieldReplacement('${targetId}')`);
  }

  async confirmAbilityTargets(
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.confirmAbilityTargets(
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'confirmAbilityTargets()');
  }

  async confirmLineMoveSelection(
    args: ConfirmLineMoveSelectionArgs,
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.confirmLineMoveSelection(
      args,
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'confirmLineMoveSelection()');
  }

  async setLineMoveOutcome(
    outcome: LineMoveOutcome,
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.setLineMoveOutcome(
      outcome,
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'setLineMoveOutcome()');
  }

  async skipAbility(
    player?: '0' | '1',
    expectedDecision?: ResolutionDecisionToken,
  ): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.skipAbility(
      actingPlayer,
      expectedDecision ?? this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'skipAbility()');
  }

  async declineRaidTrigger(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.declineRaidTrigger(
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'declineRaidTrigger()');
  }

  async confirmOptional(accept: boolean, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    if (!accept) {
      return this.skipAbility(player);
    }
    const runtime = await this.beginBehavior();
    const playerId = player ?? this.getResolverPlayerId();
    const result = await runtime.resolveNextAbility(
      playerId,
      this.getCurrentResolutionDecisionToken(playerId),
    );
    return this.assertApplied(result, 'confirmOptional(true)');
  }

  async acceptPendingLifeTrigger(): Promise<void> {
    const resolution = this.resolution;
    if (
      resolution?.phase === 'AWAITING_OPTIONAL_CONFIRM' &&
      resolution.ability?.timing === 'onTrigger' &&
      resolution.ability.confirmOptionalBeforeActions
    ) {
      await this.confirmOptional(true);
    }
  }

  async raidTarget(targetId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const playerId = player ?? this.getResolverPlayerId();
    const state = this.getStoreState(playerId).G;
    const decision = state.pendingPlayCard?.isRaid
      ? state.pendingPlayCard.resolutionDecision
      : this.getCurrentResolutionDecisionToken(playerId);
    const result = await runtime.raidTarget(targetId, playerId, decision);
    return this.assertApplied(result, `raidTarget('${targetId}')`);
  }

  async acceptMoveReplacement(cardId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.acceptMoveReplacement(
      cardId,
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, `acceptMoveReplacement('${cardId}')`);
  }

  async declineMoveReplacement(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const runtime = await this.beginBehavior();
    const actingPlayer = player ?? this._activePlayer;
    const result = await runtime.declineMoveReplacement(
      actingPlayer,
      this.getCurrentResolutionDecisionToken(actingPlayer),
    );
    return this.assertApplied(result, 'declineMoveReplacement()');
  }

  async attack(cardId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const { index, zone } = this.resolveAttackIndex(cardId, actingPlayer);
    const result = await runtime.attack(index, actingPlayer, zone);
    return this.assertApplied(result, `attack('${cardId}')`);
  }

  async snipeAttack(cardId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const { index, zone } = this.resolveAttackIndex(cardId, actingPlayer);
    const result = await runtime.snipeAttack(index, actingPlayer, zone);
    return this.assertApplied(result, `snipeAttack('${cardId}')`);
  }

  async declareBlock(blockerCardId: string, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const defender = player ?? getOpponentPlayerId(this._activePlayer);
    const runtime = await this.beginBehavior();
    const blockerIndex = this.resolveBlockerIndex(blockerCardId, defender);
    const result = await runtime.declareBlock(blockerIndex, defender);
    return this.assertApplied(result, `declareBlock('${blockerCardId}')`);
  }

  async selectSnipeTarget(
    targetCardId: string,
    player?: '0' | '1',
  ): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const targetPlayer = getOpponentPlayerId(actingPlayer);
    const targetUnitIndex = this.getFieldIndex(targetCardId, 'frontLine', targetPlayer);
    if (targetUnitIndex === -1) {
      throw new Error(
        `selectSnipeTarget('${targetCardId}'): target not found in opponent frontLine`,
      );
    }
    const result = await runtime.selectSnipeTarget(targetUnitIndex, actingPlayer);
    return this.assertApplied(result, `selectSnipeTarget('${targetCardId}')`);
  }

  async skipBlock(player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const defender = player ?? getOpponentPlayerId(this._activePlayer);
    const runtime = await this.beginBehavior();
    const result = await runtime.skipBlock(defender);
    return this.assertApplied(result, 'skipBlock()');
  }

  async targetLife(lifeCard: string | number, player?: '0' | '1'): Promise<IntegrationMoveResult> {
    const targetedPlayer = player ?? getOpponentPlayerId(this._activePlayer);
    const runtime = await this.beginBehavior();
    const lifeIndex = this.resolveLifeIndex(lifeCard, targetedPlayer);
    const result = await runtime.targetLife(lifeIndex, this._activePlayer);
    return this.assertApplied(result, `targetLife('${String(lifeCard)}')`);
  }

  async resolveDirectAttack(
    attackerCardId: string,
    lifeCard: string | number,
    options?: {
      attacker?: '0' | '1';
      defender?: '0' | '1';
      skipAttackAbility?: boolean;
    },
  ): Promise<{
    attack: IntegrationMoveResult;
    skippedAttackAbility?: IntegrationMoveResult;
    targetLife: IntegrationMoveResult;
    skipBlock?: IntegrationMoveResult;
  }> {
    const attacker = options?.attacker ?? this._activePlayer;
    const defender = options?.defender ?? getOpponentPlayerId(attacker);
    const attack = await this.attack(attackerCardId, attacker);
    const skippedAttackAbility = options?.skipAttackAbility
      ? await this.skipAbility(attacker)
      : undefined;
    const targetLife = await this.targetLife(lifeCard, defender);
    const activeStage = this.getStoreState(defender).ctx.activePlayers?.[defender];
    const skipBlock = activeStage === 'block' ? await this.skipBlock(defender) : undefined;
    return {
      attack,
      skippedAttackAbility,
      targetLife,
      skipBlock,
    };
  }

  async activateMainAbility(
    cardId: string,
    abilityId?: string,
    player?: '0' | '1',
  ): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const result = await runtime.activateMainAbility(cardId, actingPlayer, abilityId);
    return this.assertApplied(result, `activateMainAbility('${cardId}')`);
  }

  async activateEndOfCombatAbility(
    cardId: string,
    abilityId: string,
    player?: '0' | '1',
  ): Promise<IntegrationMoveResult> {
    const actingPlayer = player ?? this._activePlayer;
    const runtime = await this.beginBehavior();
    const result = await runtime.activateEndOfCombatAbility(cardId, actingPlayer, abilityId);
    return this.assertApplied(result, `activateEndOfCombatAbility('${cardId}')`);
  }

  debug() {
    console.log(JSON.stringify(this.G, null, 2));
  }

  isProtected(cardId: string, actionType: ProtectedAction, playerId: string): boolean {
    const card = this.findCard(cardId);
    if (!card) throw new Error(`isProtected: card '${cardId}' not found`);
    return engineQuery.isProtectedFromAction(this.G, card, actionType, playerId);
  }
}
