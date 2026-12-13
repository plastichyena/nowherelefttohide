import type { GameAction, JsonValue } from '../core/types';
import type {
  AgentApiInfo,
  AgentGameResult,
  AgentMapObservation,
  AgentObservation,
  AgentPublicEvent,
  AgentPublicRunArtifact,
  AgentStepResult,
} from '../agent/types';

/** v1.6.9 deliberately rejects every earlier Session/Checkpoint continuation schema. */
import { CHECKPOINT_SCHEMA_VERSION, SESSION_SCHEMA_VERSION } from '../core/versions';
export { CHECKPOINT_SCHEMA_VERSION, SESSION_SCHEMA_VERSION } from '../core/versions';
import {SESSION_STORE_SCHEMA_VERSION,SESSION_ARTIFACT_PACKAGE_VERSION,PLAY_TURN_PROTOCOL_VERSION} from '../core/versions';
export {SESSION_STORE_SCHEMA_VERSION,SESSION_ARTIFACT_PACKAGE_VERSION,PLAY_TURN_PROTOCOL_VERSION} from '../core/versions';
export const DEFAULT_CHECKPOINT_INTERVAL = 5;
export const PUBLIC_SNAPSHOT_INTERVAL = 50;
export const DEFAULT_QUERY_PAGE_SIZE = 100;
export const MAX_QUERY_PAGE_SIZE = 500;
export const MAX_DECISION_SUMMARY_CODE_POINTS = 500;
export const MAX_PLAY_TURN_REQUEST_ID_CODE_POINTS = 128;
export const MAX_PLAY_TURN_LINE_BYTES = 1024 * 1024;
export const MAX_PLAY_TURN_PLAN_BYTES = 8 * 1024 * 1024;
export const MAX_PLAY_TURN_PLAN_ACTIONS = 64;
export const MAX_PLAY_TURN_REQUESTS = 256;
export const DEFAULT_PLAY_TURN_IDLE_TIMEOUT_MS = 5 * 60 * 1000;
export const ZERO_HASH = '0'.repeat(64);

export type SessionCommentLocale = 'ja' | 'en';

export type SessionCommand = 'new' | 'status' | 'step' | 'preview' | 'preview-batch' | 'play-turn' | 'save-checkpoint' | 'list-checkpoints' | 'load-checkpoint' | 'query' | 'artifact' | 'board-image';

export interface SessionVersionIdentity {
  appVersion: string;
  gameRulesVersion: string;
  saveFormatVersion: number | string;
  artifactSchemaVersion: string;
  agentApiVersion: string;
  observationApiVersion: string;
  bridgeApiVersion: string;
  buildId: string;
  gitCommit: string;
  mapId: string;
}

export interface SessionLineage { parentSessionId: string | null; parentCheckpointId: string | null }

export interface SessionBranchBase {
  rootSessionId: string;
  parentSessionId: string;
  parentCheckpointId: string;
  baseDecision: number;
  baseTraceHeadHash: string;
  basePublicSnapshotHash: string;
  ancestorManifestHash: string;
}

export interface SessionDescriptor extends SessionVersionIdentity, SessionLineage {
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  checkpointSchemaVersion: typeof CHECKPOINT_SCHEMA_VERSION;
  sessionId: string;
  storeId: string;
  branchBase: SessionBranchBase | null;
  seed: number;
  agentId: string;
  checkpointInterval: number;
  preferredCommentLocale: SessionCommentLocale;
  publicConfig: JsonValue;
  createdAt: string;
  descriptorIntegrityHash: string;
}

export interface SessionStoreManifest {
  storeSchemaVersion: typeof SESSION_STORE_SCHEMA_VERSION;
  storeId: string;
  publicPoolPath: 'pool/public';
  privatePoolPath: 'pool/private';
  chunkBytes: number;
  createdAt: string;
  manifestIntegrityHash: string;
}

