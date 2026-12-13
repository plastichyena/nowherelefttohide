import { BOARD_IMAGE_HELP } from './board-image-help';
import { RANDOM_MAP_ID } from '../core/versions';
import { FIXED_MAP_ID } from '../core/map';
import { summarizeActionResult } from '../core/action-summary';
import { compactPublicHealth } from '../core/public-health';
import { ContextHandoffHistory, projectContextHandoff, handoffJson } from './context-handoff';
import { CRISIS_WORSENING_FACTS } from '../core/crisis';
import type { CrisisReasonCode } from '../core/types';
import { isGameActionInput } from '../agent/action-input';
import { deriveStrategicMap, strategicMapItems } from '../agent/strategic-map';
import { queryRoute, RouteQueryInputError, type RouteQueryInput } from '../agent/route-query';
import { QUERY_FILTER_SCHEMAS, validateQuerySchema, publicQueryContract } from '../agent/query-contract';
import { checkpointSupplyExplanation, deriveImportantChanges, summarizeImportantChanges, deriveCombatHazards, type ChangeDecision } from '../agent/decision-summary';
import { facilityChanges, branchFlowChanges } from '../agent/facility-changes';
import { ArtifactSource, ArtifactWriter } from './artifact-io';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, readSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { GameAction, GameConfig, JsonValue } from '../core/types';
import { comparePublicCrisisAlerts } from '../core/crisis';
import { cloneAction, cloneJson } from '../agent/action';
import { createGameMetricsAccumulator } from '../agent/metrics-stream';
import { ObservationHistory, lazyArray } from '../agent/history';
import { compactArtifactObservation, restoreArtifactObservation } from '../agent/observation';
import type { AgentMapObservation, AgentObservation, AgentPublicEvent } from '../agent/types';
import { HIDDEN_HORDE_WAVE_METRIC_KEYS, HIDDEN_NOISE_METRIC_KEYS, HIDDEN_REJECTED_REFUGEE_METRIC_KEYS } from '../agent/types';
import { applyLosslessJsonDiff, createLosslessJsonDiff } from './public-diff';
import { assertSafeInputFile, assertSafeOutputPath, createSafePathRoot, ensureSafeOutputDirectory, type SafePathRoot } from './safe-path';
import { assertSafeIdentifier, canonicalJson, decisionHash, hashesEqual, integrityHash, normalizeDecisionSummary, sha256Bytes, sha256Json } from './hash';
import { SessionStore, type LoadedSession } from './store';
import {
  CHECKPOINT_SCHEMA_VERSION,
  DEFAULT_CHECKPOINT_INTERVAL,
  DEFAULT_PLAY_TURN_IDLE_TIMEOUT_MS,
  DEFAULT_QUERY_PAGE_SIZE,
  MAX_PLAY_TURN_LINE_BYTES,
  MAX_PLAY_TURN_PLAN_BYTES,
  MAX_PLAY_TURN_PLAN_ACTIONS,
  MAX_PLAY_TURN_REQUESTS,
  MAX_PLAY_TURN_REQUEST_ID_CODE_POINTS,
  MAX_QUERY_PAGE_SIZE,
  PLAY_TURN_PROTOCOL_VERSION,
  PUBLIC_SNAPSHOT_INTERVAL,
  SESSION_ARTIFACT_PACKAGE_VERSION,
  SESSION_SCHEMA_VERSION,
  SessionError,
  ZERO_HASH,
  type ActiveCommit,
  type NewSessionOptions,
  type PublicDecisionRecord,
  type SessionArtifact,
  type SessionArtifactManifest,
  type SessionArtifactExport,
  type SessionBranchBase,
  type SessionCheckpointKind,
  type SessionCheckpointMetadata,
  type SessionCommentLocale,
  type SessionCompactSnapshot,
  type SessionDescriptor,
  type SessionDiagnosticEventKind,
  type SessionGameFactory,
  type SessionGameRuntime,
  type SessionLineage,
  type SessionMetrics,
  type SessionPayloadReference,
  type SessionPreviewInput,
  type SessionPreviewResult,
  type SessionPlayTurnActionInput,
  type SessionPlayTurnActionResult,
  type SessionPlayTurnCapabilities,
  type SessionPlayTurnExpectations,
  type SessionPlayTurnPlanInput,
  type SessionPlayTurnPlanResult,
  type SessionPlayTurnStopReason,
  type SessionPublicDiffPayload,
  type SessionPublicDocument,
  type SessionPublicSnapshotPayload,
  type SessionPublicState,
  type SessionQueryInput,
  type SessionQueryResult,
  type SessionQueryTarget,
  type SessionRunBase,
  type SessionStateDelta,
  type SessionStatusResult,
  type SessionStepInput,
  type SessionStepResult,
  type SessionVersionIdentity,
} from './types';

const QUERY_TARGETS = Object.keys(QUERY_FILTER_SCHEMAS) as SessionQueryTarget[];
const ARTIFACT_CHUNK_BYTES = 1024 * 1024;
const MAX_ARTIFACT_PAYLOAD_BYTES = 256 * 1024 * 1024;
const MAX_CONTINUATION_CONTEXTS = 4;

export const SESSION_PLAY_TURN_CAPABILITIES: SessionPlayTurnCapabilities = {
  protocolVersion: PLAY_TURN_PROTOCOL_VERSION,
  interactive: true,
  finitePlan: true,
  command: 'play-turn',
  portableLauncher: './run-session.sh',
  portableLauncherWindows: '.\\run-session.cmd',
  developmentLauncher: 'npm run session --',
  limits: {
    maxLineBytes: MAX_PLAY_TURN_LINE_BYTES,
    maxPlanBytes: MAX_PLAY_TURN_PLAN_BYTES,
    maxPlanActions: MAX_PLAY_TURN_PLAN_ACTIONS,
    maxRequests: MAX_PLAY_TURN_REQUESTS,
    idleTimeoutMs: DEFAULT_PLAY_TURN_IDLE_TIMEOUT_MS,
  },
  inputSchema: {
    interactiveRequests: {
      action: { type: 'action', action: 'GameAction', decisionSummary: 'optional; null/empty means no comment; non-empty 1-500 Unicode code points', expectedRevision: 'non-negative integer', requestId: '1-128 code points', expectations: { playerUnitHp: [{ unitId: 'string', minHp: 'non-negative integer', maxHp: 'integer >= minHp' }], allowedNewCrisisReasonCodes: Object.keys(CRISIS_WORSENING_FACTS), allowedWorsenedCrisisReasonCodes: Object.keys(CRISIS_WORSENING_FACTS), crisisAllowlists: 'optional arrays; exempt only matching reason codes for this action; unknown codes are input errors; all other stop conditions remain active' } },
      preview: { type: 'preview', action: 'GameAction', expectedRevision: 'non-negative integer' },
      query: { type: 'query', target: 'SessionQueryTarget', expectedRevision: 'optional non-negative integer', cursor: 'optional string', pageSize: 'optional 1-500 integer', filters: 'optional object' },
      close: { type: 'close' },
      status: { type: 'status', expectedRevision: 'optional non-negative integer; stale values are rejected; read-only, no Action/Decision/RNG budget consumed' },
    },
    finitePlan: { expectedRevision: 'non-negative integer', actions: [{ action: 'GameAction', decisionSummary: 'optional; null/empty means no comment; non-empty 1-500 Unicode code points', requestId: 'unique 1-128 code points', expectations: 'optional action-specific public bounds' }] },
  },
  finitePlanStopsOn: ['rejected', 'move_interrupted', 'unexpected_unit_damage', 'player_unit_lost', 'new_enemy_spotted', 'new_crisis', 'crisis_worsened', 'stale_revision', 'game_over', 'end_turn_completed'],
  exitsOn: ['successful_end_turn', 'game_over', 'explicit_close', 'eof', 'idle_timeout', 'request_limit'],
};

function clone<T>(value: T): T { return cloneJson(value as never) as T; }
function isObject(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); }

function crisisSummaryAtRevision(
  value: AgentObservation['crisisSummary'],
  revision: number,
): AgentObservation['crisisSummary'] {
  const summary = clone(value);
  if (Array.isArray(summary.alerts)) {
    summary.alerts = summary.alerts.map((entry) => ({ ...entry, sourceRevision: revision }));
  }
  return summary;
}

function endTurnRiskAtRevision(
  value: AgentObservation['endTurnRisk'],
  revision: number,
): AgentObservation['endTurnRisk'] {
  const risk = clone(value);
  if (Array.isArray(risk.criticalAlerts)) {
    risk.criticalAlerts = risk.criticalAlerts.map((entry) => ({ ...entry, sourceRevision: revision }));
  }
  return risk;
}

function observationAtRevision<T extends AgentObservation | SessionPublicDocument['observation']>(
  value: T,
  revision: number,
): T {
  const observation = clone(value);
  observation.crisisSummary = crisisSummaryAtRevision(observation.crisisSummary, revision);
  observation.endTurnRisk = endTurnRiskAtRevision(observation.endTurnRisk, revision);
  return observation;
}
function requireSafeInteger(value: unknown, name: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) throw new SessionError('invalid_session_option', `${name} must be a safe integer >= ${minimum}`);
  return value;
}
function newSessionId(): string { return `session-${randomUUID()}`; }

function descriptorWithHash(identity: SessionVersionIdentity, storeId: string, input: { sessionId: string; seed: number; agentId: string; checkpointInterval: number; preferredCommentLocale: SessionCommentLocale; publicConfig: JsonValue; lineage: SessionLineage; branchBase: SessionBranchBase | null }): SessionDescriptor {
  const withoutHash = { sessionSchemaVersion: SESSION_SCHEMA_VERSION, checkpointSchemaVersion: CHECKPOINT_SCHEMA_VERSION, ...identity, ...input.lineage, sessionId: input.sessionId, storeId, branchBase: input.branchBase, seed: input.seed, agentId: input.agentId, checkpointInterval: input.checkpointInterval, preferredCommentLocale: input.preferredCommentLocale, publicConfig: clone(input.publicConfig), createdAt: new Date().toISOString() } satisfies Omit<SessionDescriptor, 'descriptorIntegrityHash'>;
  return { ...withoutHash, descriptorIntegrityHash: sha256Json(withoutHash) };
}

function runBaseWithHash(value: Omit<SessionRunBase, 'runBaseIntegrityHash'>): SessionRunBase { return { ...value, runBaseIntegrityHash: sha256Json(value) }; }

function traceObservation(observation: AgentObservation): SessionPublicDocument['observation'] {
  // Transport revision is response metadata, not a game-state change. Keeping
  // it canonical also preserves rejection hashes across resume and ZIP seek.
  return compactArtifactObservation(observation) as SessionPublicDocument['observation'];
}
function publicDocument(runtime: SessionGameRuntime): SessionPublicDocument {
  return { observation: traceObservation(clone(runtime.getObservation())), legalActions: runtime.getLegalActions().map(cloneAction), gameOver: runtime.isGameOver(), result: clone(runtime.getResult()) };
}
function publicState(runtime: SessionGameRuntime, decision: number, traceHeadHash: string): SessionPublicState {
  const document = publicDocument(runtime);
  return { ...document, decision, traceHeadHash, documentHash: sha256Json(document) };
}

function actionTargetIds(action: GameAction): string[] {
  const record = action as unknown as Record<string, unknown>;
  return ['unitId', 'targetUnitId', 'facilityId', 'checkpointId', 'branchId', 'sourceFacilityId', 'destinationFacilityId'].flatMap((key) => typeof record[key] === 'string' ? [record[key] as string] : []);
}

function forecastSummary(observation: SessionPublicDocument['observation']): Record<string, JsonValue> {
  const summarize = (value: unknown): JsonValue => {
    if (Array.isArray(value)) return { count: value.length };
    if (!isObject(value)) return (value ?? null) as JsonValue;
    const result: Record<string, JsonValue> = {};
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === 'number' || typeof child === 'boolean' || typeof child === 'string' || child === null) result[key] = child;
      else if (isObject(child) || Array.isArray(child)) {
        const nested = summarize(child);
        if (isObject(nested) && Object.keys(nested).length > 0) result[key] = nested;
      }
    }
    return result;
  };
  const { productionCapacity: _capacity, ...strategic } = observation.strategicForecast;
  return { endTurn: summarize(observation.endTurnForecast), strategic: summarize(strategic) };
}

function productionCapacitySummary(observation: SessionPublicDocument['observation']): JsonValue {
  const capacity = (observation.strategicForecast as unknown as { productionCapacity?: Record<string, unknown> }).productionCapacity;
  if (!capacity || !isObject(capacity.resources) || !isObject(capacity.electricity)) return { unavailable: true };
  const resources: Record<string, JsonValue> = {};
  for (const resource of ['food', 'civilianGoods', 'militaryGoods', 'fuel']) {
    const value = capacity.resources[resource];
    if (!isObject(value)) continue;
    resources[resource] = {
      projectedEndTurnOutput: value.projectedEndTurnOutput as JsonValue,
      ratedUpperBoundAtCurrentCityPopulation: value.ratedUpperBoundAtCurrentCityPopulation as JsonValue,
      ratedGapUpperBound: value.ratedGapUpperBound as JsonValue,
      utilizationRatio: (value.utilizationRatio ?? null) as JsonValue,
      utilizationUnavailableReason: (value.utilizationUnavailableReason ?? null) as JsonValue,
      blockingReasonCounts: clone((value.blockingReasonCounts ?? {}) as JsonValue),
    };
  }
  const electricity = capacity.electricity;
  return {
    targetTurn: capacity.targetTurn as JsonValue,
    cityPopulationBasis: capacity.cityPopulationBasis as JsonValue,
    boundsSimultaneouslyAchievable: capacity.boundsSimultaneouslyAchievable as JsonValue,
    blockingReasonsOverlap: capacity.blockingReasonsOverlap as JsonValue,
    exactReallocationCapacityComputed: capacity.exactReallocationCapacityComputed as JsonValue,
    availableCityPopulation: capacity.availableCityPopulation as JsonValue,
    remainingActions: capacity.remainingActions as JsonValue,
    resources,
    electricity: {
      availableGenerationCapacity: electricity.availableGenerationCapacity as JsonValue,
      demand: electricity.demand as JsonValue,
      allocated: electricity.allocated as JsonValue,
      unallocatedAvailableCapacity: electricity.unallocatedAvailableCapacity as JsonValue,
      storable: electricity.storable as JsonValue,
      fuelBasis: electricity.fuelBasis as JsonValue,
    },
  };
}

