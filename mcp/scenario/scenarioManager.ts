import { Client } from 'boardgame.io/client';
import { nanoid } from 'nanoid';
import {
  getActiveResolutionDecisionToken,
  matchesActiveResolutionDecisionToken,
  type GameState,
  type ResolutionDecisionToken,
} from '@core-types';
import { buildScenarioGame, type ScenarioCards, type CandidateOverrideMeta } from './scenarioGame';
import {
  getDecisionSnapshot,
  resolveDecisionOwnerId,
  type GetDecisionResult,
} from '../decisions/getDecision';
import { getEngineVersionInfo, resolveRootDir, type EngineVersionInfo } from '../meta/provenance';
import {
  buildTraceEntry,
  projectTraceEntryForViewer,
  type TraceEntry,
} from '../trace/traceCollector';
import {
  StartScenarioInputSchema,
  SubmitMoveInputSchema,
  type ScenarioPlayerId,
  type ScenarioViewer,
  type StartScenarioInput,
  type SubmitMoveInput,
} from './contracts';

type ScenarioClient = ReturnType<typeof Client<GameState>>;

const FORBIDDEN_DEBUG_MOVES = new Set([
  'forcePlayPhase',
  'setGameState',
  'debugForceEndTurn',
  'forceStage',
  'debugKillPlayer',
  'flipTable',
]);

const DECISION_TOKEN_ARG_INDEX: Record<string, number> = {
  skipAbility: 0,
  cancelPlay: 0,
  resolveNextAbility: 0,
  confirmAbilityTargets: 0,
  clearAbilityTargets: 0,
  declineRaidTrigger: 0,
  cancelReplacement: 0,
  declineMoveReplacement: 0,
  choosePlacement: 1,
  confirmLineMoveSelection: 1,
  raidTarget: 1,
  pickAbilityTarget: 1,
  setLineMoveOutcome: 1,
  pickChoice: 1,
  submitScalarChoice: 1,
  submitApSelection: 1,
  confirmApRestand: 1,
  submitDrawChoice: 1,
  replaceCard: 1,
  acceptMoveReplacement: 1,
  resolveLookedCardPlay: 1,
  selectTargetAndChoosePlacement: 2,
  selectAndPlayCard: 3,
};

interface TraceRecord {
  developer: TraceEntry;
  projected: Record<ScenarioPlayerId, TraceEntry>;
}

interface ScenarioSession {
  scenarioId: string;
  lastAccessedAt: number;
  client: ScenarioClient;
  trace: TraceRecord[];
}

export interface ScenarioManagerOptions {
  maxScenarios?: number;
  maxTraceEntries?: number;
  ttlMs?: number;
  rootDir?: string;
  cards?: ScenarioCards;
}

export interface StartScenarioResult {
  scenarioId: string;
  matchId: string;
  createdAt: string;
  overrideMetadata: CandidateOverrideMeta[];
  decision: GetDecisionResult;
  version: EngineVersionInfo;
}

export interface SubmitMoveResult {
  scenarioId: string;
  accepted: boolean;
  error?: string;
  traceEntry: TraceEntry;
  decision: GetDecisionResult;
}

export interface InspectTraceResult {
  scenarioId: string;
  viewer: ScenarioViewer;
  totalEntries: number;
  returnedCount: number;
  observabilityNote: string;
  entries: TraceEntry[];
}

export interface CloseScenarioResult {
  scenarioId: string;
  closed: boolean;
  totalMovesRecorded: number;
}

function buildMoveArgsWithToken(
  move: string,
  rawArgs: unknown[],
  expectedDecision: ResolutionDecisionToken | undefined,
): unknown[] {
  const args = [...rawArgs];
  const tokenIdx = expectedDecision ? DECISION_TOKEN_ARG_INDEX[move] : undefined;
  if (tokenIdx === undefined) return args;
  while (args.length < tokenIdx) {
    args.push(undefined);
  }
  if (args[tokenIdx] === undefined) {
    args[tokenIdx] = expectedDecision;
  }
  return args;
}

interface GuardRejection {
  developerReason: string;
  playerReason: string;
}

function validatePlacementToken(
  beforeG: GameState,
  expectedDecision: ResolutionDecisionToken,
): GuardRejection | null {
  const current = beforeG.pendingPlayCard?.resolutionDecision;
  if (
    current &&
    current.decisionId === expectedDecision.decisionId &&
    current.revision === expectedDecision.revision
  ) {
    return null;
  }
  return {
    developerReason: `Stale pending placement decision token: expected ${JSON.stringify(expectedDecision)}, current ${JSON.stringify(current ?? null)}.`,
    playerReason:
      'Stale pending placement decision token: submitted expectedDecision does not match.',
  };
}