export interface SessionPayloadChunk { hash: string; compressedBytes: number }
export interface SessionPayloadReference {
  domain: 'public' | 'private';
  contentHash: string;
  logicalBytes: number;
  compressedBytes: number;
  encoding: 'canonical-json+gzip-chunks' | 'utf8+gzip-chunks';
  chunks: SessionPayloadChunk[];
}

export type SessionTraceObservation = Omit<AgentObservation, 'map'> & { mapId: string; visibleTileKeys: string[] };
export interface SessionPublicDocument {
  observation: SessionTraceObservation;
  legalActions: GameAction[];
  gameOver: boolean;
  result: AgentGameResult | null;
}

export type JsonPatchOperation =
  | { op: 'set'; path: Array<string | number>; value: JsonValue }
  | { op: 'delete'; path: Array<string | number> }
  | { op: 'splice'; path: Array<string | number>; index: number; deleteCount: number; values: JsonValue[] };
export interface SessionPublicSnapshotPayload { kind: 'snapshot'; document: SessionPublicDocument; documentHash: string }
export interface SessionPublicDiffPayload { kind: 'diff'; beforeDocumentHash: string; afterDocumentHash: string; operations: JsonPatchOperation[] }
export interface SessionPublicHead {
  kind: 'head';
  decision: number;
  traceHeadHash: string;
  documentHash: string;
  snapshot: SessionPayloadReference;
  diffs: SessionPayloadReference[];
}
export interface SessionPrivateEnvelope { body: JsonValue; map: SessionPayloadReference | null; events: SessionPayloadReference[] }

export interface SessionStepInput { action: GameAction; decisionSummary?: string | null; expectedRevision?: number }

export interface SessionPlayTurnHpExpectation { unitId: string; minHp: number; maxHp: number }
export interface SessionPlayTurnExpectations {
  playerUnitHp?: SessionPlayTurnHpExpectation[];
  allowedNewCrisisReasonCodes?: import('../core/types').CrisisReasonCode[];
  allowedWorsenedCrisisReasonCodes?: import('../core/types').CrisisReasonCode[];
}
export interface SessionPlayTurnActionInput {
  type: 'action';
  action: GameAction;
  decisionSummary?: string | null;
  expectedRevision: number;
  requestId: string;
  expectations?: SessionPlayTurnExpectations;
}
export interface SessionPlayTurnQueryInput {
  type: 'query';
  target: SessionQueryTarget;
  expectedRevision?: number;
  cursor?: string;
  pageSize?: number;
  filters?: Record<string, JsonValue>;
}
export interface SessionPlayTurnPreviewInput {
  type: 'preview';
  action: GameAction;
  expectedRevision: number;
}
export interface SessionPlayTurnCloseInput { type: 'close' }
export interface SessionPlayTurnStatusInput { type: 'status'; expectedRevision?: number }
export type SessionPlayTurnRequest = SessionPlayTurnActionInput | SessionPlayTurnQueryInput | SessionPlayTurnPreviewInput | SessionPlayTurnCloseInput | SessionPlayTurnStatusInput;
export interface SessionPlayTurnPlanAction extends Omit<SessionPlayTurnActionInput, 'type' | 'expectedRevision'> {}
export interface SessionPlayTurnPlanInput { expectedRevision: number; actions: SessionPlayTurnPlanAction[] }

export type SessionPlayTurnStopReason =
  | 'rejected'
  | 'move_interrupted'
  | 'unexpected_unit_damage'
  | 'player_unit_lost'
  | 'new_enemy_spotted'
  | 'new_crisis'
  | 'crisis_worsened'
  | 'stale_revision'
  | 'game_over'
  | 'end_turn_completed';