function compactSnapshot(loaded: LoadedSession, changes = summarizeImportantChanges([], loaded.active.decision, loaded.active.decision, loaded.active.revision)): SessionCompactSnapshot {
  const observation = loaded.publicState.observation;
  const actionGroups = new Map<string, { count: number; ids: Set<string>; modes: Set<string> }>();
  for (const action of loaded.publicState.legalActions) {
    const group = actionGroups.get(action.type) ?? { count: 0, ids: new Set<string>(), modes: new Set<string>() };
    group.count += 1;
    actionTargetIds(action).forEach((id) => group.ids.add(id));
    const mode = (action as unknown as Record<string, unknown>).movementMode;
    if (typeof mode === 'string') group.modes.add(mode);
    actionGroups.set(action.type, group);
  }
  const productionStops = observation.facilities.filter((facility) =>
    facility.owner === 'player'
    && facility.type !== 'windPowerPlant'
    && facility.production.stoppedReason !== null
  );
  return {
    map: {id:observation.mapId,...(observation.mapDescriptor?{descriptor:clone(observation.mapDescriptor)}:{})},
    terminal: observation.gameOver ? {progressActionsAllowed:false,result:clone(observation.result),details:['result','artifact']} : null,
    publicHealth: clone(observation.publicHealth),
    nuclearObjective: clone(observation.nuclearObjective),
    refineryAllowance: clone(observation.refineryAllowance),
    importantChanges: changes,
    combatHazards: deriveCombatHazards(observation, loaded.active.revision),
    apiVersion: observation.apiVersion,
    barbedWire: clone(observation.barbedWire),
    roadBranches: observation.roadBranches.map(({ branchId, direction, managed, activeCheckpointId, currentPolicy, nextArrivalTurn, arrivalsEnded, currentQueue, latestPublicFlow }) => ({ branchId, direction, managed, activeCheckpointId, currentPolicy, nextArrivalTurn, arrivalsEnded, currentQueue, latestPublicFlow: clone(latestPublicFlow ?? []) })),
    gameRulesVersion: observation.gameRulesVersion,
    turn: observation.turn,
    phase: observation.phase,
    resources: clone(observation.resources),
    population: clone(observation.population),
    facilities: observation.facilities.map(({ id, type, position, status, owner, healthyPopulation, infectedPopulation, inSupply, operationalStatus, populationCapacity, populationOperational, populationUnavailableReason, populationIncreaseAvailable, populationDecreaseAvailable, production, recovery }) => ({ id, type, position, status, owner, healthyPopulation, infectedPopulation, inSupply, operationalStatus, populationCapacity, populationOperational, populationUnavailableReason, populationIncreaseAvailable, populationDecreaseAvailable, production: { stoppedReason: production.stoppedReason, projectedPowerReason: production.projectedPowerReason }, recovery: { status: recovery.status, missingConditions: recovery.missingConditions } })),
    militaryDrone: observation.militaryDrone,
    facilityObjectives: observation.facilityObjectives,
    units: observation.units.map(u=>({...u,attackPreviews:u.attackPreviews.slice(0,12),attackPreviewsTotal:u.attackPreviews.length,attackPreviewsOmitted:Math.max(0,u.attackPreviews.length-12),attackPreviewDetails:{target:'attack-candidates',expectedRevision:loaded.active.revision,filters:{unitId:u.id}}})),
    visibleEnemies: clone(observation.zombies),
    checkpoints: observation.checkpoints.map(({ id, branchId, position, status, role, waiting, screening, approved, infected, currentPolicy, providesSupply }) => ({ id, branchId, position, status, role, waiting, screening, approved, infected, currentPolicy, providesSupply, supplyExplanation: checkpointSupplyExplanation(observation, branchId, loaded.active.revision) })),
    horde: clone(observation.horde),
    victory: clone(observation.victory),
    crisisSummary: crisisSummaryAtRevision(observation.crisisSummary, loaded.active.revision),
    endTurnRisk: endTurnRiskAtRevision(observation.endTurnRisk, loaded.active.revision),
    publicHealthForecast: compactPublicHealth(observation.endTurnForecast.publicHealth),
    forecastSummary: forecastSummary(observation),
    productionCapacity: productionCapacitySummary(observation),
    supportHeadroom: clone(observation.supportHeadroom ?? {
      peopleEquivalent: 0,
      limitingResources: ['food', 'civilianGoods'],
      resources: {
        food: { available: 0, committedDemand: 0, perPersonCost: 0, peopleEquivalent: 0 },
        civilianGoods: { available: 0, committedDemand: 0, perPersonCost: 0, peopleEquivalent: 0 },
      },
    }),
    availableCityPopulation: observation.workerAssignmentCandidates[0]?.availablePopulation ?? 0,
    productionStops: {
      items: productionStops.slice(0, 8).map(f => ({ facilityId: f.id, reason: f.production.stoppedReason, powerReason: f.production.projectedPowerReason, output: f.production.projectedProduction })),
      total: productionStops.length,
      detailQuery: 'facilities', omitted: Math.max(0, productionStops.length - 8),
    },
    gameOver: observation.gameOver,
    result: clone(observation.result),
    availableActionTypes: [...actionGroups].sort(([a], [b]) => a.localeCompare(b)).map(([type, value]) => ({ type, count: value.count, targetIds: [...value.ids].sort(), modes: [...value.modes].sort() })),
    query: { command: 'query', revision: loaded.active.revision, defaultPageSize: DEFAULT_QUERY_PAGE_SIZE, maxPageSize: MAX_QUERY_PAGE_SIZE, targets: QUERY_TARGETS },
    playTurn: clone(SESSION_PLAY_TURN_CAPABILITIES),
  };
}

function metricsMetadata(descriptor: SessionDescriptor) {
  return {
    agent: { id: descriptor.agentId, version: 'external' },
    config: clone(descriptor.publicConfig) as unknown as GameConfig,
    buildId: descriptor.buildId,
    seed: descriptor.seed,
    appVersion: descriptor.appVersion,
    gameRulesVersion: descriptor.gameRulesVersion,
    agentApiVersion: descriptor.agentApiVersion,
    observationApiVersion: descriptor.observationApiVersion,
    bridgeApiVersion: descriptor.bridgeApiVersion,
  };
}

function publicMetrics<T extends Record<string, unknown>>(metrics: T): T {
  const mutable = metrics as Record<string, unknown>;
  for (const key of HIDDEN_NOISE_METRIC_KEYS) delete metrics[key];
  for (const key of HIDDEN_REJECTED_REFUGEE_METRIC_KEYS) delete metrics[key];
  for (const key of HIDDEN_HORDE_WAVE_METRIC_KEYS) delete metrics[key];
  if (Array.isArray(mutable.hordeWaves)) {
    mutable.hordeWaves = mutable.hordeWaves.map((wave) => {
      if (!isObject(wave)) return wave;
      const {
        index, spawnTurn, directions, final,
        baseWaveUnitCount, committedWaveUnitCount, spawnedSoFar, pendingCount,
      } = wave;
      return {
        index, spawnTurn, directions, final,
        baseWaveUnitCount, committedWaveUnitCount, spawnedSoFar, pendingCount,
      };
    });
  }
  return metrics;
}

export interface SessionServiceOptions {
  /** Test/validation override; production keeps the bounded snapshot interval of 50. */
  publicSnapshotInterval?: number;
}

class SessionGuidanceHistory {
  readonly context = new ContextHandoffHistory();
  readonly records: ChangeDecision[] = [];
  from: number;
  constructor(private readonly baseline: number) { this.from = baseline + 1; }

  push(record: PublicDecisionRecord): void {
    this.context.push(record);
    if (record.decision > this.baseline) {
      if (record.accepted && record.inputAction.type === 'EndTurn') { this.records.length = 0; this.from = record.decision; }
      // Keep only the current Turn's changes, not empty formal rejections or
      // old records and their full public payload references.
      if (record.importantChanges.length) this.records.push({ decision: record.decision, changes: clone(record.importantChanges) });
    }
  }
}

function statusResult(loaded: LoadedSession, sessionMetrics: SessionMetrics, store: SessionStore, history: SessionGuidanceHistory): SessionStatusResult {
  const contextHandoff = projectContextHandoff(loaded.publicState.observation, { sessionId: loaded.descriptor.sessionId, revision: loaded.active.revision, preferredCommentLocale: loaded.descriptor.preferredCommentLocale, branchLineage: loaded.descriptor.branchBase }, history.context);
  const summary = clone(summarizeImportantChanges(history.records, Math.min(history.from, loaded.active.decision), loaded.active.decision, loaded.active.revision));
  if (contextHandoff.contextCheckpoint.decision > 0 && contextHandoff.contextCheckpoint.decision === loaded.active.decision) {
    const path = assertSafeOutputPath(store.safeRoot, join(store.sessionsRoot, loaded.descriptor.sessionId, 'context-' + loaded.active.decision + '.json'));
    if (!existsSync(path)) writeFileSync(path, canonicalJson(contextHandoff), { encoding: 'utf8', flag: 'wx' });
  }
  return { contextHandoff, session: clone(loaded.descriptor), active: clone(loaded.active), revision: loaded.active.revision, observation: compactSnapshot(loaded, summary), gameOver: loaded.publicState.gameOver, result: clone(loaded.publicState.result), sessionMetrics: clone(sessionMetrics) };
}

function sortedUnique(values: Iterable<string>): string[] { return [...new Set(values)].sort((a, b) => a.localeCompare(b)); }

function normalizeRequestId(value: unknown): string {
  if (typeof value !== 'string') throw new SessionError('invalid_play_turn_input', 'requestId must be a string');
  const requestId = value.trim();
  if (requestId.length === 0 || [...requestId].length > MAX_PLAY_TURN_REQUEST_ID_CODE_POINTS || /[\u0000-\u001f\u007f]/u.test(requestId)) {
    throw new SessionError('invalid_play_turn_input', `requestId must contain 1-${MAX_PLAY_TURN_REQUEST_ID_CODE_POINTS} code points without control characters`);
  }
  return requestId;
}

function normalizeCommentLocale(value: unknown, name: string): SessionCommentLocale {
  if (value === 'ja' || value === 'en') return value;
  throw new SessionError('invalid_session_option', `${name} must be ja or en`);
}

function defaultCommentLocale(value: unknown): SessionCommentLocale {
  return value === undefined ? 'en' : normalizeCommentLocale(value, 'preferredCommentLocale');
}

function validatePlayTurnExpectations(raw: unknown): SessionPlayTurnExpectations | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw) || Object.keys(raw).some(key => !['playerUnitHp', 'allowedNewCrisisReasonCodes', 'allowedWorsenedCrisisReasonCodes'].includes(key)) || (raw.playerUnitHp !== undefined && !Array.isArray(raw.playerUnitHp))) throw new SessionError('invalid_play_turn_input', 'expectations requires documented HP bounds or crisis reason allowlists');
  const reasons = (key: string): CrisisReasonCode[] => {
    const value = raw[key];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some(code => typeof code !== 'string' || !Object.hasOwn(CRISIS_WORSENING_FACTS, code))) throw new SessionError('invalid_play_turn_input', `${key} contains an unknown crisis reason`);
    return [...new Set(value)] as CrisisReasonCode[];
  };
  const seen = new Set<string>();
  const playerUnitHp = ((raw.playerUnitHp ?? []) as unknown[]).map((item, index) => {
    if (!isObject(item) || Object.keys(item).some((key) => !['unitId', 'minHp', 'maxHp'].includes(key)) || typeof item.unitId !== 'string' || item.unitId.length === 0) throw new SessionError('invalid_play_turn_input', `expectations.playerUnitHp[${index}] is invalid`);
    const minHp = requireSafeInteger(item.minHp, `expectations.playerUnitHp[${index}].minHp`, 0);
    const maxHp = requireSafeInteger(item.maxHp, `expectations.playerUnitHp[${index}].maxHp`, minHp);
    if (seen.has(item.unitId)) throw new SessionError('invalid_play_turn_input', `expectations.playerUnitHp contains duplicate unitId ${item.unitId}`);
    seen.add(item.unitId);
    return { unitId: item.unitId, minHp, maxHp };
  });
  return { playerUnitHp, allowedNewCrisisReasonCodes: reasons('allowedNewCrisisReasonCodes'), allowedWorsenedCrisisReasonCodes: reasons('allowedWorsenedCrisisReasonCodes') };
}

function playTurnStop(
  action: GameAction,
  accepted: boolean,
  before: AgentObservation,
  after: AgentObservation,
  expectations: SessionPlayTurnExpectations | undefined,
): { reason: SessionPlayTurnStopReason | null; details: JsonValue } {
  if (!accepted) return { reason: 'rejected', details: {} };
  if (after.gameOver) return { reason: 'game_over', details: { result: clone(after.result) as unknown as JsonValue } };
  // A successful explicit EndTurn always terminates this turn process. Changes
  // caused by EndTurn remain visible in events/delta/Compact for the next turn.
  if (action.type === 'EndTurn') return { reason: 'end_turn_completed', details: {} };
  const afterUnits = new Map(after.units.map((unit) => [unit.id, unit] as const));
  const lostUnitIds = before.units.filter((unit) => !afterUnits.has(unit.id)).map((unit) => unit.id).sort();
  if (lostUnitIds.length > 0) return { reason: 'player_unit_lost', details: { unitIds: lostUnitIds } };
  if (action.type === 'Move') {
    const unit = afterUnits.get(action.unitId);
    if (!unit || unit.position.q !== action.destination.q || unit.position.r !== action.destination.r) return { reason: 'move_interrupted', details: { unitId: action.unitId, requestedDestination: clone(action.destination) as unknown as JsonValue, actualPosition: unit ? clone(unit.position) as unknown as JsonValue : null } };
  }
  const allowedHp = new Map((expectations?.playerUnitHp ?? []).map((entry) => [entry.unitId, entry] as const));
  const unexpectedDamage = before.units.flatMap((unit) => {
    const current = afterUnits.get(unit.id);
    if (!current || current.hp >= unit.hp) return [];
    const allowed = allowedHp.get(unit.id);
    return allowed && current.hp >= allowed.minHp && current.hp <= allowed.maxHp ? [] : [{ unitId: unit.id, beforeHp: unit.hp, afterHp: current.hp, allowedMinHp: allowed?.minHp ?? null, allowedMaxHp: allowed?.maxHp ?? null, expectationStatus: allowed ? 'outside_bounds' : 'not_specified', actor: ('unitId' in action ? action.unitId : 'attackerId' in action ? action.attackerId : null) === unit.id }];
  });
  if (unexpectedDamage.length > 0) return { reason: 'unexpected_unit_damage', details: { units: unexpectedDamage, classification:'accepted_attention_stop', previewMismatch:false, guidance:'Preview damage is not authorization. Set expectations.playerUnitHp explicitly for this action; other stop conditions remain active.' } };
  const beforeEnemies = new Set(before.zombies.map((unit) => unit.id));
  const newEnemyIds = after.zombies.map((unit) => unit.id).filter((id) => !beforeEnemies.has(id)).sort();
  if (newEnemyIds.length > 0) return { reason: 'new_enemy_spotted', details: { enemyIds: newEnemyIds } };
  const crisis = comparePublicCrisisAlerts(before.crisisSummary.alerts, after.crisisSummary.alerts);
  const unallowed = (ids: string[], allowed: CrisisReasonCode[] = []) => ids.filter(id => {
    const alert = after.crisisSummary.alerts.find(alert => alert.id === id);
    return !alert || !allowed.includes(alert.reasonCode);
  });
  crisis.newAlertIds = unallowed(crisis.newAlertIds, expectations?.allowedNewCrisisReasonCodes);
  crisis.worsenedAlertIds = unallowed(crisis.worsenedAlertIds, expectations?.allowedWorsenedCrisisReasonCodes);
  if (crisis.newAlertIds.length > 0) return { reason: 'new_crisis', details: { alertIds: crisis.newAlertIds } };
  if (crisis.worsenedAlertIds.length > 0) return { reason: 'crisis_worsened', details: { alertIds: crisis.worsenedAlertIds } };
  return { reason: null, details: {} };
}

