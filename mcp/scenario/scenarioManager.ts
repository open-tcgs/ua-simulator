import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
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
type MatchClientState = ReturnType<ScenarioClient['store']['getState']>;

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
  matchId: string;
  createdAt: string;
  lastAccessedAt: number;
  clients: Record<ScenarioPlayerId, ScenarioClient>;
  getAuthoritativeState: () => GameState;
  overrideMetadata: CandidateOverrideMeta[];
  trace: TraceRecord[];
  mutex: Promise<void>;
  closed: boolean;
}

export interface ScenarioManagerOptions {
  maxScenarios?: number;
  ttlMs?: number;
  moveTimeoutMs?: number;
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

function waitForClientState(
  client: ScenarioClient,
  predicate: (state: MatchClientState) => boolean,
  errorMessage: string,
  timeoutMs: number,
): Promise<MatchClientState> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const unsubscribe = client.store.subscribe(check);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      reject(new Error(errorMessage));
    }, timeoutMs);

    function check() {
      if (settled) return;
      const state = client.store.getState();
      if (predicate(state)) {
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(state);
      }
    }
    check();
  });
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

async function bootLocalClients(
  game: ReturnType<typeof buildScenarioGame>['game'],
  matchId: string,
): Promise<Record<ScenarioPlayerId, ScenarioClient>> {
  const spec = { game, numPlayers: 2, multiplayer: Local(), matchID: matchId };
  const clients: Record<ScenarioPlayerId, ScenarioClient> = {
    '0': Client<GameState>({ ...spec, playerID: '0' }),
    '1': Client<GameState>({ ...spec, playerID: '1' }),
  };
  clients['0'].start();
  clients['1'].start();

  try {
    await Promise.all([
      waitForClientState(
        clients['0'],
        (s) => Boolean(s?.G && s?.ctx),
        'Player 0 init timeout',
        1000,
      ),
      waitForClientState(
        clients['1'],
        (s) => Boolean(s?.G && s?.ctx),
        'Player 1 init timeout',
        1000,
      ),
    ]);
  } catch (err) {
    clients['0'].stop();
    clients['1'].stop();
    throw err;
  }
  return clients;
}

export class ScenarioManager {
  private readonly sessions = new Map<string, ScenarioSession>();
  private readonly pendingScenarioIds = new Set<string>();
  private closeAllGeneration = 0;
  private readonly maxScenarios: number;
  private readonly ttlMs: number;
  private readonly moveTimeoutMs: number;
  private readonly rootDir: string;

  private readonly cards?: ScenarioCards;

  constructor(options: ScenarioManagerOptions = {}) {
    this.cards = options.cards;
    this.maxScenarios = options.maxScenarios ?? 16;
    this.ttlMs = options.ttlMs ?? 15 * 60 * 1000;
    this.moveTimeoutMs = options.moveTimeoutMs ?? 150;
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
    session.closed = true;
    session.clients['0'].stop();
    session.clients['1'].stop();
    this.sessions.delete(scenarioId);
  }

  private requireSession(scenarioId: string): ScenarioSession {
    this.sweepExpired();
    const session = this.sessions.get(scenarioId);
    if (!session || session.closed) {
      throw new Error(`Scenario '${scenarioId}' not found or already closed.`);
    }
    session.lastAccessedAt = Date.now();
    return session;
  }