export interface SessionStateDelta {
  beforeTurn?: number;
  afterTurn?: number;
  facilityChanges?: ReturnType<typeof import('../agent/facility-changes').facilityChanges>;
  branchFlowChanges?: ReturnType<typeof import('../agent/facility-changes').branchFlowChanges>;
  newlyInfectedSites: string[];
  newlyRuinedSites: string[];
  newlySpottedEnemies: string[];
  lostEnemies: string[];
  unitHpChanges: Array<{ unitId: string; before: number; after: number }>;
  unitSupplyChanges: Array<{ unitId: string; beforeFuel: number; afterFuel: number; beforeMilitaryGoods: number; afterMilitaryGoods: number }>;
  checkpointRoleChanges: Array<{ checkpointId: string; before: string; after: string }>;
}

/** Small hash-chained record. Observation/legal-action bodies live in the payload pool. */
export interface PublicDecisionRecord {
  summary?: import('../core/action-summary').ActionSummary;
  decision: number;
  turn: number;
  phase: AgentObservation['phase'];
  inputAction: GameAction;
  decisionSummary: string | null;
  requestedCommentLocale: SessionCommentLocale;
  /** Present only for play-turn writes; hashed into the immutable Decision record. */
  requestId: string | null;
  requestHash: string | null;
  playTurnStopReason: SessionPlayTurnStopReason | null;
  playTurnStopDetails: JsonValue;
  accepted: boolean;
  error: AgentStepResult['error'];
  events: AgentPublicEvent[];
  stateDelta: SessionStateDelta;
  importantChanges: import('../agent/decision-summary').ImportantChange[];
  beforePublicHash: string;
  afterPublicHash: string;
  publicPayload: SessionPayloadReference;
  publicPayloadKind: 'snapshot' | 'diff' | 'unchanged';
  previousDecisionHash: string;
  decisionHash: string;
}

export interface SessionAncestorEntry {
  sessionId: string;
  decision: number;
  decisionHash: string;
  previousDecisionHash: string;
  record: SessionPayloadReference;
}
export interface SessionAncestorManifest {
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  rootSessionId: string;
  baseDecision: number;
  baseTraceHeadHash: string;
  basePublicSnapshotHash: string;
  decisionCount: number;
  decisionEntries: SessionPayloadReference;
  ancestorManifestHash: string;
}

export interface SessionRunBase extends SessionLineage {
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  artifactSchemaVersion: string;
  sessionId: string;
  seed: number;
  agentId: string;
  buildId: string;
  publicConfig: JsonValue;
  fixedMap: SessionPayloadReference;
  initialPublicState: SessionPayloadReference;
  initialPublicHash: string;
  runBaseIntegrityHash: string;
}

export type SessionFileReference = SessionPayloadReference;

export interface ActiveCommit {
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  generation: number;
  revision: number;
  decision: number;
  localDecisionCount: number;
  completedTurn: number;
  currentTurn: number;
  phase: AgentObservation['phase'];
  traceHeadHash: string;
  publicDocumentHash: string;
  privateState: SessionPayloadReference;
  publicState: SessionPayloadReference;
  gameOver: boolean;
  result: AgentGameResult | null;
  acceptedActionCount: number;
  invalidActionCount: number;
  committedAt: string;
  commitIntegrityHash: string;
}

export type SessionCheckpointKind = 'periodic' | 'manual' | 'final';
export interface SessionCheckpointMetadata extends SessionVersionIdentity, SessionLineage {
  checkpointSchemaVersion: typeof CHECKPOINT_SCHEMA_VERSION;
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  checkpointId: string;
  kind: SessionCheckpointKind;
  seed: number;
  publicConfigHash: string;
  completedTurn: number;
  currentTurn: number;
  phase: AgentObservation['phase'];
  decision: number;
  privateState: SessionPayloadReference;
  publicState: SessionPayloadReference;
  publicDocumentHash: string;
  publicTraceHeadHash: string;
  createdAt: string;
  metadataIntegrityHash: string;
}

export interface SessionPublicState extends SessionPublicDocument { decision: number; traceHeadHash: string; documentHash: string }