function siteRecords(observation: AgentObservation): Array<{ id: string; infected: number | null; status: string }> {
  return [...observation.facilities.map((facility) => ({ id: facility.id, infected: facility.infectedPopulation, status: facility.status })), ...observation.checkpoints.map((checkpoint) => ({ id: checkpoint.id, infected: checkpoint.infected, status: checkpoint.status }))];
}

export function deriveSessionStateDelta(before: AgentObservation, after: AgentObservation, events: readonly AgentPublicEvent[] = []): SessionStateDelta {
  const beforeSites = new Map(siteRecords(before).map((site) => [site.id, site] as const));
  const afterSites = new Map(siteRecords(after).map((site) => [site.id, site] as const));
  const beforeEnemyIds = new Set(before.zombies.map((unit) => unit.id));
  const afterEnemyIds = new Set(after.zombies.map((unit) => unit.id));
  const publicLostEnemyIds = events.filter((event) => event.type === 'enemy_lost' || event.type === 'unit_destroyed').flatMap((event) => {
    const payload = event.payload as Record<string, unknown>;
    const candidate = [payload.zombieId, payload.unitId, payload.id].find((value): value is string => typeof value === 'string');
    return candidate ? [candidate] : [];
  });
  const beforeUnits = new Map(before.units.map((unit) => [unit.id, unit] as const));
  const afterUnits = new Map(after.units.map((unit) => [unit.id, unit] as const));
  const beforeCheckpoints = new Map(before.checkpoints.map((checkpoint) => [checkpoint.id, checkpoint] as const));
  return {
    newlyInfectedSites: sortedUnique([...afterSites.values()].filter((site) => site.infected !== null && site.infected > 0 && beforeSites.get(site.id)?.infected === 0).map((site) => site.id)),
    beforeTurn: before.turn,
    afterTurn: after.turn,
    facilityChanges: facilityChanges(before, after, events),
    branchFlowChanges: branchFlowChanges(before, after),
    newlyRuinedSites: sortedUnique([...afterSites.values()].filter((site) => ['ruined', 'abandoned'].includes(site.status) && !['ruined', 'abandoned'].includes(beforeSites.get(site.id)?.status ?? '')).map((site) => site.id)),
    newlySpottedEnemies: sortedUnique([...afterEnemyIds].filter((id) => !beforeEnemyIds.has(id))),
    lostEnemies: sortedUnique(publicLostEnemyIds.filter((id) => beforeEnemyIds.has(id) && !afterEnemyIds.has(id))),
    unitHpChanges: [...afterUnits.values()].filter((unit) => beforeUnits.get(unit.id)?.hp !== undefined && beforeUnits.get(unit.id)!.hp !== unit.hp).map((unit) => ({ unitId: unit.id, before: beforeUnits.get(unit.id)!.hp, after: unit.hp })).sort((a, b) => a.unitId.localeCompare(b.unitId)),
    unitSupplyChanges: [...afterUnits.values()].filter((unit) => { const previous = beforeUnits.get(unit.id); return previous && (previous.currentFuel !== unit.currentFuel || previous.currentMilitaryGoods !== unit.currentMilitaryGoods); }).map((unit) => { const previous = beforeUnits.get(unit.id)!; return { unitId: unit.id, beforeFuel: previous.currentFuel, afterFuel: unit.currentFuel, beforeMilitaryGoods: previous.currentMilitaryGoods, afterMilitaryGoods: unit.currentMilitaryGoods }; }).sort((a, b) => a.unitId.localeCompare(b.unitId)),
    checkpointRoleChanges: after.checkpoints.filter((checkpoint) => beforeCheckpoints.get(checkpoint.id)?.role !== checkpoint.role).map((checkpoint) => ({ checkpointId: checkpoint.id, before: beforeCheckpoints.get(checkpoint.id)?.role ?? 'unknown', after: checkpoint.role })).sort((a, b) => a.checkpointId.localeCompare(b.checkpointId)),
  };
}

function pageSize(value: unknown): number {
  const size = value ?? DEFAULT_QUERY_PAGE_SIZE;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > MAX_QUERY_PAGE_SIZE) throw new SessionError('invalid_page_size', `pageSize must be an integer from 1 to ${MAX_QUERY_PAGE_SIZE}`);
  return size;
}

interface CursorValue { sessionId: string; revision: number; target: SessionQueryTarget; offset: number; filtersHash: string }
function encodeCursor(value: CursorValue): string { return Buffer.from(canonicalJson(value), 'utf8').toString('base64url'); }
function decodeCursor(value: string): CursorValue {
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as CursorValue;
    if (!isObject(decoded) || typeof decoded.sessionId !== 'string' || typeof decoded.revision !== 'number' || !QUERY_TARGETS.includes(decoded.target) || !Number.isSafeInteger(decoded.offset) || decoded.offset < 0 || typeof decoded.filtersHash !== 'string') throw new Error('shape');
    return decoded;
  } catch { throw new SessionError('invalid_cursor', 'query cursor is malformed'); }
}

function lazyIterableArray<T>(length: number, source: () => Iterable<T>): T[] {
  let iterator: Iterator<T> | null = null;
  let cursor = -1;
  let current: T | undefined;
  return lazyArray(length, (index) => {
    if (index < 0 || index >= length) throw new SessionError('artifact_index_invalid', 'Artifact history index is out of range');
    if (!iterator || index < cursor) { iterator = source()[Symbol.iterator](); cursor = -1; current = undefined; }
    while (cursor < index) {
      const next = iterator.next();
      if (next.done) throw new SessionError('artifact_corrupt', 'Artifact history ended before its declared length');
      cursor += 1;
      current = next.value;
    }
    return clone(current as T);
  });
}

function matchesFilters(item: JsonValue, filters: Record<string, JsonValue>): boolean {
  if (!isObject(item)) return Object.keys(filters).length === 0;
  return Object.entries(filters).every(([key, expected]) => {
    if (key === 'fromDecision' || key === 'toDecision') return true;
    if (key === 'qMin' || key === 'qMax' || key === 'rMin' || key === 'rMax') {
      const position = isObject(item.position) ? item.position : item;
      const axis = key[0]!.toLowerCase();
      const actual = position[axis];
      return typeof actual === 'number' && typeof expected === 'number' && (key.endsWith('Min') ? actual >= expected : actual <= expected);
    }
    if (key === 'legalOnly') return expected !== true || item.legal === true;
    if (key === 'q' || key === 'r') { const position = isObject(item.position) ? item.position : item; return position[key] === expected; }
    if (key === 'actionType') return (item.actionType ?? item.type) === expected;
    return item[key] === expected;
  });
}

export class SessionService {
  private readonly continuations = new Map<string, LoadedSession>();
  private readonly guidance = new Map<string, { commitIntegrityHash: string; history: SessionGuidanceHistory }>();
  private readonly runtimes = new Map<string, { commitIntegrityHash: string; runtime: SessionGameRuntime }>();
  private readonly activePlayTurns = new Set<string>();
  private readonly publicSnapshotInterval: number;
  public constructor(public readonly store: SessionStore, private readonly gameFactory: SessionGameFactory, private readonly identity: SessionVersionIdentity, options: SessionServiceOptions = {}) {
    const interval = options.publicSnapshotInterval ?? PUBLIC_SNAPSHOT_INTERVAL;
    if (!Number.isSafeInteger(interval) || interval < 1 || interval > PUBLIC_SNAPSHOT_INTERVAL) throw new SessionError('invalid_session_option', `publicSnapshotInterval must be an integer from 1 to ${PUBLIC_SNAPSHOT_INTERVAL}`);
    this.publicSnapshotInterval = interval;
  }

  public newSession(options: NewSessionOptions = {}): SessionStatusResult {
    if (!isObject(options)) throw new SessionError('invalid_session_option', 'new options must be a JSON object');
    if (options.scenarioId !== undefined && typeof options.scenarioId !== 'string') throw new SessionError('invalid_session_option', 'scenarioId must be a string');
    if (Object.keys(options).some(k => !['scenarioId','mapMode','mapSeed','gameplaySeed','sessionId','seed','agentId','checkpointInterval','preferredCommentLocale'].includes(k))) throw new SessionError('invalid_session_option', 'Unknown new option; UNA accepts only seed as game configuration');
    const sessionId = options.sessionId ?? newSessionId();
    const seed = requireSafeInteger(options.seed ?? 1, 'seed', Number.MIN_SAFE_INTEGER);
    const checkpointInterval = requireSafeInteger(options.checkpointInterval ?? DEFAULT_CHECKPOINT_INTERVAL, 'checkpointInterval', 1);
    const agentId = options.agentId ?? 'external-agent';
    const preferredCommentLocale = defaultCommentLocale(options.preferredCommentLocale);
    assertSafeIdentifier(sessionId, 'sessionId'); assertSafeIdentifier(agentId, 'agentId');
    const lock = this.store.acquireLock(sessionId);
    try {
      const runtime = this.gameFactory.createNew({ seed, agentId, scenarioId: options.scenarioId, mapMode: options.mapMode as NewSessionOptions['mapMode'], mapSeed: options.mapSeed as number | undefined, gameplaySeed: options.gameplaySeed as number | undefined });
      const observation = clone(runtime.getObservation());
      if (!([this.identity.mapId, FIXED_MAP_ID, RANDOM_MAP_ID] as string[]).includes(observation.map.id)) throw new SessionError('session_version_mismatch', `Runtime map ${observation.map.id} does not match ${this.identity.mapId}`);
      const publicConfig = clone(runtime.getRunArtifact().config) as unknown as JsonValue;
      const lineage = { parentSessionId: null, parentCheckpointId: null } satisfies SessionLineage;
      const descriptor = descriptorWithHash({ ...this.identity, mapId: observation.map.id }, this.store.manifest.storeId, { sessionId, seed, agentId, checkpointInterval, preferredCommentLocale, publicConfig, lineage, branchBase: null });
      const initialState = publicState(runtime, 0, ZERO_HASH);
      const initialSnapshot = this.store.writePayload('public', { kind: 'snapshot', document: { observation: initialState.observation, legalActions: initialState.legalActions, gameOver: initialState.gameOver, result: initialState.result }, documentHash: initialState.documentHash } satisfies SessionPublicSnapshotPayload);
      const runBase = runBaseWithHash({ sessionSchemaVersion: SESSION_SCHEMA_VERSION, artifactSchemaVersion: this.identity.artifactSchemaVersion, sessionId, seed, agentId, buildId: this.identity.buildId, publicConfig, fixedMap: this.store.writePayload('public', observation.map), initialPublicState: initialSnapshot, initialPublicHash: initialState.documentHash, ...lineage });
      const active = this.store.create(descriptor, runBase, clone(runtime.exportPrivateState()), initialState);
      const loaded = this.loadCompatible(active.sessionId);
      this.cacheRuntime(sessionId, loaded, runtime);
      return this.statusResult(loaded);
    } finally { lock.release(); }
  }

  public status(sessionId: string): SessionStatusResult {
    try {
      const lock = this.store.acquireExistingLock(sessionId);
      try {
        const loaded = this.loadCompatible(sessionId);
        this.restoreAndVerify(loaded, true);
        this.ensureAutomaticCheckpoint(loaded);
        this.store.recordDiagnostic(sessionId, 'activeSessionResumed', 'status');
        return this.statusResult(loaded);
      } finally { lock.release(); }
    } catch (error) { return this.rejectWithDiagnostics(sessionId, 'status', error); }
  }

  public step(sessionId: string, rawInput: unknown): SessionStepResult {
    try {
      let input: SessionStepInput;
      try { input = this.validateStepInput(rawInput); }
      catch (error) { this.store.recordDiagnostic(sessionId, 'inputFormatRejected', 'step'); throw this.withMetricsDetails(sessionId, error); }
      return this.commitStep(sessionId, input, null);
    } catch (error) { this.closeContinuation(sessionId); return this.rejectWithDiagnostics(sessionId, 'step', error); }
  }