  private runSerialized<T>(session: ScenarioSession, task: () => Promise<T>): Promise<T> {
    const result = session.mutex.then(task, task);
    session.mutex = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private computeDecision(session: ScenarioSession, viewer: ScenarioViewer): GetDecisionResult {
    const storeSeat: ScenarioPlayerId = viewer === '1' ? '1' : '0';
    const clientState = session.clients[storeSeat].store.getState();
    const authoritativeState = session.getAuthoritativeState();
    const viewerState =
      viewer === 'developer' ? authoritativeState : (clientState.G ?? authoritativeState);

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
    if (this.sessions.size + this.pendingScenarioIds.size >= this.maxScenarios) {
      throw new Error(
        `Maximum concurrent scenarios (${this.maxScenarios}) reached. Close an existing scenario first.`,
      );
    }

    const scenarioId = nanoid(12);
    this.pendingScenarioIds.add(scenarioId);
    const startGeneration = this.closeAllGeneration;
    try {
      const input = StartScenarioInputSchema.parse(rawInput);
      const matchId = `scenario-${scenarioId}`;
      const built = buildScenarioGame(scenarioId, input, this.cards);
      const clients = await bootLocalClients(built.game, matchId);

      if (this.closeAllGeneration !== startGeneration) {
        clients['0'].stop();
        clients['1'].stop();
        throw new Error('Scenario manager closed while scenario was starting.');
      }

      const session: ScenarioSession = {
        scenarioId,
        matchId,
        createdAt: new Date().toISOString(),
        lastAccessedAt: Date.now(),
        clients,
        getAuthoritativeState: built.getAuthoritativeState,
        overrideMetadata: built.overrideMetadata,
        trace: [],
        mutex: Promise.resolve(),
        closed: false,
      };
      this.sessions.set(scenarioId, session);

      return {
        scenarioId,
        matchId,
        createdAt: session.createdAt,
        overrideMetadata: built.overrideMetadata,
        decision: this.computeDecision(session, input.viewer ?? 'developer'),
        version: getEngineVersionInfo(this.rootDir),
      };
    } finally {
      this.pendingScenarioIds.delete(scenarioId);
    }
  }

  async getDecision(
    scenarioId: string,
    viewer: ScenarioViewer = 'developer',
  ): Promise<GetDecisionResult> {
    const session = this.requireSession(scenarioId);
    return this.runSerialized(session, async () => this.computeDecision(session, viewer));
  }

  private pushTraceRecord(
    session: ScenarioSession,
    entryParams: Parameters<typeof buildTraceEntry>[0],
    viewer: ScenarioViewer,
    playerRejectedReason?: string,
  ): TraceEntry {
    const developer = buildTraceEntry(entryParams);
    const { beforeG, afterG, playerId } = entryParams;
    const { ctx } = session.clients[playerId].store.getState();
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
    const afterG = session.getAuthoritativeState();
    const afterStateId =
      session.clients[params.playerId].store.getState()._stateID ?? params.beforeStateId;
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
        afterG: session.getAuthoritativeState(),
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

  private async dispatchMove(
    session: ScenarioSession,
    input: SubmitMoveInput,
    viewer: ScenarioViewer,
    beforeG: GameState,
    beforeStateId: number,
  ): Promise<SubmitMoveResult> {
    const client = session.clients[input.playerId];
    const moveFn = (client.moves as Record<string, ((...a: unknown[]) => void) | undefined>)[
      input.move
    ];
    if (typeof moveFn !== 'function') {
      return this.rejectUnavailableMove(session, input, viewer, beforeG, beforeStateId);
    }

    const finalArgs = buildMoveArgsWithToken(input.move, input.args ?? [], input.expectedDecision);
    moveFn(...finalArgs);
    const nextStateId = await this.awaitNextStateId(client, beforeStateId, input.move);
    if (nextStateId === null) {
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

    return this.recordAcceptedMove(session, {
      move: input.move,
      args: finalArgs,
      playerId: input.playerId,
      viewer,
      beforeG,
      beforeStateId,
      afterStateId: nextStateId,
    });
  }

  private async awaitNextStateId(
    client: ScenarioClient,
    beforeStateId: number,
    moveName: string,
  ): Promise<number | null> {
    try {
      const nextStore = await waitForClientState(
        client,
        (candidate) => (candidate?._stateID ?? -1) > beforeStateId,
        `Move '${moveName}' did not advance state`,
        this.moveTimeoutMs,
      );
      return nextStore._stateID ?? beforeStateId;
    } catch {
      return null;
    }
  }

  async submitMove(rawInput: SubmitMoveInput): Promise<SubmitMoveResult> {
    const input = SubmitMoveInputSchema.parse(rawInput);
    const session = this.requireSession(input.scenarioId);
    const viewer: ScenarioViewer = input.viewer ?? input.playerId;

    return this.runSerialized(session, async () => {
      const beforeStateId = session.clients[input.playerId].store.getState()._stateID ?? 0;
      const beforeG = session.getAuthoritativeState();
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
    });
  }

  async inspectTrace(
    scenarioId: string,
    fromStep?: number,
    toStep?: number,
    viewer: ScenarioViewer = 'developer',
  ): Promise<InspectTraceResult> {
    const session = this.requireSession(scenarioId);
    return this.runSerialized(session, async () => {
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
    });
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
    this.closeAllGeneration += 1;
    for (const [scenarioId, session] of this.sessions.entries()) {
      this.teardownSession(scenarioId, session);
    }
  }
}