export interface SessionCompactSnapshot {
  map?: {id:string;descriptor?:AgentMapObservation['descriptor']};
  terminal?: {progressActionsAllowed:false;result:AgentGameResult|null;details:string[]}|null;
  publicHealthForecast: ReturnType<typeof import('../core/public-health').compactPublicHealth>;
  publicHealth: AgentObservation['publicHealth'];
  nuclearObjective: AgentObservation['nuclearObjective'];
  refineryAllowance?: AgentObservation['refineryAllowance'];
  importantChanges: ReturnType<typeof import('../agent/decision-summary').summarizeImportantChanges>;
  combatHazards: ReturnType<typeof import('../agent/decision-summary').deriveCombatHazards>;
  availableCityPopulation: number;
  productionStops: JsonValue;
  barbedWire: AgentObservation['barbedWire'];
  roadBranches: Array<Pick<AgentObservation['roadBranches'][number], 'branchId' | 'direction' | 'managed' | 'activeCheckpointId' | 'currentPolicy' | 'nextArrivalTurn' | 'arrivalsEnded' | 'latestPublicFlow' | 'currentQueue'>>;
  apiVersion: string;
  gameRulesVersion: string;
  turn: number;
  phase: AgentObservation['phase'];
  resources: AgentObservation['resources'];
  population: AgentObservation['population'];
  facilities: Array<Pick<AgentObservation['facilities'][number], 'id' | 'type' | 'position' | 'status' | 'owner' | 'healthyPopulation' | 'infectedPopulation' | 'inSupply' | 'operationalStatus' | 'populationCapacity' | 'populationOperational' | 'populationUnavailableReason' | 'populationIncreaseAvailable' | 'populationDecreaseAvailable'> & { production: Pick<AgentObservation['facilities'][number]['production'], 'stoppedReason' | 'projectedPowerReason'>; recovery: Pick<AgentObservation['facilities'][number]['recovery'], 'status' | 'missingConditions'> }>;
  units: Array<Pick<AgentObservation['units'][number], 'id' | 'type' | 'unitType' | 'position' | 'hp' | 'maxHp' | 'proficiency' | 'attackChargesRemaining' | 'maxAttackCharges' | 'canMove' | 'canAttack' | 'inSupply' | 'currentFuel' | 'maxFuel' | 'currentMilitaryGoods' | 'maxMilitaryGoods' | 'fixedMilitaryGoodsUpkeepPerTurn' | 'attack' | 'baseRecruitAttack' | 'effectiveAttack' | 'movement' | 'effectiveMovementCostAtPosition' | 'baseRange' | 'effectiveRange' | 'rangeModifierReason' | 'emergencyMovementPoints' | 'emergencyMovementAvailable' | 'flightState' | 'movementDomain' | 'cargoUnitId' | 'cargoUnitType' | 'transportedByUnitId' | 'canTakeOff' | 'canLand' | 'canBoard' | 'canDisembark' | 'canRefuel' | 'canResupplyMilitaryGoods' | 'takeOffReasonCode' | 'landReasonCode' | 'supplyReasonCode' | 'production'>>;
  militaryDrone: AgentObservation['militaryDrone'];
  facilityObjectives: AgentObservation['facilityObjectives'];
  visibleEnemies: AgentObservation['zombies'];
  checkpoints: Array<Pick<AgentObservation['checkpoints'][number], 'id' | 'branchId' | 'position' | 'status' | 'role' | 'waiting' | 'screening' | 'approved' | 'infected' | 'currentPolicy' | 'providesSupply'> & { supplyExplanation: ReturnType<typeof import('../agent/decision-summary').checkpointSupplyExplanation> }>;
  horde: AgentObservation['horde'];
  victory: AgentObservation['victory'];
  crisisSummary: AgentObservation['crisisSummary'];
  endTurnRisk: AgentObservation['endTurnRisk'];
  forecastSummary: Record<string, JsonValue>;
  productionCapacity: JsonValue;
  supportHeadroom: NonNullable<AgentObservation['supportHeadroom']>;
  gameOver: boolean;
  result: AgentGameResult | null;
  availableActionTypes: Array<{ type: string; count: number; targetIds: string[]; modes: string[] }>;
  query: { command: 'query'; revision: number; defaultPageSize: number; maxPageSize: number; targets: SessionQueryTarget[] };
  playTurn: SessionPlayTurnCapabilities;
}