function validateExpectedDecision(
  beforeG: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): GuardRejection | null {
  if (!expectedDecision) return null;
  if (beforeG.pendingPlayCard && !beforeG.activeResolution) {
    return validatePlacementToken(beforeG, expectedDecision);
  }
  const stage = beforeG.stage ?? '';
  if (matchesActiveResolutionDecisionToken(beforeG.activeResolution, stage, expectedDecision)) {
    return null;
  }
  const current = getActiveResolutionDecisionToken(beforeG.activeResolution, stage);
  return {
    developerReason: `Stale decision token: expected ${JSON.stringify(expectedDecision)}, current ${JSON.stringify(current ?? null)}.`,
    playerReason: 'Stale decision token: submitted expectedDecision does not match.',
  };
}

function checkPreMoveGuard(
  input: SubmitMoveInput,
  beforeG: GameState,
  beforeStateId: number,
): GuardRejection | null {
  if (FORBIDDEN_DEBUG_MOVES.has(input.move)) {
    const reason = `Debug move '${input.move}' is disabled in scenario runs.`;
    return { developerReason: reason, playerReason: reason };
  }
  if (input.expectedStateId !== undefined && input.expectedStateId !== beforeStateId) {
    const reason = `Stale stateId: expected ${input.expectedStateId}, current ${beforeStateId}.`;
    return { developerReason: reason, playerReason: reason };
  }
  return validateExpectedDecision(beforeG, input.expectedDecision);
}

// One non-networked client owns the authoritative reducer. Dispatch, trace writes
// and close are synchronous, so no queued callbacks can outlive a session.
export class ScenarioManager {
  private readonly sessions = new Map<string, ScenarioSession>();
  private readonly maxScenarios: number;
  private readonly maxTraceEntries: number;
  private readonly ttlMs: number;
  private readonly rootDir: string;
  private readonly cards?: ScenarioCards;

  constructor(options: ScenarioManagerOptions = {}) {
    this.cards = options.cards;
    this.maxScenarios = options.maxScenarios ?? 16;
    this.maxTraceEntries = options.maxTraceEntries ?? 1000;
    if (!Number.isSafeInteger(this.maxTraceEntries) || this.maxTraceEntries < 1)
      throw new RangeError('maxTraceEntries must be a positive integer.');
    this.ttlMs = options.ttlMs ?? 15 * 60 * 1000;
    if (!Number.isSafeInteger(this.maxScenarios) || this.maxScenarios < 1) {
      throw new RangeError('maxScenarios must be a positive integer.');
    }
    if (!Number.isFinite(this.ttlMs) || this.ttlMs < 0) {
      throw new RangeError('ttlMs must be a finite non-negative number.');
    }
    this.rootDir = resolveRootDir(options.rootDir);
  }

  get activeScenarioCount(): number {
    this.sweepExpired();
    return this.sessions.size;
  }

  private sweepExpired(): void {
    const now = Date.now();
    for (const [scenarioId, session] of this.sessions.entries()) {
      if (now - session.lastAccessedAt > this.ttlMs) {
        this.teardownSession(scenarioId, session);
      }
    }
  }

  private teardownSession(scenarioId: string, session: ScenarioSession): void {
    session.client.stop();
    this.sessions.delete(scenarioId);
  }

  private requireSession(scenarioId: string): ScenarioSession {
    this.sweepExpired();
    const session = this.sessions.get(scenarioId);
    if (!session) {
      throw new Error(`Scenario '${scenarioId}' not found or already closed.`);
    }
    session.lastAccessedAt = Date.now();
    return session;
  }

  private computeDecision(session: ScenarioSession, viewer: ScenarioViewer): GetDecisionResult {
    const { client } = session;
    const clientState = client.store.getState();
    const authoritativeState = structuredClone(clientState.G);
    let viewerState = authoritativeState;
    if (viewer !== 'developer') {
      client.updatePlayerID(viewer);
      const view = client.getState();
      if (!view) throw new Error('Scenario player view unavailable.');
      viewerState = structuredClone(view.G);
    }

    return getDecisionSnapshot({
      scenarioId: session.scenarioId,
      authoritativeState,
      viewerState,
      ctx: clientState.ctx,
      stateId: clientState._stateID ?? 0,
      viewer,
    });
  }