  private commitStep(sessionId: string, input: SessionStepInput, request: { requestId: string; requestHash: string; requestedCommentLocale: SessionCommentLocale; expectations?: SessionPlayTurnExpectations } | null): SessionStepResult {
    const lock = this.store.acquireExistingLock(sessionId);
    try {
      const loaded = this.loadCompatible(sessionId, true);
      if (input.expectedRevision !== undefined && input.expectedRevision !== loaded.active.revision) {
        this.store.recordDiagnostic(sessionId, 'staleRevisionRejected', request ? 'play-turn' : 'step');
        throw new SessionError('stale_revision', `Expected revision ${input.expectedRevision}, current revision is ${loaded.active.revision}`);
      }
      if (loaded.publicState.gameOver) throw new SessionError('game_over', 'The Session is already over');
      const runtime = this.restoreAndVerify(loaded, true);
      this.ensureAutomaticCheckpoint(loaded);
      const beforeObservation = clone(runtime.getObservation());
      const beforeDocument: SessionPublicDocument = { observation: loaded.publicState.observation, legalActions: loaded.publicState.legalActions, gameOver: loaded.publicState.gameOver, result: loaded.publicState.result };
      const result = runtime.step(input);
      const accepted = result.error === null;
      const afterPrivate = runtime.exportPrivateState();
      if (!accepted && canonicalJson(this.store.writePrivateState(afterPrivate)) !== canonicalJson(loaded.active.privateState)) throw new SessionError('rejected_action_mutated_state', 'Rejected Action changed Private State or RNG');
      const afterObservation = clone(result.observation);
      const afterDocument = publicDocument(runtime);
      if (canonicalJson(afterDocument.observation) !== canonicalJson(traceObservation(afterObservation))) throw new SessionError('runtime_inconsistent', 'Runtime Step observation differs from current Observation');
      const beforeHash = loaded.publicState.documentHash;
      const afterHash = sha256Json(afterDocument);
      const nextDecision = loaded.active.decision + 1;
      const snapshot = nextDecision % this.publicSnapshotInterval === 0;
      const operations = createLosslessJsonDiff(beforeDocument as unknown as JsonValue, afterDocument as unknown as JsonValue);
      if (sha256Json(applyLosslessJsonDiff(beforeDocument as unknown as JsonValue, operations)) !== afterHash) throw new SessionError('public_diff_invalid', 'Generated public diff is not lossless');
      const payloadKind = snapshot ? 'snapshot' : operations.length === 0 ? 'unchanged' : 'diff';
      const payload = snapshot
        ? this.store.writePayload('public', { kind: 'snapshot', document: afterDocument, documentHash: afterHash } satisfies SessionPublicSnapshotPayload)
        : this.store.writePayload('public', { kind: 'diff', beforeDocumentHash: beforeHash, afterDocumentHash: afterHash, operations } satisfies SessionPublicDiffPayload);
      const stateDelta = deriveSessionStateDelta(beforeObservation, afterObservation, result.events);
      const stop = request ? playTurnStop(input.action, accepted, beforeObservation, afterObservation, request.expectations) : { reason: null, details: {} as JsonValue };
      const summary = summarizeActionResult(input.action, beforeObservation, afterObservation, result.events, result.error, loaded.active.revision, loaded.active.revision + 1);
      const withoutHash = { summary, decision: nextDecision, turn: beforeObservation.turn, phase: beforeObservation.phase, inputAction: cloneAction(input.action), decisionSummary: input.decisionSummary ?? null, requestedCommentLocale: request?.requestedCommentLocale ?? loaded.descriptor.preferredCommentLocale, requestId: request?.requestId ?? null, requestHash: request?.requestHash ?? null, playTurnStopReason: stop.reason, playTurnStopDetails: clone(stop.details), accepted, error: clone(result.error), events: clone(result.events), stateDelta, importantChanges: accepted ? deriveImportantChanges(beforeObservation, afterObservation, result.events) : [], beforePublicHash: beforeHash, afterPublicHash: afterHash, publicPayload: payload, publicPayloadKind: payloadKind, previousDecisionHash: loaded.active.traceHeadHash } satisfies Omit<PublicDecisionRecord, 'decisionHash'>;
      const record: PublicDecisionRecord = { ...withoutHash, decisionHash: decisionHash(withoutHash) };
      const nextPublic: SessionPublicState = { ...afterDocument, decision: nextDecision, traceHeadHash: record.decisionHash, documentHash: afterHash };
      const nextActive = this.store.commit({ descriptor: loaded.descriptor, previous: loaded.active, privateState: afterPrivate, publicState: nextPublic, decisionRecord: record, acceptedActionCount: loaded.active.acceptedActionCount + (accepted ? 1 : 0), invalidActionCount: loaded.active.invalidActionCount + (accepted ? 0 : 1) });
      if (!accepted) this.store.recordDiagnostic(sessionId, 'invalidDecision', request ? 'play-turn' : 'step');
      const committed: LoadedSession = { directory: loaded.directory, descriptor: loaded.descriptor, runBase: loaded.runBase, active: nextActive, privateState: afterPrivate, publicState: nextPublic, lastDecision: record };
      const checkpointsCreated = this.ensureAutomaticCheckpoint(committed);
      const history = this.guidanceFor(loaded);
      history.push(record);
      this.guidance.set(sessionId, { commitIntegrityHash: nextActive.commitIntegrityHash, history });
      this.cacheContinuation(sessionId, { ...committed, privateState: null });
      this.cacheRuntime(sessionId, committed, runtime);
      return { ...this.statusResult(committed), active: clone(nextActive), summary: clone(summary), accepted, error: clone(result.error), events: clone(result.events), stateDelta: clone(stateDelta), importantChanges: summarizeImportantChanges([{ decision: record.decision, changes: record.importantChanges }], record.decision, record.decision, nextActive.revision), decisionRecord: clone(record), checkpointsCreated };
    } catch (error) {
      this.closeContinuation(sessionId);
      throw error;
    } finally { lock.release(); }
  }

  public beginPlayTurn(sessionId: string): { startRevision: number; startTurn: number; status: SessionStatusResult; close: () => void } {
    const turnLock = this.store.acquirePlayTurnLock(sessionId);
    try {
      const status = this.status(sessionId);
      this.activePlayTurns.add(sessionId);
      let closed = false;
      return {
        startRevision: status.revision,
        startTurn: status.observation.turn,
        status,
        close: () => {
          if (closed) return;
          closed = true;
          this.activePlayTurns.delete(sessionId);
          this.closeContinuation(sessionId);
          turnLock.release();
        },
      };
    } catch (error) {
      turnLock.release();
      throw error;
    }
  }

  public playTurnAction(sessionId: string, rawInput: unknown): SessionPlayTurnActionResult {
    if (this.activePlayTurns.has(sessionId)) return this.playTurnActionWithinLock(sessionId, rawInput);
    const turnLock = this.store.acquirePlayTurnLock(sessionId);
    try { return this.playTurnActionWithinLock(sessionId, rawInput); }
    finally { this.closeContinuation(sessionId); turnLock.release(); }
  }

  private playTurnActionWithinLock(sessionId: string, rawInput: unknown): SessionPlayTurnActionResult {
    let input: SessionPlayTurnActionInput;
    try { input = this.validatePlayTurnAction(rawInput); }
    catch (error) {
      this.store.recordDiagnostic(sessionId, 'inputFormatRejected', 'play-turn');
      throw this.withMetricsDetails(sessionId, error);
    }
    const descriptor = this.store.getDescriptor(sessionId);
    this.assertDescriptorCompatible(descriptor);
    const requestedCommentLocale = descriptor.preferredCommentLocale;
    const requestContent = { action: input.action, decisionSummary: input.decisionSummary ?? null, requestedCommentLocale, expectedRevision: input.expectedRevision, expectations: input.expectations ?? null };
    const requestHash = sha256Json(requestContent);
    const indexed = this.store.lookupRequest(sessionId, input.requestId);
    if (indexed.status !== 'missing' && indexed.requestHash !== requestHash) {
      const current = this.loadCompatible(sessionId, true);
      throw new SessionError('request_id_conflict', `requestId ${input.requestId} was already used for different content`, {
        requestId: input.requestId,
        originalRequestHash: indexed.requestHash,
        suppliedRequestHash: requestHash,
        currentRevision: current.active.revision,
        currentObservation: compactSnapshot(current) as unknown as JsonValue,
        original: indexed.status === 'committed'
          ? { committed: true, decision: indexed.record.decision, accepted: indexed.record.accepted, error: indexed.record.error, stopReason: indexed.record.playTurnStopReason }
          : { committed: false },
      } as unknown as JsonValue);
    }
    if (indexed.status === 'committed') {
      const loaded = this.loadCompatible(sessionId, true);
      this.restoreAndVerify(loaded, true);
      return this.playTurnActionResult(this.statusResult(loaded), indexed.record, true);
    }
    const stepped = this.commitStep(sessionId, { action: input.action, decisionSummary: input.decisionSummary ?? null, expectedRevision: input.expectedRevision }, { requestId: input.requestId, requestHash, requestedCommentLocale, ...(input.expectations ? { expectations: input.expectations } : {}) });
    return this.playTurnActionResult(stepped, stepped.decisionRecord, false);
  }

  public playTurnPlan(sessionId: string, rawInput: unknown): SessionPlayTurnPlanResult {
    const plan = this.validatePlayTurnPlan(rawInput);
    const turn = this.beginPlayTurn(sessionId);
    const steps: SessionPlayTurnPlanResult['steps'] = [];
    const executedIndexes: number[] = [];
    let rejectedIndex: number | null = null;
    let expectedRevision = plan.expectedRevision;
    let stopReason: SessionPlayTurnStopReason | null = null;
    try {
      for (let index = 0; index < plan.actions.length; index += 1) {
        const action = plan.actions[index]!;
        let result: SessionPlayTurnActionResult;
        try { result = this.playTurnAction(sessionId, { type: 'action', ...action, expectedRevision }); }
        catch (error) {
          if (error instanceof SessionError && error.code === 'stale_revision') { stopReason = 'stale_revision'; break; }
          throw error;
        }
        const { observation: _observation, gameOver: _gameOver, result: _gameResult, ...briefResult } = result;
        steps.push(briefResult);
        expectedRevision = result.originalRevision;
        if (result.accepted) executedIndexes.push(index);
        else rejectedIndex = index;
        if (result.stopReason !== null) { stopReason = result.stopReason; break; }
      }
      const status = this.playTurnStatus(sessionId);
      const handled = new Set([...executedIndexes, ...(rejectedIndex === null ? [] : [rejectedIndex])]);
      const unexecutedIndexes = plan.actions.map((_action, index) => index).filter((index) => !handled.has(index));
      return { kind: 'plan-result', sessionId, startRevision: plan.expectedRevision, startTurn: turn.startTurn, currentRevision: status.revision, executedIndexes, rejectedIndex, unexecutedIndexes, stopReason, steps, observation: status.observation, gameOver: status.gameOver, result: status.result };
    } finally { turn.close(); }
  }

  /** CLI finite-plan path; event-loop yields keep temporary per-Decision graphs collectible. */
  public async playTurnPlanAsync(sessionId: string, rawInput: unknown): Promise<SessionPlayTurnPlanResult> {
    const plan = this.validatePlayTurnPlan(rawInput);
    const turn = this.beginPlayTurn(sessionId);
    const steps: SessionPlayTurnPlanResult['steps'] = [];
    const executedIndexes: number[] = [];
    let rejectedIndex: number | null = null;
    let expectedRevision = plan.expectedRevision;
    let stopReason: SessionPlayTurnStopReason | null = null;
    try {
      for (let index = 0; index < plan.actions.length; index += 1) {
        const action = plan.actions[index]!;
        let result: SessionPlayTurnActionResult;
        try { result = this.playTurnAction(sessionId, { type: 'action', ...action, expectedRevision }); }
        catch (error) {
          if (error instanceof SessionError && error.code === 'stale_revision') { stopReason = 'stale_revision'; break; }
          throw error;
        }
        const { observation: _observation, gameOver: _gameOver, result: _gameResult, ...briefResult } = result;
        steps.push(briefResult);
        expectedRevision = result.originalRevision;
        if (result.accepted) executedIndexes.push(index); else rejectedIndex = index;
        if (result.stopReason !== null) { stopReason = result.stopReason; break; }
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const status = this.playTurnStatus(sessionId);
      const handled = new Set([...executedIndexes, ...(rejectedIndex === null ? [] : [rejectedIndex])]);
      const unexecutedIndexes = plan.actions.map((_action, index) => index).filter((index) => !handled.has(index));
      return { kind: 'plan-result', sessionId, startRevision: plan.expectedRevision, startTurn: turn.startTurn, currentRevision: status.revision, executedIndexes, rejectedIndex, unexecutedIndexes, stopReason, steps, observation: status.observation, gameOver: status.gameOver, result: status.result };
    } finally { turn.close(); }
  }

  public closeContinuation(sessionId: string): void {
    this.continuations.delete(sessionId);
    this.runtimes.delete(sessionId);
    this.guidance.delete(sessionId);
  }

  public playTurnStatus(sessionId: string, expectedRevision?: number): SessionStatusResult {
    if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) throw new SessionError('invalid_play_turn_input', 'status expectedRevision must be a non-negative integer');
    const loaded = this.loadCompatible(sessionId, true);
    if (expectedRevision !== undefined && expectedRevision !== loaded.active.revision) throw new SessionError('stale_revision', `Expected revision ${expectedRevision}; current revision is ${loaded.active.revision}`);
    this.restoreAndVerify(loaded, true);
    return this.statusResult(loaded);
  }

  private playTurnActionResult(status: SessionStatusResult, record: PublicDecisionRecord, replayed: boolean): SessionPlayTurnActionResult {
    return {
      kind: 'action-result', requestId: record.requestId!, replayed, originalDecision: record.decision, originalRevision: record.decision,
      currentRevision: status.revision, summary: clone(record.summary), accepted: record.accepted, error: clone(record.error), events: clone(record.events), stateDelta: clone(record.stateDelta), importantChanges: summarizeImportantChanges([{ decision: record.decision, changes: record.importantChanges }], record.decision, record.decision, status.revision),
      stopReason: record.playTurnStopReason, stopDetails: clone(record.playTurnStopDetails), observation: status.observation, gameOver: status.gameOver, result: status.result,
    };
  }

  private validatePlayTurnAction(raw: unknown): SessionPlayTurnActionInput {
    if (!isObject(raw) || Object.keys(raw).some((key) => !['type', 'action', 'decisionSummary', 'expectedRevision', 'requestId', 'expectations'].includes(key)) || raw.type !== 'action') throw new SessionError('invalid_play_turn_input', 'play-turn action requires only type, action, optional decisionSummary, expectedRevision, requestId, and optional expectations');
    const expectedRevision = requireSafeInteger(raw.expectedRevision, 'expectedRevision', 0);
    const expectations = validatePlayTurnExpectations(raw.expectations);
    return { type: 'action', action: validatedAction(raw.action), decisionSummary: normalizeDecisionSummary(raw.decisionSummary), expectedRevision, requestId: normalizeRequestId(raw.requestId), ...(expectations ? { expectations } : {}) };
  }