export interface SessionPlayTurnCapabilities {
  protocolVersion: typeof PLAY_TURN_PROTOCOL_VERSION;
  interactive: true;
  finitePlan: true;
  command: 'play-turn';
  portableLauncher: './run-session.sh';
  portableLauncherWindows: '.\\run-session.cmd';
  developmentLauncher: 'npm run session --';
  limits: { maxLineBytes: number; maxPlanBytes: number; maxPlanActions: number; maxRequests: number; idleTimeoutMs: number };
  inputSchema: JsonValue;
  finitePlanStopsOn: SessionPlayTurnStopReason[];
  exitsOn: Array<'successful_end_turn' | 'game_over' | 'explicit_close' | 'eof' | 'idle_timeout' | 'request_limit'>;
}

export interface SessionStatusResult {
  contextHandoff: import('./context-handoff').ContextHandoff;
  session: SessionDescriptor;
  active: ActiveCommit;
  revision: number;
  observation: SessionCompactSnapshot;
  gameOver: boolean;
  result: AgentGameResult | null;
  sessionMetrics: SessionMetrics;
}
export interface SessionStepResult extends SessionStatusResult {
  summary?: import('../core/action-summary').ActionSummary;
  accepted: boolean;
  error: AgentStepResult['error'];
  events: AgentPublicEvent[];
  stateDelta: SessionStateDelta;
  importantChanges: ReturnType<typeof import('../agent/decision-summary').summarizeImportantChanges>;
  decisionRecord: PublicDecisionRecord;
  checkpointsCreated: SessionCheckpointMetadata[];
}

export interface SessionPlayTurnActionResult {
  summary?: import('../core/action-summary').ActionSummary;
  kind: 'action-result';
  requestId: string;
  replayed: boolean;
  originalDecision: number;
  originalRevision: number;
  currentRevision: number;
  accepted: boolean;
  error: AgentStepResult['error'];
  events: AgentPublicEvent[];
  stateDelta: SessionStateDelta;
  importantChanges: ReturnType<typeof import('../agent/decision-summary').summarizeImportantChanges>;
  stopReason: SessionPlayTurnStopReason | null;
  stopDetails: JsonValue;
  observation: SessionCompactSnapshot;
  gameOver: boolean;
  result: AgentGameResult | null;
}

export interface SessionPlayTurnPlanResult {
  kind: 'plan-result';
  sessionId: string;
  startRevision: number;
  startTurn: number;
  currentRevision: number;
  executedIndexes: number[];
  rejectedIndex: number | null;
  unexecutedIndexes: number[];
  stopReason: SessionPlayTurnStopReason | null;
  steps: Array<Omit<SessionPlayTurnActionResult, 'observation' | 'gameOver' | 'result'>>;
  observation: SessionCompactSnapshot;
  gameOver: boolean;
  result: AgentGameResult | null;
}