  async startScenario(rawInput: StartScenarioInput = {}): Promise<StartScenarioResult> {
    this.sweepExpired();
    if (this.sessions.size >= this.maxScenarios) {
      throw new Error(
        `Maximum concurrent scenarios (${this.maxScenarios}) reached. Close an existing scenario first.`,
      );
    }

    const scenarioId = nanoid(12);
    const input = StartScenarioInputSchema.parse(rawInput);
    const matchId = 'scenario-' + scenarioId;
    const built = buildScenarioGame(scenarioId, input, this.cards);
    const client = Client<GameState>({
      game: built.game,
      numPlayers: 2,
      matchID: matchId,
      playerID: '0',
      debug: false,
    });
    try {
      client.start();
      const session: ScenarioSession = {
        scenarioId,
        client,
        lastAccessedAt: Date.now(),
        trace: [],
      };
      const result = {
        scenarioId,
        matchId,
        createdAt: new Date().toISOString(),
        overrideMetadata: built.overrideMetadata,
        decision: this.computeDecision(session, input.viewer ?? 'developer'),
        version: getEngineVersionInfo(this.rootDir),
      };
      this.sessions.set(scenarioId, session);
      return result;
    } catch (error) {
      client.stop();
      throw error;
    }
  }

  async getDecision(
    scenarioId: string,
    viewer: ScenarioViewer = 'developer',
  ): Promise<GetDecisionResult> {
    const session = this.requireSession(scenarioId);
    return this.computeDecision(session, viewer);
  }

  private pushTraceRecord(
    session: ScenarioSession,
    entryParams: Parameters<typeof buildTraceEntry>[0],
    viewer: ScenarioViewer,
    playerRejectedReason?: string,
  ): TraceEntry {
    const developer = buildTraceEntry(entryParams);
    const { beforeG, afterG, playerId } = entryParams;
    const { ctx } = session.client.store.getState();
    const context = {
      beforeG,
      afterG,
      decisionOwnerId: resolveDecisionOwnerId(afterG, ctx, afterG.stage ?? 'main'),
    };
    const playerBase: TraceEntry =
      playerRejectedReason !== undefined &&
      playerRejectedReason !== developer.observed.rejectedReason
        ? {
            ...developer,
            observed: {
              ...developer.observed,
              rejectedReason: playerRejectedReason,
            },
          }
        : developer;
    const record: TraceRecord = {
      developer,
      projected: {
        '0': projectTraceEntryForViewer(playerBase, '0', context),
        '1': projectTraceEntryForViewer(playerBase, '1', context),
      },
    };
    session.trace.push(record);
    return viewer === 'developer' ? record.developer : record.projected[viewer];
  }

  private recordRejection(
    session: ScenarioSession,
    params: {
      move: string;
      args: unknown[];
      playerId: ScenarioPlayerId;
      viewer: ScenarioViewer;
      rejectedReason: string;
      playerRejectedReason?: string;
      beforeG: GameState;
      beforeStateId: number;
    },
  ): SubmitMoveResult {
    const afterG = structuredClone(session.client.store.getState().G);
    const afterStateId = session.client.store.getState()._stateID ?? params.beforeStateId;
    const traceEntry = this.pushTraceRecord(
      session,
      {
        stepIndex: session.trace.length,
        move: params.move,
        args: params.args,
        playerId: params.playerId,
        accepted: false,
        rejectedReason: params.rejectedReason,
        beforeG: params.beforeG,
        afterG,
        beforeStateId: params.beforeStateId,
        afterStateId,
      },
      params.viewer,
      params.playerRejectedReason,
    );
    const error =
      params.viewer === 'developer'
        ? params.rejectedReason
        : (params.playerRejectedReason ?? params.rejectedReason);
    return {
      scenarioId: session.scenarioId,
      accepted: false,
      error,
      traceEntry,
      decision: this.computeDecision(session, params.viewer),
    };
  }

  private rejectUnavailableMove(
    session: ScenarioSession,
    input: SubmitMoveInput,
    viewer: ScenarioViewer,
    beforeG: GameState,
    beforeStateId: number,
  ): SubmitMoveResult {
    const rejectedReason = `Move '${input.move}' is not available in stage '${beforeG.stage ?? 'main'}' for player '${input.playerId}'.`;
    return this.recordRejection(session, {
      move: input.move,
      args: input.args ?? [],
      playerId: input.playerId,
      viewer,
      rejectedReason,
      beforeG,
      beforeStateId,
    });
  }