  private validatePlayTurnPlan(raw: unknown): SessionPlayTurnPlanInput {
    if (!isObject(raw) || Object.keys(raw).some((key) => !['expectedRevision', 'actions'].includes(key)) || !Array.isArray(raw.actions)) throw new SessionError('invalid_play_turn_input', 'play-turn plan requires only expectedRevision and a finite actions array');
    if (raw.actions.length < 1 || raw.actions.length > MAX_PLAY_TURN_PLAN_ACTIONS) throw new SessionError('invalid_play_turn_input', `play-turn plan actions must contain 1-${MAX_PLAY_TURN_PLAN_ACTIONS} entries`);
    const expectedRevision = requireSafeInteger(raw.expectedRevision, 'expectedRevision', 0);
    const actions = raw.actions.map((action) => {
      if (!isObject(action) || Object.keys(action).some((key) => !['action', 'decisionSummary', 'requestId', 'expectations'].includes(key))) throw new SessionError('invalid_play_turn_input', 'each plan action requires action, optional decisionSummary, requestId, and optional expectations');
      const validated = this.validatePlayTurnAction({ type: 'action', ...action, expectedRevision });
      const { type: _type, expectedRevision: _revision, ...planAction } = validated;
      return planAction;
    });
    if (new Set(actions.map((action) => action.requestId)).size !== actions.length) throw new SessionError('invalid_play_turn_input', 'play-turn plan requestId values must be unique');
    return { expectedRevision, actions };
  }

  public saveCheckpoint(sessionId: string): SessionCheckpointMetadata {
    try {
      const lock = this.store.acquireExistingLock(sessionId);
      try { const loaded = this.loadCompatible(sessionId); this.restoreAndVerify(loaded); this.ensureAutomaticCheckpoint(loaded); return this.createCheckpoint(loaded, 'manual'); }
      finally { lock.release(); }
    } catch (error) { return this.rejectWithDiagnostics(sessionId, 'save-checkpoint', error); }
  }
  public listCheckpoints(sessionId: string): SessionCheckpointMetadata[] { try { return this.store.listCheckpoints(sessionId).map(clone); } catch (error) { return this.rejectWithDiagnostics(sessionId, 'list-checkpoints', error); } }

  public loadCheckpoint(sourceSessionId: string, checkpointId: string, newSessionId: string): SessionStatusResult {
    try {
      assertSafeIdentifier(newSessionId, 'newSessionId');
      const checkpoint = this.store.loadCheckpoint(sourceSessionId, checkpointId);
      this.assertDescriptorCompatible(checkpoint.source.descriptor);
      const ancestor = this.store.createAncestorManifestDetails(sourceSessionId, checkpoint.metadata.decision, checkpoint.metadata.publicDocumentHash);
      const branchBase: SessionBranchBase = { rootSessionId: checkpoint.source.descriptor.branchBase?.rootSessionId ?? sourceSessionId, parentSessionId: sourceSessionId, parentCheckpointId: checkpointId, baseDecision: checkpoint.metadata.decision, baseTraceHeadHash: checkpoint.metadata.publicTraceHeadHash, basePublicSnapshotHash: checkpoint.metadata.publicDocumentHash, ancestorManifestHash: ancestor.reference.contentHash };
      const lock = this.store.acquireLock(newSessionId);
      try {
        const lineage = { parentSessionId: sourceSessionId, parentCheckpointId: checkpointId } satisfies SessionLineage;
        const descriptor = descriptorWithHash({ ...this.identity, mapId: checkpoint.source.descriptor.mapId }, this.store.manifest.storeId, { sessionId: newSessionId, seed: checkpoint.source.descriptor.seed, agentId: checkpoint.source.descriptor.agentId, checkpointInterval: checkpoint.source.descriptor.checkpointInterval, preferredCommentLocale: checkpoint.source.descriptor.preferredCommentLocale, publicConfig: checkpoint.source.descriptor.publicConfig, lineage, branchBase });
        const runBase = runBaseWithHash({ sessionSchemaVersion: SESSION_SCHEMA_VERSION, artifactSchemaVersion: checkpoint.source.runBase.artifactSchemaVersion, sessionId: newSessionId, seed: checkpoint.source.runBase.seed, agentId: checkpoint.source.runBase.agentId, buildId: checkpoint.source.runBase.buildId, publicConfig: checkpoint.source.runBase.publicConfig, fixedMap: checkpoint.source.runBase.fixedMap, initialPublicState: checkpoint.source.runBase.initialPublicState, initialPublicHash: checkpoint.source.runBase.initialPublicHash, ...lineage });
        const active = this.store.create(descriptor, runBase, checkpoint.privateState, checkpoint.publicState, ancestor);
        const loaded = this.loadCompatible(active.sessionId);
        this.restoreAndVerify(loaded);
        this.store.recordDiagnostic(sourceSessionId, 'branchedSessionCreated', 'load-checkpoint');
        return this.statusResult(loaded);
      } finally { lock.release(); }
    } catch (error) { return this.rejectWithDiagnostics(sourceSessionId, 'load-checkpoint', error); }
  }

  /** No runtime restore, diagnostics, autosaves, checkpoint maintenance or guidance cache. */
  public boardProjection(sessionId:string, view:'current'|'turn-start', expected?:number) {
    const reader=new SessionStore(this.store.sessionsRoot,undefined,{publicReader:true});
    return reader.readBoardProjection(sessionId,(descriptor,runBase,current,records)=>{
      this.assertDescriptorCompatible(descriptor);
      const revision=current.decision, turn=current.observation.turn;
      if(expected!==undefined && revision!==expected) throw new SessionError('stale_revision',`Expected revision ${expected}, current revision is ${revision}`);
      const map=reader.readPayload<AgentMapObservation>(runBase.fixedMap,'Fixed Map');
      if (map.id!==current.observation.mapId || map.id!==descriptor.mapId) throw new SessionError('session_corrupt','Public map mismatch');
      // record.turn is the public turn BEFORE its decision. Keep only the last
      // snapshot and its bounded tail up to the first record of this turn.
      let found=false, start=revision;
      const tail:PublicDecisionRecord[]=[];
      for (const record of records) {
        if (view==='current' || found) continue;
        if (record.turn===turn) { found=true; start=record.decision-1; continue; }
        if (record.publicPayloadKind==='snapshot') tail.length=0;
        tail.push(record);
        if(tail.length>PUBLIC_SNAPSHOT_INTERVAL) throw new SessionError('public_snapshot_invalid','Snapshot interval exceeded');
      }
      let doc:SessionPublicDocument=current;
      if (found) {
        const snapshot=tail[0]?.publicPayloadKind==='snapshot'?tail.shift():undefined;
        doc=snapshot?this.snapshotDocument(snapshot,reader):this.initialDocument(runBase,reader);
        for(const record of tail) doc=this.applyDecisionPayload(doc,record,reader);
      }
      if (doc.observation.turn!==turn) throw new SessionError('board_image_turn_start_unavailable',`The public state at the start of turn ${turn} is not available in this Session's history`);
      return {revision,sourceRevision:start,frame:{map,observation:doc.observation}};
    });
  }

  public query(sessionId: string, rawInput: SessionQueryInput): SessionQueryResult {
    try {
      if (!isObject(rawInput) || !QUERY_TARGETS.includes(rawInput.target)) throw new SessionError('invalid_query', `query target must be one of ${QUERY_TARGETS.join(', ')}`);
      const lock = this.store.acquireExistingLock(sessionId);
      try {
        const loaded = this.loadCompatible(sessionId, true);
        const revision = loaded.active.revision;
        if (rawInput.expectedRevision !== undefined && (!Number.isSafeInteger(rawInput.expectedRevision) || rawInput.expectedRevision < 0)) throw new SessionError('invalid_query', 'expectedRevision must be a non-negative safe integer');
        if (rawInput.expectedRevision !== undefined && rawInput.expectedRevision !== revision) throw new SessionError('stale_revision', `Expected revision ${rawInput.expectedRevision}, current revision is ${revision}`);
        const filters = rawInput.filters === undefined ? {} : rawInput.filters;
        const filterErrors = validateQuerySchema(filters, QUERY_FILTER_SCHEMAS[rawInput.target]);
        if (filterErrors.length) throw new SessionError('invalid_query', filterErrors.join('; '));
        const filtersHash = sha256Json(filters);
        const cursor = rawInput.cursor ? decodeCursor(rawInput.cursor) : null;
        if (cursor && (cursor.sessionId !== sessionId || cursor.revision !== revision || cursor.target !== rawInput.target || cursor.filtersHash !== filtersHash)) throw new SessionError('stale_revision', 'query cursor does not belong to the current Session revision and filter');
        const offset = cursor?.offset ?? 0;
        const size = pageSize(rawInput.pageSize);
        if (rawInput.target === 'history') {
          const history = this.historyPage(loaded, filters, offset, size);
          const nextOffset = offset + history.items.length;
          const hasMore = nextOffset < history.total;
          return { sessionId, revision, target: rawInput.target, count: history.items.length, total: history.total, hasMore, nextCursor: hasMore ? encodeCursor({ sessionId, revision, target: rawInput.target, offset: nextOffset, filtersHash }) : null, items: history.items as unknown as JsonValue[] };
        }
        const runtime = this.restoreAndVerify(loaded, true);
        let value: JsonValue | undefined;
        let items: JsonValue[] = [];
        const observation = observationAtRevision(
          runtime ? runtime.getObservation() : restoreArtifactObservation(loaded.publicState.observation, this.store.readPayload<AgentMapObservation>(loaded.runBase.fixedMap, 'Fixed Map')),
          revision,
        );
        switch (rawInput.target) {
          case 'context-handoff': value = handoffJson(projectContextHandoff(observation, { sessionId, revision, preferredCommentLocale: loaded.descriptor.preferredCommentLocale, branchLineage: loaded.descriptor.branchBase }, this.guidanceFor(loaded).context)); break;
          case 'api': value = { ...(clone(runtime.getApiInfo?.() ?? { unavailable: true }) as unknown as Record<string, JsonValue>), queryContract: publicQueryContract() as unknown as JsonValue, sessionPlayTurn: clone(SESSION_PLAY_TURN_CAPABILITIES) as unknown as JsonValue, sessionBoardImage: clone(BOARD_IMAGE_HELP) as unknown as JsonValue } as unknown as JsonValue; break;
          case 'map': {
            const { tiles, ...mapInfo } = observation.map;
            value = { ...mapInfo, visibleTileKeys: loaded.publicState.observation.visibleTileKeys } as unknown as JsonValue;
            items = tiles as unknown as JsonValue[];
            break;
          }
          case 'strategic-map': {
            const graph = deriveStrategicMap(observation);
            const collection = filters.collection === 'edges' ? 'edges' : 'nodes';
            value = { mapId: graph.mapId, collection, nodeCount: graph.nodes.length, edgeCount: graph.edges.length, unconnectedFacilityCount: graph.unconnectedFacilityIds.length };
            items = strategicMapItems(graph, collection) as unknown as JsonValue[];
            break;
          }
          case 'route': {
            try { value = queryRoute(observation, filters as unknown as RouteQueryInput) as unknown as JsonValue; }
            catch (error) { if (error instanceof RouteQueryInputError) throw new SessionError('invalid_query', `${error.code}: ${error.message}`); throw error; }
            break;
          }
          case 'production-candidates':
          case 'attack-candidates': items = this.restoreAndVerify(loaded,true).queryCandidates?.(rawInput.target,filters) ?? []; break;
          case 'enemies': items=observation.zombies as unknown as JsonValue[]; break;
          case 'units': items = observation.units as unknown as JsonValue[]; break;
          case 'facilities': items = observation.facilities as unknown as JsonValue[]; break;
          case 'checkpoints': items = observation.checkpoints.map(c => ({ ...c, supplyExplanation: checkpointSupplyExplanation(observation, c.branchId, revision) })) as unknown as JsonValue[]; break;
          case 'branches': items = observation.roadBranches as unknown as JsonValue[]; break;
          case 'worker-assignments': items = observation.workerAssignmentCandidates.map(item => ({ ...item, revision })) as unknown as JsonValue[]; break;
          case 'population-transfers': items = observation.populationTransferCandidates.map(item => ({ ...item, revision })) as unknown as JsonValue[]; break;
          case 'construction': {
            const supplied = new Set(observation.supply.suppliedTileKeys);
            items = [...observation.checkpointPositionCandidates.map(c => ({ ...c, facilityType: 'checkpoint' as const })), ...observation.constructibleFacilityPositionCandidates.map(c => ({ ...c, actionType: 'BuildConstructibleFacility' as const })), ...observation.barbedWireCandidates.map(c => ({ ...c, actionType: 'BuildBarbedWire', facilityType: 'barbedWire', reasonCode: c.reason }))].map(item => ({ ...item, inSupply: supplied.has(`${item.position.q},${item.position.r}`), revision })) as unknown as JsonValue[]; break;
          }
          case 'legal-actions': items = loaded.publicState.legalActions as unknown as JsonValue[]; break;
          case 'forecast': value = { endTurnForecast: observation.endTurnForecast, strategicForecast: observation.strategicForecast } as unknown as JsonValue; break;
          case 'full-snapshot': value = { observation, legalActions: loaded.publicState.legalActions } as unknown as JsonValue; break;
        }
        const filtered = rawInput.target === 'strategic-map' ? items : items.filter((item) => matchesFilters(item, filters));
        if (offset > filtered.length) throw new SessionError('invalid_cursor', 'query cursor offset exceeds result size');
        const page = filtered.slice(offset, offset + size);
        const nextOffset = offset + page.length;
        const hasMore = nextOffset < filtered.length;
        const paginated = rawInput.target === 'map' || rawInput.target === 'strategic-map' || value === undefined;
        return { sessionId, revision, target: rawInput.target, count: paginated ? page.length : 1, total: paginated ? filtered.length : 1, hasMore, nextCursor: hasMore ? encodeCursor({ sessionId, revision, target: rawInput.target, offset: nextOffset, filtersHash }) : null, ...(page.length > 0 ? { items: clone(page) } : {}), ...(value !== undefined ? { value: clone(value) } : {}) };
      } finally { lock.release(); }
    } catch (error) {
      if (error instanceof SessionError && error.code === 'stale_revision') this.store.recordDiagnostic(sessionId, 'staleRevisionRejected', 'query');
      return this.rejectWithDiagnostics(sessionId, 'query', error);
    }
  }