export interface NewSessionOptions { mapMode?: import('../core/map-generation').MapMode; mapSeed?: number; gameplaySeed?: number; scenarioId?: string; sessionId?: string; seed?: number; agentId?: string; checkpointInterval?: number; preferredCommentLocale?: SessionCommentLocale }
export interface SessionGameRuntime {
  getApiInfo?(): AgentApiInfo;
  getObservation(): AgentObservation;
  getLegalActions(): GameAction[];
  queryCandidates?(target: 'production-candidates' | 'attack-candidates', filters?: Record<string, JsonValue>): JsonValue[];
  previewAction?(action: GameAction, baseRevision: number): JsonValue;
  step(input: SessionStepInput): AgentStepResult;
  isGameOver(): boolean;
  getResult(): AgentGameResult | null;
  getRunArtifact(): AgentPublicRunArtifact;
  exportPrivateState(): JsonValue;
}
export interface SessionGameFactory {
  createNew(options: { seed: number; agentId: string; scenarioId?: string; mapMode?: import('../core/map-generation').MapMode; mapSeed?: number; gameplaySeed?: number }): SessionGameRuntime;
  restore(options: { privateState: JsonValue; seed: number; agentId: string; sessionId: string; decision: number; traceHeadHash: string }): SessionGameRuntime;
}

export type SessionQueryTarget = import('../agent/query-contract').PublicQueryTarget;
export interface SessionQueryInput { target: SessionQueryTarget; expectedRevision?: number; cursor?: string; pageSize?: number; filters?: Record<string, JsonValue> }
export interface SessionPreviewInput { action: GameAction; expectedRevision: number }
export interface SessionPreviewResult {
  sessionId: string;
  revision: number;
  action: GameAction;
  preview: JsonValue;
}
export interface SessionQueryResult {
  sessionId: string;
  revision: number;
  target: SessionQueryTarget;
  count: number;
  total: number;
  hasMore: boolean;
  nextCursor: string | null;
  items?: JsonValue[];
  value?: JsonValue;
}

export interface SessionArtifactManifest extends SessionVersionIdentity {
  packageVersion: typeof SESSION_ARTIFACT_PACKAGE_VERSION;
  sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  lineage: SessionLineage;
  branchBase: SessionBranchBase | null;
  decisionCount: number;
  acceptedActionCount: number;
  invalidActionCount: number;
  payloadCount: number;
  streamHash: string;
  manifestHash: string;
}
export interface SessionArtifactExport extends SessionArtifactManifest {
  artifactPath: string;
  replayZipPath: string;
  artifactDirectoryPath: string | null;
}
/** Explicit compatibility read only; CLI never serializes this whole value. */
export interface SessionArtifact extends Record<string, unknown> { sessionId: string; lineage: SessionLineage; decisionTrace: PublicDecisionRecord[] }

export type SessionDiagnosticEventKind = 'activeSessionResumed' | 'manualCheckpointCreated' | 'periodicCheckpointCreated' | 'finalCheckpointCreated' | 'branchedSessionCreated' | 'hashRejected' | 'versionRejected' | 'buildRejected' | 'corruptionRejected' | 'invalidDecision' | 'inputFormatRejected' | 'staleRevisionRejected';
export interface SessionDiagnosticEvent { sessionSchemaVersion: typeof SESSION_SCHEMA_VERSION; sessionId: string; eventId: string; kind: SessionDiagnosticEventKind; operation: string; recordedAt: string; integrityHash: string }
export interface SessionMetrics {
  activeSessionResumes: number;
  manualCheckpointsCreated: number;
  periodicCheckpointsCreated: number;
  finalCheckpointsCreated: number;
  branchedSessionsCreated: number;
  hashRejections: number;
  versionRejections: number;
  buildRejections: number;
  corruptionRejections: number;
  invalidDecisions: number;
  inputFormatRejections: number;
  staleRevisionRejections: number;
  diagnosticIntegrityErrors: number;
}

export type SessionFaultStage = 'after-private-state-write' | 'after-public-state-write' | 'after-decision-write' | 'after-trace-append' | 'before-active-commit' | 'after-checkpoint-private-write' | 'after-checkpoint-public-write' | 'before-checkpoint-metadata';
export type SessionFaultInjector = (stage: SessionFaultStage) => void;

export class SessionError extends Error {
  public readonly code: string;
  public readonly details?: JsonValue;
  public constructor(code: string, message: string, details?: JsonValue) {
    super(message);
    this.name = 'SessionError';
    this.code = code;
    this.details = details;
  }
}