  private recordAcceptedMove(
    session: ScenarioSession,
    params: {
      move: string;
      args: unknown[];
      playerId: ScenarioPlayerId;
      viewer: ScenarioViewer;
      beforeG: GameState;
      beforeStateId: number;
      afterStateId: number;
    },
  ): SubmitMoveResult {
    const traceEntry = this.pushTraceRecord(
      session,
      {
        stepIndex: session.trace.length,
        move: params.move,
        args: params.args,
        playerId: params.playerId,
        accepted: true,
        beforeG: params.beforeG,
        afterG: structuredClone(session.client.store.getState().G),
        beforeStateId: params.beforeStateId,
        afterStateId: params.afterStateId,
      },
      params.viewer,
    );
    return {
      scenarioId: session.scenarioId,
      accepted: true,
      traceEntry,
      decision: this.computeDecision(session, params.viewer),
    };
  }

  private dispatchMove(
    session: ScenarioSession,
    input: SubmitMoveInput,
    viewer: ScenarioViewer,
    beforeG: GameState,
    beforeStateId: number,
  ): SubmitMoveResult {
    const client = session.client;
    client.updatePlayerID(input.playerId);
    const moveFn = (client.moves as Record<string, ((...a: unknown[]) => void) | undefined>)[
      input.move
    ];
    if (!Object.hasOwn(client.moves, input.move) || typeof moveFn !== 'function') {
      return this.rejectUnavailableMove(session, input, viewer, beforeG, beforeStateId);
    }

    const finalArgs = buildMoveArgsWithToken(input.move, input.args ?? [], input.expectedDecision);
    moveFn(...finalArgs);
    const nextStateId = client.store.getState()._stateID;
    if (nextStateId <= beforeStateId) {
      return this.recordRejection(session, {
        move: input.move,
        args: finalArgs,
        playerId: input.playerId,
        viewer,
        rejectedReason: `INVALID_MOVE: boardgame.io rejected '${input.move}' for player '${input.playerId}' in stage '${beforeG.stage ?? 'main'}'.`,
        beforeG,
        beforeStateId,
      });
    }

    try {
      return this.recordAcceptedMove(session, {
        move: input.move,
        args: finalArgs,
        playerId: input.playerId,
        viewer,
        beforeG,
        beforeStateId,
        afterStateId: nextStateId,
      });
    } catch {
      throw new Error(
        'Move accepted at stateId ' +
          nextStateId +
          ', but the response failed. Do not retry. Use inspect_trace and get_decision to check the scenario.',
      );
    }
  }

  async submitMove(rawInput: SubmitMoveInput): Promise<SubmitMoveResult> {
    const input = SubmitMoveInputSchema.parse(rawInput);
    const session = this.requireSession(input.scenarioId);
    if (session.trace.length >= this.maxTraceEntries) {
      throw new Error(
        'Scenario trace limit reached. Inspect the trace and close the scenario before starting another.',
      );
    }
    const viewer: ScenarioViewer = input.viewer ?? input.playerId;

    const beforeStateId = session.client.store.getState()._stateID ?? 0;
    const beforeG = structuredClone(session.client.store.getState().G);
    const guardError = checkPreMoveGuard(input, beforeG, beforeStateId);
    if (guardError) {
      return this.recordRejection(session, {
        move: input.move,
        args: input.args ?? [],
        playerId: input.playerId,
        viewer,
        rejectedReason: guardError.developerReason,
        playerRejectedReason: guardError.playerReason,
        beforeG,
        beforeStateId,
      });
    }
    return this.dispatchMove(session, input, viewer, beforeG, beforeStateId);
  }

  async inspectTrace(
    scenarioId: string,
    fromStep?: number,
    toStep?: number,
    viewer: ScenarioViewer = 'developer',
  ): Promise<InspectTraceResult> {
    const session = this.requireSession(scenarioId);
    const start = Math.max(0, fromStep ?? 0);
    const end = toStep === undefined ? session.trace.length : Math.max(start, toStep + 1);
    const entries = session.trace
      .slice(start, end)
      .map((record) => (viewer === 'developer' ? record.developer : record.projected[viewer]));
    return {
      scenarioId: session.scenarioId,
      viewer,
      totalEntries: session.trace.length,
      returnedCount: entries.length,
      observabilityNote:
        'observed captures move submission, stage, TurnHistory.events, reveals, and activeResolution boundaries; diffs contains pre/post state comparisons without modifying the rules engine.',
      entries,
    };
  }

  async closeScenario(scenarioId: string): Promise<CloseScenarioResult> {
    const session = this.sessions.get(scenarioId);
    if (!session) {
      return { scenarioId, closed: false, totalMovesRecorded: 0 };
    }
    const totalMovesRecorded = session.trace.length;
    this.teardownSession(scenarioId, session);
    return { scenarioId, closed: true, totalMovesRecorded };
  }

  closeAll(): void {
    for (const [scenarioId, session] of this.sessions.entries()) {
      this.teardownSession(scenarioId, session);
    }
  }
}