  private historyPage(loaded: LoadedSession, filters: Record<string, JsonValue>, offset: number, size: number): { items: Array<Record<string, unknown>>; total: number } {
    const from = typeof filters.fromDecision === 'number' && Number.isSafeInteger(filters.fromDecision) ? Math.max(1, filters.fromDecision) : 1;
    const to = Math.min(loaded.active.decision, typeof filters.toDecision === 'number' && Number.isSafeInteger(filters.toDecision) ? filters.toDecision : loaded.active.decision);
    const total = Math.max(0, to - from + 1);
    if (offset > total) throw new SessionError('invalid_cursor', 'query cursor offset exceeds history result size');
    if (offset === total) return { items: [], total };
    const firstDecision = from + offset;
    const lastDecision = Math.min(to, firstDecision + size - 1);
    if (filters.includeSnapshots !== true) {
      const items: Array<Record<string, unknown>> = [];
      for (const record of this.store.iterateAllDecisionRecords(loaded.descriptor.sessionId, lastDecision)) {
        if (record.decision >= firstDecision) items.push(clone(record) as unknown as Record<string, unknown>);
      }
      return { items, total };
    }
    let baseSnapshot: PublicDecisionRecord | null = null;
    for (const record of this.store.iterateAllDecisionRecords(loaded.descriptor.sessionId, firstDecision - 1)) {
      if (record.publicPayloadKind === 'snapshot') baseSnapshot = record;
    }
    let document = baseSnapshot ? this.snapshotDocument(baseSnapshot) : this.initialDocument(loaded.runBase);
    const baseDecision = baseSnapshot?.decision ?? 0;
    const compressedItems: Buffer[] = [];
    for (const record of this.store.iterateAllDecisionRecords(loaded.descriptor.sessionId, lastDecision)) {
      if (record.decision <= baseDecision) continue;
      const before = document;
      document = this.applyDecisionPayload(document, record);
      if (record.decision >= firstDecision) compressedItems.push(gzipSync(Buffer.from(JSON.stringify({
        ...record,
        observationBefore: observationAtRevision(before.observation, record.decision - 1),
        legalActionsBefore: before.legalActions,
        observationAfter: observationAtRevision(document.observation, record.decision),
        legalActionsAfter: document.legalActions,
      }), 'utf8'), { level: 1 }));
    }
    const map = this.store.readPayload<AgentMapObservation>(loaded.runBase.fixedMap, 'Fixed Map');
    const items = lazyArray(compressedItems.length, (index) => {
      const item = JSON.parse(gunzipSync(compressedItems[index]!).toString('utf8')) as Record<string, unknown> & { observationBefore: SessionPublicDocument['observation']; observationAfter: SessionPublicDocument['observation'] };
      return { ...item, observationBefore: restoreArtifactObservation(item.observationBefore, map), observationAfter: restoreArtifactObservation(item.observationAfter, map) };
    });
    return { items, total };
  }

  private snapshotDocument(record: PublicDecisionRecord, reader=this.store): SessionPublicDocument {
    const snapshot = reader.readPayload<SessionPublicSnapshotPayload>(record.publicPayload, `Decision ${record.decision} Snapshot`);
    if (snapshot.kind !== 'snapshot' || snapshot.documentHash !== record.afterPublicHash || sha256Json(snapshot.document) !== snapshot.documentHash) throw new SessionError('public_snapshot_invalid', `Decision ${record.decision} Snapshot hash mismatch`);
    return clone(snapshot.document);
  }

  public exportArtifact(sessionId: string, outputPath?: string, options: { keepDirectory?: boolean; signal?: AbortSignal } = {}): SessionArtifactExport {
    let writer: ArtifactWriter | undefined;
    try {
      const loaded = this.loadCompatible(sessionId);
      this.restoreAndVerify(loaded);
      const requested = resolve(outputPath ?? join(loaded.directory, 'artifacts', `${sessionId}-d${String(loaded.active.decision).padStart(12, '0')}.nlth-artifact.zip`));
      const zipPath = requested.toLowerCase().endsWith('.zip') ? requested : `${requested}.zip`;
      const directoryPath = options.keepDirectory ? zipPath.slice(0, -4) : null;
      if (existsSync(zipPath) || existsSync(`${zipPath}.partial`) || (directoryPath && existsSync(directoryPath))) throw new SessionError('artifact_exists', `Refusing to overwrite Artifact output ${zipPath}`);
      writer = new ArtifactWriter(zipPath, directoryPath, options.signal);
      const streamHash = createHash('sha256');
      let decisionCount = 0, acceptedActionCount = 0, invalidActionCount = 0, payloadCount = 0;
      const fixedMap = this.store.readPayload<AgentMapObservation>(loaded.runBase.fixedMap, 'Fixed Map');
      let metricDocument = this.initialDocument(loaded.runBase);
      const metrics = createGameMetricsAccumulator(metricsMetadata(loaded.descriptor), restoreArtifactObservation(metricDocument.observation, fixedMap));
      const bytes = (value: unknown): Buffer => { const data = Buffer.from(`${canonicalJson(value)}\n`, 'utf8'); streamHash.update(data); return data; };
      const self = this;
      function *stream(): Generator<Buffer> {
        yield bytes({ kind: 'header', descriptor: loaded.descriptor, runBase: loaded.runBase, finalPublicHash: loaded.publicState.documentHash });
        for (const record of self.store.iterateAllDecisionRecords(sessionId)) {
          yield bytes({ kind: 'decision', record });
          decisionCount++;
          if (record.accepted) acceptedActionCount++; else invalidActionCount++;
          metricDocument = self.applyDecisionPayload(metricDocument, record);
          metrics.pushDecision({ record, ...(record.accepted ? { observationAfter: restoreArtifactObservation(metricDocument.observation, fixedMap) } : {}) });
        }
        const gameMetrics = publicMetrics(metrics.finish(restoreArtifactObservation(metricDocument.observation, fixedMap), loaded.publicState.result) as unknown as Record<string, unknown>);
        yield bytes({ kind: 'footer', result: loaded.publicState.result, gameMetrics, sessionMetrics: self.store.readSessionMetrics(sessionId) });
      }
      writer.add('artifact.ndjson', stream());
      for (const record of this.store.iterateAllDecisionRecords(sessionId)) if (this.copyPayloadToPackage(record.publicPayload, writer)) payloadCount++;
      if (this.copyPayloadToPackage(loaded.runBase.fixedMap, writer)) payloadCount++;
      if (this.copyPayloadToPackage(loaded.runBase.initialPublicState, writer)) payloadCount++;
      const withoutHash = { ...this.identity, mapId:loaded.descriptor.mapId, packageVersion: SESSION_ARTIFACT_PACKAGE_VERSION, sessionSchemaVersion: SESSION_SCHEMA_VERSION, sessionId, lineage: { parentSessionId: loaded.descriptor.parentSessionId, parentCheckpointId: loaded.descriptor.parentCheckpointId }, branchBase: loaded.descriptor.branchBase, decisionCount, acceptedActionCount, invalidActionCount, payloadCount, streamHash: streamHash.digest('hex') } satisfies Omit<SessionArtifactManifest, 'manifestHash'>;
      const manifest: SessionArtifactManifest = { ...withoutHash, manifestHash: sha256Json(withoutHash) };
      writer.add('manifest.json', [Buffer.from(`${canonicalJson(manifest)}\n`, 'utf8')]);
      writer.finish(path => this.readArtifact(path, { signal: options.signal }));
      return { ...manifest, artifactPath: zipPath, replayZipPath: zipPath, artifactDirectoryPath: directoryPath };
    } catch (error) {
      writer?.close();
      if (writer) return this.rejectWithDiagnostics(sessionId, 'artifact', new SessionError('artifact_export_incomplete', `Artifact was not finalized; partial output: ${writer.partialPath}. ${error instanceof Error ? error.message : String(error)}`));
      return this.rejectWithDiagnostics(sessionId, 'artifact', error);
    }
  }

  public readArtifact(packagePath: string, options: { signal?: AbortSignal } = {}): SessionArtifactManifest {
    const safeRoot = new ArtifactSource(packagePath, options.signal);
    try {
    const manifest = JSON.parse(safeRoot.read('manifest.json', 1024 * 1024).toString('utf8')) as SessionArtifactManifest;
    const expected = integrityHash(manifest as unknown as Record<string, unknown>, 'manifestHash');
    if (expected !== manifest.manifestHash || manifest.packageVersion !== SESSION_ARTIFACT_PACKAGE_VERSION || manifest.sessionSchemaVersion !== SESSION_SCHEMA_VERSION) throw new SessionError('artifact_corrupt', 'Artifact manifest is unsupported or corrupt');
    for (const field of ['appVersion', 'gameRulesVersion', 'saveFormatVersion', 'artifactSchemaVersion', 'agentApiVersion', 'observationApiVersion', 'bridgeApiVersion', 'buildId', 'gitCommit'] as const) {
      if (manifest[field] !== this.identity[field]) throw new SessionError('artifact_version_mismatch', `Artifact ${field} ${String(manifest[field])} does not match ${String(this.identity[field])}`);
    }
    const hash = createHash('sha256');
    for (const bytes of safeRoot.stream('artifact.ndjson')) hash.update(bytes);
    if (hash.digest('hex') !== manifest.streamHash) throw new SessionError('artifact_corrupt', 'Artifact stream hash mismatch');
    const lines = safeRoot.lines('artifact.ndjson');
    const first = lines.next();
    if (first.done) throw new SessionError('artifact_corrupt', 'Artifact stream is empty');
    const header = JSON.parse(first.value) as { kind: string; descriptor: SessionDescriptor; runBase: SessionRunBase; finalPublicHash: string };
    if (header.kind !== 'header' || header.descriptor.sessionId !== manifest.sessionId || header.runBase.sessionId !== manifest.sessionId) throw new SessionError('artifact_corrupt', 'Artifact header does not match its manifest');
    if (integrityHash(header.descriptor as unknown as Record<string, unknown>, 'descriptorIntegrityHash') !== header.descriptor.descriptorIntegrityHash || integrityHash(header.runBase as unknown as Record<string, unknown>, 'runBaseIntegrityHash') !== header.runBase.runBaseIntegrityHash) throw new SessionError('artifact_corrupt', 'Artifact header integrity hash mismatch');
    this.assertDescriptorCompatible(header.descriptor);
    if (canonicalJson(header.descriptor.branchBase) !== canonicalJson(manifest.branchBase) || header.descriptor.parentSessionId !== manifest.lineage.parentSessionId || header.descriptor.parentCheckpointId !== manifest.lineage.parentCheckpointId || header.runBase.parentSessionId !== manifest.lineage.parentSessionId || header.runBase.parentCheckpointId !== manifest.lineage.parentCheckpointId || header.runBase.seed !== header.descriptor.seed || header.runBase.agentId !== header.descriptor.agentId || header.runBase.buildId !== header.descriptor.buildId || canonicalJson(header.runBase.publicConfig) !== canonicalJson(header.descriptor.publicConfig)) throw new SessionError('artifact_corrupt', 'Artifact header lineage or Run Base differs from its manifest and descriptor');
    const map = this.readPackagePayload<AgentMapObservation>(safeRoot, header.runBase.fixedMap);
    if (map.id !== manifest.mapId) throw new SessionError('artifact_corrupt', 'Artifact fixed Map does not match manifest');
    const initial = this.readPackagePayload<SessionPublicSnapshotPayload>(safeRoot, header.runBase.initialPublicState);
    if (initial.kind !== 'snapshot' || initial.documentHash !== header.runBase.initialPublicHash || sha256Json(initial.document) !== initial.documentHash) throw new SessionError('artifact_corrupt', 'Artifact initial public Snapshot is corrupt');
    let document = initial.document;
    const metricAccumulator = createGameMetricsAccumulator(metricsMetadata(header.descriptor), restoreArtifactObservation(initial.document.observation, map));
    let previousHash = ZERO_HASH;
    let decisionCount = 0;
    let acceptedActionCount = 0;
    let invalidActionCount = 0;
    let footerSeen = false;
    let footerResult: unknown;
    let footerMetrics: unknown;
    let branchBaseSeen = header.descriptor.branchBase === null;
    if (header.descriptor.branchBase?.baseDecision === 0) {
      if (header.descriptor.branchBase.baseTraceHeadHash !== ZERO_HASH || initial.documentHash !== header.descriptor.branchBase.basePublicSnapshotHash) throw new SessionError('artifact_corrupt', 'Artifact zero-decision branch base is invalid');
      branchBaseSeen = true;
    }
    for (let next = lines.next(); !next.done; next = lines.next()) {
      const entry = JSON.parse(next.value) as { kind: string; record?: PublicDecisionRecord; result?: unknown; gameMetrics?: unknown };
      if (entry.kind === 'footer') {
        footerSeen = true;
        footerResult = entry.result;
        footerMetrics = entry.gameMetrics;
        const trailing = lines.next();
        if (!trailing.done) throw new SessionError('artifact_corrupt', 'Artifact stream contains data after its footer');
        break;
      }
      const record = entry.record;
      if (entry.kind !== 'decision' || !record) throw new SessionError('artifact_corrupt', 'Artifact stream contains an unknown record');
      const { decisionHash: _hash, ...withoutHash } = record;
      if (record.decision !== decisionCount + 1 || record.previousDecisionHash !== previousHash || !hashesEqual(decisionHash(withoutHash), record.decisionHash)) throw new SessionError('artifact_corrupt', 'Artifact Decision chain is invalid');
      document = this.applyPackageDecisionPayload(safeRoot, document, record);
      metricAccumulator.pushDecision({ record, ...(record.accepted ? { observationAfter: restoreArtifactObservation(document.observation, map) } : {}) });
      if (header.descriptor.branchBase && record.decision === header.descriptor.branchBase.baseDecision) {
        if (record.decisionHash !== header.descriptor.branchBase.baseTraceHeadHash || sha256Json(document) !== header.descriptor.branchBase.basePublicSnapshotHash) throw new SessionError('artifact_corrupt', 'Artifact branch base hashes do not match its flattened history');
        branchBaseSeen = true;
      }
      previousHash = record.decisionHash;
      decisionCount += 1;
      if (record.accepted) acceptedActionCount += 1; else invalidActionCount += 1;
    }
    const computedMetrics = publicMetrics(metricAccumulator.finish(restoreArtifactObservation(document.observation, map), document.result) as unknown as Record<string, unknown>);
    if (!footerSeen || !branchBaseSeen || decisionCount !== manifest.decisionCount || acceptedActionCount !== manifest.acceptedActionCount || invalidActionCount !== manifest.invalidActionCount || sha256Json(document) !== header.finalPublicHash || canonicalJson(document.result) !== canonicalJson(footerResult) || canonicalJson(computedMetrics) !== canonicalJson(footerMetrics)) throw new SessionError('artifact_corrupt', 'Artifact stream is incomplete or its final state differs');
    return manifest;
    } finally { safeRoot.close(); }
  }

  public replayArtifact(packagePath: string, options: { signal?: AbortSignal } = {}): { matched: true; decisionCount: number; result: unknown } {
    const manifest = this.readArtifact(packagePath, options);
    const safeRoot = new ArtifactSource(packagePath, options.signal);
    try {
    const lines = safeRoot.lines('artifact.ndjson');
    const first = lines.next();
    if (first.done) throw new SessionError('artifact_corrupt', 'Artifact stream is empty');
    const header = JSON.parse(first.value) as { descriptor: SessionDescriptor; finalPublicHash: string };
    this.assertDescriptorCompatible(header.descriptor);
    const runtime = this.gameFactory.createNew({ seed: header.descriptor.seed, agentId: header.descriptor.agentId, scenarioId: (header.descriptor.publicConfig as unknown as GameConfig).scenarioId, mapMode: (header.descriptor.publicConfig as unknown as GameConfig).mapMode, mapSeed: (header.descriptor.publicConfig as unknown as GameConfig).mapSeed ?? undefined, gameplaySeed: (header.descriptor.publicConfig as unknown as GameConfig).gameplaySeed ?? undefined });
    let decisionCount = 0;
    for (let next = lines.next(); !next.done; next = lines.next()) {
      const entry = JSON.parse(next.value) as { kind: string; record?: PublicDecisionRecord };
      if (entry.kind === 'footer') break;
      if (!entry.record) throw new SessionError('artifact_corrupt', 'Artifact Decision record is missing');
      const result = runtime.step({ action: entry.record.inputAction, decisionSummary: entry.record.decisionSummary });
      if ((result.error === null) !== entry.record.accepted) throw new SessionError('artifact_replay_mismatch', `Decision ${entry.record.decision} acceptance differs during Replay`);
      const replayDocument = publicDocument(runtime);
      if (sha256Json(replayDocument) !== entry.record.afterPublicHash) throw new SessionError('artifact_replay_mismatch', `Decision ${entry.record.decision} public state differs during Replay`);
      decisionCount += 1;
    }
    if (decisionCount !== manifest.decisionCount) throw new SessionError('artifact_replay_mismatch', 'Artifact Replay did not consume every Decision');
    return { matched: true, decisionCount, result: clone(runtime.getResult()) };
    } finally { safeRoot.close(); }
  }

  /** Explicit compatibility view backed by compressed observations and lazy record arrays. */
  public artifact(sessionId: string): SessionArtifact {
    const loaded = this.loadCompatible(sessionId);
    const map = this.store.readPayload<AgentMapObservation>(loaded.runBase.fixedMap, 'Fixed Map');
    let document = this.initialDocument(loaded.runBase);
    const initialObservation = restoreArtifactObservation(document.observation, map);
    const observations = new ObservationHistory();
    observations.push(initialObservation);
    const metricAccumulator = createGameMetricsAccumulator(metricsMetadata(loaded.descriptor), initialObservation);
    let acceptedCount = 0;
    let invalidCount = 0;
    let eventCount = 0;
    let decisionCount = 0;
    for (const record of this.store.iterateAllDecisionRecords(sessionId)) {
      document = this.applyDecisionPayload(document, record);
      const observationAfter = record.accepted ? restoreArtifactObservation(document.observation, map) : undefined;
      metricAccumulator.pushDecision({ record, ...(observationAfter ? { observationAfter } : {}) });
      if (observationAfter) { observations.push(observationAfter); acceptedCount += 1; }
      else if (record.error) invalidCount += 1;
      eventCount += record.events.length;
      decisionCount += 1;
    }
    if (decisionCount !== loaded.active.decision) throw new SessionError('trace_chain_invalid', 'Artifact history count differs from Active decision');
    const finalObservation = restoreArtifactObservation(document.observation, map);
    const metrics = publicMetrics(metricAccumulator.finish(finalObservation, loaded.publicState.result) as unknown as Record<string, unknown>);
    metrics.config = clone(loaded.descriptor.publicConfig);
    const recordSource = (): Iterable<PublicDecisionRecord> => this.store.iterateAllDecisionRecords(sessionId);
    const acceptedSource = function *(): Generator<GameAction> { for (const record of recordSource()) if (record.accepted) yield record.inputAction; };
    const invalidSource = function *(): Generator<{ decision: number; action: GameAction; error: NonNullable<PublicDecisionRecord['error']> }> { for (const record of recordSource()) if (!record.accepted && record.error) yield { decision: record.decision, action: record.inputAction, error: record.error }; };
    const eventSource = function *(): Generator<AgentPublicEvent> { for (const record of recordSource()) yield *record.events; };
    return {
      artifactSchemaVersion: loaded.descriptor.artifactSchemaVersion, appVersion: loaded.descriptor.appVersion, gameRulesVersion: loaded.descriptor.gameRulesVersion,
      agentApiVersion: loaded.descriptor.agentApiVersion, observationApiVersion: loaded.descriptor.observationApiVersion, bridgeApiVersion: loaded.descriptor.bridgeApiVersion,
      buildId: loaded.descriptor.buildId, mapId: loaded.descriptor.mapId, seed: loaded.descriptor.seed, config: clone(loaded.descriptor.publicConfig), agent: { id: loaded.descriptor.agentId },
      sessionId, lineage: { parentSessionId: loaded.descriptor.parentSessionId, parentCheckpointId: loaded.descriptor.parentCheckpointId },
      acceptedActions: lazyIterableArray(acceptedCount, acceptedSource), invalidAttempts: lazyIterableArray(invalidCount, invalidSource),
      decisionTrace: lazyIterableArray(decisionCount, recordSource), fixedMap: clone(map), observationTrace: observations.compactView(),
      events: lazyIterableArray(eventCount, eventSource), result: clone(loaded.publicState.result), metrics, sessionMetrics: this.store.readSessionMetrics(sessionId),
    } as SessionArtifact;
  }

  private initialDocument(runBase: SessionRunBase, reader=this.store): SessionPublicDocument {
    const snapshot = reader.readPayload<SessionPublicSnapshotPayload>(runBase.initialPublicState, 'Initial Public Snapshot');
    if (snapshot.kind !== 'snapshot' || sha256Json(snapshot.document) !== snapshot.documentHash || snapshot.documentHash !== runBase.initialPublicHash) throw new SessionError('public_snapshot_invalid', 'Initial Public Snapshot is corrupt');
    return clone(snapshot.document);
  }

  private applyDecisionPayload(before: SessionPublicDocument, record: PublicDecisionRecord, reader=this.store): SessionPublicDocument {
    if (sha256Json(before) !== record.beforePublicHash) throw new SessionError('public_diff_invalid', `Decision ${record.decision} has the wrong public base`);
    if (record.publicPayloadKind === 'snapshot') {
      const snapshot = reader.readPayload<SessionPublicSnapshotPayload>(record.publicPayload, `Decision ${record.decision} Snapshot`);
      if (snapshot.kind !== 'snapshot' || snapshot.documentHash !== record.afterPublicHash || sha256Json(snapshot.document) !== snapshot.documentHash) throw new SessionError('public_snapshot_invalid', `Decision ${record.decision} Snapshot hash mismatch`);
      return clone(snapshot.document);
    }
    const diff = reader.readPayload<SessionPublicDiffPayload>(record.publicPayload, `Decision ${record.decision} diff`);
    if (diff.kind !== 'diff' || diff.beforeDocumentHash !== record.beforePublicHash || diff.afterDocumentHash !== record.afterPublicHash) throw new SessionError('public_diff_invalid', `Decision ${record.decision} diff metadata mismatch`);
    const after = applyLosslessJsonDiff(before as unknown as JsonValue, diff.operations) as unknown as SessionPublicDocument;
    if (sha256Json(after) !== record.afterPublicHash) throw new SessionError('public_diff_invalid', `Decision ${record.decision} diff is not lossless`);
    return after;
  }

  private copyPayloadToPackage(reference: SessionPayloadReference, writer: ArtifactWriter): boolean {
    this.validateArtifactPayloadReference(reference);
    const refTarget = `payloads/${reference.domain}/refs/${reference.contentHash.slice(0, 2)}/${reference.contentHash}.json`;
    if (writer.has(refTarget)) return false;
    writer.add(refTarget, [Buffer.from(`${canonicalJson(reference)}\n`, 'utf8')]);
    for (const chunk of reference.chunks) {
      const target = `payloads/${reference.domain}/chunks/${chunk.hash.slice(0, 2)}/${chunk.hash}.gz`;
      if (writer.has(target)) continue;
      const source = assertSafeInputFile(this.store.safeRoot, join(this.store.sessionsRoot, 'pool', reference.domain, 'chunks', chunk.hash.slice(0, 2), `${chunk.hash}.gz`));
      function *blocks(): Generator<Buffer> {
        const fd = openSync(source, 'r');
        try { const buffer = Buffer.allocUnsafe(64 * 1024); let count: number; while ((count = readSync(fd, buffer)) > 0) yield buffer.subarray(0, count); } finally { closeSync(fd); }
      }
      writer.add(target, blocks());
    }
    return true;
  }

  private readPackagePayload<T>(packageRoot: ArtifactSource, reference: SessionPayloadReference): T {
    this.validateArtifactPayloadReference(reference);
    const indexed = JSON.parse(packageRoot.read(`payloads/${reference.domain}/refs/${reference.contentHash.slice(0, 2)}/${reference.contentHash}.json`, 1024 * 1024).toString('utf8')) as SessionPayloadReference;
    this.validateArtifactPayloadReference(indexed);
    if (canonicalJson(indexed) !== canonicalJson(reference)) throw new SessionError('artifact_corrupt', `Artifact payload index ${reference.contentHash} differs from its reference`);
    const logicalHash = createHash('sha256');
    const rawChunks: Buffer[] = [];
    let logicalBytes = 0;
    let compressedBytes = 0;
    for (const chunk of reference.chunks) {
      const compressed = packageRoot.read(`payloads/${reference.domain}/chunks/${chunk.hash.slice(0, 2)}/${chunk.hash}.gz`, ARTIFACT_CHUNK_BYTES * 2);
      if (compressed.length !== chunk.compressedBytes || !hashesEqual(sha256Bytes(compressed), chunk.hash)) throw new SessionError('artifact_corrupt', `Artifact payload chunk ${chunk.hash} is corrupt`);
      let raw: Buffer;
      try { raw = gunzipSync(compressed, { maxOutputLength: ARTIFACT_CHUNK_BYTES }); } catch { throw new SessionError('artifact_corrupt', `Artifact payload chunk ${chunk.hash} is invalid gzip`); }
      if (raw.length > ARTIFACT_CHUNK_BYTES) throw new SessionError('artifact_corrupt', `Artifact payload chunk ${chunk.hash} exceeds its decompressed bound`);
      logicalHash.update(raw); rawChunks.push(raw); logicalBytes += raw.length; compressedBytes += compressed.length;
      if (logicalBytes > reference.logicalBytes) throw new SessionError('artifact_corrupt', 'Artifact payload exceeds its declared size');
    }
    if (logicalBytes !== reference.logicalBytes || compressedBytes !== reference.compressedBytes || !hashesEqual(logicalHash.digest('hex'), reference.contentHash)) throw new SessionError('artifact_corrupt', `Artifact payload ${reference.contentHash} logical hash mismatch`);
    return JSON.parse(Buffer.concat(rawChunks, logicalBytes).toString('utf8')) as T;
  }

  private validateArtifactPayloadReference(reference: SessionPayloadReference): void {
    if (!isObject(reference) || reference.domain !== 'public' || reference.encoding !== 'canonical-json+gzip-chunks' || !/^[0-9a-f]{64}$/u.test(reference.contentHash) || !Number.isSafeInteger(reference.logicalBytes) || reference.logicalBytes < 0 || reference.logicalBytes > MAX_ARTIFACT_PAYLOAD_BYTES || !Number.isSafeInteger(reference.compressedBytes) || reference.compressedBytes < 0 || !Array.isArray(reference.chunks) || reference.chunks.length < 1 || reference.chunks.length > Math.ceil(MAX_ARTIFACT_PAYLOAD_BYTES / ARTIFACT_CHUNK_BYTES) + 1) throw new SessionError('artifact_corrupt', 'Artifact payload reference is invalid or oversized');
    for (const chunk of reference.chunks) if (!isObject(chunk) || !/^[0-9a-f]{64}$/u.test(chunk.hash) || !Number.isSafeInteger(chunk.compressedBytes) || chunk.compressedBytes < 1 || chunk.compressedBytes > ARTIFACT_CHUNK_BYTES * 2) throw new SessionError('artifact_corrupt', 'Artifact payload chunk reference is invalid');
  }

  private applyPackageDecisionPayload(root: ArtifactSource, before: SessionPublicDocument, record: PublicDecisionRecord): SessionPublicDocument {
    if (sha256Json(before) !== record.beforePublicHash) throw new SessionError('artifact_corrupt', `Artifact Decision ${record.decision} has the wrong public base`);
    if (record.publicPayloadKind === 'snapshot') {
      const snapshot = this.readPackagePayload<SessionPublicSnapshotPayload>(root, record.publicPayload);
      if (snapshot.kind !== 'snapshot' || snapshot.documentHash !== record.afterPublicHash || sha256Json(snapshot.document) !== snapshot.documentHash) throw new SessionError('artifact_corrupt', `Artifact Decision ${record.decision} Snapshot is corrupt`);
      return snapshot.document;
    }
    const diff = this.readPackagePayload<SessionPublicDiffPayload>(root, record.publicPayload);
    if (diff.kind !== 'diff' || diff.beforeDocumentHash !== record.beforePublicHash || diff.afterDocumentHash !== record.afterPublicHash) throw new SessionError('artifact_corrupt', `Artifact Decision ${record.decision} diff metadata mismatch`);
    const after = applyLosslessJsonDiff(before as unknown as JsonValue, diff.operations) as unknown as SessionPublicDocument;
    if (sha256Json(after) !== record.afterPublicHash) throw new SessionError('artifact_corrupt', `Artifact Decision ${record.decision} diff is not lossless`);
    return after;
  }

  private validateStepInput(raw: unknown): SessionStepInput {
    if (!isObject(raw) || Object.keys(raw).some((key) => !['action', 'decisionSummary', 'expectedRevision'].includes(key))) throw new SessionError('invalid_step_input', 'step input may contain only action, decisionSummary, and expectedRevision');
    if (!Object.prototype.hasOwnProperty.call(raw, 'action')) throw new SessionError('invalid_action_input', 'step input requires an action object');
    const expectedRevision = raw.expectedRevision === undefined ? undefined : requireSafeInteger(raw.expectedRevision, 'expectedRevision', 0);
    return { action: validatedAction(raw.action), decisionSummary: normalizeDecisionSummary(raw.decisionSummary), ...(expectedRevision === undefined ? {} : { expectedRevision }) };
  }

  private loadCompatible(sessionId: string, continuation = false): LoadedSession {
    if (continuation) {
      const cached = this.continuations.get(sessionId);
      if (cached) {
        const current = this.store.readCurrentHead(sessionId);
        this.assertDescriptorCompatible(current.descriptor);
        if (current.descriptor.descriptorIntegrityHash === cached.descriptor.descriptorIntegrityHash && current.active.commitIntegrityHash === cached.active.commitIntegrityHash) {
          this.cacheContinuation(sessionId, cached);
          return cached;
        }
        this.runtimes.delete(sessionId);
      }
    }
    // Rebuild derived guidance in the same streamed pass that verifies stored
    // history. A continued action then consumes only its newly committed record.
    let history: SessionGuidanceHistory | undefined;
    try {
      const loaded = this.store.load(sessionId, (record, descriptor) => {
        history ??= new SessionGuidanceHistory(descriptor.branchBase?.baseDecision ?? 0);
        history.push(record);
      });
      this.assertDescriptorCompatible(loaded.descriptor);
      history ??= new SessionGuidanceHistory(loaded.descriptor.branchBase?.baseDecision ?? 0);
      this.guidance.set(sessionId, { commitIntegrityHash: loaded.active.commitIntegrityHash, history });
      this.cacheContinuation(sessionId, loaded);
      return loaded;
    } catch (error) {
      this.closeContinuation(sessionId);
      throw error;
    }
  }

  private guidanceFor(loaded: LoadedSession): SessionGuidanceHistory {
    const cached = this.guidance.get(loaded.descriptor.sessionId);
    if (cached?.commitIntegrityHash !== loaded.active.commitIntegrityHash) throw new SessionError('session_corrupt', 'Guidance does not match the validated Active generation');
    return cached.history;
  }

  private statusResult(loaded: LoadedSession): SessionStatusResult {
    return statusResult(loaded, this.store.readSessionMetrics(loaded.descriptor.sessionId), this.store, this.guidanceFor(loaded));
  }
  private assertDescriptorCompatible(descriptor: SessionDescriptor): void {
    for (const field of ['appVersion', 'gameRulesVersion', 'saveFormatVersion', 'artifactSchemaVersion', 'agentApiVersion', 'observationApiVersion', 'bridgeApiVersion', 'buildId', 'gitCommit'] as const) if (descriptor[field] !== this.identity[field]) throw new SessionError('session_version_mismatch', `Session ${field} ${String(descriptor[field])} does not match ${String(this.identity[field])}`);
    if (!([this.identity.mapId,FIXED_MAP_ID,RANDOM_MAP_ID] as string[]).includes(descriptor.mapId)) throw new SessionError('session_version_mismatch','Unsupported Map');
    if (descriptor.preferredCommentLocale !== 'ja' && descriptor.preferredCommentLocale !== 'en') throw new SessionError('session_version_mismatch', 'Session preferredCommentLocale is unsupported; start a new Session');
  }

  /** Pure Action Preview for Portable/CLI callers; no Decision is recorded. */
  public previewBatch(sessionId: string, rawInput: unknown): {sessionId:string;revision:number;baseRevision:number;independent:boolean;results:{action:GameAction;preview:JsonValue}[]} {
    try {
      if(!isObject(rawInput) || Object.keys(rawInput).some(k=>!['actions','expectedRevision'].includes(k)) || !Array.isArray(rawInput.actions) || rawInput.actions.length<1 || rawInput.actions.length>100) throw new SessionError('invalid_preview_input','Batch Preview requires 1..100 actions and expectedRevision');
      const actions=rawInput.actions.map(validatedAction);
      const revision=requireSafeInteger(rawInput.expectedRevision,'expectedRevision',0);
      const lock=this.store.acquireExistingLock(sessionId);
      try {
        const loaded=this.loadCompatible(sessionId,true);
        if(revision!==loaded.active.revision) throw new SessionError('stale_revision',`Expected revision ${revision}, current revision is ${loaded.active.revision}`);
        const runtime=this.restoreAndVerify(loaded,true);
        if(!runtime.previewAction) throw new SessionError('preview_unavailable','Action Preview unavailable');
        return {sessionId,revision,baseRevision:revision,independent:true,results:actions.map(action=>({action:cloneAction(action),preview:clone(runtime.previewAction!(action,revision))}))};
      } finally { lock.release(); }
    } catch(error) { return this.rejectWithDiagnostics(sessionId,'preview',error); }
  }

  public preview(sessionId: string, rawInput: unknown): SessionPreviewResult {
    try {
      if (!isObject(rawInput)
        || Object.keys(rawInput).some((key) => !['action', 'expectedRevision'].includes(key))
        || !Object.prototype.hasOwnProperty.call(rawInput, 'action')) {
        throw new SessionError('invalid_preview_input', 'preview input requires only action and expectedRevision');
      }
      const input: SessionPreviewInput = {
        action: validatedAction(rawInput.action),
        expectedRevision: requireSafeInteger(rawInput.expectedRevision, 'expectedRevision', 0),
      };
      const lock = this.store.acquireExistingLock(sessionId);
      try {
        const loaded = this.loadCompatible(sessionId, true);
        if (input.expectedRevision !== loaded.active.revision) {
          throw new SessionError('stale_revision', `Expected revision ${input.expectedRevision}, current revision is ${loaded.active.revision}`);
        }
        if (loaded.publicState.gameOver) throw new SessionError('game_over', 'The Session is already over');
        const runtime = this.restoreAndVerify(loaded, true);
        if (!runtime.previewAction) throw new SessionError('preview_unavailable', 'This Session runtime does not provide Action Preview');
        return {
          sessionId,
          revision: loaded.active.revision,
          action: cloneAction(input.action),
          preview: clone(runtime.previewAction(input.action, loaded.active.revision)),
        };
      } finally { lock.release(); }
    } catch (error) {
      return this.rejectWithDiagnostics(sessionId, 'preview', error);
    }
  }

  private restoreAndVerify(loaded: LoadedSession, reuse = false): SessionGameRuntime {
    if (reuse) {
      const cached = this.runtimes.get(loaded.descriptor.sessionId);
      if (cached?.commitIntegrityHash === loaded.active.commitIntegrityHash) {
        this.runtimes.delete(loaded.descriptor.sessionId);
        this.runtimes.set(loaded.descriptor.sessionId, cached);
        return cached.runtime;
      }
      if (cached) this.runtimes.delete(loaded.descriptor.sessionId);
    }
    const runtime = this.gameFactory.restore({ privateState: clone(loaded.privateState), seed: loaded.descriptor.seed, agentId: loaded.descriptor.agentId, sessionId: loaded.descriptor.sessionId, decision: loaded.active.decision, traceHeadHash: loaded.active.traceHeadHash });
    const observation = runtime.getObservation();
    const stored = restoreArtifactObservation(loaded.publicState.observation, this.store.readPayload<AgentMapObservation>(loaded.runBase.fixedMap, 'Fixed Map'));
    if (canonicalJson(observation) !== canonicalJson(stored)) throw new SessionError('checkpoint_reconstruction_mismatch', 'Restored Observation differs from committed Public State');
    if (canonicalJson(runtime.getLegalActions()) !== canonicalJson(loaded.publicState.legalActions)) throw new SessionError('checkpoint_reconstruction_mismatch', 'Restored Legal Actions differ from committed Public State');
    if (reuse) this.cacheRuntime(loaded.descriptor.sessionId, loaded, runtime);
    return runtime;
  }

  private cacheContinuation(sessionId: string, loaded: LoadedSession): void {
    this.continuations.delete(sessionId);
    this.continuations.set(sessionId, loaded);
    while (this.continuations.size > MAX_CONTINUATION_CONTEXTS) {
      const oldest = this.continuations.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.continuations.delete(oldest);
      this.runtimes.delete(oldest);
      this.guidance.delete(oldest);
    }
  }

  private cacheRuntime(sessionId: string, loaded: LoadedSession, runtime: SessionGameRuntime): void {
    this.runtimes.delete(sessionId);
    this.runtimes.set(sessionId, { commitIntegrityHash: loaded.active.commitIntegrityHash, runtime });
    while (this.runtimes.size > MAX_CONTINUATION_CONTEXTS) {
      const oldest = this.runtimes.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.runtimes.delete(oldest);
    }
  }

  private ensureAutomaticCheckpoint(loaded: LoadedSession): SessionCheckpointMetadata[] {
    let kind: SessionCheckpointKind | null = null;
    if (loaded.active.gameOver) kind = 'final';
    else {
      const last = loaded.lastDecision;
      if (last?.accepted && last.inputAction.type === 'EndTurn' && loaded.active.phase === 'player' && loaded.active.currentTurn === last.turn + 1 && loaded.active.completedTurn > 0 && loaded.active.completedTurn % loaded.descriptor.checkpointInterval === 0) kind = 'periodic';
    }
    if (!kind) return [];
    const checkpointId = this.checkpointId(loaded, kind);
    // Automatic IDs are deterministic. Revalidating every historical checkpoint
    // here made N EndTurns read O(N²) payloads. Validate just this checkpoint;
    // explicit listing and loading still validate the requested stored history.
    return this.store.findCheckpoint(loaded.descriptor.sessionId, checkpointId) ? [] : [this.createCheckpoint(loaded, kind)];
  }

  private createCheckpoint(loaded: LoadedSession, kind: SessionCheckpointKind): SessionCheckpointMetadata {
    const descriptor = loaded.descriptor;
    const checkpoint = this.store.writeCheckpoint(loaded, { checkpointSchemaVersion: CHECKPOINT_SCHEMA_VERSION, sessionSchemaVersion: SESSION_SCHEMA_VERSION, appVersion: descriptor.appVersion, gameRulesVersion: descriptor.gameRulesVersion, saveFormatVersion: descriptor.saveFormatVersion, artifactSchemaVersion: descriptor.artifactSchemaVersion, agentApiVersion: descriptor.agentApiVersion, observationApiVersion: descriptor.observationApiVersion, bridgeApiVersion: descriptor.bridgeApiVersion, buildId: descriptor.buildId, gitCommit: descriptor.gitCommit, mapId: descriptor.mapId, seed: descriptor.seed, sessionId: descriptor.sessionId, checkpointId: this.checkpointId(loaded, kind), kind, parentSessionId: descriptor.parentSessionId, parentCheckpointId: descriptor.parentCheckpointId, publicConfigHash: sha256Json(descriptor.publicConfig), completedTurn: loaded.active.completedTurn, currentTurn: loaded.active.currentTurn, phase: loaded.active.phase, decision: loaded.active.decision, publicTraceHeadHash: loaded.active.traceHeadHash, createdAt: new Date().toISOString() });
    const metricKind: Record<SessionCheckpointKind, SessionDiagnosticEventKind> = { manual: 'manualCheckpointCreated', periodic: 'periodicCheckpointCreated', final: 'finalCheckpointCreated' };
    this.store.recordDiagnostic(descriptor.sessionId, metricKind[kind], `${kind}-checkpoint`);
    return checkpoint;
  }

  public recordInputFormatRejection(sessionId: string, operation = 'step'): SessionMetrics { this.store.recordDiagnostic(sessionId, 'inputFormatRejected', operation); return this.store.readSessionMetrics(sessionId); }
  private rejectWithDiagnostics<T>(sessionId: string, operation: string, error: unknown): T {
    if (!(error instanceof SessionError)) throw error;
    const message = error.message.toLowerCase();
    let kind: SessionDiagnosticEventKind | null = null;
    if (message.includes('buildid') || message.includes('build id')) kind = 'buildRejected';
    else if (error.code.includes('version_mismatch') || error.code.includes('version_unsupported')) kind = 'versionRejected';
    else if (message.includes('sha-256') || message.includes('hash') || error.code.includes('trace_chain') || error.code.includes('payload_hash')) kind = 'hashRejected';
    else if (
      error.code.includes('corrupt')
      || error.code.includes('reconstruction_mismatch')
      || [
        'ancestor_manifest_invalid',
        'artifact_replay_mismatch',
        'store_manifest_invalid',
        'request_index_invalid',
        'payload_missing',
        'payload_reference_invalid',
        'public_diff_invalid',
        'public_snapshot_invalid',
        'runtime_inconsistent',
        'rejected_action_mutated_state',
      ].includes(error.code)
    ) kind = 'corruptionRejected';
    if (kind) this.store.recordDiagnostic(sessionId, kind, operation);
    throw this.withMetricsDetails(sessionId, error);
  }
  private withMetricsDetails(sessionId: string, error: unknown): SessionError {
    const source = error instanceof SessionError ? error : new SessionError('session_operation_failed', error instanceof Error ? error.message : String(error));
    const existing = source.details && typeof source.details === 'object' && !Array.isArray(source.details) ? source.details as Record<string, JsonValue> : {};
    return new SessionError(source.code, source.message, { ...existing, sessionMetrics: this.store.readSessionMetrics(sessionId) as unknown as JsonValue });
  }
  private checkpointId(loaded: LoadedSession, kind: SessionCheckpointKind): string {
    const turn = String(loaded.active.completedTurn).padStart(3, '0');
    if (kind === 'periodic') return `after-turn-${turn}`;
    const decision = String(loaded.active.decision).padStart(6, '0');
    if (kind === 'final') return `final-turn-${turn}-d${decision}`;
    const prefix = `manual-turn-${turn}-d${decision}-`;
    const next = this.store.listCheckpoints(loaded.descriptor.sessionId).filter((checkpoint) => checkpoint.checkpointId.startsWith(prefix)).length + 1;
    return `${prefix}${String(next).padStart(3, '0')}`;
  }
}

function validatedAction(raw: unknown): GameAction {
  if (!isGameActionInput(raw)) throw new SessionError('invalid_action_input', 'action must be one bounded GameAction with only its documented fields');
  return JSON.parse(canonicalJson(raw)) as GameAction;
}
