import { beginTutorial, reduceTutorial, steps, tutorialTarget, type Tutorial, type TutorialEvent } from './tutorial';
import { tutorialAnnouncement, tutorialMarkup, tutorialMenu, tutorialModal, type TutorialModal } from './tutorialView';
import { mergeDisplayAlerts, compactCrisisText } from './status';
import { renderTerminalScore } from './terminalScore';
import { humanNames, localizeHumanReferences } from './displayNames';
import { panelViewModel, type PanelSource } from './panel';
import { resolveTileTargets, nextPrincipalTarget, selectableSelection, targetKey, type Selection } from './selection';
import { mapStartFields, bindMapStart, readMapStart, generateGame, proposeMapCorrections } from './map-start';
import { RULES_V169 } from '../core/rules-v169';
import { SCENARIOS, resolveScenario } from '../core/scenarios';
import { UNA_INTRO, renderSynopsis } from './story';
import { previewMove } from '../core/movement-query';
import { HELICOPTER_ASSETS, ARTILLERY_ASSETS } from './boardAssets';
import { renderAviationUnit, renderMilitaryDrone, renderFacilityObjectives } from './aviation';
import { aviationPreview } from '../core/aviation-preview';
import { RULES_V165 } from '../core/rules-v165';
import { previewArtillery, type ArtilleryPreview } from '../core/artillery';
import { RULES_V164 } from '../core/rules-v164';

export function renderArtilleryPreview(preview: ArtilleryPreview, locale: Locale): string {
  const ja=locale==='ja';
  return `<div class="artillery-preview"><strong>${ja?'砲撃照準':'Artillery aim'} ${preview.aimedHex.q},${preview.aimedHex.r} · ${ja?'命中率':'Hit'} ${preview.hitProbability*100}%</strong><p>${ja?'軍需品':'Military Goods'} −${preview.militaryGoodsCost} · ${ja?'爆風が届き得るヘックス':'Possible blast Hexes'} ${preview.possibleBlastHexes.length}</p>${preview.immediateDefeatPossible?`<p class="warning-text">${ja?'即時敗北の可能性があります。':'Immediate defeat is possible.'}</p>`:''}${preview.friendlyFirePossible?`<p class="warning-text">${ja?'味方・健康人口への被害の可能性':'Friendly units / healthy people at risk'}: ${preview.friendlyUnitIdsAtRisk.map(escapeHtml).join(', ')} ${preview.populationRisks.filter(p=>p.healthyPeoplePossible).map(p=>`${escapeHtml(p.siteId)} (${p.healthyPopulation??(ja?'人数非公開':'unknown population')})`).join(', ')}</p>`:''}<details><summary>${ja?'着弾候補・確率と人口被害':'Impact probabilities and population damage'}</summary><p>${preview.possibleImpactHexes.map(i=>`${i.position.q},${i.position.r}: ${(i.probability*100).toFixed(2)}%`).join(' · ')}</p><p>${ja?'各対象へ地形補正。直撃100%／隣接50%。以下は直接被害の期待値、連鎖は別途危険範囲で表示。':'Terrain applies per target: impact 100%, adjacent 50%. Expectations below are direct damage; chains are shown as additional risk.'}</p>${preview.populationRisks.map(p=>`<p>${escapeHtml(p.siteId)} · ${ja?'地形':'Terrain'} ×${p.terrainDamageMultiplier}: ${ja?'最大 / 期待死者':'Max / expected deaths'} ${p.maxDirectDeaths} / ${p.expectedDirectDeaths?.toFixed(2)??'?'}</p>`).join('')}${preview.unitRisks.map(u=>`<p>${escapeHtml(u.unitId)} · ${ja?'地形':'Terrain'} ×${u.terrainDamageMultiplier} · ${ja?'直接被害期待値':'Expected direct damage'} ${u.expectedDamage.toFixed(2)} · ${ja?'最大被害（連鎖含む）':'Max damage including chains'} ${u.maxDamage}</p>`).join('')}<p>${ja?'公開ガス連鎖が届き得るヘックス':'Known Gas-chain Hexes'}: ${preview.knownGasChainHexes.length}</p></details></div>`;
}
import { renderHealthDetails, renderNuclearObjective } from './publicHealth';
import { RULES_V163 } from '../core/rules-v163';
import { roadConnections } from '../core/roads';
import { showReplay } from '../replay/view';
import { TurnPlayback, turnPresentation, createPlaybackControls } from './turnPlayback';
import { presentationState } from './presentationState';
import { refugeeArrivalProjection } from '../core/refugees';
import { createDefaultConfig } from '../core/config';
import { effectiveZombieMovement } from '../core/zombie-movement';
import {
  forecastEndTurn,
  forecastFacilityProduction,
  getUnitLegalAttackProjections,
  getUnitLegalMoveFuelProjections,
  validateAction,
} from '../core/engine';
import { deriveStrategicForecast } from '../core/forecast';
import { deriveCrisisSummary as deriveCoreCrisisSummary, deriveEndTurnRisk as deriveCoreEndTurnRisk } from '../core/crisis';
import {
  createPublicCheckpointProjection,
  createPublicFacilityProjection,
  createPublicUnitProjection,
  checkpointBonusValue,
  type PublicEntityProjectionContext,
} from '../core/public-entities';
import type {
  AgentCheckpointObservation,
  AgentFacilityObservation,
  AgentMapTileObservation,
  AgentObservation,
  AgentUnitObservation,
} from '../agent/types';
import { APP_VERSION } from '../agent/types';
import { hexKey } from '../core/hex';
import {
  deriveCheckpointRole,
  getBlockingZombiesForCheckpoint,
  getBranchSupplyRadius,
  getSuppliedTileKeys,
  isHexSupplied,
} from '../core/supply';
import { getAerialVisibleTileKeys, getGroundVisionCoverageFrom, getPlayerVisionCoverage, getPlayerVisibleTileKeys } from '../core/visibility';
import { effectiveMovementCost, isUrbanHex } from '../core/terrain';
import { effectiveAttackForProficiency } from '../core/state';
import Phaser from 'phaser';
import type {
  CardinalDirection,
  CheckpointPolicy,
  CheckpointPositionCandidate,
  CheckpointStatus,
  CheckpointState,
  ConstructibleFacilityPositionCandidate,
  ConstructibleFacilityType,
  EndTurnForecast,
  FacilityState,
  GameAction,
  GameConfig,
  GameEvent,
  GamePhase,
  GameResult,
  GameState,
  HeadlessGame,
  HexCoord,
  HumanUnitType,
  ResourceType,
  PowerSupplyReason,
  RoadBranchId,
  UnitState,
} from '../core/types';
import {
  actionForCheckpointPolicy,
  actionForCheckpointActivation,
  actionForPopulationTransfer,
  actionForUnitProduction,
  actionForPowerSupply,
  actionForWorkerAssignment,
  clampInteger,
  findCheckpointAt,
  findFacilityAt,
  findUnit,
  isLegalAction,
  legalActionsForUnit,
  legalAttackTargets,
  legalMoveDestinations,
  populationLocationTotals,
  projectCityTransfer,
  workerAssignmentBounds,
} from './actions';
import { createBoardGame, type BoardAssetWarning, type BoardRenderState, type BoardVisionSelection, type HexBoardScene } from './board';
import {
  createTranslator,
  getInitialLocale,
  facilityLabel,
  unitLabel,
  persistLocale,
  toggleLocale,
  type Locale,
} from './i18n';
import {
  AutoSaveStore,
  decodeSaveCode,
  encodeSaveCode,
  exportSaveJson,
  importSaveJson,
} from '../persistence/save';
import type { SaveTiming } from '../persistence/save';
import { BOARD_ASSET_REGISTRY, resolveBoardAssetUrl } from './boardAssets';

export interface MovePreview {
  path: HexCoord[];
  destination: HexCoord;
  interceptionRisk?: number | string;
  firstInterception?: HexCoord | null;
  movementMode?: 'normal' | 'emergency';
  effectiveMovementCost?: number;
  fuelCost?: number;
  projectedFuelAfterMove?: number;
  [key: string]: unknown;
}

/** Narrow adapter expected from src/core/engine.ts. */
export interface UiGameEngine extends HeadlessGame {
  previewMove?: (unitId: string, destination: HexCoord) => MovePreview | unknown;
  /** v1.5.2 read-only context. Older test doubles may omit this method. */
  getQuery?: () => UiQueryContext;
}

/**
 * The UI consumes the same immutable Query Context as the Agent boundary.
 * Keep this structural so the Phaser controller can load against v1.5.1 test
 * doubles while the Core rolls the typed context out incrementally.
 */
export interface UiQueryContext {
  getBarbedWireCandidates?: () => ReturnType<typeof import('../core/barbed-wire').wireCandidates>;
  readonly revision?: number;
  getEndTurnForecast?: () => EndTurnForecast;
  getStrategicForecast?: () => unknown;
  getCrisisSummary?: () => unknown;
  getEndTurnRisk?: () => unknown;
  getSupply?: () => unknown;
  getVisibleTileKeys?: () => ReadonlySet<string> | readonly string[];
  getSuppliedTileKeys?: () => readonly string[];
  getVision?: () => unknown;
  getFacilityProduction?: () => readonly ReturnType<typeof forecastFacilityProduction>[number][];
  getUnitMoveProjections?: (unitId: string) => readonly unknown[];
  getUnitAttackProjections?: (unitId: string) => readonly unknown[];
  previewMove?: (unitId: string, destination: HexCoord) => MovePreview | unknown;
  getCheckpointPositionCandidates?: () => readonly CheckpointPositionCandidate[];
  getConstructibleFacilityPositionCandidates?: (facilityType: ConstructibleFacilityType) => readonly ConstructibleFacilityPositionCandidate[];
  getLegalActions?: () => readonly GameAction[];
  getLegalActionsForUnit?: (unitId: string) => readonly GameAction[];
  getLegalActionsForFacility?: (facilityId: string) => readonly GameAction[];
  getPublicUnitProjection?: (unitId: string) => AgentUnitObservation | null | undefined;
  getPublicFacilityProjection?: (facilityId: string) => AgentFacilityObservation | null | undefined;
  getPublicCheckpointProjection?: (checkpointId: string) => AgentCheckpointObservation | null | undefined;
}

export type EngineFactory = (snapshot?: GameState) => UiGameEngine;

type Screen = 'title' | 'game';
type SheetState = 'collapsed' | 'standard' | 'expanded';
const IS_DEVELOPMENT_BUILD = import.meta.env.DEV;
type ResourceAccordionKey = 'food' | 'civilianGoods' | 'militaryGoods' | 'fuel' | 'electricity';
type OverviewSectionKey = 'crisis' | 'population' | 'branches' | 'events' | 'forecast' | 'construction';
type CheckpointPlacement = {
  mode: 'build' | 'relocate';
  checkpointId?: string;
  branchId?: RoadBranchId;
};
type ConstructiblePlacement = {
  facilityType: ConstructibleFacilityType;
};
type CheckpointPreviewTarget = { branchId: RoadBranchId; position: HexCoord };
export type NavigationMode = 'map' | 'domestic';
export type { Selection } from './selection';
export type UnitActionMode = 'move' | 'attack' | null;

/** The v1.5.0 proficiency values are kept at the UI boundary so older
 * snapshots and test doubles remain renderable while Core rolls out the
 * formal fields. */
export type UnitProficiency = 'recruit' | 'regular' | 'veteran';

export interface UnitProficiencyViewModel {
  proficiency: UnitProficiency;
  recruitSurvivalTurns: number;
  recruitSurvivalTurnsRequired: number;
  regularZombieKills: number;
  veteranZombieKillsRequired: number;
  veteranPromotionPending: boolean;
  attackChargesRemaining: number;
  maxAttackCharges: number;
}

function boundedCount(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return Math.max(0, Math.trunc(fallback));
  return Math.max(0, Math.trunc(value));
}

/**
 * Read the public proficiency projection without trusting UI-authored
 * values.  This is deliberately a pure formatter helper; Core remains the
 * owner of promotion and charge transitions.
 */
export function unitProficiencyViewModel(
  unit: { type: string },
  config?: unknown,
): UnitProficiencyViewModel | null {
  if (!['police', 'nationalGuard', 'riotPolice', 'reconTeam', 'specialForces', 'ifv', 'fieldArtillery'].includes(String(unit.type))) return null;
  const source = unit as unknown as UnknownRecord;
  const configRecord = unknownRecord(config);
  const experience = configRecord.unitExperience && typeof configRecord.unitExperience === 'object'
    ? configRecord.unitExperience as UnknownRecord
    : {};
  const proficiencyValue = source.proficiency;
  const proficiency: UnitProficiency = proficiencyValue === 'recruit' || proficiencyValue === 'veteran' || proficiencyValue === 'regular'
    ? proficiencyValue
    : 'regular';
  const recruitRequired = boundedCount(experience.recruitSurvivalTurnsRequired, 5) || 5;
  const veteranRequired = boundedCount(experience.veteranZombieKillsRequired, 5) || 5;
  const maxChargesDefault = proficiency === 'veteran' ? 2 : 1;
  const maxAttackCharges = boundedCount(source.maxAttackCharges, maxChargesDefault) || maxChargesDefault;
  return {
    proficiency,
    recruitSurvivalTurns: boundedCount(source.recruitSurvivalTurns),
    recruitSurvivalTurnsRequired: recruitRequired,
    regularZombieKills: boundedCount(source.regularZombieKills),
    veteranZombieKillsRequired: veteranRequired,
    veteranPromotionPending: source.veteranPromotionPending === true,
    attackChargesRemaining: Math.min(maxAttackCharges, boundedCount(source.attackChargesRemaining, maxAttackCharges)),
    maxAttackCharges,
  };
}

function proficiencyLabel(proficiency: UnitProficiency, locale: Locale): string {
  const t = createTranslator(locale);
  return t(`proficiency.${proficiency}`);
}

export interface CrisisAlertViewModel {
  label?: string;
  detail?: string;
  id: string;
  severity: 'critical' | 'warning' | 'advisory';
  category: string;
  reasonCode: string;
  entityIds: string[];
  publicFacts: UnknownRecord;
}

export interface CrisisSummaryViewModel {
  alerts: CrisisAlertViewModel[];
  criticalCount: number;
  warningCount: number;
  advisoryCount: number;
}

function crisisSeverity(value: unknown): CrisisAlertViewModel['severity'] {
  return value === 'critical' || value === 'warning' || value === 'advisory' ? value : 'advisory';
}

/** Normalize the Core's public crisis projection for Human UI rendering. */
export function crisisSummaryViewModel(observation: Readonly<AgentObservation> | UnknownRecord): CrisisSummaryViewModel {
  const source = unknownRecord(observation);
  // Core Query returns the alert array directly; Agent Observation wraps it.
  const rawSummary = source.crisisSummary ?? source.crisis;
  const summary = unknownRecord(rawSummary);
  const rawAlerts = Array.isArray(rawSummary)
    ? rawSummary
    : Array.isArray(summary.alerts)
      ? summary.alerts
    : Array.isArray(source.crisisAlerts)
      ? source.crisisAlerts
      : [];
  const alerts = rawAlerts.map((raw, index): CrisisAlertViewModel => {
    const entry = unknownRecord(raw);
    const severity = crisisSeverity(entry.severity);
    const entityIds = Array.isArray(entry.entityIds)
      ? entry.entityIds.filter((id): id is string => typeof id === 'string').slice(0, 32)
      : [];
    const facts = unknownRecord(entry.publicFacts ?? entry.facts);
    return {
      id: typeof entry.id === 'string' && entry.id.length > 0 ? entry.id.slice(0, 128) : `crisis-${index}`,
      severity,
      category: typeof entry.category === 'string' ? entry.category.slice(0, 128) : '',
      reasonCode: typeof entry.reasonCode === 'string' ? entry.reasonCode.slice(0, 128) : '',
      entityIds,
      publicFacts: facts,
    };
  });
  const severityOrder: Record<CrisisAlertViewModel['severity'], number> = { critical: 0, warning: 1, advisory: 2 };
  alerts.sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity]
    || left.category.localeCompare(right.category)
    || left.reasonCode.localeCompare(right.reasonCode)
    || left.id.localeCompare(right.id));
  return {
    alerts,
    criticalCount: alerts.filter((alert) => alert.severity === 'critical').length,
    warningCount: alerts.filter((alert) => alert.severity === 'warning').length,
    advisoryCount: alerts.filter((alert) => alert.severity === 'advisory').length,
  };
}

function crisisReasonLabel(alert: CrisisAlertViewModel, locale: Locale): string {
  if (alert.label) return alert.label;
  const t = createTranslator(locale);
  const translated = alert.reasonCode ? t(`crisisReason.${alert.reasonCode}`) : '';
  if (translated && translated !== `crisisReason.${alert.reasonCode}`) return translated;
  if (alert.category) {
    const category = t(`crisisCategory.${alert.category}`);
    if (category !== `crisisCategory.${alert.category}`) return category;
  }
  return alert.reasonCode || alert.category || t('crisisAlert');
}

function crisisFactsLabel(alert: CrisisAlertViewModel, locale: Locale): string {
  if (alert.detail) return alert.detail;
  const t = createTranslator(locale);
  const facts = alert.publicFacts;
  const bodyKey = `alert.${alert.reasonCode}.body`;
  const body = t(bodyKey);
  if (body !== bodyKey) return body.replace(/\{([a-zA-Z]+)\}/g, (_match, key: string) => {
    const value = facts[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return ['probability', 'screeningProbability', 'rate', 'deficit'].includes(key)
        ? formatPercent(value, locale)
        : String(Math.round(value * 1000) / 1000);
    }
    if (key === 'reason') return stoppedReasonLabel(typeof value === 'string' ? value : null, locale);
    return value === undefined || value === null ? '—' : String(value);
  });
  const pieces: string[] = [];
  const infected = typeof facts.infected === 'number' ? boundedCount(facts.infected) : null;
  if (infected !== null) pieces.push(`${t('infected')} ${infected}`);
  const healthy = typeof facts.healthyPopulation === 'number' ? boundedCount(facts.healthyPopulation) : null;
  if (healthy !== null) pieces.push(`${t('healthyPopulation')} ${healthy}`);
  const units = typeof facts.suppressionCapableUnitCount === 'number' ? boundedCount(facts.suppressionCapableUnitCount) : null;
  if (units !== null) pieces.push(`${t('suppressionCapableUnits')} ${units}`);
  const fallbackDepth = typeof facts.fallbackDepth === 'number' ? boundedCount(facts.fallbackDepth) : null;
  if (fallbackDepth !== null) pieces.push(`${t('fallbackDepth')} ${fallbackDepth}`);
  const penaltyRatio = typeof facts.penaltyRatio === 'number' && Number.isFinite(facts.penaltyRatio) ? facts.penaltyRatio : null;
  if (penaltyRatio !== null) pieces.push(`${t('penaltyRatio')} ${formatPercent(penaltyRatio, locale)}`);
  const additionalFood = typeof facts.additionalFood === 'number' ? boundedCount(facts.additionalFood) : null;
  if (additionalFood !== null) pieces.push(`${t('additionalFood')} ${additionalFood}`);
  const additionalCivilianGoods = typeof facts.additionalCivilianGoods === 'number' ? boundedCount(facts.additionalCivilianGoods) : null;
  if (additionalCivilianGoods !== null) pieces.push(`${t('additionalCivilianGoods')} ${additionalCivilianGoods}`);
  const outageCount = typeof facts.outageCount === 'number' ? boundedCount(facts.outageCount) : null;
  if (outageCount !== null) pieces.push(`${t('housingOutage')} ${outageCount}`);
  return pieces.join(' · ');
}

/** Render the compact, persistent Crisis Strip used above the board. */
export function renderCrisisStrip(summary: CrisisSummaryViewModel, locale: Locale): string {
  const t = createTranslator(locale);
  const first = summary.alerts[0];
  if (!first) return '<section class="crisis-strip" data-crisis-strip hidden></section>';
  const remaining = Math.max(0, summary.alerts.length - 1);
  const count = remaining > 0 ? ` · ${t('crisisMore').replace('{0}', String(remaining))}` : '';
  return `<button type="button" class="crisis-strip severity-${first.severity}" data-action="open-crisis" data-crisis-strip aria-live="assertive" aria-label="${escapeHtml(t('crisisStripLabel'))}"><strong>${escapeHtml(t(`crisisSeverity.${first.severity}`))}</strong><span>${escapeHtml(crisisReasonLabel(first, locale))}${crisisFactsLabel(first, locale) ? ` · ${escapeHtml(crisisFactsLabel(first, locale))}` : ''}${escapeHtml(count)}</span></button>`;
}

/** Compact EndTurn fields are intentionally read-only Core projection data. */
export interface EndTurnRiskViewModel {
  readyUnits: string[];
  unitsWithMoveRemaining: string[];
  unitsWithAttackChargesRemaining: Array<{
    unitId: string;
    remainingMove: number;
    remainingAttackCharges: number;
    legalAttackCount: number;
    automaticSuppressionTargetId: string | null;
  }>;
  uncontainedInfectedSites: string[];
  criticalAlerts: CrisisAlertViewModel[];
  forecastGuaranteedDefeat: boolean;
}

export function endTurnRiskViewModel(observation: Readonly<AgentObservation> | UnknownRecord): EndTurnRiskViewModel {
  const source = unknownRecord(observation);
  const risk = unknownRecord(source.endTurnRisk ?? source.endTurn);
  // Preserve the Core object collections as well as older UI fixture shapes.
  const ids = (value: unknown): string[] => Array.isArray(value)
    ? value.map(entry => typeof entry === 'string' ? entry : unknownRecord(entry).unitId ?? unknownRecord(entry).id)
      .filter((id): id is string => typeof id === 'string').slice(0, 128)
    : [];
  const attackChargeUnits = Array.isArray(risk.unitsWithAttackChargesRemaining)
    ? risk.unitsWithAttackChargesRemaining.map((entry, index) => {
      if (typeof entry === 'string') {
        return {
          unitId: entry,
          remainingMove: 0,
          remainingAttackCharges: 1,
          legalAttackCount: 0,
          automaticSuppressionTargetId: null,
        };
      }
      const unit = unknownRecord(entry);
      return {
        unitId: typeof unit.unitId === 'string' ? unit.unitId : `unit-${index}`,
        remainingMove: boundedCount(unit.remainingMove ?? (unit.moveRemaining === true ? 1 : 0)),
        remainingAttackCharges: boundedCount(unit.remainingAttackCharges ?? unit.attackChargesRemaining),
        legalAttackCount: boundedCount(unit.legalAttackCount ?? (Array.isArray(unit.legalAttackTargetIds) ? unit.legalAttackTargetIds.length : 0)),
        automaticSuppressionTargetId: typeof unit.automaticSuppressionTargetId === 'string'
          ? unit.automaticSuppressionTargetId
          : typeof unit.suppressionTargetId === 'string' ? unit.suppressionTargetId : null,
      };
    }).filter((entry) => entry.unitId.length > 0).slice(0, 128)
    : [];
  const crisis = Array.isArray(risk.criticalAlerts)
    ? crisisSummaryViewModel({ crisisSummary: risk.criticalAlerts })
    : crisisSummaryViewModel(observation);
  const criticalIds = new Set(crisis.alerts.filter((alert) => alert.severity === 'critical').map((alert) => alert.id));
  const criticalAlerts = crisis.alerts.filter((alert) => criticalIds.has(alert.id));
  return {
    readyUnits: ids(risk.readyUnits),
    unitsWithMoveRemaining: ids(risk.unitsWithMoveRemaining),
    unitsWithAttackChargesRemaining: attackChargeUnits.length > 0
      ? attackChargeUnits
      : ids(risk.unitsWithAttackRemaining).map((unitId) => ({
        unitId,
        remainingMove: 0,
        remainingAttackCharges: 1,
        legalAttackCount: 0,
        automaticSuppressionTargetId: null,
      })),
    uncontainedInfectedSites: ids(risk.uncontainedInfectedSites),
    criticalAlerts,
    forecastGuaranteedDefeat: risk.forecastGuaranteedDefeat === true
      || unknownRecord(source.strategicForecast).guaranteedDefeat !== undefined
        && unknownRecord(source.strategicForecast).guaranteedDefeat !== null
        && unknownRecord(unknownRecord(source.strategicForecast).guaranteedDefeat).guaranteed === true,
  };
}

/** True when the Core says Human UI should ask before EndTurn. */
export function shouldConfirmEndTurn(
  summary: CrisisSummaryViewModel,
  risk: EndTurnRiskViewModel,
): boolean {
  return summary.criticalCount > 0
    || risk.criticalAlerts.length > 0
    || risk.unitsWithAttackChargesRemaining.length > 0
    || risk.uncontainedInfectedSites.length > 0
    || risk.forecastGuaranteedDefeat;
}

function overviewSectionMarkup(
  section: OverviewSectionKey,
  title: string,
  summary: string,
  content: string,
  open: boolean,
  locale: Locale,
): string {
  const t = createTranslator(locale);
  const actionLabel = open ? t('collapseSection') : t('expandSection');
  return `<section class="overview-section overview-${section}" data-overview-section="${section}"><button type="button" class="overview-section-toggle" data-action="toggle-overview" data-section="${section}" aria-expanded="${String(open)}" aria-controls="overview-content-${section}" aria-label="${escapeHtml(`${title}: ${actionLabel}`)}"><span class="overview-section-title"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(summary)}</small></span><span class="overview-chevron" aria-hidden="true">${open ? '⌄' : '›'}</span></button><div id="overview-content-${section}" class="overview-section-content"${open ? '' : ' hidden'}>${content}</div></section>`;
}

function crisisEntityTarget(alert: CrisisAlertViewModel): { kind: string; id: string } | null {
  const facts = alert.publicFacts;
  let kind = typeof facts.entityKind === 'string' ? facts.entityKind : typeof facts.siteKind === 'string' ? facts.siteKind : '';
  if (!kind) {
    kind = alert.category === 'unit_supply'
      ? 'unit'
      : alert.category === 'checkpoint_defense'
        ? 'checkpoint'
        : alert.category === 'infection'
          ? 'facility'
          : '';
  }
  const id = typeof facts.entityId === 'string' ? facts.entityId : alert.entityIds[0] ?? '';
  if (!id || !['unit', 'zombie', 'facility', 'checkpoint'].includes(kind)) return null;
  return { kind, id };
}

function renderCrisisList(
  summary: CrisisSummaryViewModel,
  locale: Locale,
  expandedGroups: ReadonlySet<CrisisAlertViewModel['severity']> = new Set(),
): string {
  const t = createTranslator(locale);
  if (summary.alerts.length === 0) return `<div class="empty-state crisis-empty"><span class="empty-glyph">✓</span><p>${escapeHtml(t('crisisNone'))}</p></div>`;
  const groups: Array<CrisisAlertViewModel['severity']> = ['critical', 'warning', 'advisory'];
  const content = groups.map((severity) => {
    const alerts = summary.alerts.filter((alert) => alert.severity === severity);
    if (alerts.length === 0) return '';
    const expanded = expandedGroups.has(severity);
    const visible = expanded ? alerts : alerts.slice(0, 3);
    const rows = visible.map((alert) => {
      const target = crisisEntityTarget(alert);
      const facts = crisisFactsLabel(alert, locale);
      const attrs = target
        ? ` data-entity-kind="${escapeHtml(target.kind)}" data-entity-id="${escapeHtml(target.id)}"`
        : '';
      const q = typeof alert.publicFacts.q === 'number' ? Math.trunc(alert.publicFacts.q) : null;
      const r = typeof alert.publicFacts.r === 'number' ? Math.trunc(alert.publicFacts.r) : null;
      const coordinateAttrs = q !== null && r !== null ? ` data-q="${q}" data-r="${r}"` : '';
      const tag = target || coordinateAttrs ? 'button' : 'article';
      const close = tag === 'button' ? ` type="button" class="crisis-alert crisis-alert-action" data-action="focus-crisis-alert"${attrs}${coordinateAttrs}` : ' class="crisis-alert"';
      return `<${tag}${close}><span class="crisis-alert-severity" aria-hidden="true">${severity === 'critical' ? '!' : severity === 'warning' ? '⚠' : 'i'}</span><span class="crisis-alert-copy"><strong>${escapeHtml(crisisReasonLabel(alert, locale))}</strong>${facts ? `<small>${escapeHtml(facts)}</small>` : ''}</span></${tag}>`;
    }).join('');
    const more = alerts.length > visible.length ? `<button type="button" class="text-button crisis-more" data-action="show-more-crisis" data-crisis-severity="${severity}">${escapeHtml(t('crisisMore').replace('{0}', String(alerts.length - visible.length)))}</button>` : '';
    return `<section class="crisis-group severity-${severity}" data-crisis-group="${severity}"><h4>${escapeHtml(t(`crisisSeverity.${severity}`))} <small>${alerts.length}</small></h4><div class="crisis-alert-list">${rows}</div>${more}</section>`;
  }).join('');
  return `<div class="crisis-list">${content}</div>`;
}

export interface UnitActionAvailability {
  move: boolean;
  attack: boolean;
  wait: boolean;
}

export interface CheckpointCandidateViewModel {
  candidate: CheckpointPositionCandidate;
  reason: string | null;
}

export type CheckpointRole = 'active' | 'standby' | 'dormant' | 'remnant' | 'ruined' | 'abandoned';

export interface CheckpointRoleViewModel {
  id: string;
  branchId: RoadBranchId;
  position: HexCoord;
  status: CheckpointStatus;
  role: CheckpointRole;
  waiting: number;
  screening: number;
  approved: number;
  infected: number;
}

export interface BranchPanelViewModel {
  branchId: RoadBranchId;
  direction: CardinalDirection | string;
  activeCheckpointId: string | null;
  standbyCheckpointIds: string[];
  dormantCheckpointIds: string[];
  fallbackAvailable: boolean;
  currentPolicy: CheckpointPolicy;
  preparedPostCount: number;
  preparedPostLimit: number;
  checkpoints: CheckpointRoleViewModel[];
}

type UnknownRecord = Record<string, unknown>;

function unknownRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' ? value as UnknownRecord : {};
}

export interface VictoryProgressViewModel {
  finalPendingCount: number;
  finalMapCount: number;
  finalPendingClear: boolean;
  finalMapClear: boolean;
}

function nonNegativeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

/**
 * Project the v1.5.6 Victory facts for the Human UI.
 *
 * Final victory is based on the Final roster's Pending entries and the
 * remaining Final roster Zombies on the Map. Supply cleanup is deliberately
 * excluded; non-Final Zombies may remain when both public facts are clear.
 */
export function victoryProgressViewModel(state: Readonly<GameState>): VictoryProgressViewModel {
  const horde = unknownRecord(state.horde);
  const publicPending = horde.finalPendingCount;
  let finalPendingCount: number;
  if (typeof publicPending === 'number' && Number.isFinite(publicPending)) {
    finalPendingCount = nonNegativeCount(publicPending);
  } else {
    const pendingWaves = Array.isArray(horde.pendingWaves) ? horde.pendingWaves.map(unknownRecord) : [];
    const finalPendingWaves = pendingWaves.filter((wave) => wave.kind === 'final');
    if (finalPendingWaves.length > 0) {
      finalPendingCount = finalPendingWaves.reduce((total, wave) => {
        const roster = Array.isArray(wave.roster) ? wave.roster.length : null;
        return total + (roster === null ? nonNegativeCount(wave.pendingCount) : roster);
      }, 0);
    } else {
      const publicWaves = Array.isArray(horde.waves) ? horde.waves.map(unknownRecord) : [];
      finalPendingCount = publicWaves
        .filter((wave) => wave.kind === 'final')
        .reduce((total, wave) => total + nonNegativeCount(wave.pendingCount), 0);
    }
  }

  const finalGroupIds = new Set(
    Array.isArray(horde.finalSpawnGroupIds)
      ? horde.finalSpawnGroupIds.filter((groupId): groupId is string => typeof groupId === 'string')
      : [],
  );
  const units = Array.isArray(state.units) ? state.units : [];
  const finalMapCount = units.filter((unit) => {
    const candidate = unknownRecord(unit);
    if (candidate.isPlayerUnit === true || candidate.actionState === 'destroyed') return false;
    return candidate.hordeKind === 'final'
      || (typeof candidate.spawnGroupId === 'string' && finalGroupIds.has(candidate.spawnGroupId));
  }).length;
  const finalStarted = horde.finalHordeStatus === 'active'
    || horde.finalHordeStatus === 'defeated'
    || finalPendingCount > 0
    || finalMapCount > 0;
  return {
    finalPendingCount,
    finalMapCount,
    finalPendingClear: finalStarted && finalPendingCount === 0,
    finalMapClear: finalStarted && finalMapCount === 0,
  };
}

/** Render only the two v1.5.6 Victory progress conditions. */
export function renderVictoryProgress(state: Readonly<GameState>, locale: Locale): string {
  const t = createTranslator(locale);
  const progress = victoryProgressViewModel(state);
  const items = [
    ['final-pending', `${t('finalPending')} ${progress.finalPendingCount}`, progress.finalPendingClear],
    ['final-map', `${t('finalMap')} ${progress.finalMapCount}`, progress.finalMapClear],
  ] as const;
  return items.map(([key, label, complete]) =>
    `<span class="victory-check ${complete ? 'is-complete' : 'is-pending'}" data-progress="${key}"><b aria-hidden="true">${complete ? '✓' : '○'}</b>${escapeHtml(label)}</span>`,
  ).join('');
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function checkpointBranchId(checkpoint: Pick<CheckpointState, 'branchId' | 'direction'>): RoadBranchId {
  return checkpoint.branchId ?? checkpoint.direction;
}

function branchStateFor(state: Readonly<GameState>, branchId: RoadBranchId): UnknownRecord {
  const branch = (state.roadBranches ?? []).find((candidate) => candidate.branchId === branchId);
  return unknownRecord(branch);
}

/** Derive role from the Core branch role sources; CheckpointState has no copy. */
export function checkpointRoleFor(
  state: Readonly<GameState>,
  checkpoint: Readonly<CheckpointState>,
): CheckpointRole {
  // Delegate to the Core's common pure function so Human UI, Observation,
  // Headless and Agent cannot drift on role derivation.
  return deriveCheckpointRole(state, checkpoint);
}

function checkpointRoleViewModel(state: Readonly<GameState>, checkpoint: Readonly<CheckpointState>): CheckpointRoleViewModel {
  return {
    id: checkpoint.id,
    branchId: checkpointBranchId(checkpoint),
    position: { ...checkpoint.position },
    status: checkpoint.status,
    role: checkpointRoleFor(state, checkpoint),
    waiting: Math.max(0, checkpoint.waiting ?? 0),
    screening: Math.max(0, checkpoint.screening ?? 0),
    approved: Math.max(0, checkpoint.approved ?? 0),
    infected: Math.max(0, checkpoint.infected ?? 0),
  };
}

/**
 * Build the branch-level administrative panel from public/Core state.  All
 * actionability remains in Core; this is a read-only projection only.
 */
export function branchPanelViewModel(
  state: Readonly<GameState>,
  branchId?: RoadBranchId,
): BranchPanelViewModel[] {
  const definitions = [...(state.map?.roadBranches ?? [])]
    .filter((definition) => !branchId || definition.id === branchId)
    .sort((left, right) => left.id.localeCompare(right.id));
  return definitions.map((definition) => {
    const id = definition.id;
    const branch = branchStateFor(state, id);
    const checkpoints = (state.checkpoints ?? [])
      .filter((checkpoint) => checkpointBranchId(checkpoint) === id)
      .map((checkpoint) => checkpointRoleViewModel(state, checkpoint))
      .sort((left, right) => left.id.localeCompare(right.id));
    const configuredActiveCheckpointId = typeof branch.activeCheckpointId === 'string'
      ? branch.activeCheckpointId
      : null;
    const activeCheckpointId = configuredActiveCheckpointId && checkpoints.some((checkpoint) =>
      checkpoint.id === configuredActiveCheckpointId && checkpoint.role === 'active')
      ? configuredActiveCheckpointId
      : checkpoints.find((checkpoint) => checkpoint.role === 'active')?.id ?? null;
    const standbyCheckpointIds = stringArray(branch.standbyCheckpointIds);
    const standby = standbyCheckpointIds.length > 0
      ? [...standbyCheckpointIds].sort()
      : checkpoints.filter((checkpoint) => checkpoint.role === 'standby').map((checkpoint) => checkpoint.id);
    const dormantCheckpointIds = stringArray(branch.dormantCheckpointIds);
    const dormant = dormantCheckpointIds.length > 0
      ? [...dormantCheckpointIds].sort()
      : checkpoints.filter((checkpoint) => checkpoint.role === 'dormant').map((checkpoint) => checkpoint.id);
    const configuredLimit = branch.preparedPostLimit;
    const fallbackLimit = unknownRecord(state.config?.checkpoint).maxPreparedPostsPerDirection;
    const preparedPostLimit = typeof configuredLimit === 'number'
      ? Math.max(0, Math.trunc(configuredLimit))
      : typeof fallbackLimit === 'number'
        ? Math.max(0, Math.trunc(fallbackLimit))
        : 3;
    const preparedPostCount = typeof branch.preparedPostCount === 'number'
      ? Math.max(0, Math.trunc(branch.preparedPostCount))
      : (activeCheckpointId ? 1 : 0) + standby.length;
    const currentPolicy = branch.currentPolicy === 'passThrough' || branch.currentPolicy === 'normal' || branch.currentPolicy === 'strict' || branch.currentPolicy === 'deny'
      ? branch.currentPolicy
      : 'normal';
    const activeCheckpoint = checkpoints.find((checkpoint) => checkpoint.id === activeCheckpointId && checkpoint.status === 'operational');
    const activeRoadIndex = activeCheckpoint
      ? definition.roadTiles.findIndex((position) => hexKey(position) === hexKey(activeCheckpoint.position))
      : -1;
    // This is deliberately structural: hidden Zombie blockers do not affect
    // the public fallbackAvailable flag. Match the Agent Observation rule by
    // requiring a reserve post on the capital side of the current Active.
    const fallbackAvailable = activeRoadIndex > 0 && [...standby, ...dormant].some((checkpointId) => {
      const reserve = checkpoints.find((checkpoint) => checkpoint.id === checkpointId);
      if (!reserve || reserve.status !== 'operational') return false;
      const reserveRoadIndex = definition.roadTiles.findIndex((position) => hexKey(position) === hexKey(reserve.position));
      return reserveRoadIndex >= 0 && reserveRoadIndex < activeRoadIndex;
    });
    return {
      branchId: id,
      direction: definition.direction,
      activeCheckpointId,
      standbyCheckpointIds: [...standby],
      dormantCheckpointIds: [...dormant],
      fallbackAvailable,
      currentPolicy,
      preparedPostCount,
      preparedPostLimit,
      checkpoints,
    };
  });
}

/**
 * Render branch role and fallback depth without revealing hidden blocker
 * information. This helper is intentionally independent from Phaser.
 */
export function renderBranchPanel(
  state: Readonly<GameState>,
  locale: Locale,
): string {
  const t = createTranslator(locale);
  const panels = branchPanelViewModel(state);
  const roleLabel = (role: CheckpointRole): string => t(`checkpointRole.${role}`);
  return `<section class="branch-panel" data-branch-panel="true" aria-labelledby="branch-panel-heading"><div class="section-heading"><h3 id="branch-panel-heading">${escapeHtml(t('branchPanel'))}</h3><span class="status-chip">${escapeHtml(t('branchRoleLimit'))}</span></div>${panels.map((panel) => {
    const checkpoint = (id: string) => panel.checkpoints.find((candidate) => candidate.id === id);
    const roleChip = (id: string, role: CheckpointRole): string => {
      const item = checkpoint(id);
      return `<span class="branch-role-chip role-${role}" data-checkpoint-id="${escapeHtml(id)}" data-checkpoint-role="${role}"><strong>${escapeHtml(roleLabel(role))}</strong><small>${escapeHtml(id)}${item ? ` · ${item.position.q},${item.position.r}` : ''}</small></span>`;
    };
    const active = panel.activeCheckpointId ? roleChip(panel.activeCheckpointId, 'active') : `<span class="muted">${escapeHtml(t('noCheckpoint'))}</span>`;
    const standby = panel.standbyCheckpointIds.map((id) => roleChip(id, 'standby')).join('') || `<span class="muted">${escapeHtml(t('none'))}</span>`;
    const dormant = panel.dormantCheckpointIds.map((id) => roleChip(id, 'dormant')).join('') || `<span class="muted">${escapeHtml(t('none'))}</span>`;
    const lifecycle = panel.checkpoints
      .filter((checkpoint) => checkpoint.role === 'remnant' || checkpoint.role === 'ruined' || checkpoint.role === 'abandoned')
      .map((checkpoint) => roleChip(checkpoint.id, checkpoint.role))
      .join('') || `<span class="muted">${escapeHtml(t('none'))}</span>`;
    return `<article class="branch-panel-card" data-branch-id="${escapeHtml(panel.branchId)}" data-active-checkpoint-id="${escapeHtml(panel.activeCheckpointId ?? '')}" data-standby-checkpoint-ids="${escapeHtml(panel.standbyCheckpointIds.join(','))}" data-dormant-checkpoint-ids="${escapeHtml(panel.dormantCheckpointIds.join(','))}" data-fallback-available="${String(panel.fallbackAvailable)}" data-current-policy="${escapeHtml(panel.currentPolicy)}" data-prepared-count="${panel.preparedPostCount}" data-prepared-limit="${panel.preparedPostLimit}"><div class="branch-flow-heading"><strong>${escapeHtml(formatDirection(panel.direction as CardinalDirection, locale))} · ${escapeHtml(panel.branchId)}</strong><span class="status-chip ${panel.fallbackAvailable ? 'is-supplied' : ''}">${escapeHtml(panel.fallbackAvailable ? t('fallbackAvailable') : t('fallbackUnavailable'))}</span></div><dl class="branch-panel-grid"><div><dt>${escapeHtml(t('activeCheckpoint'))}</dt><dd>${active}</dd></div><div><dt>${escapeHtml(t('standbyCheckpoint'))}</dt><dd>${standby}</dd></div><div><dt>${escapeHtml(t('dormantCheckpoint'))}</dt><dd>${dormant}</dd></div><div><dt>${escapeHtml(t('checkpointRole'))}</dt><dd>${lifecycle}</dd></div><div><dt>${escapeHtml(t('checkpointPolicy'))}</dt><dd>${escapeHtml(t(panel.currentPolicy))}</dd></div><div><dt>${escapeHtml(t('preparedPostCount'))}</dt><dd>${panel.preparedPostCount}/${panel.preparedPostLimit}</dd></div></dl></article>`;
  }).join('')}</section>`;
}

export type NoiseClass = 'small' | 'medium' | 'large' | 'extraLarge';

/** Production-safe class mapping. Exact Core radii never cross this helper. */
export function noiseClassForUnit(unitType: string): NoiseClass | null {
  if (unitType === 'police' || unitType === 'specialForces') return 'medium';
  if (unitType === 'ifv' || unitType === 'nationalGuard' || unitType==='multipurposeHelicopter') return 'large';
  return null;
}

/**
 * Render only the public portion of Noise events.  Even if a malformed or
 * internal event accidentally reaches this function, exact radii, affected
 * IDs, counts, and target memory are intentionally ignored.
 */
export function renderNoiseEventLog(
  state: Pick<Readonly<GameState>, 'events'>,
  locale: Locale,
  limit = 6,
): string {
  const t = createTranslator(locale);
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 0;
  const noiseEvents = [...(state.events ?? [])].filter((event) => event.type === 'noise_emitted');
  const events = safeLimit === 0 ? [] : noiseEvents.slice(-safeLimit);
  if (events.length === 0) return '';
  const rows = events.map((event) => {
    const payload = unknownRecord(event.payload);
    const sourceUnitType = typeof payload.sourceUnitType === 'string' ? payload.sourceUnitType : t('unit');
    const noiseClass = payload.noiseClass === 'small' || payload.noiseClass === 'medium' || payload.noiseClass === 'large' || payload.noiseClass === 'extraLarge'
      ? payload.noiseClass
      : 'medium';
    const q = typeof payload.q === 'number' ? payload.q : null;
    const r = typeof payload.r === 'number' ? payload.r : null;
    const center = q !== null && r !== null ? `${q},${r}` : '—';
    const sourceTypeLabel = sourceUnitType === 'police' || sourceUnitType === 'nationalGuard'
      ? unitLabel(sourceUnitType, locale)
      : sourceUnitType;
    const source = typeof payload.sourceUnitId === 'string'
      ? `${payload.sourceUnitId} · ${sourceTypeLabel}`
      : sourceTypeLabel;
    const classLabel = t(`noiseClass${noiseClass[0]!.toUpperCase()}${noiseClass.slice(1)}`);
    return `<li><strong>${escapeHtml(t('noiseEmitted'))}</strong><span>${escapeHtml(source)} · ${escapeHtml(t('noiseClass'))}: ${escapeHtml(classLabel)} · ${escapeHtml(t('noiseCenter'))}: ${escapeHtml(center)}</span></li>`;
  }).join('');
  return `<section class="noise-log" data-noise-log="true"><h3>${escapeHtml(t('noiseLog'))}</h3><ul>${rows}</ul><p class="muted">${escapeHtml(t('noiseCombatHint'))}</p></section>`;
}

export type ImportantEventType = Extract<GameEvent['type'],
  | 'site_infection_started'
  | 'site_fallen'
  | 'site_chain_fallen'
  | 'site_zombies_spawned'
  | 'site_immediate_infection'
  | 'site_noise_respawn'>;

/** Public, UI-safe projection for the six site lifecycle events. */
export interface ImportantEventViewModel {
  id: string;
  turn: number;
  phase: GamePhase;
  type: ImportantEventType;
  siteKind: 'facility' | 'checkpoint';
  siteId: string;
  siteType: string;
  position: HexCoord;
  cause: string | null;
  amount: number | null;
  infectedAtFall: number | null;
  requestedSpawnCount: number | null;
  actualSpawnCount: number | null;
  remainingInfected: number | null;
  remainingHealthy: number | null;
  infected: number | null;
  constructibleInfectedDeaths: number | null;
  chainOriginEventId: string | null;
  chainDepth: number | null;
}

const IMPORTANT_EVENT_TYPES = new Set<ImportantEventType>([
  'site_infection_started',
  'site_fallen',
  'site_chain_fallen',
  'site_zombies_spawned',
  'site_immediate_infection',
  'site_noise_respawn',
]);

/**
 * Convert a Core event to the small public subset the Human UI needs.  In
 * particular, this never forwards raw payloads, spawnedUnitIds,
 * spawnedPositions, Noise radius, or affected Zombie IDs.
 */
export function projectImportantEvent(
  event: Pick<GameEvent, 'id' | 'turn' | 'phase' | 'type' | 'payload'>,
): ImportantEventViewModel | null {
  if (!IMPORTANT_EVENT_TYPES.has(event.type as ImportantEventType)) return null;
  const payload = unknownRecord(event.payload);
  const siteKind = payload.siteKind === 'facility' || payload.siteKind === 'checkpoint'
    ? payload.siteKind
    : null;
  const siteId = typeof payload.siteId === 'string' && payload.siteId.length > 0
    ? payload.siteId.slice(0, 256)
    : null;
  const siteType = typeof payload.siteType === 'string' && payload.siteType.length > 0
    ? payload.siteType.slice(0, 128)
    : null;
  const q = typeof payload.q === 'number' && Number.isSafeInteger(payload.q) ? payload.q : null;
  const r = typeof payload.r === 'number' && Number.isSafeInteger(payload.r) ? payload.r : null;
  if (!siteKind || !siteId || !siteType || q === null || r === null || typeof event.id !== 'string') return null;
  const nonNegative = (value: unknown): number | null => (
    typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? Math.trunc(value)
      : null
  );
  const chainOriginEventId = payload.chainOriginEventId === null
    ? null
    : typeof payload.chainOriginEventId === 'string' && payload.chainOriginEventId.length > 0
      ? payload.chainOriginEventId.slice(0, 256)
      : null;
  return {
    id: event.id.slice(0, 256),
    turn: Number.isSafeInteger(event.turn) ? event.turn : 0,
    phase: event.phase,
    type: event.type as ImportantEventType,
    siteKind,
    siteId,
    siteType,
    position: { q, r },
    cause: typeof payload.cause === 'string' ? payload.cause.slice(0, 128) : null,
    amount: nonNegative(payload.amount),
    infectedAtFall: nonNegative(payload.infectedAtFall),
    requestedSpawnCount: nonNegative(payload.requestedSpawnCount),
    actualSpawnCount: nonNegative(payload.actualSpawnCount),
    remainingInfected: nonNegative(payload.remainingInfected),
    remainingHealthy: nonNegative(payload.remainingHealthy),
    infected: nonNegative(payload.infected),
    constructibleInfectedDeaths: nonNegative(payload.constructibleInfectedDeaths),
    chainOriginEventId,
    chainDepth: nonNegative(payload.chainDepth),
  };
}

/** Return the newest bounded site-event history without exposing raw payloads. */
export function importantEventViewModels(
  events: readonly GameEvent[],
  limit = 50,
): ImportantEventViewModel[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 0;
  if (safeLimit === 0) return [];
  return events
    .map((event) => projectImportantEvent(event))
    .filter((event): event is ImportantEventViewModel => event !== null)
    .slice(-safeLimit);
}

function importantEventLabelKey(type: ImportantEventType): string {
  return type === 'site_infection_started'
    ? 'importantEventInfectionStarted'
    : type === 'site_fallen'
      ? 'importantEventSiteFallen'
      : type === 'site_chain_fallen'
        ? 'importantEventChainFallen'
        : type === 'site_zombies_spawned'
          ? 'importantEventZombiesSpawned'
          : type === 'site_immediate_infection'
            ? 'importantEventImmediateInfection'
            : 'importantEventNoiseRespawn';
}

function importantEventTargetLabel(event: ImportantEventViewModel, locale: Locale): string {
  const target = event.siteKind === 'checkpoint'
    ? createTranslator(locale)('checkpoint')
    : facilityLabel(event.siteType, locale);
  return `${target} · ${event.siteId}`;
}

function importantEventSiteKey(event: ImportantEventViewModel): string {
  return `${event.siteKind}:${event.siteId}`;
}

function siteInfectedBeforeEvent(state: Readonly<GameState>, event: ImportantEventViewModel): number {
  if (event.siteKind === 'facility') {
    return state.facilities.find((facility) => facility.id === event.siteId)?.infected ?? 0;
  }
  return state.checkpoints.find((checkpoint) => checkpoint.id === event.siteId)?.infected ?? 0;
}

function importantEventCauseLabel(cause: string, locale: Locale): string {
  const t = createTranslator(locale);
  const labels: Record<string, string> = {
    latent_infection: t('eventCauseLatentInfection'),
    infection_fall: t('eventCauseInfectionFall'),
    zombie_occupation: t('eventCauseZombieOccupation'),
    empty_zombie_occupation: t('eventCauseEmptyZombieOccupation'),
    spawn_immediate_occupation: t('eventCauseSpawnOccupation'),
    combat_noise: t('eventCauseCombatNoise'),
  };
  return labels[cause] ?? cause;
}

/** Format one public event for both the history and a single-site Toast. */
export function formatImportantEvent(event: ImportantEventViewModel, locale: Locale): string {
  const t = createTranslator(locale);
  const details: string[] = [
    `${t('turn')} ${event.turn}`,
    importantEventTargetLabel(event, locale),
    `${event.position.q},${event.position.r}`,
  ];
  if (event.amount !== null) details.push(`${t('infectedAmount')} ${event.amount}`);
  if (event.infectedAtFall !== null) details.push(`${t('infectedAtFall')} ${event.infectedAtFall}`);
  if (event.cause) details.push(`${t('eventCause')} ${importantEventCauseLabel(event.cause, locale)}`);
  if (event.requestedSpawnCount !== null || event.actualSpawnCount !== null) {
    details.push(`${t('spawnCount')} ${event.actualSpawnCount ?? 0}/${event.requestedSpawnCount ?? event.actualSpawnCount ?? 0}`);
  }
  if (event.remainingInfected !== null) details.push(`${t('remainingInfected')} ${event.remainingInfected}`);
  if (event.remainingHealthy !== null) details.push(`${t('remainingHealthy')} ${event.remainingHealthy}`);
  if (event.infected !== null) details.push(`${t('infected')} ${event.infected}`);
  if (event.constructibleInfectedDeaths !== null && event.constructibleInfectedDeaths > 0) {
    details.push(`${t('constructibleInfectedDeaths')} ${event.constructibleInfectedDeaths}`);
  }
  if (event.chainOriginEventId) details.push(`${t('chainRoot')} ${event.chainOriginEventId}`);
  return `${t(importantEventLabelKey(event.type))} · ${details.join(' · ')}`;
}

/**
 * Aggregate all new important events from one atomic resolution.  A chain is
 * keyed by Core's chainOriginEventId; no UI timing or infection scan is used.
 */
export function importantEventToastText(
  events: readonly ImportantEventViewModel[],
  locale: Locale,
): string | null {
  if (events.length === 0) return null;
  const sites = new Set(events.map((event) => `${event.siteKind}:${event.siteId}`));
  const chainSites = new Map<string, Set<string>>();
  for (const event of events) {
    if (event.chainOriginEventId === null) continue;
    const groupSites = chainSites.get(event.chainOriginEventId) ?? new Set<string>();
    groupSites.add(importantEventSiteKey(event));
    chainSites.set(event.chainOriginEventId, groupSites);
  }
  const t = createTranslator(locale);
  // A normal fall commonly emits both a fall and a spawn event for one site;
  // keep that single-site Toast detailed.  Aggregate only a chain that spans
  // multiple sites, as required by the public rule.
  if ([...chainSites.values()].some((groupSites) => groupSites.size > 1)) {
    const chainCount = events.filter((event) => event.type === 'site_chain_fallen').length;
    return `${t('importantEventToastPrefix')} · ${sites.size} ${t('importantEventSiteUnit')}${chainCount > 0 ? ` · ${t('importantEventChainToast')}` : ''}`;
  }
  return `${t('importantEventToastPrefix')} · ${formatImportantEvent(events[events.length - 1]!, locale)}`;
}

/** Render at most 50 public site events; each item can pan to its public site. */
export function renderImportantEventHistory(
  events: readonly GameEvent[],
  locale: Locale,
  limit = 50,
): string {
  const t = createTranslator(locale);
  const history = importantEventViewModels(events, limit);
  if (history.length === 0) {
    return `<section class="important-event-history" data-important-event-history="true"><div class="section-heading"><h3>${escapeHtml(t('importantEventHistory'))}</h3></div><p class="muted">${escapeHtml(t('importantEventHistoryEmpty'))}</p></section>`;
  }
  const rows = history.map((event) => {
    const chain = event.chainOriginEventId
      ? ` data-chain-origin-event-id="${escapeHtml(event.chainOriginEventId)}"`
      : '';
    return `<li data-important-event-type="${escapeHtml(event.type)}"><button class="important-event-item" data-action="focus-important-event" data-important-event-id="${escapeHtml(event.id)}" data-site-kind="${escapeHtml(event.siteKind)}" data-site-id="${escapeHtml(event.siteId)}" data-q="${event.position.q}" data-r="${event.position.r}"${chain} aria-label="${escapeHtml(formatImportantEvent(event, locale))}"><span class="important-event-marker" aria-hidden="true">${event.type === 'site_noise_respawn' ? '◌' : event.type === 'site_chain_fallen' ? '↝' : '!'}</span><span>${escapeHtml(formatImportantEvent(event, locale))}</span></button></li>`;
  }).join('');
  return `<section class="important-event-history" data-important-event-history="true" aria-labelledby="important-event-history-heading"><div class="section-heading"><h3 id="important-event-history-heading">${escapeHtml(t('importantEventHistory'))}</h3><span class="status-chip">${history.length}/50</span></div><ol>${rows}</ol><p class="muted">${escapeHtml(t('importantEventHistoryHint'))}</p></section>`;
}

const OPERATIONAL_ALERT_TYPES = new Set<GameEvent['type']>([
  'public_health_infection', 'latent_infection', 'nuclear_objective_updated', 'resource_shortage',
  'screamer_scream',
  'survivors_rescued',
  'survivors_expired',
  'checkpoint_waiting_risk_reserved',
  'checkpoint_waiting_risk_infection',
  'checkpoint_policy_changed',
  'unsecured_army_base_interception',
]);

function operationalAlertText(event: GameEvent, locale: Locale): string | null {
  const payload = unknownRecord(event.payload);
  if (!OPERATIONAL_ALERT_TYPES.has(event.type)) return null;
  if (event.type === 'resource_shortage') return payload.cause === 'starvation' ? (locale === 'ja' ? `${payload.facilityId ?? payload.checkpointId}: 飢餓で${payload.populationLost}人が死亡。` : `${payload.facilityId ?? payload.checkpointId}: ${payload.populationLost} starvation deaths.`) : null;
  if (event.type === 'nuclear_objective_updated') return locale === 'ja'
    ? (payload.reward === 'claimed' ? '原発を確保し、特殊部隊が合流した。' : '原発の早期確保期限を過ぎた。')
    : (payload.reward === 'claimed' ? 'The plant is secured. Special Forces have joined.' : 'The early nuclear capture deadline has passed.');
  if (event.type === 'public_health_infection' || event.type === 'latent_infection') {
    const cause = event.type === 'public_health_infection' ? (locale === 'ja' ? '生活環境' : 'living conditions') : (locale === 'ja' ? '審査' : 'screening');
    return locale === 'ja' ? `${payload.facilityId ?? payload.checkpointId}: ${cause}由来の感染${payload.infected}人（1人あたり${(Number(payload.probability)*100).toFixed(2)}%）。拡大はTurn ${payload.spreadsFromTurn}終了から。停止・陥落は即時判定。` : `${payload.facilityId ?? payload.checkpointId}: ${payload.infected} infections from ${cause} (${(Number(payload.probability)*100).toFixed(2)}% per person). Spread starts at EndTurn ${payload.spreadsFromTurn}; disruption and falls apply immediately.`;
  }
  if (event.type === 'screamer_scream') return locale === 'ja'
    ? '悍ましい叫び声が響き渡った'
    : 'A horrifying scream echoed across the area.';
  if (event.type === 'unsecured_army_base_interception') return locale === 'ja'
    ? '陸軍基地から迎撃射撃が聞こえた。まだ生存者がいるかもしれない。'
    : 'Interception fire was heard from the Army Base. Survivors may still be inside.';
  if (event.type === 'survivors_rescued') {
    const rescued = typeof payload.rescued === 'number' ? Math.max(0, Math.trunc(payload.rescued)) : 0;
    return locale === 'ja' ? `Survivor ${rescued}人を救出した。` : `${rescued} Survivors were rescued.`;
  }
  if (event.type === 'survivors_expired') {
    if (payload.publicVisible !== true) return null;
    return locale === 'ja' ? '早期確保によるSurvivor救出機会は失われた。' : 'The early-capture Survivor rescue opportunity was lost.';
  }
  if (event.type === 'checkpoint_waiting_risk_reserved') {
    const risk = typeof payload.riskPercent === 'number' ? Math.max(0, Math.min(100, Math.trunc(payload.riskPercent))) : 0;
    return locale === 'ja' ? `Checkpoint waiting過密感染Risk ${risk}%を予約した。` : `Reserved ${risk}% checkpoint waiting crowding infection risk.`;
  }
  if (event.type === 'checkpoint_waiting_risk_infection') {
    const infected = typeof payload.infected === 'number' ? Math.max(0, Math.trunc(payload.infected)) : 0;
    return locale === 'ja' ? `Checkpoint過密Riskで${infected}人が感染した。` : `${infected} people were infected by checkpoint crowding risk.`;
  }
  if (event.type === 'checkpoint_policy_changed') {
    const policy = typeof payload.policy === 'string' ? payload.policy : 'normal';
    return locale === 'ja' ? `Checkpoint方針を${createTranslator(locale)(policy)}へ変更した。` : `Checkpoint policy changed to ${createTranslator(locale)(policy)}.`;
  }
  return null;
}

/** Position-free operational alerts; Scream events are grouped once per phase. */
export function renderOperationalEventHistory(events: readonly GameEvent[], locale: Locale, limit = 50): string {
  const seenScreamPhases = new Set<string>();
  const entries = events.filter((event) => {
    if (event.type !== 'screamer_scream') return operationalAlertText(event, locale) !== null;
    const key = `${event.turn}:${event.phase}`;
    if (seenScreamPhases.has(key)) return false;
    seenScreamPhases.add(key);
    return true;
  }).slice(-Math.max(0, Math.trunc(limit)));
  if (entries.length === 0) return '';
  const rows = entries.map((event) => `<li data-operational-event-type="${escapeHtml(event.type)}"><article class="horde-event-item"><span class="important-event-marker" aria-hidden="true">!</span><span><strong>${escapeHtml(operationalAlertText(event, locale) ?? '')}</strong><small>${escapeHtml(createTranslator(locale)('turn'))} ${event.turn}</small></span></article></li>`).join('');
  return `<section class="important-event-history operational-event-history" data-operational-event-history="true"><div class="section-heading"><h3>${escapeHtml(createTranslator(locale)('importantEventHistory'))}</h3><span class="status-chip">${entries.length}/50</span></div><ol>${rows}</ol></section>`;
}

export type HordePublicEventType = Extract<GameEvent['type'], 'horde_wave_started' | 'horde_spawn_batch'>;

/** Public event projection for Wave roster and spawn-batch notifications. */
export interface HordePublicEventViewModel {
  id: string;
  turn: number;
  phase: GamePhase;
  type: HordePublicEventType;
  waveIndex: number;
  direction: CardinalDirection;
  groupId: string;
  kind: 'periodic' | 'final';
  baseWaveUnitCount: number;
  committedWaveUnitCount: number;
  spawnedThisBatch: number;
  spawnedSoFar: number;
  pendingCount: number;
}

const HORDE_PUBLIC_EVENT_TYPES = new Set<HordePublicEventType>(['horde_wave_started', 'horde_spawn_batch']);
const HORDE_PUBLIC_DIRECTIONS = new Set<CardinalDirection>(['north', 'east', 'south', 'west']);

export function projectHordePublicEvent(
  event: Pick<GameEvent, 'id' | 'turn' | 'phase' | 'type' | 'payload'>,
): HordePublicEventViewModel | null {
  if (!HORDE_PUBLIC_EVENT_TYPES.has(event.type as HordePublicEventType) || typeof event.id !== 'string') return null;
  const payload = unknownRecord(event.payload);
  const waveIndex = typeof payload.waveIndex === 'number' && Number.isSafeInteger(payload.waveIndex) && payload.waveIndex >= 1
    ? payload.waveIndex
    : null;
  const direction = HORDE_PUBLIC_DIRECTIONS.has(payload.direction as CardinalDirection)
    ? payload.direction as CardinalDirection
    : null;
  const kind = payload.kind === 'periodic' || payload.kind === 'final' ? payload.kind : null;
  const groupId = typeof payload.groupId === 'string' && payload.groupId.length > 0
    ? payload.groupId.slice(0, 128)
    : null;
  const nonNegative = (value: unknown): number | null => typeof value === 'number'
    && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null;
  const baseWaveUnitCount = nonNegative(payload.baseWaveUnitCount);
  const committedWaveUnitCount = nonNegative(payload.committedWaveUnitCount);
  const spawnedSoFar = nonNegative(payload.spawnedSoFar);
  const pendingCount = nonNegative(payload.pendingCount);
  if (waveIndex === null || direction === null || !kind || !groupId
    || baseWaveUnitCount === null || committedWaveUnitCount === null
    || spawnedSoFar === null || pendingCount === null) return null;
  const spawnedThisBatch = nonNegative(payload.spawnedThisBatch) ?? 0;
  return {
    id: event.id.slice(0, 256),
    turn: Number.isSafeInteger(event.turn) ? event.turn : 0,
    phase: event.phase,
    type: event.type as HordePublicEventType,
    waveIndex,
    direction,
    groupId,
    kind,
    baseWaveUnitCount,
    committedWaveUnitCount,
    spawnedThisBatch,
    spawnedSoFar,
    pendingCount,
  };
}

export function hordePublicEventViewModels(
  events: readonly GameEvent[],
  limit = 50,
): HordePublicEventViewModel[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 0;
  if (safeLimit === 0) return [];
  return events
    .map((event) => projectHordePublicEvent(event))
    .filter((event): event is HordePublicEventViewModel => event !== null)
    .slice(-safeLimit);
}

function formatHordePublicEvent(event: HordePublicEventViewModel, locale: Locale): string {
  const t = createTranslator(locale);
  const label = event.type === 'horde_wave_started' ? t('hordeWaveStarted') : t('hordeSpawnBatch');
  return `${label} · ${t('turn')} ${event.turn} · ${t('nextWave')} ${event.waveIndex} · ${formatDirection(event.direction, locale)} · ${t('waveCommittedCount')} ${event.committedWaveUnitCount} · ${t('waveSpawnedSoFar')} ${event.spawnedSoFar} · ${t('wavePendingCount')} ${event.pendingCount}`;
}

/** Render only the whitelisted Wave public fields; raw payloads stay private. */
export function renderHordePublicEventHistory(
  events: readonly GameEvent[],
  locale: Locale,
  limit = 50,
): string {
  const t = createTranslator(locale);
  const history = hordePublicEventViewModels(events, limit);
  if (history.length === 0) return `<section class="horde-event-history" data-horde-event-history="true"><div class="section-heading"><h3>${escapeHtml(t('horde'))}</h3></div><p class="muted">${escapeHtml(t('importantEventHistoryEmpty'))}</p></section>`;
  const rows = history.map((event) => `<li data-horde-event-type="${escapeHtml(event.type)}"><article class="horde-event-item"><span class="important-event-marker" aria-hidden="true">${event.type === 'horde_wave_started' ? '◇' : '▶'}</span><span><strong>${escapeHtml(event.type === 'horde_wave_started' ? t('hordeWaveStarted') : t('hordeSpawnBatch'))}</strong><small>${escapeHtml(formatHordePublicEvent(event, locale))}</small></span></article></li>`).join('');
  return `<section class="horde-event-history" data-horde-event-history="true" aria-labelledby="horde-event-history-heading"><div class="section-heading"><h3 id="horde-event-history-heading">${escapeHtml(t('horde'))}</h3><span class="status-chip">${history.length}/50</span></div><ol>${rows}</ol></section>`;
}

/** Localize Core-owned candidate results without duplicating checkpoint rules in the UI. */
export function checkpointCandidateViewModels(
  candidates: readonly CheckpointPositionCandidate[],
  locale: Locale,
): CheckpointCandidateViewModel[] {
  return candidates.map((candidate) => ({
    candidate: {
      ...candidate,
      position: { ...candidate.position },
    },
    reason: candidate.reasonCode ? localizeActionError(candidate.reasonCode, locale) : null,
  }));
}

export function actionForCheckpointCandidate(
  candidate: CheckpointPositionCandidate,
): GameAction {
  if (candidate.actionType === 'RelocateCheckpoint') {
    return {
      type: 'RelocateCheckpoint',
      checkpointId: candidate.checkpointId ?? '',
      branchId: candidate.branchId,
      position: { ...candidate.position },
    };
  }
  if (candidate.actionType === 'ActivateCheckpoint') {
    return {
      type: 'ActivateCheckpoint',
      branchId: candidate.branchId,
      checkpointId: candidate.checkpointId ?? '',
    };
  }
  return {
    type: 'BuildCheckpoint',
    branchId: candidate.branchId,
    position: { ...candidate.position },
  };
}

export interface BoardContextPlacement {
  left: number;
  top: number;
  vertical: 'above' | 'below';
}

export type UnitInteractionCancelStep = 'target' | 'mode' | 'selection' | 'none';

export function unitInteractionCancelStep(
  mode: UnitActionMode,
  hasTarget: boolean,
  hasSelection: boolean,
): UnitInteractionCancelStep {
  if (hasTarget) return 'target';
  if (mode) return 'mode';
  if (hasSelection) return 'selection';
  return 'none';
}

/** Derive menu availability only from the Core-provided legal action list. */
export function unitActionAvailability(actions: readonly GameAction[], unitId: string): UnitActionAvailability {
  return {
    move: actions.some((action) => action.type === 'Move' && action.unitId === unitId),
    attack: actions.some((action) => (action.type === 'Attack' || action.type === 'AttackHex') && action.attackerId === unitId),
    wait: actions.some((action) => action.type === 'Wait' && action.unitId === unitId),
  };
}

/**
 * Keep a board-side menu inside the visible board. Prefer above the anchor,
 * then flip below when the top edge would be crossed.
 */
export function placeBoardContextUi(
  anchor: Readonly<{ x: number; y: number }>,
  board: Readonly<{ width: number; height: number }>,
  menu: Readonly<{ width: number; height: number }>,
  margin = 8,
  gap = 34,
): BoardContextPlacement {
  const maxLeft = Math.max(margin, board.width - menu.width - margin);
  const left = Math.min(maxLeft, Math.max(margin, anchor.x - menu.width / 2));
  const above = anchor.y - gap - menu.height;
  const vertical = above >= margin ? 'above' : 'below';
  const preferredTop = vertical === 'above' ? above : anchor.y + gap;
  const maxTop = Math.max(margin, board.height - menu.height - margin);
  return {
    left: Math.min(maxLeft, Math.max(margin, left)),
    top: Math.min(maxTop, Math.max(margin, preferredTop)),
    vertical,
  };
}

/** Navigation changes the view, never the public target order. */
export function resolveTileSelection(state: Readonly<GameState>, position: HexCoord, _mode: NavigationMode): Selection {
  return resolveTileTargets(state, position)[0] ?? null;
}

function unselectedPrompt(mode: NavigationMode, locale: Locale): string {
  const t = createTranslator(locale);
  if (mode === 'domestic') return locale === 'ja' ? '施設または幹線道路ヘックスを選択してください' : 'Select a facility or trunk-road Hex';
  return t('selectUnit');
}

const PHASE_LABELS: Record<GamePhase, [string, string]> = {
  player: ['行動', 'Player'],
  economy: ['経済', 'Economy'],
  refugees: ['避難民', 'Refugees'],
  infection: ['感染', 'Infection'],
  zombie: ['ゾンビ', 'Zombies'],
  horde: ['Horde', 'Horde'],
  gameOver: ['終了', 'Game over'],
};

export interface PhaseIndicatorViewModel {
  phase: GamePhase;
  shortLabel: string;
  label: string;
}

/**
 * Keep the serialized phase value separate from the decorative dot's
 * presentation. The localized short label is rendered beside the dot so a
 * phase never becomes visible text inside the compact HUD indicator.
 */
export function phaseIndicatorViewModel(phase: GamePhase, locale: Locale): PhaseIndicatorViewModel {
  const translator = createTranslator(locale);
  const shortLabel = PHASE_LABELS[phase][locale === 'ja' ? 0 : 1];
  return {
    phase,
    shortLabel,
    label: `${translator('phase')}: ${shortLabel}`,
  };
}

/**
 * The compact power pill is deliberately derived from the public forecast in
 * one place.  The numerator is Required demand and the denominator is the
 * generation that is actually available this turn.  In particular, this
 * helper does not infer shortage from those two numbers: `electricity.shortage`
 * remains the Core's source of truth.
 */
export interface PowerHudViewModel {
  demand: number;
  available: number;
  requiredAllocated: number;
  shortage: number;
  display: string;
  label: string;
  accessibleName: string;
  tooltip: string;
  isShortage: boolean;
}

export type PowerHudForecast = Readonly<Pick<
  EndTurnForecast['electricity'],
  | 'availableGenerationCapacity'
  | 'requiredPowerDemand'
  | 'requiredPowerAllocated'
  | 'shortage'
>>;

export function powerHudViewModel(
  electricity: PowerHudForecast,
  locale: Locale,
): PowerHudViewModel {
  const t = createTranslator(locale);
  const demand = electricity.requiredPowerDemand;
  const available = electricity.availableGenerationCapacity;
  const isShortage = electricity.shortage > 0;
  const shortage = electricity.shortage;
  const label = t('powerHudLabel');
  const accessibleName = locale === 'ja'
    ? `${label}。${t('projectedPowerDemand')} ${demand}、${t('availablePowerSupply')} ${available}、${t('powerHudAccessibleShortage')} ${shortage}`
    : `${label}: ${t('projectedPowerDemand')} ${demand}, ${t('availablePowerSupply')} ${available}, ${t('powerHudAccessibleShortage')} ${shortage}`;
  const tooltip = locale === 'ja'
    ? `${t('projectedPowerDemand')}: ${demand} · ${t('availablePowerSupply')}: ${available} · ${t('requiredPowerAllocated')}: ${electricity.requiredPowerAllocated} · ${t('shortage')}: ${shortage}`
    : `${t('projectedPowerDemand')}: ${demand} · ${t('availablePowerSupply')}: ${available} · ${t('requiredPowerAllocated')}: ${electricity.requiredPowerAllocated} · ${t('shortage')}: ${shortage}`;
  return {
    demand,
    available,
    requiredAllocated: electricity.requiredPowerAllocated,
    shortage,
    display: `${demand}/${available}`,
    label,
    accessibleName,
    tooltip,
    isShortage,
  };
}

export type StrategicWarningTier = 'critical' | 'high' | 'warning' | 'info';

export interface StrategicWarningViewModel {
  tier: StrategicWarningTier;
  key: string;
  title: string;
  detail: string;
}

const STRATEGIC_RESOURCES = ['food', 'civilianGoods', 'militaryGoods', 'fuel', 'electricity'] as const;

function queuePressureLabel(value: AgentObservation['checkpoints'][number]['queuePressureClass'], locale: Locale): string {
  const t = createTranslator(locale);
  return t(`queuePressure${value[0]!.toUpperCase()}${value.slice(1)}`);
}

/**
 * Build the visible warning hierarchy from the Core-owned Strategic Forecast.
 * This projection intentionally consumes only public Observation fields: no
 * hidden Zombie position, target, or future RNG value is consulted here.
 */
export function strategicWarningViewModel(
  observation: Pick<AgentObservation, 'strategicForecast' | 'checkpoints' | 'checkpointPositionCandidates'>,
  locale: Locale,
): StrategicWarningViewModel[] {
  const t = createTranslator(locale);
  const warnings: StrategicWarningViewModel[] = [];
  const forecast = observation.strategicForecast;
  const defeat = forecast.guaranteedDefeat;
  if (defeat.guaranteed) {
    const cause = defeat.causeResource ? t(defeat.causeResource) : t('healthyCivilians');
    warnings.push({
      tier: 'critical',
      key: 'guaranteedDefeat',
      title: t('guaranteedDefeat'),
      detail: `${t('causeResource')}: ${cause} · ${t('projectedHealthyCivilians')}: ${defeat.projectedHealthyCivilians} · ${t('guaranteedDefeatBody')}`,
    });
  }
  for (const resource of STRATEGIC_RESOURCES) {
    // Fuel has a dedicated, lower-tier logistics warning.  Keep it out of
    // the generic current-shortage bucket so the documented hierarchy does
    // not turn a refill shortfall into the same tier as Food/Electricity.
    if (resource === 'fuel') continue;
    const entry = forecast.resources[resource];
    if (!entry?.currentlyShort) continue;
    warnings.push({
      tier: 'high',
      key: `shortage:${resource}`,
      title: `${t('forecastShortage')}: ${t(resource)}`,
      detail: `${t('shortage')}: ${resource === 'electricity' ? entry.currentDemand - entry.currentSupply : Math.max(0, entry.currentDemand - entry.currentSupply)}`,
    });
  }
  for (const checkpoint of observation.checkpoints) {
    if (checkpoint.queuePressureClass !== 'high') continue;
    warnings.push({
      tier: 'high',
      key: `queue:${checkpoint.id}`,
      title: `${t('queuePressure')} · ${t('strategicHigh')}`,
      detail: `${checkpoint.id} · ${queuePressureLabel(checkpoint.queuePressureClass, locale)} · ${t('queuePeople')}: ${checkpoint.queuePeople}/${checkpoint.screeningCapacity}`,
    });
  }
  for (const resource of STRATEGIC_RESOURCES) {
    const entry = forecast.resources[resource];
    if (!entry?.singlePointOfFailure) continue;
    warnings.push({
      tier: 'warning',
      key: `single-point:${resource}`,
      title: `${t('singlePointOfFailure')}: ${t(resource)}`,
      detail: `${t('largestContributor')}: ${entry.largestContributorFacilityId ?? t('none')} · ${t('shortageWithoutContributor')}: ${entry.shortageWithoutLargestContributor}`,
    });
  }
  const noGain = observation.checkpointPositionCandidates.find((candidate) =>
    candidate.legal && (candidate.actionType === 'RelocateCheckpoint' || candidate.actionType === 'ActivateCheckpoint') &&
      (candidate.newlySuppliedHexCount ?? 0) === 0 && (candidate.suppliedFacilityDelta ?? 0) === 0 &&
      (candidate.newlyBuildableConstructibleHexCount ?? 0) === 0,
  );
  if (noGain) {
    warnings.push({
      tier: 'warning',
      key: `checkpoint-no-gain:${noGain.branchId}:${noGain.position.q},${noGain.position.r}`,
      title: t('noGainCheckpoint'),
      detail: `${noGain.branchId} · ${noGain.position.q},${noGain.position.r}`,
    });
  }
  const hasFuelShortage = Boolean(forecast.resources.fuel?.currentlyShort);
  if (hasFuelShortage) {
    warnings.push({ tier: 'warning', key: 'fuel-shortage', title: t('fuelShortage'), detail: t('tipFuel') });
  }
  const queueInfo = observation.checkpoints
    .filter((checkpoint) => checkpoint.queuePressureClass === 'low' || checkpoint.queuePressureClass === 'medium')
    .sort((left, right) => left.id.localeCompare(right.id))[0];
  if (queueInfo) {
    warnings.push({
      tier: 'info',
      key: `queue-info:${queueInfo.id}`,
      title: `${t('queuePressure')} · ${queuePressureLabel(queueInfo.queuePressureClass, locale)}`,
      detail: `${queueInfo.id} · ${t('queuePeople')}: ${queueInfo.queuePeople}/${queueInfo.screeningCapacity}`,
    });
  }
  if (warnings.length === 0) {
    warnings.push({ tier: 'info', key: 'normal-forecast', title: t('forecastNormal'), detail: t('strategicForecast') });
  }
  const order: Record<StrategicWarningTier, number> = { critical: 0, high: 1, warning: 2, info: 3 };
  return warnings.sort((left, right) => order[left.tier] - order[right.tier] || left.key.localeCompare(right.key));
}

export function renderStrategicWarnings(
  observation: Pick<AgentObservation, 'strategicForecast' | 'checkpoints' | 'checkpointPositionCandidates'>,
  locale: Locale,
  options: { compact?: boolean } = {},
): string {
  const t = createTranslator(locale);
  const warnings = strategicWarningViewModel(observation, locale);
  const visible = options.compact ? warnings.filter((warning) => warning.tier === 'critical').slice(0, 1) : warnings;
  if (visible.length === 0) return '';
  return `<section class="strategic-warnings${options.compact ? ' strategic-warnings-compact' : ''}" data-strategic-warnings="true" aria-label="${escapeHtml(t('strategicForecast'))}">${visible.map((warning) => `<article class="strategic-warning tier-${warning.tier}" data-warning-tier="${warning.tier}" data-warning-key="${escapeHtml(warning.key)}"><strong>${escapeHtml(t(`strategic${warning.tier[0]!.toUpperCase()}${warning.tier.slice(1)}`))}: ${escapeHtml(warning.title)}</strong><span>${escapeHtml(warning.detail)}</span></article>`).join('')}</section>`;
}

/**
 * The Help legend accepts the UI registry without making the Core depend on
 * asset paths.  Keeping the small structural interface here also lets the
 * legend remain testable when Phaser and the runtime loader are unavailable.
 * `boardAssets.ts` supplies the concrete registry at runtime; the symbolic
 * fallback is used only while an asset registry is not available (for example
 * in a headless view-model test).
 */
export interface BoardLegendAsset {
  path?: string;
  lodPath?: string;
  label?: string;
  symbol?: string;
}

export type BoardLegendRegistry = Readonly<Record<string, unknown>>;

export interface BoardLegendEntry {
  key: string;
  label: string;
  description: string;
  path: string | null;
  lodPath: string | null;
  paths?: readonly string[];
  symbol: string;
}

export interface BoardLegendSection {
  key: string;
  title: string;
  entries: BoardLegendEntry[];
}

export interface BoardLegendViewModel {
  config: Readonly<GameConfig>;
  configSource: 'current' | 'standard';
  sections: BoardLegendSection[];
}

const LEGEND_TERRAINS = ['plain', 'forest', 'mountain', 'water'] as const;
const LEGEND_OVERLAYS = ['road', 'bridge', 'urban'] as const;
const LEGEND_UNITS = ['police', 'nationalGuard', 'riotPolice', 'reconTeam', 'specialForces', 'ifv', 'fieldArtillery', 'multipurposeHelicopter', 'zombie', 'hordeZombie', 'policeZombie', 'soldierZombie', 'riotZombie', 'hunterZombie', 'gasZombie', 'screamerZombie', 'packZombie'] as const;
const LEGEND_FACILITIES = ['capital', 'city', 'farm', 'civilianFactory', 'militaryFactory', 'oilField', 'refinery', 'powerPlant', 'nuclearPowerPlant', 'windPowerPlant', 'simpleFarm', 'civilianDroneBase', 'temporaryHousing', 'armyBase', 'airBase', 'reliefSupplyCenter', 'checkpoint'] as const;
const LEGEND_OBSTACLES = ['barbedWire'] as const;

function legendAssetFromRegistry(
  registry: BoardLegendRegistry | undefined,
  category: string,
  key: string,
): BoardLegendAsset | undefined {
  if (!registry || typeof registry !== 'object') return undefined;
  const root = registry as Record<string, unknown>;
  const categoryName = category === 'overlay' || category.endsWith('State') || category === 'horde'
    ? 'overlays'
    : category === 'facility'
      ? 'facilities'
      : category === 'unit'
        ? 'units'
        : category === 'obstacle'
          ? 'obstacles'
          : category;
  const categoryValue = root[categoryName];
  const categoryEntries = categoryValue && typeof categoryValue === 'object'
    ? categoryValue as Record<string, unknown>
    : undefined;
  const aliases: Record<string, string> = category === 'facilityState'
    ? { unowned: 'unsecured', owned: 'secured' }
    : category === 'checkpointState'
      ? { operational: 'checkpointOperational', abandoned: 'checkpointAbandoned', remnant: 'checkpointRemnant' }
      : category === 'horde'
        ? { periodic: 'horde', final: 'final' }
        : {};
  const candidateKey = aliases[key] ?? key;
  const candidate = categoryEntries?.[candidateKey];
  const nested = candidate && typeof candidate === 'object' ? candidate as Record<string, unknown> : undefined;
  if (typeof candidate === 'string') return { path: candidate };
  if (!nested) return undefined;
  return {
    path: typeof nested.path === 'string' ? nested.path : typeof nested.src === 'string' ? nested.src : undefined,
    lodPath: typeof nested.lodPath === 'string' ? nested.lodPath : typeof nested.lod === 'string' ? nested.lod : undefined,
    label: typeof nested.label === 'string' ? nested.label : undefined,
    symbol: typeof nested.symbol === 'string' ? nested.symbol : undefined,
  };
}

function legendAssetEntry(
  registry: BoardLegendRegistry | undefined,
  category: string,
  key: string,
  label: string,
  description: string,
  symbol: string,
): BoardLegendEntry {
  const asset = legendAssetFromRegistry(registry, category, key);
  return {
    key,
    label: asset?.label ?? label,
    description,
    path: asset?.path ?? null,
    lodPath: asset?.lodPath ?? null,
    symbol: asset?.symbol ?? symbol,
  };
}

function legendCompositeEntry(
  registry: BoardLegendRegistry | undefined,
  key: string,
  label: string,
  description: string,
  layers: ReadonlyArray<readonly [string, string]>,
  symbol: string,
): BoardLegendEntry {
  const paths = layers
    .map(([category, layer]) => legendAssetFromRegistry(registry, category, layer)?.path)
    .filter((path): path is string => Boolean(path));
  return {
    key,
    label,
    description,
    path: paths[0] ?? null,
    lodPath: null,
    paths: paths.length > 0 ? paths : undefined,
    symbol,
  };
}

function configLegendEntry(
  key: string,
  label: string,
  value: string,
): BoardLegendEntry {
  return legendAssetEntry(undefined, 'config', key, label, value, '·');
}

function configLegendEntries(
  config: Readonly<GameConfig>,
  locale: Locale,
): BoardLegendEntry[] {
  const t = createTranslator(locale);
  const entries: BoardLegendEntry[] = [];
  const add = (key: string, label: string, value: string): void => {
    entries.push(configLegendEntry(key, label, value));
  };
  const terrainCost = config.terrain.movementCost;
  add('movementCostPlain', t('legendMovementCostPlain'), String(terrainCost.plain));
  add('movementCostForest', t('legendMovementCostForest'), String(terrainCost.forest));
  add('movementCostMountain', t('legendMovementCostMountain'), String(terrainCost.mountain));
  add('urbanDefenseMultiplier', t('legendUrbanDefenseMultiplier'), `×${config.terrain.damageMultiplier.urban}`);
  add('forestDefenseMultiplier', t('legendForestDefenseMultiplier'), `×${config.terrain.damageMultiplier.forestZombie}`);
  add('ownedFacilityVision', t('legendOwnedFacilityVision'), String(config.vision.ownedFacility));
  add('operationalCheckpointVision', t('legendOperationalCheckpointVision'), String(config.vision.operationalCheckpoint));
  add('capitalVision', t('legendCapitalVision'), String(config.vision.capital));
  add('groundVisionBlocking', t('legendGroundVisionBlocking'), `${t('forest')} / ${t('mountain')}`);
  add('aerialVision', t('legendAerialVision'), t('visionAerialLegend'));

  for (const key of LEGEND_UNITS) {
    const unit = unknownRecord((config.units as unknown as UnknownRecord)[key]);
    if (Object.keys(unit).length === 0) continue;
    const attack = unit.attack ?? unit.recruitAttack ?? 0;
    const attackCharges = typeof unit.maxAttackCharges === 'number'
      ? String(Math.max(0, Math.trunc(unit.maxAttackCharges)))
      : `${key === 'specialForces' ? '' : `${t('proficiency.recruit')} 1 / `}${t('proficiency.regular')} ${unit.regularAttackCharges ?? 1} / ${t('proficiency.veteran')} ${unit.veteranAttackCharges ?? config.unitExperience.veteranAttackCharges}`;
    add(`unit.${key}`, unitLabel(key, locale), `${t('legendHp')} ${unit.hp ?? 0} · ${t('legendAttack')} ${attack} · ${t('legendMovement')} ${unit.movement ?? 0} · ${t('legendRange')} ${unit.range ?? 0} · ${t('legendVision')} ${unit.vision ?? 0} · ${t('legendPopulation')} ${unit.population ?? 0} · ${t('legendAttackCharges')} ${attackCharges}`);
  }
  for (const key of LEGEND_FACILITIES) {
    if (key === 'checkpoint') continue;
    const facility = config.facilities[key];
    const production = facility.production;
    const generation = production.fixedPowerGeneration > 0
      ? `${production.fixedPowerGeneration} ${t('fixed')}`
      : String(production.powerGeneration);
    const build = facility.buildCivilianGoods > 0 ? ` · ${t('buildCost')} ${facility.buildCivilianGoods}` : '';
    const target = facility.zombieTargetValue > 0 ? ` · ${t('zombieTargetValue')} ${facility.zombieTargetValue}` : '';
    add(`facility.${key}`, facilityLabel(key, locale), `${t('legendWorkers')} ${facility.workerCapacity} · ${t('legendMode')} ${powerModeLabel(production.powerMode, locale)} · ${t('legendPowerCapacity')} ${production.powerCapacity} · ${t('legendPowerGeneration')} ${generation} · ${t('legendInputs')} ${formatResourceAmounts(production.inputs, locale, true)} · ${t('legendOutputs')} ${formatResourceAmounts(production.outputs, locale, true)}${build}${target}`);
  }
  add('populationConsumption', t('legendPopulationConsumption'), `${t('food')} ${config.economy.populationConsumption.food} · ${t('civilianGoods')} ${config.economy.populationConsumption.civilianGoods}`);
  for (const key of ['police', 'nationalGuard', 'riotPolice', 'reconTeam', 'specialForces', 'ifv', 'fieldArtillery'] as const) {
    const unit = unknownRecord((config.units as unknown as UnknownRecord)[key]);
    if (Object.keys(unit).length === 0) continue;
    const attackCosts = Object.entries(unknownRecord(unit.attackMilitaryGoodsCostByRange))
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([range, cost]) => `${t('distance')} ${range}: ${cost}`)
      .join(' / ');
    add(`militaryGoods.${key}`, `${unitLabel(key, locale)} · ${t('carriedMilitaryGoods')}`, `${t('max')} ${unit.maxMilitaryGoods ?? 0} · ${t('fixedConsumption')} ${unit.fixedMilitaryGoodsUpkeepPerTurn ?? 0} · ${t('attackCostByDistance')} ${attackCosts} · ${t('suppression')} ${unit.suppressionMilitaryGoodsCost ?? 0} · ${t('emergencyMovement')} ${unit.emergencyMovementPoints ?? 0} MP`);
  }
  add('maxActionsPerTurn', t('maxActionsPerTurn'), String(config.maxActionsPerTurn));
  add('hordeWarningLeadTurns', t('hordeWarningLeadTurns'), String(config.horde.warningLeadTurns));
  config.horde.waves.forEach((wave, index) => {
    const composition = hordeCompositionLabel(wave, locale, config);
    const waveKind = wave.final ? t('finalHorde') : t('periodicHorde');
    add(
      `hordeWave.${index + 1}`,
      `${t('wave')} ${index + 1}`,
      `${waveKind} · ${t('spawnTurn')} ${wave.turn} · ${t('directionCount')} ${wave.directionCount} · ${t('composition')} ${composition}`,
    );
  });
  const earlyWeights = hordeMixedSlotWeightsLabel(config, locale, false);
  const lateWeights = hordeMixedSlotWeightsLabel(config, locale, true);
  add('specialSlotWeights', t('legendSpecialSlotWeights'), `${locale==='ja'?'全襲撃':'Every Wave'}: ${lateWeights}`);
  add('specialSlotCaps', t('legendSpecialSlotCaps'), `${unitLabel('riotZombie', locale)} ${config.horde.riotZombieCapPerDirection} · ${unitLabel('hunterZombie', locale)} ${config.horde.hunterZombieCapPerDirection??'∞'} · ${unitLabel('gasZombie', locale)} ∞`);
  add('initialHunterCount', t('legendInitialHunterCount'), `${config.economy.initialHunterCount.min}–${config.economy.initialHunterCount.max}`);
  add('initialHunterDistance', t('legendInitialHunterDistance'), String(config.economy.initialHunterMinDistance));
  add('initialGasCount', t('legendInitialGasCount'), `${config.economy.initialGasCount.min}–${config.economy.initialGasCount.max}`);
  add('initialGasDistance', t('legendInitialGasDistance'), String(config.economy.initialGasMinDistance));
  add('gasExplosion', t('legendGasExplosion'), `Human ${config.units.gasZombie.explosionDamage} / Zombie ${config.units.gasZombie.explosionZombieDamage} · ${t('infected')} ${config.units.gasZombie.explosionInfection} · ${t('range')} 1`);
  add('spawnReserve', t('spawnReserve'), `${t('spawnReserveTileCount')} 392 · ${t('spawnReserveReason')}`);
  add('initialSupplyRadius', t('initialSupplyRadius'), String(config.checkpoint.initialSupplyRadius));
  add('checkpointMaxPerDirection', t('checkpointMaxPerDirection'), String(config.checkpoint.maxPreparedPostsPerDirection));
  add('checkpointConstructionCost', t('checkpointConstructionCost'), String(config.checkpoint.constructionCivilianGoods));
  add('checkpointSubsequentConstructionCost', t('checkpointSubsequentConstructionCost'), String(config.checkpoint.subsequentConstructionCivilianGoods));
  add('checkpointRelocationCost', t('checkpointRelocationCost'), String(config.checkpoint.relocationCivilianGoods));
  add('screeningCapacity', t('screeningCapacity'), String(config.refugees.screeningCapacity));
  for (const policy of ['passThrough', 'normal', 'strict', 'deny'] as const) {
    const rule = config.refugees.policies[policy];
    add(`policy.${policy}`, t(policy), `${t('policyTurns')} ${rule.turns} · ${t('policyAcceptance')} ${formatPercent(rule.workerRate, locale)} · ${t('policyInfection')} ${formatPercent(rule.infectionRate, locale)} · ${t('policyInfectedPopulation')} ${formatPercent(rule.infectionPopulationRate, locale)}`);
  }
  add('facilitySpread', t('legendFacilitySpread'), String(config.infection.facilitySpreadPerTurn));
  const policeConfig = unknownRecord((config.units as unknown as UnknownRecord).police);
  const guardConfig = unknownRecord((config.units as unknown as UnknownRecord).nationalGuard);
  add('policeSuppression', t('legendPoliceSuppression'), String(policeConfig.recruitAttack ?? 0));
  add('guardSuppression', t('legendGuardSuppression'), String(guardConfig.recruitAttack ?? 0));
  add('guardCivilianDamage', t('legendGuardCivilianDamage'), formatPercent(typeof guardConfig.suppressionCivilianDamageRate === 'number' ? guardConfig.suppressionCivilianDamageRate : 0, locale));
  add('combatRecovery', t('legendCombatRecovery'), formatPercent(config.naturalRecovery.combatRate, locale));
  add('restRecovery', t('legendRestRecovery'), formatPercent(config.naturalRecovery.restRate, locale));
  return entries;
}

function legendDescription(key: string, locale: Locale, t: (key: string, fallback?: string) => string): string {
  const descriptions: Record<string, [string,string]> = {
    plain:['草地のヘックス。','Grassland hex.'], forest:['樹木が集まったヘックス。','A cluster of trees.'], mountain:['岩山のヘックス。','Rocky mountain hex.'], water:['水面のヘックス。','Water hex.'],
    road:['ヘックスをつなぐ道路。','Road connecting hexes.'], bridge:['水面を渡る橋。','Bridge across water.'], urban:['建物が並ぶ市街地。','Built-up area with buildings.'],
    police:['警察制服の歩兵。','Infantry in police uniform.'], nationalGuard:['軍装の歩兵。','Infantry in military uniform.'], riotPolice:['盾と防具を持つ機動隊。','Riot Police with shields and armor.'], reconTeam:['偵察装備の歩兵。','Infantry with reconnaissance gear.'], specialForces:['特殊装備の歩兵。','Infantry with special operations gear.'],
    zombie:['通常のゾンビ。','Normal Zombie.'], hordeZombie:['大型のゾンビの大群。','Large Horde Zombie.'], policeZombie:['警察制服が残るゾンビ。','Zombie in a police uniform.'], soldierZombie:['軍装が残るゾンビ。','Zombie in military uniform.'], riotZombie:['盾と防具が残るゾンビ。','Zombie with shields and armor.'], hunterZombie:['筋肉と長い爪が目印。','Recognizable by its muscles and long claws.'], gasZombie:['膨張した体が目印。','Recognizable by its swollen body.'], screamerZombie:['叫ぶ姿勢が目印。','Recognizable by its screaming pose.'], packZombie:['複数個体の集団。','A group of several creatures.'],
    reliefSupplyCenter:['物資の受付棟と倉庫。','Supply reception and warehouse.'], capital:['中心都市の建物。','Capital city buildings.'], city:['地方都市の建物。','Regional city buildings.'], farm:['畑と農業施設。','Fields and farm buildings.'], civilianFactory:['民需工場の建物。','Civilian factory buildings.'], militaryFactory:['軍需工場の建物。','Military factory buildings.'], oilField:['採油設備。','Oil extraction equipment.'], refinery:['石油精製設備。','Oil refining equipment.'], powerPlant:['火力発電設備。','Thermal power equipment.'], nuclearPowerPlant:['原子力発電設備。','Nuclear power equipment.'], windPowerPlant:['風車。','Wind turbine.'], simpleFarm:['小規模な畑。','Small farm plots.'], civilianDroneBase:['ドローン基地の設備。','Civilian drone equipment.'], temporaryHousing:['仮設住宅の並び。','Rows of temporary homes.'], armyBase:['軍用車両と基地施設。','Military vehicles and base buildings.'], airBase:['滑走路と格納庫。','Runway and hangars.'], checkpoint:['道路上の検問設備。','Checkpoint equipment on a road.'], barbedWire:['ヘックス上の有刺鉄線。','Barbed wire on the hex.'],
    periodic:['周期襲撃の所属マーカー。','Periodic Horde membership marker.'], final:['最終襲撃の所属マーカー。','Final Horde membership marker.'], spawnReserve:['盤面外周のR表示。','R markers along the map border.'],
    unowned:['未確保のマーカー。','Unsecured marker.'], owned:['確保済みのマーカー。','Secured marker.'], stopped:['停止のマーカー。','Stopped marker.'], infected:['感染のマーカー。','Infection marker.'], ruined:['荒廃のマーカー。','Ruined marker.'], operational:['稼働中のマーカー。','Operational marker.'], abandoned:['放棄のマーカー。','Abandoned marker.'], remnant:['跡地のマーカー。','Remnant marker.'],
  };
  return descriptions[key]?.[locale==='ja'?0:1] ?? t(key);
}

function legendSections(
  config: Readonly<GameConfig>,
  locale: Locale,
  registry: BoardLegendRegistry | undefined,
): BoardLegendSection[] {
  const t = createTranslator(locale);
  const terrain = LEGEND_TERRAINS.map((key) => legendAssetEntry(registry, 'terrain', key, terrainLabel(key, locale), legendDescription(key, locale, t), key === 'plain' ? '◇' : key === 'forest' ? '♣' : '△'));
  const overlays = LEGEND_OVERLAYS.map((key) => legendAssetEntry(registry, 'overlay', key, key === 'road' ? t('roadOverlay') : key === 'bridge' ? t('bridge') : t('urbanOverlay'), legendDescription(key, locale, t), key === 'road' || key === 'bridge' ? '═' : '▦'));
  const units = LEGEND_UNITS.map((key) => legendAssetEntry(registry, 'unit', key, unitLabel(key, locale), legendDescription(key, locale, t), key === 'specialForces' ? 'SF' : key === 'packZombie' ? 'PK' : key === 'police' ? 'P' : key === 'nationalGuard' ? 'G' : key === 'riotPolice' ? 'RP' : key === 'reconTeam' ? 'RC' : key === 'zombie' ? 'Z' : key === 'hordeZombie' ? 'H' : key === 'policeZombie' ? 'PZ' : key === 'soldierZombie' ? 'SZ' : key === 'riotZombie' ? 'RZ' : key === 'gasZombie' ? 'GZ' : key === 'screamerZombie' ? 'SC' : 'HZ'));
  for(const [key,path,label,description] of [
    ['helicopterLanded',HELICOPTER_ASSETS.landed,locale==='ja'?'ヘリ：着陸':'Helicopter: landed',locale==='ja'?'静止ローターと接地姿勢。':'Stopped rotor and grounded stance.'],
    ['helicopterAirborne',HELICOPTER_ASSETS.airborne,locale==='ja'?'ヘリ：飛行':'Helicopter: airborne',locale==='ja'?'回転ローターと▲。▣は搭乗部隊あり。':'Spinning rotor and ▲. ▣ indicates cargo.'],
    ['artilleryPacked',ARTILLERY_ASSETS.packed,locale==='ja'?'野戦砲：梱包':'Artillery: packed',locale==='ja'?'牽引姿勢。':'Towing configuration.'],
    ['artilleryDeployed',ARTILLERY_ASSETS.deployed,locale==='ja'?'野戦砲：展開':'Artillery: deployed',locale==='ja'?'脚を開いた発射姿勢。':'Open trails in firing position.'],
  ])units.push({key:key!,path:path!,label:label!,description:description!,lodPath:null,symbol:'▲'});
  const horde = (['periodic' , 'final'] as const).map((key) => legendAssetEntry(registry, 'horde', key, key === 'periodic' ? t('periodicHorde') : t('finalHorde'), legendDescription(key, locale, t), key === 'periodic' ? '↝' : '✹'));
  const facilities = LEGEND_FACILITIES.map((key) => legendAssetEntry(registry, 'facility', key, key === 'checkpoint' ? t('checkpoint') : facilityLabel(key, locale), legendDescription(key, locale, t), key === 'capital' ? '★' : key === 'city' ? '⌂' : key === 'checkpoint' ? '⊞' : '▣'));
  facilities.find(e=>e.key==='airBase')!.description=locale==='ja'?'滑走路・格納庫・管制塔。':'Runway, hangar and control tower.';
  const obstacles = LEGEND_OBSTACLES.map((key) => legendAssetEntry(registry, 'obstacle', key, t(key), legendDescription(key, locale, t), 'W'));
  const facilityStates = ['unowned', 'owned', 'stopped', 'infected', 'ruined'].map((key) => legendAssetEntry(registry, 'facilityState', key, t(key), legendDescription(key, locale, t), key === 'owned' ? '✓' : key === 'infected' ? '☣' : key === 'ruined' ? '×' : '•'));
  facilityStates.push(
    legendCompositeEntry(registry, 'securedStopped', locale === 'ja' ? '確保済み + 停止中' : 'Secured + stopped', locale === 'ja' ? '確保済みのBaseに停止中Overlayを重ねます。' : 'Composes the secured Base with the stopped overlay.', [['facilityState', 'owned'], ['facilityState', 'stopped']], '✓·'),
    legendCompositeEntry(registry, 'unsecuredInfected', locale === 'ja' ? '未確保 + 感染' : 'Unsecured + infected', locale === 'ja' ? '未確保のBaseに感染Overlayを重ねます。' : 'Composes the unsecured Base with the infected overlay.', [['facilityState', 'unowned'], ['facilityState', 'infected']], '•☣'),
    legendCompositeEntry(registry, 'ruinedInfected', locale === 'ja' ? '荒廃 + 感染' : 'Ruined + infected', locale === 'ja' ? '荒廃Overlayと感染Overlayを併記します。' : 'Shows ruined and infected overlays together.', [['facilityState', 'ruined'], ['facilityState', 'infected']], '×☣'),
  );
  const checkpointStates = ['operational', 'abandoned', 'remnant', 'ruined', 'infected'].map((key) => legendAssetEntry(registry, 'checkpointState', key, t(key), legendDescription(key, locale, t), key === 'operational' ? '●' : key === 'abandoned' ? '◌' : key === 'remnant' ? '◍' : key === 'infected' ? '☣' : '×'));
  const dynamic = ['selected', 'legalDestination', 'path', 'attackTarget', 'hp', 'infected', 'stopped', 'projected', 'vision', 'visionGround', 'visionBlocked', 'visionAerial', 'fogOfWar', 'supply', 'hordeDirections', 'spawnReserve'].map((key) => legendAssetEntry(registry, 'dynamicOverlay', key, t(`legendOverlay.${key}`), t(`legendOverlayDescription.${key}`), key === 'selected' ? '◎' : key === 'path' ? '→' : key === 'attackTarget' ? '✦' : key === 'hp' ? '▰' : key === 'infected' ? '☣' : key === 'vision' || key === 'visionGround' ? '◌' : key === 'visionBlocked' ? '▒' : key === 'visionAerial' ? '◇' : key === 'fogOfWar' ? '░' : key === 'supply' ? '▧' : key === 'hordeDirections' ? '↝' : key === 'spawnReserve' ? 'R' : '·'));
  dynamic.push({key:'militaryDrone',label:locale==='ja'?'軍用ドローン視界':'Military Drone vision',description:locale==='ja'?'水色の外周が有効な偵察範囲。Dは中心。':'Cyan border marks active reconnaissance coverage; D marks its center.',path:null,lodPath:null,symbol:'D'});
  const configRows = configLegendEntries(config, locale);
  return [
    { key: 'terrain', title: t('legendTerrain'), entries: terrain },
    { key: 'overlays', title: t('legendOverlays'), entries: overlays },
    { key: 'units', title: t('legendUnits'), entries: units },
    { key: 'horde', title: t('legendHorde'), entries: horde },
    { key: 'facilities', title: t('legendFacilities'), entries: facilities },
    { key: 'obstacles', title: t('legendObstacles'), entries: obstacles },
    { key: 'facilityStates', title: t('legendFacilityStates'), entries: facilityStates },
    { key: 'checkpointStates', title: t('legendCheckpointStates'), entries: checkpointStates },
    { key: 'zoom', title: t('legendZoom'), entries: [
      legendAssetEntry(registry, 'lod', 'normal', t('legendNormalZoom'), t('legendNormalZoomDescription'), '▣'),
      legendAssetEntry(registry, 'lod', 'low', t('legendLowZoom'), t('legendLowZoomDescription'), '▪'),
    ] },
    { key: 'dynamic', title: t('legendDynamicOverlay'), entries: dynamic },
    { key: 'config', title: t('legendConfigRules'), entries: configRows },
  ];
}

export function boardLegendViewModel(
  config: Readonly<GameConfig> | null | undefined,
  locale: Locale,
  registry?: BoardLegendRegistry,
): BoardLegendViewModel {
  const configSource = config ? 'current' : 'standard';
  const resolvedConfig = config ?? createDefaultConfig();
  return { config: resolvedConfig, configSource, sections: legendSections(resolvedConfig, locale, registry ?? BOARD_ASSET_REGISTRY) };
}

function legendImage(entry: BoardLegendEntry): string {
  if (entry.path) {
    const paths = entry.paths && entry.paths.length > 0 ? entry.paths : [entry.path];
    const lod = entry.lodPath ? ` data-lod-src="${escapeHtml(resolveBoardAssetUrl(entry.lodPath))}"` : '';
    return `<span class="board-legend-images">${paths.map((path, index) => `<img class="board-legend-icon" src="${escapeHtml(resolveBoardAssetUrl(path))}" alt="" loading="lazy"${index === 0 ? lod : ''} />`).join('')}</span>`;
  }
  return `<span class="board-legend-symbol" aria-hidden="true">${escapeHtml(entry.symbol)}</span>`;
}

export function renderBoardLegend(
  config: Readonly<GameConfig> | null | undefined,
  locale: Locale,
  registry?: BoardLegendRegistry,
): string {
  const t = createTranslator(locale);
  const view = boardLegendViewModel(config, locale, registry);
  const sections = view.sections.filter(section=>section.key!=='config').map((section) => `<section class="board-legend-section" data-legend-section="${escapeHtml(section.key)}"><h4>${escapeHtml(section.title)}</h4><ul class="board-legend-list">${section.entries.map((entry) => `<li class="board-legend-entry" data-legend-key="${escapeHtml(entry.key)}">${legendImage(entry)}<span class="board-legend-copy"><strong>${escapeHtml(entry.label)}</strong><span>${escapeHtml(entry.description)}</span></span>${entry.key === 'config' ? `<b class="board-legend-value">${escapeHtml(entry.description)}</b>` : ''}</li>`).join('')}</ul></section>`).join('');
  return `<div class="board-legend" data-board-legend="true"><h3 class="board-legend-heading">${escapeHtml(t('legendTitle'))}</h3><p class="muted">${locale==='ja'?'盤面の画像・マーカー・表示状態です。ルールはヘルプを参照してください。':'Board images, markers and display states. See Help for the rules.'}</p>${sections}</div>`;
}

export function loadValidationError(
  result: { valid: boolean; errors: readonly string[] },
  fallback: string,
): string | null {
  return result.valid ? null : result.errors[0] ?? fallback;
}

/** A migrated snapshot stays read-only until the user accepts a new action. */
export function shouldAutosaveAfterLoad(migrated: boolean): boolean {
  return !migrated;
}

function isLegacySaveError(message: string): boolean {
  return /version|v1\.0|legacy|旧|互換/iu.test(message);
}

/** Localize version failures without hiding generic diagnostics. */
export function localizeSaveLoadError(message: string, locale: Locale): string {
  const t = createTranslator(locale);
  if (/score:|v1\.7\.1 (migration rejected|map descriptor mismatch|save contains)/iu.test(message)) {
    return `${locale === 'ja' ? '保存データの検証に失敗しました。現在状態と元データは保持されます' : 'Save validation failed. Current state and source data are retained'}: ${message}`;
  }
  if (/v1\.2\.5|migrat/iu.test(message)) return t('migrationSaveError');
  if (isLegacySaveError(message)) return t('legacySaveError');
  return message;
}

const SHEET_ORDER: SheetState[] = ['collapsed', 'standard', 'expanded'];

function sheetStateLabel(state: SheetState, locale: Locale): string {
  const t = createTranslator(locale);
  if (state === 'collapsed') return t('collapsed');
  if (state === 'expanded') return t('expanded');
  return t('standard');
}

function escapeHtml(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function numberValue(value: string | null | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatDirection(direction: CardinalDirection, locale: Locale): string {
  if (locale === 'en') return direction;
  return ({ north: '北', east: '東', south: '南', west: '西' } as Record<CardinalDirection, string>)[direction];
}

function hordeStatusLabel(status: 'notStarted' | 'active' | 'defeated', locale: Locale): string {
  const t = createTranslator(locale);
  if (status === 'active') return t('hordeStatusActive');
  if (status === 'defeated') return t('hordeStatusDefeated');
  return t('hordeStatusNotStarted');
}

function finalWaveTurn(config: Readonly<GameConfig>): number | null {
  return config.horde.waves.length > 0
    ? config.horde.waves[config.horde.waves.length - 1]!.turn
    : null;
}

function hordeWaveForIndex(config: Readonly<GameConfig>, nextWaveIndex: number | null): GameConfig['horde']['waves'][number] | undefined {
  if (nextWaveIndex === null || nextWaveIndex < 1) return undefined;
  return config.horde.waves[nextWaveIndex - 1];
}

type AgentNextWave = NonNullable<AgentObservation['horde']['nextWave']>;

function hordeMixedSlotWeightsLabel(config: Readonly<GameConfig>, locale: Locale, gasEligible: boolean): string {
  const mixedSlotTypes = ['zombie', 'policeZombie', 'soldierZombie', 'riotZombie', 'hunterZombie', 'screamerZombie', 'gasZombie'] as const;
  return mixedSlotTypes
    .map((key) => {
      const configured = config.horde.specialZombieWeights[key] ?? 0;
      return `${unitLabel(key==='zombie'?'hordeZombie':key, locale)} ${configured}`;
    })
    .join(' / ');
}

function gasEligibleHordeWave(
  wave: GameConfig['horde']['waves'][number] | AgentNextWave,
  config: Readonly<GameConfig>,
): boolean {
  const spawnTurn = hordeWaveSpawnTurn(wave);
  const waveIndex = config.horde.waves.findIndex((candidate) => candidate === wave || candidate.turn === spawnTurn);
  return true;
}

export function hordeCompositionLabel(
  wave: GameConfig['horde']['waves'][number] | AgentNextWave | undefined,
  locale: Locale,
  config?: Readonly<GameConfig>,
): string {
  if (!wave) return createTranslator(locale)('none');
  const t = createTranslator(locale);
  const base = `${t('hordeZombie')} ${wave.compositionPerDirection.hordeZombie} / ${locale==='ja'?'変異枠':'Variant slots'} ${wave.compositionPerDirection.zombie}`;
  if (!config) return base;
  const possible = hordeMixedSlotWeightsLabel(config, locale, gasEligibleHordeWave(wave, config));
  return `${base} · ${t('mixedSlotTypes')} ${possible}`;
}

export function newGameRefugeeDefaults(config: Readonly<GameConfig> = createDefaultConfig()) {
  return {
    intervalMin: config.refugees.arrivalIntervalMin,
    intervalMax: config.refugees.arrivalIntervalMax,
    peopleMin: config.refugees.arrivalPeopleMin,
    peopleMax: config.refugees.arrivalPeopleMax,
  };
}

function hordeWaveSpawnTurn(wave: GameConfig['horde']['waves'][number] | AgentNextWave | undefined): number | null {
  if (!wave) return null;
  return 'spawnTurn' in wave ? wave.spawnTurn : wave.turn;
}

function terrainLabel(terrain: AgentMapTileObservation['terrain'], locale: Locale): string {
  const t = createTranslator(locale);
  const labels: Record<AgentMapTileObservation['terrain'], string> = {
    plain: t('terrainPlain'),
    forest: t('terrainForest'),
    mountain: t('terrainMountain'),
    water: t('terrainWater'),
  };
  return labels[terrain];
}

function terrainDefenseLabel(source: AgentMapTileObservation['terrainDefenseSource'], locale: Locale): string {
  const t = createTranslator(locale);
  if (source === 'urban') return t('terrainDefenseUrban');
  if (source === 'forest') return t('terrainDefenseForest');
  return t('terrainDefenseNone');
}

/** Build one public map tile without materializing the complete Observation. */
function publicMapTileForPosition(
  state: Readonly<GameState>,
  position: HexCoord,
  visibleTileKeys: ReadonlySet<string>,
): AgentMapTileObservation | undefined {
  const tile = state.map.tiles.find((candidate) => candidate.q === position.q && candidate.r === position.r);
  if (!tile) return undefined;
  const checkpoint = state.checkpoints.find((candidate) => samePosition(candidate.position, position));
  const urban = isUrbanHex(state, tile);
  const movementCost = effectiveMovementCost(state, tile, visibleTileKeys.has(hexKey(tile)));
  const defense = urban
    ? { source: 'urban' as const, multiplier: state.config.terrain.damageMultiplier.urban }
    : tile.terrain === 'forest'
      ? { source: 'forest' as const, multiplier: state.config.terrain.damageMultiplier.forestZombie }
      : { source: 'none' as const, multiplier: 1 };
  return {
    q: tile.q,
    r: tile.r,
    terrain: tile.terrain,
    passable: movementCost !== null,
    road: tile.road,
    movementRoad: tile.road || (state.map.roads ? roadConnections(state.map.roads).has(hexKey(tile)) : false),
    roadRoles: state.map.roads ? [...new Set((roadConnections(state.map.roads).get(hexKey(tile)) ?? []).map(e => e.role))] : [],
    urban,
    facilityId: tile.facilityId,
    checkpointId: checkpoint?.id ?? null,
    effectiveMovementCost: movementCost,
    unobstructedMovementCost: effectiveMovementCost(state, tile, false),
    terrainDefenseSource: defense.source,
    terrainDamageMultiplier: defense.multiplier,
    visibleToPlayer: visibleTileKeys.has(tile.key) || visibleTileKeys.has(hexKey(tile)),
    hordeEntranceDirections: [...tile.hordeEntranceDirections].sort(),
    playerOccupancyAllowed: tile.playerOccupancyAllowed,
  };
}


export interface HordePublicCountsViewModel {
  waveIndex: number | null;
  kind: 'periodic' | 'final' | null;
  directionCount: number;
  directions: CardinalDirection[];
  groupIds: string[];
  baseWaveUnitCount: number;
  committedWaveUnitCount: number;
  spawnedSoFar: number;
  pendingCount: number;
}

/**
 * Aggregate the public direction rows for one Wave. The UI never reads a
 * pending roster or rejected-refugee counters; all displayed counts are the
 * bounded fields explicitly published by Core.
 */
export function hordePublicCounts(source: unknown, requestedWaveIndex?: number | null): HordePublicCountsViewModel {
  const record = unknownRecord(source);
  const waves = Array.isArray(record.waves) ? record.waves.map(unknownRecord) : [];
  const waveTotals = Array.isArray(record.waveTotals) ? record.waveTotals.map(unknownRecord) : [];
  const directions = new Set<CardinalDirection>(['north', 'east', 'south', 'west']);
  const valid = waves.filter((wave) =>
    directions.has(wave.direction as CardinalDirection)
    && Number.isSafeInteger(wave.waveIndex)
    && Number(wave.waveIndex) >= 1,
  );
  const candidateIndices = [...valid.map((wave) => Number(wave.waveIndex)), ...waveTotals
    .filter((wave) => Number.isSafeInteger(wave.waveIndex) && Number(wave.waveIndex) >= 1)
    .map((wave) => Number(wave.waveIndex))];
  const requested = Number.isSafeInteger(requestedWaveIndex) && Number(requestedWaveIndex) >= 1
    ? Number(requestedWaveIndex)
    : null;
  // While a future Wave is only scheduled, keep the row empty instead of
  // showing counts from an earlier Wave. Once nextWaveIndex becomes null
  // (after Final), the latest frozen public Wave remains useful.
  const waveIndex = requested !== null
    ? requested
    : candidateIndices.length > 0 ? Math.max(...candidateIndices) : null;
  const selected = waveIndex === null
    ? []
    : valid.filter((wave) => Number(wave.waveIndex) === waveIndex);
  const aggregate = waveIndex === null
    ? undefined
    : waveTotals.find((wave) => Number(wave.waveIndex) === waveIndex);
  const count = (value: unknown): number => typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
  const groupIds = [...new Set(selected
    .map((wave) => typeof wave.groupId === 'string' ? wave.groupId.slice(0, 128) : '')
    .filter(Boolean))];
  const selectedDirections = selected
    .map((wave) => wave.direction as CardinalDirection)
    .filter((direction, index, all) => all.indexOf(direction) === index)
    .sort();
  const kind = selected.some((wave) => wave.kind === 'final')
    ? 'final'
    : selected.some((wave) => wave.kind === 'periodic') ? 'periodic'
      : aggregate?.kind === 'final' || aggregate?.kind === 'periodic' ? aggregate.kind : null;
  const aggregateCount = (key: string): number | null => aggregate && typeof aggregate[key] === 'number'
    ? count(aggregate[key])
    : null;
  return {
    waveIndex,
    kind,
    directionCount: selected.length > 0 ? selected.length : aggregate && Number.isSafeInteger(aggregate.directionCount)
      ? Math.max(0, Number(aggregate.directionCount)) : 0,
    directions: selectedDirections,
    groupIds,
    baseWaveUnitCount: aggregateCount('baseWaveUnitCount') ?? selected.reduce((total, wave) => total + count(wave.baseWaveUnitCount), 0),
    committedWaveUnitCount: aggregateCount('committedWaveUnitCount') ?? selected.reduce((total, wave) => total + count(wave.committedWaveUnitCount), 0),
    spawnedSoFar: aggregateCount('spawnedSoFar') ?? selected.reduce((total, wave) => total + count(wave.spawnedSoFar), 0),
    pendingCount: aggregateCount('pendingCount') ?? selected.reduce((total, wave) => total + count(wave.pendingCount), 0),
  };
}


/** Human-facing release label; APP_VERSION remains the single source of truth. */
export function titleVersionLabel(locale: Locale): string {
  return `${createTranslator(locale)('appVersion')} ${APP_VERSION}`;
}

/** Keep the Horde headline visible while allowing its detailed warning facts to collapse. */
export function renderHordeWarningCard(locale: Locale): string {
  const t = createTranslator(locale);
  return `<details class="horde-card" data-bind="horde-card" data-horde-state="periodic" aria-live="polite"><summary class="horde-heading"><strong data-bind="horde-warning">${escapeHtml(t('horde'))}</strong><span data-bind="horde-status">—</span></summary><div class="horde-facts"><span><small>${escapeHtml(t('nextWave'))}</small><b data-bind="horde-wave-index">—</b></span><span><small>${escapeHtml(t('spawnTurn'))}</small><b data-bind="horde-spawn-turn">—</b></span><span><small>${escapeHtml(t('remaining'))}</small><b data-bind="horde-remaining">—</b></span><span><small>${escapeHtml(t('directionCount'))}</small><b data-bind="horde-direction-count">—</b></span><span><small>${escapeHtml(t('directions'))}</small><b data-bind="horde-directions">—</b></span><span><small>${escapeHtml(t('composition'))}</small><b data-bind="horde-composition">—</b></span><span><small>${escapeHtml(t('waveType'))}</small><b data-bind="horde-final">—</b></span><span><small>${escapeHtml(t('waveBaseCount'))}</small><b data-bind="horde-base-count">—</b></span><span><small>${escapeHtml(t('waveCommittedCount'))}</small><b data-bind="horde-committed-count">—</b></span><span><small>${escapeHtml(t('waveSpawnedSoFar'))}</small><b data-bind="horde-spawned-count">—</b></span><span><small>${escapeHtml(t('wavePendingCount'))}</small><b data-bind="horde-pending-count">—</b></span></div></details>`;
}

const RESOURCE_ACCORDION_KEYS: readonly ResourceAccordionKey[] = ['food', 'civilianGoods', 'militaryGoods', 'fuel', 'electricity'];

/** Static top-HUD resource controls. Values/details are filled from Core
 * Forecast by updateResourceAccordion; no resource rule lives in this view. */
export function renderResourceAccordion(locale: Locale): string {
  const t = createTranslator(locale);
  const icons: Record<ResourceAccordionKey, string> = {
    food: '◉',
    civilianGoods: '▣',
    militaryGoods: '✦',
    fuel: '◌',
    electricity: '⚡',
  };
  const buttons = RESOURCE_ACCORDION_KEYS.map((resource) => {
    const label = resource === 'electricity' ? (locale==='ja'?'電力 需/供':'Power D/S') : t(resource);
    return `<button type="button" class="resource-pill resource-accordion-toggle ${resource}-pill" data-action="toggle-resource" data-resource="${resource}" aria-expanded="false" aria-controls="resource-details-${resource}"><span aria-hidden="true">${icons[resource]}</span><b data-bind="${resource}">0</b><small>${escapeHtml(label)}</small><span class="resource-warning-marker" data-resource-warning="${resource}" aria-label="${escapeHtml(t('forecastShortage'))}" hidden>!</span></button>`;
  }).join('');
  const panels = RESOURCE_ACCORDION_KEYS.map((resource) => `<div id="resource-details-${resource}" class="resource-accordion-panel" data-resource-panel="${resource}" role="region" aria-label="${escapeHtml(t(resource === 'electricity' ? 'electricity' : resource))}" hidden></div>`).join('');
  return `<section class="resource-accordion" data-resource-accordion="true" aria-label="${escapeHtml(t('resources'))}"><div class="resource-accordion-buttons">${buttons}</div><div class="resource-accordion-details">${panels}</div></section>`;
}

function resourceShortageAmount(resource: ResourceAccordionKey, forecast: EndTurnForecast): number {
  if (resource === 'food') return Math.max(0, forecast.food.shortage);
  if (resource === 'civilianGoods') return Math.max(0, forecast.civilianGoods.maintenanceShortage + forecast.civilianGoods.productionInputShortage);
  if (resource === 'militaryGoods') return Math.max(0, forecast.militaryGoods.totalUnfilledRefillDemand);
  if (resource === 'fuel') return Math.max(0, forecast.fuel.totalFuelShortage);
  return Math.max(0, forecast.electricity.shortage);
}

function renderResourceAccordionPanel(
  resource: ResourceAccordionKey,
  forecast: EndTurnForecast,
  locale: Locale,
): string {
  const t = createTranslator(locale);
  const rows: Array<[string, string]> = [];
  if (resource === 'electricity') {
    const power = forecast.electricity;
    rows.push(
      [t('projectedPowerDemand'), String(power.requiredPowerDemand)],
      [t('availablePowerSupply'), String(power.availableGenerationCapacity)],
      [t('requiredPowerAllocated'), String(power.requiredPowerAllocated)],
      [t('shortage'), String(power.shortage)],
    );
  } else {
    const detail = unknownRecord(forecast[resource]);
    if (resource === 'militaryGoods') {
      const units = Array.isArray(detail.units) ? detail.units : [];
      const fixedConsumption = units.reduce((total, unit) => total + boundedCount(unknownRecord(unit).fixedConsumption), 0);
      rows.push(
        [t('startingStock'), String(detail.startingStock ?? 0)],
        [t('projectedProductionAmount'), String(detail.projectedProduction ?? 0)],
        [t('fixedConsumption'), String(fixedConsumption)],
        [t('militaryRefillDemand'), String(detail.totalRefillDemand ?? 0)],
        [t('endingStock'), String(detail.projectedEndingStock ?? 0)],
        [t('shortage'), String(resourceShortageAmount(resource, forecast))],
      );
    } else {
      rows.push(
        [t('startingStock'), String(detail.startingStock ?? 0)],
        [t('projectedProductionAmount'), String(detail.projectedProduction ?? 0)],
        [t('maintenanceRequired'), String(detail.maintenanceRequired ?? 0)],
        [t('endingStock'), String(detail.endingStock ?? 0)],
        [t('shortage'), String(resourceShortageAmount(resource, forecast))],
      );
    }
    if (resource === 'food' || resource === 'civilianGoods') {
      const breakdown = forecast.maintenanceBreakdown?.[resource];
      if (breakdown) rows.push([locale === 'ja' ? '基本維持費 / 過密 / 住宅停電' : 'Base / overcrowding / housing outage', `${breakdown.base} / ${breakdown.overcrowding} / ${breakdown.housingOutage}`]);
      if (resource === 'food') rows.push([locale === 'ja' ? '民間人食料 / 軍人人口食料（予約含む）' : 'Civilian Food / military Food (including reservations)', `${forecast.maintenanceBreakdown.food.civilians} / ${forecast.maintenanceBreakdown.food.military}`]);
      const people = forecast.maintenancePopulation;
      if (people) rows.push([locale === 'ja' ? '住民 / 労働者 / 部隊' : 'Residents / workers / units', `${people.residents} / ${people.workers} / ${people.units}`], ['Queue waiting / screening / approved', `${people.queue.waiting} / ${people.queue.screening} / ${people.queue.approved}`]);
    }
    if (resource === 'food' || resource === 'civilianGoods') {
      rows.push(
        [t('productionInputDemand'), String(detail.productionInputDemand)],
        [t('productionInputAllocated'), String(detail.productionInputAllocated)],
        [t('productionInputShortage'), String(detail.productionInputShortage)],
        [t('maintenanceShortage'), String(detail.maintenanceShortage)],
      );
    }
    if (resource === 'fuel') {
      rows.push(
        [t('generationFuelDemand'), String(detail.projectedPowerFuelDemand)],
        [t('unitRefillDemand'), String(detail.projectedUnitRefillDemand)],
        [t('projectedFuelUsed'), String(detail.projectedFuelUsed)],
      );
    }
    if (resource === 'militaryGoods') {
      rows.push(
        [t('militaryRefillAmount'), String(detail.projectedTotalRefilled ?? 0)],
        [t('militaryUnfilledDemand'), String(detail.totalUnfilledRefillDemand ?? 0)],
      );
    }
  }
  const shortage = resourceShortageAmount(resource, forecast);
  return `<dl class="resource-accordion-grid">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>${shortage > 0 ? `<p class="warning-text resource-accordion-shortage">${escapeHtml(t('forecastShortage'))}: ${shortage}</p>` : `<p class="muted resource-accordion-ok">${escapeHtml(t('forecastNormal'))}</p>`}`;
}

function isCity(facility: Pick<FacilityState, 'type'>): boolean {
  // Temporary Housing is a population hub for transfer/display purposes. It
  // has no worker slider, but residents still have a location and may be
  // transferred through the same City-like controls.
  return facility.type === 'capital' || facility.type === 'city' || facility.type === 'temporaryHousing';
}

/** Auto-show Supply only where the current interaction actually depends on it. */
export function selectionShowsSupplyOverlay(
  state: Pick<GameState, 'facilities' | 'checkpoints'>,
  selection: Selection | null,
): boolean {
  if (!selection) return false;
  if (selection.kind === 'road' || selection.kind === 'hex') return true;
  if (selection.kind === 'zombie') return false;
  if (selection.kind === 'checkpoint') {
    return state.checkpoints.some((checkpoint) => checkpoint.id === selection.id);
  }
  if (selection.kind !== 'facility') return false;
  const facility = state.facilities.find((candidate) => candidate.id === selection.id);
  // Housing is City-like for population actions but its outage rule depends
  // on Supply, so keep the Supply overlay useful on a selected Housing tile.
  return Boolean(facility && (!isCity(facility) || facility.type === 'temporaryHousing'));
}

function isPowerSupplyFacility(facility: Pick<FacilityState, 'type'>): boolean {
  return facility.type === 'reliefSupplyCenter' || facility.type === 'farm' || facility.type === 'civilianFactory' || facility.type === 'militaryFactory' || facility.type === 'refinery' || facility.type === 'civilianDroneBase';
}

function formatPercent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'ja' ? 'ja-JP' : 'en-US', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(Math.max(0, value));
}

function samePosition(left: HexCoord, right: HexCoord): boolean {
  return left.q === right.q && left.r === right.r;
}

/** Return the fixed map branch owning a trunk-road Hex, if any. */
export function roadBranchForPosition(
  state: Pick<Readonly<GameState>, 'map'>,
  position: HexCoord,
): RoadBranchId | null {
  const branch = state.map?.roadBranches?.find((candidate) =>
    candidate.roadTiles.some((tile) => samePosition(tile, position)),
  );
  return branch?.id ?? null;
}

function formatResourceAmounts(
  values: Partial<Record<ResourceType, number>> | undefined,
  locale: Locale,
  includeZero = false,
): string {
  const t = createTranslator(locale);
  const entries = Object.entries(values ?? {})
    .filter(([, amount]) => typeof amount === 'number' && (includeZero ? amount >= 0 : amount > 0))
    .sort(([left], [right]) => left.localeCompare(right));
  return entries.length > 0
    ? entries.map(([resource, amount]) => `${t(resource)} ${amount}`).join(' / ')
    : t('none');
}

function powerModeLabel(mode: AgentFacilityObservation['production']['powerMode'], locale: Locale): string {
  const t = createTranslator(locale);
  if (mode === 'required') return t('powerModeRequired');
  return t('powerModeNone');
}

function powerReasonLabel(reason: PowerSupplyReason | string | null | undefined, locale: Locale): string {
  const t = createTranslator(locale);
  const labels: Record<string, string> = {
    supplied: t('powerReasonSupplied'),
    physical_capacity_shortage: t('powerReasonPhysical'),
    fuel_shortage: t('powerReasonFuel'),
    allocation_priority: t('powerReasonPriority'),
    power_supply_off: t('powerReasonOff'),
    no_population: t('powerReasonNoPopulation'),
    not_eligible: t('powerReasonNotEligible'),
    production_input_unavailable: t('powerReasonInput'),
    supply_disconnected: t('housingOutageSupplyReason'),
    not_applicable: t('powerReasonNone'),
  };
  return reason ? labels[reason] ?? reason : '';
}

function formatForecastAmount(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function forecastResourceCard(
  resource: 'food' | 'civilianGoods' | 'fuel',
  detail: EndTurnForecast['food'] | EndTurnForecast['civilianGoods'] | EndTurnForecast['fuel'],
  locale: Locale,
): string {
  const t = createTranslator(locale);
  let rows: Array<[string, string]>;
  if (resource === 'food' || resource === 'civilianGoods') {
    const civilian = detail as EndTurnForecast['civilianGoods'];
    rows = [
      [t('startingStock'), String(civilian.startingStock)],
      [t('projectedProduction'), formatForecastAmount(civilian.projectedProduction)],
      [t('maintenanceRequired'), `-${civilian.maintenanceRequired}`],
      [t('productionInputDemand'), String(civilian.productionInputDemand)],
      [t('productionInputAllocated'), String(civilian.productionInputAllocated)],
      [t('productionInputShortage'), String(civilian.productionInputShortage)],
      [t('endingStock'), String(civilian.endingStock)],
      [t('maintenanceShortage'), String(civilian.maintenanceShortage)],
    ];
  } else if (resource === 'fuel') {
    const fuel = detail as EndTurnForecast['fuel'];
    rows = [
      [t('currentFuel'), String(fuel.turnStartFuel)],
      [t('windPowerAvailable'), String(fuel.windPowerAvailable)],
      [t('powerPlantPhysicalCapacity'), String(fuel.powerPlantPhysicalCapacity)],
      [t('powerFuelDemand'), String(fuel.projectedPowerFuelDemand)],
      [t('powerFuelUsed'), String(fuel.projectedPowerFuelUsed)],
      [t('fuelAfterPower'), String(fuel.fuelAfterPower)],
      [t('unitRefillDemand'), String(fuel.projectedUnitRefillDemand)],
      [t('unitRefillAmount'), String(fuel.projectedUnitFuelRefilled)],
      [t('totalFuelDemand'), String(fuel.projectedTotalFuelDemand)],
      [t('refineryProduction'), formatForecastAmount(fuel.projectedRefineryProduction)],
      [t('projectedEndingFuel'), String(fuel.projectedEndingFuel)],
      [t('fuelShortage'), String(fuel.powerFuelShortage)],
      [t('unitRefillShortage'), String(fuel.unitRefillFuelShortage)],
      [t('totalFuelShortage'), String(fuel.totalFuelShortage)],
    ];
  } else {
    rows = [
      [t('startingStock'), String(detail.startingStock)],
      [t('projectedProduction'), formatForecastAmount(detail.projectedProduction)],
      [t('maintenanceRequired'), `-${detail.maintenanceRequired}`],
      [t('endingStock'), String(detail.endingStock)],
      [t('shortage'), String(detail.shortage)],
    ];
  }
  const note = resource === 'fuel' ? `<p class="muted">${escapeHtml(t('fuelSupplyOrder'))}</p>` : '';
  return `<section class="forecast-card resource-forecast-card" data-forecast-resource="${resource}"><h4>${escapeHtml(t(resource))}</h4><dl class="forecast-detail-grid">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>${note}</section>`;
}

/** Render the Unit-carried Military Goods plan without recreating Core allocation rules. */
export function renderMilitaryGoodsForecast(
  detail: EndTurnForecast['militaryGoods'],
  locale: Locale,
): string {
  const t = createTranslator(locale);
  const rows: Array<[string, string]> = [
    [t('startingStock'), String(detail.startingStock)],
    [t('projectedProduction'), formatForecastAmount(detail.projectedProduction)],
    [t('militaryRefillDemand'), String(detail.totalRefillDemand)],
    [t('militaryRefillAmount'), String(detail.projectedTotalRefilled)],
    [t('militaryUnfilledDemand'), String(detail.totalUnfilledRefillDemand)],
    [t('endingStock'), String(detail.projectedEndingStock)],
  ];
  const unitRows = detail.units.map((unit) => {
    const status = unit.suppressionStatus === 'suppression'
      ? t('suppressionWillRun')
      : unit.suppressionStatus === 'containment_only'
        ? t('containmentOnly')
        : t('none');
    return `<tr data-military-unit="${escapeHtml(unit.unitId)}"><th scope="row">${escapeHtml(unit.unitId)}</th><td>${unit.beforeFixed}</td><td>-${unit.fixedConsumption}</td><td>${unit.afterFixed}</td><td>+${unit.projectedRefillAmount}</td><td>${unit.unfilledRefillDemand}</td><td>${unit.afterRefill}</td><td>${escapeHtml(status)}${unit.suppressionCost > 0 ? ` (-${unit.suppressionCost})` : ''}</td><td>${unit.afterSuppression}</td></tr>`;
  }).join('');
  const unitTable = detail.units.length > 0
    ? `<div class="forecast-table-scroll"><table class="military-unit-forecast"><thead><tr><th>${escapeHtml(t('unit'))}</th><th>${escapeHtml(t('beforeFixed'))}</th><th>${escapeHtml(t('fixedConsumption'))}</th><th>${escapeHtml(t('afterFixed'))}</th><th>${escapeHtml(t('refillAmount'))}</th><th>${escapeHtml(t('militaryUnfilledDemand'))}</th><th>${escapeHtml(t('afterRefill'))}</th><th>${escapeHtml(t('suppression'))}</th><th>${escapeHtml(t('afterSuppression'))}</th></tr></thead><tbody>${unitRows}</tbody></table></div>`
    : `<p class="muted">${escapeHtml(t('noHumanUnits'))}</p>`;
  return `<section class="forecast-card resource-forecast-card military-goods-forecast" data-forecast-resource="militaryGoods"><h4>${escapeHtml(t('militaryGoods'))}</h4><dl class="forecast-detail-grid">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl><h5>${escapeHtml(t('unitMilitaryGoodsForecast'))}</h5>${unitTable}</section>`;
}

function forecastRecord(source: unknown): UnknownRecord {
  const record = unknownRecord(source);
  return record.nextTurnPenalties && typeof record.nextTurnPenalties === 'object'
    ? unknownRecord(record.nextTurnPenalties)
    : record;
}

/** Keep the collapsed Forecast section useful by including its target Turn. */
export function nextTurnPenaltyForecastSummary(source: unknown, locale: Locale): string {
  const t = createTranslator(locale);
  const targetTurn = forecastRecord(source).targetTurn;
  const target = typeof targetTurn === 'number' && Number.isSafeInteger(targetTurn)
    ? String(targetTurn)
    : '—';
  return `${t('forecastTargetTurn')} ${target}`;
}

function forecastCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function forecastActive(value: unknown, facilities: readonly unknown[]): boolean {
  return value === true || facilities.length > 0;
}

function renderHousingOutageForecast(source: unknown, locale: Locale): string {
  const t = createTranslator(locale);
  const record = unknownRecord(source);
  const facilities = Array.isArray(record.facilities) ? record.facilities.map(unknownRecord) : [];
  const count = forecastCount(record.outageCount ?? facilities.length);
  const active = record.active === true || count > 0;
  const powerCount = facilities.filter((facility) => facility.reason === 'power_shortage').length;
  const supplyCount = facilities.filter((facility) => facility.reason === 'supply_disconnected').length;
  const ratio = typeof record.penaltyRatio === 'number' && Number.isFinite(record.penaltyRatio) ? record.penaltyRatio : 0;
  const food = forecastCount(record.additionalFood);
  const civilianGoods = forecastCount(record.additionalCivilianGoods);
  const target = typeof record.targetTurn === 'number' && Number.isSafeInteger(record.targetTurn) ? String(record.targetTurn) : '—';
  return `<article class="forecast-penalty-card ${active ? 'is-warning' : 'is-clear'}" data-penalty-kind="housing-outage" data-housing-outage-forecast="true"><h4>${escapeHtml(t('housingOutageForecast'))}</h4><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('forecastTargetTurn'))}</dt><dd>${target}</dd></div><div><dt>${escapeHtml(t('housingOutage'))}</dt><dd>${count}</dd></div><div><dt>${escapeHtml(t('penaltyRatio'))}</dt><dd>${escapeHtml(formatPercent(ratio, locale))}</dd></div><div><dt>${escapeHtml(t('additionalFood'))}</dt><dd>+${food}</dd></div><div><dt>${escapeHtml(t('additionalCivilianGoods'))}</dt><dd>+${civilianGoods}</dd></div><div><dt>${escapeHtml(t('housingOutagePowerReason'))}</dt><dd>${powerCount}</dd></div><div><dt>${escapeHtml(t('housingOutageSupplyReason'))}</dt><dd>${supplyCount}</dd></div></dl><p class="${active ? 'warning-text' : 'muted'}">${escapeHtml(active ? t('housingOutage') : t('noNextTurnPenalty'))}</p></article>`;
}

/** Render overcrowding and Housing outage as independent public forecasts. */
export function renderNextTurnPenaltyForecast(source: unknown, locale: Locale): string {
  const t = createTranslator(locale);
  const record = forecastRecord(source);
  const overcrowding = unknownRecord(record.overcrowding);
  const housingOutage = unknownRecord(record.housingOutage);
  const overcrowdingFacilities = Array.isArray(overcrowding.facilities) ? overcrowding.facilities : [];
  const overcrowdingActive = forecastActive(overcrowding.active, overcrowdingFacilities);
  const housingFacilities = Array.isArray(housingOutage.facilities) ? housingOutage.facilities : [];
  const housingActive = forecastActive(housingOutage.active, housingFacilities)
    || forecastCount(housingOutage.outageCount) > 0;
  const targetTurnValue = typeof record.targetTurn === 'number' && Number.isSafeInteger(record.targetTurn)
    ? Number(record.targetTurn)
    : null;
  const targetTurn = targetTurnValue === null ? '—' : String(targetTurnValue);
  const overcrowdingRatio = typeof overcrowding.penaltyRatio === 'number' && Number.isFinite(overcrowding.penaltyRatio)
    ? overcrowding.penaltyRatio
    : overcrowdingFacilities.reduce((total, facility) => {
      const row = unknownRecord(facility);
      return total + forecastCount(row.excess) / Math.max(1, forecastCount(row.softCap));
    }, 0);
  const overcrowdingFood = forecastCount(overcrowding.additionalFood);
  const overcrowdingGoods = forecastCount(overcrowding.additionalCivilianGoods);
  const housingForecast = renderHousingOutageForecast({ ...housingOutage, targetTurn: targetTurnValue }, locale);
  const overcrowdingCard = `<article class="forecast-penalty-card ${overcrowdingActive ? 'is-warning' : 'is-clear'}" data-penalty-kind="overcrowding" data-overcrowding-forecast="true"><h4>${escapeHtml(t('overcrowding'))}</h4><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('forecastTargetTurn'))}</dt><dd>${targetTurn}</dd></div><div><dt>${escapeHtml(t('facilities'))}</dt><dd>${overcrowdingFacilities.length}</dd></div><div><dt>${escapeHtml(t('penaltyRatio'))}</dt><dd>${escapeHtml(formatPercent(overcrowdingRatio, locale))}</dd></div><div><dt>${escapeHtml(t('additionalFood'))}</dt><dd>+${overcrowdingFood}</dd></div><div><dt>${escapeHtml(t('additionalCivilianGoods'))}</dt><dd>+${overcrowdingGoods}</dd></div></dl><p class="${overcrowdingActive ? 'warning-text' : 'muted'}">${escapeHtml(overcrowdingActive ? t('overcrowding') : t('noNextTurnPenalty'))}</p></article>`;
  const clear = !overcrowdingActive && !housingActive
    ? `<p class="forecast-clear-note muted" data-no-next-turn-penalty="true">${escapeHtml(t('noNextTurnPenalty'))}</p>`
    : '';
  return `<section class="next-turn-penalty-forecast" data-next-turn-penalty-forecast="true" aria-labelledby="next-turn-penalty-heading"><div class="section-heading"><h3 id="next-turn-penalty-heading">${escapeHtml(t('nextTurnPenaltyForecast'))}</h3><span class="status-chip">${escapeHtml(t('forecastTargetTurn'))} ${targetTurn}</span></div><div class="forecast-penalty-grid">${overcrowdingCard}${housingForecast}</div>${clear}</section>`;
}

/** Render the complete public EndTurn forecast for the human-facing sheet. */
export function renderEndTurnForecast(forecast: EndTurnForecast, locale: Locale): string {
  const t = createTranslator(locale);
  const electricity = forecast.electricity;
  const powerHud = powerHudViewModel(electricity, locale);
  // Human-facing forecast deliberately aggregates this list. Facility IDs
  // and power reasons remain available in the selected Facility sheet and on
  // the board's per-facility marker, but are not enumerated in the global
  // panel.
  const unpoweredCount = electricity.unpoweredFacilities.length;
  const unpoweredLabel = `${unpoweredCount}${locale === 'ja' ? t('facilities') : ` ${t('facilities').toLowerCase()}`}`;
  const unpowered = `<p class="${unpoweredCount > 0 ? 'warning-text' : 'muted'}" data-unpowered-forecast="true"><strong>${escapeHtml(t('unpoweredForecast'))}</strong>: ${escapeHtml(unpoweredLabel)}</p>`;
  return `<section class="forecast-card end-turn-forecast"><h3>${escapeHtml(t('endTurnForecast'))}</h3><p class="muted">${escapeHtml(t('overcrowding'))}: ${escapeHtml(formatPercent(forecast.overcrowding.cities.reduce((total, city) => total + city.excess / Math.max(1, city.softCap), 0), locale))} · ${escapeHtml(t('additionalFood'))} ${forecast.overcrowding.additionalFood} · ${escapeHtml(t('additionalCivilianGoods'))} ${forecast.overcrowding.additionalCivilianGoods}</p>${renderHousingOutageForecast(forecast.housingOutage, locale)}${forecastResourceCard('food', forecast.food, locale)}${forecastResourceCard('civilianGoods', forecast.civilianGoods, locale)}${renderMilitaryGoodsForecast(forecast.militaryGoods, locale)}${forecastResourceCard('fuel', forecast.fuel, locale)}<section class="forecast-card power-forecast"><h4>${escapeHtml(t('electricity'))}</h4><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('physicalGenerationCapacity'))}</dt><dd>${electricity.physicalGenerationCapacity}</dd></div><div><dt>${escapeHtml(t('fuelLimitedGenerationCapacity'))}</dt><dd>${electricity.fuelLimitedGenerationCapacity}</dd></div><div><dt>${escapeHtml(t('availableGenerationCapacity'))}</dt><dd>${electricity.availableGenerationCapacity}</dd></div><div><dt>${escapeHtml(t('requiredPowerDemand'))}</dt><dd>${electricity.requiredPowerDemand}</dd></div><div><dt>${escapeHtml(t('requiredPowerAllocated'))}</dt><dd>${electricity.requiredPowerAllocated}</dd></div><div><dt>${escapeHtml(t('shortage'))}</dt><dd>${electricity.shortage}</dd></div></dl><p class="muted">${escapeHtml(t('powerHudLabel'))}: ${escapeHtml(powerHud.display)}</p>${unpowered}</section></section>`;
}

type AgentAttackPreview = AgentUnitObservation['attackPreviews'][number];

export function renderAttackPreview(preview: AgentAttackPreview, locale: Locale, baseAttack?: number): string {
  if (preview.artillery) return renderArtilleryPreview(preview.artillery, locale);
  const t = createTranslator(locale);
  const shortage = baseAttack !== undefined && preview.effectiveAttack < baseAttack;
  const gas = preview.gasExplosion;
  const gasDetail = !gas ? '' : `<details class="gas-preview"><summary>${locale === 'ja' ? 'ガス死亡爆発' : 'Gas death explosion'}: ${gas.trigger === 'nonlethal_no_explosion' ? (locale === 'ja' ? '非致死・即時爆発なし' : 'Nonlethal: no immediate explosion') : gas.explosions.length}</summary><p>${locale === 'ja' ? '現在公開されている対象のみ。隠蔽範囲、再蘇生・拠点Spawnの二次効果、将来の敵行動は予測しません。' : 'Currently public entities only. Unobserved entities, reanimation/site-spawn consequences and future enemy actions are not predicted.'}</p>${gas.units.map(u => `<p>${escapeHtml(u.unitId)} (${escapeHtml(u.side)}): HP ${u.hpBefore} → ${u.hpAfter}${u.lethal ? ' ×' : ''}</p>`).join('')}${gas.sites.map(f => `<p>${escapeHtml(f.siteId)}: ${locale === 'ja' ? '感染' : 'Infection'} +${f.infected}, ${f.healthyBefore} → ${f.healthyAfter}${f.falls ? (locale === 'ja' ? ' / 陥落' : ' / Falls') : ''}</p>`).join('')}</details>`;

  return `<div class="attack-preview-detail" data-attack-preview="${escapeHtml(preview.targetUnitId)}"><span>${escapeHtml(t('distance'))} <b>${preview.distance}</b></span><span>${escapeHtml(t('attackMilitaryGoodsCost'))} <b>${preview.militaryGoodsCost}</b></span><span>${escapeHtml(t('militaryGoodsAfterAttack'))} <b>${preview.projectedMilitaryGoodsAfterAttack}</b></span><span>${escapeHtml(t('effectiveAttack'))} <b>${preview.effectiveAttack}</b></span><span>${escapeHtml(t('damageBeforeTerrain'))} <b>${preview.projectedDamageBeforeTerrain}</b> → ${escapeHtml(t('damageAfterTerrain'))} <b>${preview.projectedDamageAfterTerrain}</b></span>${shortage ? `<strong class="warning-text">${escapeHtml(t('militaryGoodsWeakAttackWarning'))}</strong>` : ''}${gasDetail}</div>`;
}

/** Human-facing projection of the public carried-Military-Goods fields. */
export function renderUnitMilitaryGoodsDetails(
  unit: AgentUnitObservation,
  locale: Locale,
  shortageMultiplier = 0.2,
): string {
  const t = createTranslator(locale);
  const deployed = unit.type === 'fieldArtillery' && unit.mode === 'deployed';
  const costs = deployed ? `${t('distance')} ${unit.artillery?.minRange ?? 10}–${unit.range}: ${unit.artillery?.militaryGoodsCost ?? 50}` : Object.entries(unit.attackMilitaryGoodsCostByRange)
    .map(([range, cost]) => [Number(range), cost] as const)
    .sort(([left], [right]) => left - right)
    .map(([range, cost]) => `${t('distance')} ${range}: ${cost}`)
    .join(' / ');
  const minimumAttack = Math.max(1, Math.ceil(unit.attack * shortageMultiplier));
  const suppressionStatus = unit.suppressionStatusIfTurnEndsNow === 'suppression'
    ? t('suppressionWillRun')
    : unit.suppressionStatusIfTurnEndsNow === 'containment_only'
      ? t('containmentOnly')
      : t('none');
  const projectedMilitaryRefill = Math.max(0, unit.projectedMilitaryGoodsAfterRefill - unit.projectedMilitaryGoodsAfterFixedConsumption);
  const guardRangeRule = unit.type === 'nationalGuard' ? ` ${escapeHtml(t('guardRangeTwoMilitaryGoodsRule'))}` : '';
  return `<section class="unit-military-goods" data-unit-military-goods="true"><h3>${escapeHtml(t('carriedMilitaryGoods'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('currentMilitaryGoods'))}</dt><dd>${unit.currentMilitaryGoods}/${unit.maxMilitaryGoods}</dd></div><div><dt>${escapeHtml(t('fixedConsumption'))}</dt><dd>-${unit.fixedMilitaryGoodsUpkeepPerTurn}</dd></div><div><dt>${escapeHtml(t('afterFixed'))}</dt><dd>${unit.projectedMilitaryGoodsAfterFixedConsumption}</dd></div><div><dt>${escapeHtml(t('militaryRefillAmount'))}</dt><dd>+${projectedMilitaryRefill}</dd></div><div><dt>${escapeHtml(t('afterRefill'))}</dt><dd>${unit.projectedMilitaryGoodsAfterRefill}</dd></div><div><dt>${escapeHtml(t('suppression'))}</dt><dd>${escapeHtml(suppressionStatus)} · ${escapeHtml(t('cost'))} ${unit.suppressionMilitaryGoodsCost}</dd></div><div><dt>${escapeHtml(t('afterSuppression'))}</dt><dd>${unit.projectedMilitaryGoodsAfterSuppression}</dd></div><div><dt>${escapeHtml(t('emergencyMovementLimit'))}</dt><dd>${unit.emergencyMovementPoints} MP · ${escapeHtml(t(unit.emergencyMovementAvailable ? 'available' : 'unavailable'))}</dd></div></dl><p><strong>${escapeHtml(t('attackCostByDistance'))}</strong>: ${escapeHtml(costs || t('none'))}</p><p class="muted">${['ifv','multipurposeHelicopter'].includes(unit.type)?(locale==='ja'?'攻撃には全量の軍需品が必要です。':'Every attack requires full ammunition.'):deployed ? (locale === 'ja' ? '軍需品50未満では砲撃できません。' : 'Firing requires at least 50 Military Goods.') : `${escapeHtml(t('zeroMilitaryGoodsAttack'))}: ${minimumAttack}.${guardRangeRule}`}</p><p class="muted">${escapeHtml(t('unitStoresLostOnDestruction'))}</p></section>`;
}

function recoveryClassLabel(recoveryClass: AgentUnitObservation['recoveryClassIfTurnEndsNow'], locale: Locale): string {
  const t = createTranslator(locale);
  if (recoveryClass === 'combat') return t('recoveryCombat');
  if (recoveryClass === 'rest') return t('recoveryRest');
  if (recoveryClass === 'outOfSupply') return t('recoveryOutOfSupply');
  return t('unavailable');
}

function stoppedReasonLabel(reason: string | null | undefined, locale: Locale): string {
  const t = createTranslator(locale);
  const labels: Record<string, string> = {
    building: locale === 'ja' ? '建設中' : 'Under construction',
    recovering: locale === 'ja' ? '復旧中' : 'Recovering',
    disabled: locale === 'ja' ? '人間ユニットによる復旧が必要' : 'A human unit must restore this facility',
    ruined: t('stopReasonRuined'),
    infection: t('stopReasonInfection'),
    no_workers: t('stopReasonNoWorkers'),
    power_unavailable: t('stopReasonPower'),
    input_shortage: t('stopReasonInput'),
    not_owned: t('stopReasonNotOwned'),
    stopped: t('stopReasonStopped'),
    supplied: t('powerReasonSupplied'),
    physical_capacity_shortage: t('powerReasonPhysical'),
    fuel_shortage: t('powerReasonFuel'),
    allocation_priority: t('powerReasonPriority'),
    power_supply_off: t('powerReasonOff'),
    no_population: t('powerReasonNoPopulation'),
    not_eligible: t('powerReasonNotEligible'),
    production_input_unavailable: t('powerReasonInput'),
    not_applicable: t('powerReasonNone'),
  };
  return reason ? labels[reason] ?? reason : '';
}

function checkpointPolicyDetails(
  policies: Readonly<Record<CheckpointPolicy, {
    turns: number;
    workerRate: number;
    infectionRate: number;
    infectionPopulationRate: number;
  }>>,
  locale: Locale,
): string {
  const t = createTranslator(locale);
  return (['passThrough', 'normal', 'strict', 'deny'] as const).map((policy) => {
    const config = policies[policy];
    return `<li><strong>${escapeHtml(t(policy))}</strong>: ${escapeHtml(t('policyTurns'))} ${config.turns} · ${escapeHtml(t('policyAcceptance'))} ${escapeHtml(formatPercent(config.workerRate, locale))} · ${escapeHtml(t('policyInfection'))} ${escapeHtml(formatPercent(config.infectionRate, locale))} · ${escapeHtml(t('policyInfectedPopulation'))} ${escapeHtml(formatPercent(config.infectionPopulationRate, locale))}</li>`;
  }).join('');
}

export function localizeActionError(code: string | undefined, locale: Locale): string {
  const t = createTranslator(locale);
  const messages: Record<string, string> = {
    facility_not_yet_operational: t('facilityNotReady'),
    infected_facility: locale === 'ja' ? '感染中の施設では人口を変更できません。' : 'Population cannot be changed in an infected facility.',
    invalid_facility: locale === 'ja' ? '所有中の生産施設だけが対象です。' : 'Only an owned production facility can be changed.',
    invalid_workers: locale === 'ja' ? '労働者数が上限の範囲外です。' : 'Worker count is outside the facility capacity.',
    insufficient_city_population: locale === 'ja' ? '利用可能な都市住民が不足しています。' : 'Eligible city residents are insufficient.',
    no_safe_return_city: t('noSafeCity'),
    ineligible_city: locale === 'ja' ? '安全で操作可能な都市だけを選択してください。' : 'Both cities must be safe and eligible.',
    same_city: locale === 'ja' ? '移動元と移動先は別の都市にしてください。' : 'Choose two different cities.',
    invalid_population: locale === 'ja' ? '人数は1以上の整数で指定してください。' : 'People must be a positive integer.',
    no_change: t('noChangeAction'),
    wrong_phase: locale === 'ja' ? '現在はプレイヤーターンではありません。' : 'It is not the player turn.',
    action_limit: locale === 'ja' ? 'このターンのAction上限に達しています。' : 'The action limit for this turn has been reached.',
    game_over: locale === 'ja' ? 'ゲームは終了しています。' : 'The game is over.',
    invalid_target: locale === 'ja' ? '攻撃対象が合法ではありません。' : 'The attack target is not legal.',
    attack_not_legal: locale === 'ja' ? '射程外または攻撃権がありません。' : 'The target is out of range or this unit cannot attack.',
    cannot_wait: locale === 'ja' ? 'このユニットは待機できません。' : 'This unit cannot wait.',
    invalid_checkpoint_tile: locale === 'ja' ? '空いている道路タイルが必要です。' : 'An empty road tile is required.',
    police_required: locale === 'ja' ? '行動権のある警察が必要です。' : 'A police unit with an available action is required.',
    checkpoint_limit: locale === 'ja' ? 'この方面には既に検問所があります。' : 'This approach already has a checkpoint.',
    ambiguous_direction: locale === 'ja' ? 'この道路タイルの方面を判定できません。' : 'The road tile does not belong to one cardinal approach.',
    unknown_checkpoint: locale === 'ja' ? '稼働中の検問所を選択してください。' : 'Select an operational checkpoint.',
    invalid_policy: locale === 'ja' ? '審査方針が不正です。' : 'The screening policy is invalid.',
    insufficient_civilian_goods: locale === 'ja' ? '民需品が不足しています。' : 'Civilian goods are insufficient.',
    insufficient_military_goods: locale === 'ja' ? '軍需品が不足しています。' : 'Military goods are insufficient.',
    invalid_unit_type: locale === 'ja' ? 'このユニットは編成できません。' : 'This unit type cannot be produced.',
    invalid_recruitment_hub: locale === 'ja' ? 'この部隊は選択中の編成拠点では編成できません。兵士は州都または陸軍基地、警察と機動隊は州都または地方都市が対象です。' : 'This unit cannot be recruited at the selected hub. Soldier uses the capital or Army Base; Police and Riot Police use the capital or a city.',
    insufficient_production_cost: locale === 'ja' ? '都市住民または資源が不足しています。最後の健全民間人口を使う編成もできません。' : 'Eligible city residents or supplies are insufficient; recruitment cannot use the last healthy civilian.',
    city_busy: locale === 'ja' ? 'この拠点には既に編成予約があります。' : 'This hub already has a recruitment reservation.',
    no_production_city: locale === 'ja' ? '編成できる拠点がありません。' : 'No eligible recruitment hub can produce this unit.',
    no_change_policy: locale === 'ja' ? '審査方針は変更されていません。' : 'The screening policy is unchanged.',
    facility_out_of_supply: locale === 'ja' ? '供給外の施設には労働者を追加できません。' : 'Workers cannot be added to a facility outside the supply network.',
    recruitment_out_of_supply: locale === 'ja' ? '供給外では新しいユニットを編成できません。' : 'New units cannot be recruited outside the supply network.',
    recovery_out_of_supply: locale === 'ja' ? '供給外では自然回復しません。' : 'Natural recovery does not occur outside the supply network.',
    invalid_action_input: locale === 'ja' ? '公開されている合法な操作だけを指定してください。' : 'Specify one public legal action from the current action list.',
    population_move_failed: locale === 'ja' ? '人口移動を完了できませんでした。' : 'The population move could not be completed.',
    checkpoint_supply_zombie_blocked: t('blockedZombie'),
    checkpoint_branch_action_limit: t('checkpointActionLimit'),
    checkpoint_infection_blocked: t('checkpointInfected'),
    checkpoint_requires_relocation: locale === 'ja' ? 'この方面には稼働中の検問所があります。移設を選択してください。' : 'This branch has an operational checkpoint. Choose relocation.',
    checkpoint_prepared_post_limit_reached: t('checkpointPreparedPostLimitReached'),
    checkpoint_standby_requires_rear_position: t('checkpointStandbyRequiresRearPosition'),
    checkpoint_not_activatable: t('checkpointNotActivatable'),
    checkpoint_target_not_visible: t('checkpointTargetNotVisible'),
    checkpoint_route_not_visible: t('checkpointRouteNotVisible'),
    checkpoint_facility_occupied: t('checkpointFacilityOccupied'),
    checkpoint_not_eligible_for_turn_away: locale === 'ja' ? 'Waiting避難民を追い返せるのはActiveまたはRemnant検問所だけです。' : 'Only an Active or Remnant checkpoint can turn away Waiting refugees.',
    invalid_refugee_turn_away_count: locale === 'ja' ? '追い返す人数はWaiting人数以内の1以上の整数です。' : 'Turn-away count must be a positive integer within the Waiting pool.',
    invalid_checkpoint_branch: locale === 'ja' ? '指定した道路タイルは有効な方面に属していません。' : 'The selected road tile does not belong to a valid branch.',
    unknown_road_branch: locale === 'ja' ? '道路方面を確認できません。' : 'The road branch is unknown.',
    checkpoint_wrong_branch: locale === 'ja' ? '検問所は現在の方面内だけで移設できます。' : 'A checkpoint can only relocate within its current branch.',
    checkpoint_same_position: locale === 'ja' ? '別の道路タイルを選択してください。' : 'Choose a different road tile.',
    unknown_operational_checkpoint: locale === 'ja' ? '移設できる稼働中の検問所を選択してください。' : 'Select an operational checkpoint to relocate.',
    checkpoint_abandoned_forward_block: t('abandonedForwardBlock'),
    power_supply_not_applicable: locale === 'ja' ? '電力供給を変更できるのはFarm・民需工場・軍需工場・Refinery・民間ドローン基地です。' : 'Power Supply can only be changed for Farms, Civilian Factories, Military Factories, Refineries, and Civilian Drone Bases.',
    power_supply_unavailable: locale === 'ja' ? '所有中で安全かつ操作可能な産業施設だけ変更できます。' : 'Only an owned, safe, and available industrial facility can change Power Supply.',
    invalid_power_supply: locale === 'ja' ? 'Power 補給圏はONまたはOFFで指定してください。' : 'Power Supply must be ON or OFF.',
    insufficient_unit_fuel: locale === 'ja' ? '移動燃料が不足しています。' : 'The Unit does not have enough Fuel for this move.',
    constructible_out_of_supply: t('buildSupplyRequired'),
    constructible_not_visible: locale === 'ja' ? '建設先ヘックスを現在の視界に入れてください。' : 'Bring the construction Hex into current vision.',
    constructible_invalid_terrain: locale === 'ja' ? '建設にはPlainが必要です。' : 'Only Plain terrain can be built on.',
    constructible_road_blocked: locale === 'ja' ? 'Road ヘックスには建設できません。' : 'Road Hexes cannot be built on.',
    constructible_entrance_blocked: locale === 'ja' ? '襲撃 Entranceには建設できません。' : 'Horde Entrances cannot be built on.',
    constructible_facility_occupied: locale === 'ja' ? '既存Facilityがあるヘックスには建設できません。' : 'A facility already occupies this Hex.',
    constructible_checkpoint_occupied: locale === 'ja' ? 'Checkpointがあるヘックスには建設できません。' : 'A Checkpoint already occupies this Hex.',
    constructible_player_unit_occupied: locale === 'ja' ? 'Player 部隊がいるヘックスには建設できません。' : 'A player Unit occupies this Hex.',
    constructible_visible_zombie_occupied: locale === 'ja' ? '視認中Zombieがいるヘックスには建設できません。' : 'A visible Zombie occupies this Hex.',
    horde_spawn_reserve: t('spawnReserveReason'),
    player_occupancy_forbidden: t('spawnReserveReason'),
    constructible_facility_limit_reached: locale === 'ja' ? 'このFacility Typeの建設上限に達しています。' : 'The per-type constructible facility limit has been reached.',
    invalid_constructible_facility_type: locale === 'ja' ? '建設Facility Typeが不正です。' : 'Unknown constructible facility type.',
    facility_not_decommissionable: t('decommissionUnavailable'),
    facility_building: locale === 'ja' ? '建設中の施設は廃止できません。' : 'A facility under construction cannot be decommissioned.',
    facility_decommission_conditions_not_met: t('decommissionUnavailable'),
    facility_zombie_occupied: locale === 'ja' ? 'Zombieがいる施設は廃止できません。' : 'A facility occupied by a Zombie cannot be decommissioned.',
    outside_map: locale === 'ja' ? '盤面外です。' : 'Position is outside the map.',
  };
  return messages[code ?? ''] ?? t('invalidAction');
}

function actionReasonFor(state: Readonly<GameState>, action: GameAction, locale: Locale): string | null {
  try {
    const error = validateAction(state, action);
    return error ? localizeActionError(error.code, locale) : null;
  } catch {
    return null;
  }
}

export interface RecruitmentOptionViewModel {
  unitType: HumanUnitType;
  label: string;
  completionProficiency: UnitProficiency;
  populationCost: number;
  civilianGoodsCost: number;
  militaryGoodsCost: number;
  hp: number;
  attack: number;
  movement: number;
  range: number;
  vision: number;
  legal: boolean;
  unavailableReason: string | null;
}

/** Shared Config/Query-backed recruitment rows for Capital, City, and Army Base. */
export function recruitmentOptionsForFacility(
  state: Readonly<GameState>,
  facility: Readonly<FacilityState>,
  legalActions: readonly GameAction[],
  locale: Locale,
): RecruitmentOptionViewModel[] {
  return (['police', 'nationalGuard', 'riotPolice', 'reconTeam', 'ifv', 'fieldArtillery', 'multipurposeHelicopter'] as const)
    .filter((unitType) => state.config.units[unitType].recruitmentFacilityTypes.includes(
      facility.type as 'capital' | 'city' | 'armyBase' | 'airBase',
    ))
    .map((unitType) => {
      const unit = state.config.units[unitType];
      const completionProficiency = state.config.unitExperience.productionProficiencyByType[unitType];
      const action: Extract<GameAction, { type: 'ProduceUnit' }> = {
        type: 'ProduceUnit',
        unitType,
        destination: { ...facility.position },
      };
      const legal = Boolean(actionForUnitProduction(legalActions, unitType, facility.position));
      return {
        unitType,
        label: unitLabel(unitType, locale),
        completionProficiency,
        populationCost: unit.population,
        civilianGoodsCost: unit.productionCivilianGoods,
        militaryGoodsCost: unit.productionMilitaryGoods,
        hp: unit.hp,
        attack: effectiveAttackForProficiency(state, unitType, completionProficiency),
        movement: unit.movement,
        range: unit.range,
        vision: unit.vision,
        legal,
        unavailableReason: legal ? null : actionReasonFor(state, action, locale) ?? createTranslator(locale)('invalidAction'),
      };
    });
}

export function renderRecruitmentAccordion(
  state: Readonly<GameState>,
  facility: Readonly<FacilityState>,
  legalActions: readonly GameAction[],
  locale: Locale,
): string {
  const t = createTranslator(locale);
  const options = recruitmentOptionsForFacility(state, facility, legalActions, locale);
  if (options.length === 0) return '';
  const rows = options.map((option) => {
    const actionName = option.unitType === 'ifv' ? 'ifv' : option.unitType === 'multipurposeHelicopter' ? 'helicopter' : option.unitType === 'fieldArtillery' ? 'artillery' : option.unitType === 'nationalGuard' ? 'guard' : option.unitType === 'riotPolice' ? 'riot-police' : option.unitType === 'reconTeam' ? 'recon' : 'police';
    const cost = `${t('population')} ${option.populationCost} · ${t('food')} ${state.config.units[option.unitType].productionFood} · ${t('civilianGoods')} ${option.civilianGoodsCost} · ${t('militaryGoods')} ${option.militaryGoodsCost} · ${t('fuel')} ${state.config.units[option.unitType].productionFuel}`;
    const completed=state.completedProductions[option.unitType],reserved=state.pendingUnitProductions.filter(o=>o.unitType===option.unitType).length,limit=state.config.units[option.unitType].productionLimitPerGame;
    const ledger=limit===null?'':`<p>${locale==='ja'?'生涯生産 / 予約 / 残枠':'Lifetime / Reserved / Remaining'}: ${completed} / ${reserved} / ${Math.max(0,limit-completed-reserved)} (${limit})</p>`;
    const performance = [
      [t('completionProficiency'), proficiencyLabel(option.completionProficiency, locale)],
      [t('hp'), String(option.hp)],
      [t('attack'), String(option.attack)],
      [t('movement'), String(option.movement)],
      [t('range'), String(option.range)],
      [t('vision'), String(option.vision)],
    ].map(([label, value]) => `<div><dt>${escapeHtml(label!)}</dt><dd>${escapeHtml(value!)}</dd></div>`).join('');
    return `<article class="recruitment-option" data-recruitment-unit="${option.unitType}"><div class="section-heading"><h4>${escapeHtml(option.label)}</h4><span class="status-chip">${escapeHtml(cost)}</span></div><dl class="recruitment-performance">${performance}</dl>${ledger}<button class="secondary-button" data-action="produce-${actionName}" ${option.legal ? '' : 'disabled'}>${escapeHtml(t(option.unitType === 'ifv' ? 'produceIfv' : option.unitType === 'multipurposeHelicopter' ? 'produceHelicopter' : option.unitType === 'fieldArtillery' ? 'produceArtillery' : option.unitType === 'police' ? 'producePolice' : option.unitType === 'nationalGuard' ? 'produceGuard' : option.unitType === 'reconTeam' ? 'produceRecon' : 'produceRiotPolice'))}</button>${option.unavailableReason ? `<p class="warning-text" data-recruitment-reason="${option.unitType}">${escapeHtml(option.unavailableReason)}</p>` : `<p class="warning-text" data-recruitment-reason="${option.unitType}" hidden></p>`}</article>`;
  }).join('');
  const id = `recruitment-${facility.id}`;
  return `<details class="recruitment-accordion" data-recruitment-accordion="true"><summary id="${escapeHtml(id)}-heading" data-action="toggle-recruitment" aria-expanded="false" aria-controls="${escapeHtml(id)}-panel"><span>${escapeHtml(t('unitRecruitment'))}</span><small>${options.length} ${escapeHtml(t('unitTypes'))}</small></summary><div id="${escapeHtml(id)}-panel" class="recruitment-accordion-panel" role="region" aria-labelledby="${escapeHtml(id)}-heading">${rows}</div></details>`;
}

export function renderArmyBaseDetails(
  facility: Readonly<AgentFacilityObservation>,
  locale: Locale,
): string {
  const base = facility.armyBase;
  if (!base) return '';
  const t = createTranslator(locale);
  const reasonLabel = (reason: string | null): string | null => {
    if (!reason) return null;
    const keyByReason: Record<string, string> = {
      not_owned: 'armyBaseReasonNotOwned',
      facility_ruined: 'armyBaseReasonRuined',
      facility_infected: 'armyBaseReasonInfected',
      infection: 'armyBaseReasonInfected',
      recovering: 'armyBaseReasonRecovering',
      disabled: 'armyBaseReasonDisabled',
      stopped: 'armyBaseReasonStopped',
      not_operational: 'armyBaseReasonStopped',
      no_workers: 'armyBaseReasonNoWorkers',
      no_interceptions: 'armyBaseReasonNoInterceptions',
      insufficient_military_goods: 'armyBaseReasonMilitaryGoods',
      out_of_supply: 'armyBaseReasonOutOfSupply',
      full: 'armyBaseReasonFull',
      not_applicable: 'powerReasonNone',
      supplied: 'powerReasonSupplied',
      physical_capacity_shortage: 'powerReasonPhysical',
      fuel_shortage: 'powerReasonFuel',
      allocation_priority: 'powerReasonPriority',
      claimed: 'armyBaseReward.claimed',
      expired: 'armyBaseReward.expired',
    };
    return keyByReason[reason] ? t(keyByReason[reason]!) : reason;
  };
  const availability = (available: boolean, reason: string | null): string =>
    available ? t('available') : reason ? `${t('unavailable')}: ${reasonLabel(reason)}` : t('unavailable');
  const reward = t(`armyBaseReward.${base.rewardStatus}`);
  const pending = base.pendingRecruitment;
  const pendingMarkup = pending
    ? `<section class="army-base-reservation" data-army-base-reservation="true"><h4>${escapeHtml(t('armyBasePendingRecruitment'))}</h4><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('unit'))}</dt><dd>${escapeHtml(unitLabel(pending.unitType, locale))}</dd></div><div><dt>${escapeHtml(t('completionTurn'))}</dt><dd>${pending.readyTurn}</dd></div><div><dt>${escapeHtml(t('powerRequirement'))}</dt><dd>${pending.powerDemand}</dd></div><div><dt>${escapeHtml(t('status'))}</dt><dd>${escapeHtml(t(`armyBaseRecruitment.${pending.status}`))}</dd></div></dl>${pending.reason ? `<p class="warning-text">${escapeHtml(reasonLabel(pending.reason) ?? pending.reason)}</p>` : ''}</section>`
    : `<p class="muted">${escapeHtml(t('armyBaseNoPendingRecruitment'))}</p>`;
  const powerReason = reasonLabel(base.recruitmentPowerReason);
  const rewardReason = base.rewardUnavailableReason ? ` · ${reasonLabel(base.rewardUnavailableReason) ?? reward}` : '';
  return `<section class="army-base-details" data-army-base-details="true"><h3>${escapeHtml(facility.type==='airBase'?t('facility.airBase'):t('armyBaseFunctions'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('dedicatedMilitaryGoods'))}</dt><dd>${base.militaryGoods}/${base.maxMilitaryGoods}</dd></div><div><dt>${escapeHtml(t('interceptionsRemaining'))}</dt><dd>${base.interceptionsRemaining} · ${escapeHtml(t('armyBaseInterceptionRefresh'))}</dd></div><div><dt>${escapeHtml(t('attack'))} / ${escapeHtml(t('range'))}</dt><dd>${base.interceptionAttack} / ${base.interceptionRange}</dd></div><div><dt>${escapeHtml(t('interceptionCost'))}</dt><dd>${base.interceptionCost} ${escapeHtml(t('militaryGoods'))}</dd></div><div><dt>${escapeHtml(t('noiseRadius'))}</dt><dd>${base.interceptionNoiseRadius}</dd></div><div><dt>${escapeHtml(t('interception'))}</dt><dd>${escapeHtml(availability(base.interceptionAvailable, base.interceptionUnavailableReason))}</dd></div><div><dt>${escapeHtml(t('projectedRefill'))}</dt><dd>+${base.projectedMilitaryGoodsRefill} · ${escapeHtml(availability(base.refillAvailable, base.refillUnavailableReason))}</dd></div><div><dt>${escapeHtml(t('earlyCaptureReward'))}</dt><dd>${escapeHtml(reward)} · ${escapeHtml(t('throughTurn'))} ${base.rewardLastTurn}${escapeHtml(rewardReason)}</dd></div><div><dt>${escapeHtml(t('recruitmentPower'))}</dt><dd>${base.recruitmentPowerDemand} · ${escapeHtml(base.recruitmentPowerAllocated ? t('powerSupplied') : t('powerNotSupplied'))}${powerReason ? ` · ${escapeHtml(powerReason)}` : ''}</dd></div></dl>${pendingMarkup}</section>`;
}

function gameOverReasonLabel(reason: GameResult['reason'], locale: Locale): string {
  const t = createTranslator(locale);
  const labels: Record<string, string> = {
    capitalLost: locale === 'ja' ? '州都が陥落しました' : 'The capital fell',
    healthyCiviliansLost: locale === 'ja' ? '健全民間人口がなくなりました' : 'No healthy civilian population remains',
    stateSecured: t('victory'),
    abandoned: locale === 'ja' ? '放棄しました' : 'Abandoned',
    error: locale === 'ja' ? '内部エラー' : 'Internal error',
  };
  return labels[reason] ?? reason;
}

function stateSummary(state: Readonly<GameState>, locale: Locale): string {
  const t = createTranslator(locale);
  const population = populationLocationTotals(state);
  return `${t('population')} ${population.total} · ${t('healthyCivilians')} ${population.healthyCivilians} · ${t('facilities')} ${state.facilities.filter((facility) => facility.owner === 'player' && facility.status === 'owned').length}/${state.map.facilities.length}`;
}

function asPreview(value: unknown, fallback: { unit: UnitState; destination: HexCoord }): MovePreview {
  if (value && typeof value === 'object') {
    const candidate = value as Partial<MovePreview>;
    if (Array.isArray(candidate.path) && candidate.path.length > 0) {
      const interception = candidate.interception;
      return {
        ...candidate,
        path: candidate.path as HexCoord[],
        destination: candidate.destination ?? fallback.destination,
        interceptionRisk: candidate.interceptionRisk ?? (interception ? 'high' : 'low'),
      };
    }
  }
  return { path: [fallback.unit.position, fallback.destination], destination: fallback.destination, interceptionRisk: 'unknown' };
}

export class GameUiController {
  private readonly turnPlayback = new TurnPlayback();
  private playbackControls: HTMLElement | null = null;
  private readonly root: HTMLElement;
  private readonly createEngine: EngineFactory;
  private readonly store: AutoSaveStore;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private locale: Locale = getInitialLocale();
  private screen: Screen = 'title';
  private sheetState: SheetState = 'collapsed';
  private navMode: NavigationMode = 'map';
  private engine: UiGameEngine | null = null;
  private droneTargetFacilityId: string | null = null;
  private pendingAviationAction: GameAction | null = null;
  private state: Readonly<GameState> | null = null;
  private boardGame: Phaser.Game | null = null;
  private boardScene: HexBoardScene | null = null;
  private lastBoardRender: BoardRenderState | null = null;
  /** Query Context is reused for every read in one committed UI state. */
  private queryContext: UiQueryContext | null = null;
  private queryEngine: UiGameEngine | null = null;
  private publicProjectionContextState: Readonly<GameState> | null = null;
  private publicProjectionContext: PublicEntityProjectionContext | null = null;
  private selection: Selection = null;
  private unitActionMode: UnitActionMode = null;
  private pendingMove: MovePreview | null = null;
  private pendingAttackTargetId: string | null = null;
  private pendingArtilleryTarget: HexCoord | null = null;
  private artilleryConfirmationRevision: number | null = null;
  private checkpointPlacement: CheckpointPlacement | null = null;
  private checkpointPreviewTarget: CheckpointPreviewTarget | null = null;
  private checkpointPlacementMessage: string | null = null;
  private constructiblePlacement: ConstructiblePlacement | null = null;
  private constructiblePreviewTarget: HexCoord | null = null;
  private constructiblePlacementMessage: string | null = null;
  private supplyOverlay = false;
  private lastSaveCode: string | null = null;
  /** Code currently shown by the manual-save modal; it may be an export after
   * a failed Storage write and therefore is not necessarily the last local
   * autosave checkpoint. */
  private saveModalCode: string | null = null;
  private lastSaveTiming: SaveTiming | null = null;
  private lastSavedTurn: number | null = null;
  private hasUnsavedChanges = false;
  private saveStatus: 'none' | 'saving' | 'saved' | 'failed' = 'none';
  private manualSavePending = false;
  private toastMessage: string | null = null;
  /** Event IDs already surfaced as a Toast in this UI session. */
  private readonly notifiedEventIds = new Set<string>();
  private guideShown = false;
  private sheetPointerY: number | null = null;
  private sheetDragged = false;
  /** UI-only accordion state; never serialized into GameState/Save. */
  private upperOverlay: 'population' | 'horde' | 'more' | 'menu' | null = null;
  private overflowChips: string[] = [];
  private panelKey = '';
  private openPanelSection: string | null = null;
  private resourceAccordion: ResourceAccordionKey | null = null;
  private readonly overviewSections = new Map<OverviewSectionKey, boolean>();
  /** Crisis groups reveal three alerts at a time without changing Core state. */
  private readonly crisisExpandedGroups = new Set<CrisisAlertViewModel['severity']>();
  private eventHistoryLimit = 10;

  constructor(root: HTMLElement, createEngine: EngineFactory) {
    this.root = root;
    this.createEngine = createEngine;
    // Save failures are surfaced by saveState so automatic and manual saves
    // share one status path and never emit duplicate toasts.
    this.store = new AutoSaveStore();
    if (IS_DEVELOPMENT_BUILD && typeof window !== 'undefined') {
      const diagnosticsWindow = window as Window & {
        __NLTH_UI_DEBUG__?: {
          getBoardRenderCounters: () => Readonly<import('./board').BoardRenderCounters> | null;
          resetBoardRenderCounters: () => void;
          getLastSaveTiming: () => SaveTiming | null;
        };
      };
      diagnosticsWindow.__NLTH_UI_DEBUG__ = {
        getBoardRenderCounters: () => this.boardScene?.getRenderCounters() ?? null,
        resetBoardRenderCounters: () => this.boardScene?.resetRenderCounters(),
        getLastSaveTiming: () => this.lastSaveTiming,
      };
    }
  }

  mount(): void {
    this.root.ownerDocument.addEventListener('keydown', this.handleGlobalKeyDown);
    this.showTitle();
  }

  private readonly handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || this.screen !== 'game' || this.root.querySelector('[data-modal]')) return;
    event.preventDefault();
    if (this.tutorialDetails) {
      this.tutorialDetails = false;
      this.refreshTutorial();
      this.root.querySelector<HTMLElement>('[data-action="tutorial-details"]')?.focus({preventScroll:true});
      return;
    }
    if (this.resourceAccordion || this.upperOverlay) {
      this.upperOverlay = null;
      this.resourceAccordion = null;
      this.updateView();
      return;
    }
    this.cancelUnitInteractionLevel();
  };

  private translator(): (key: string, fallback?: string) => string {
    return createTranslator(this.locale);
  }

  private invalidateQueryContext(): void {
    this.queryContext = null;
    this.queryEngine = null;
    this.publicProjectionContextState = null;
    this.publicProjectionContext = null;
  }

  private query(): UiQueryContext | null {
    if (!this.engine?.getQuery) return null;
    if (this.queryContext && this.queryEngine === this.engine) return this.queryContext;
    try {
      const context = this.engine.getQuery();
      this.queryContext = context;
      this.queryEngine = this.engine;
      return context;
    } catch {
      this.invalidateQueryContext();
      return null;
    }
  }

  private queryEndTurnForecast(): EndTurnForecast {
    if (!this.state) throw new Error('Game state is unavailable');
    try {
      return this.query()?.getEndTurnForecast?.() ?? forecastEndTurn(this.state);
    } catch {
      return forecastEndTurn(this.state);
    }
  }

  private queryStrategicForecast(): AgentObservation['strategicForecast'] {
    if (!this.state) throw new Error('Game state is unavailable');
    try {
      return (this.query()?.getStrategicForecast?.() as AgentObservation['strategicForecast'] | undefined)
        ?? deriveStrategicForecast(this.state);
    } catch {
      return deriveStrategicForecast(this.state);
    }
  }

  private queryCrisisSummary(): CrisisSummaryViewModel {
    if (!this.state) return { alerts: [], criticalCount: 0, warningCount: 0, advisoryCount: 0 };
    try {
      const value = this.query()?.getCrisisSummary?.();
      if (value) return crisisSummaryViewModel({ crisisSummary: value });
    } catch {
      // Fall back to the same pure Core projection used by the Agent adapter.
    }
    const alerts = deriveCoreCrisisSummary(this.state);
    return crisisSummaryViewModel({ crisisSummary: { alerts } });
  }

  private queryDisplayCrisis(): CrisisSummaryViewModel {
    if (!this.state) return this.queryCrisisSummary();
    return mergeDisplayAlerts(this.queryCrisisSummary(),strategicWarningViewModel({strategicForecast:this.queryStrategicForecast(),checkpoints:this.state.checkpoints.map(c=>this.queryPublicCheckpoint(c.id)).filter((c):c is AgentCheckpointObservation=>Boolean(c)),checkpointPositionCandidates:[...this.queryCheckpointPositionCandidates()]},this.locale));
  }

  private queryEndTurnRisk(): EndTurnRiskViewModel {
    if (!this.state) return endTurnRiskViewModel({ endTurnRisk: {} });
    try {
      const value = this.query()?.getEndTurnRisk?.();
      if (value) return endTurnRiskViewModel({ endTurnRisk: value });
    } catch {
      // Fall back to the same pure Core projection used by the Agent adapter.
    }
    return endTurnRiskViewModel({ endTurnRisk: deriveCoreEndTurnRisk(this.state) });
  }

  private queryVision(): ReturnType<typeof getPlayerVisionCoverage> {
    if (!this.state) {
      return {
        visible: new Set(),
        groundPotential: new Set(),
        groundVisible: new Set(),
        groundBlocked: new Set(),
        aerialVisible: new Set(),
      };
    }
    try {
      const value = this.query()?.getVision?.();
      if (value && typeof value === 'object') return value as ReturnType<typeof getPlayerVisionCoverage>;
    } catch {
      // Fall through to the pure Core helper.
    }
    return getPlayerVisionCoverage(this.state);
  }

  private queryVisibleTileKeys(): ReadonlySet<string> {
    if (!this.state) return new Set();
    try {
      const value = this.query()?.getVisibleTileKeys?.();
      if (value) return value instanceof Set ? value : new Set(value);
    } catch {
      // Fall through to the pure Core helper.
    }
    return getPlayerVisibleTileKeys(this.state);
  }

  private querySuppliedTileKeys(): readonly string[] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getSuppliedTileKeys?.();
      if (value) return [...value];
    } catch {
      // Fall through to the pure Core helper.
    }
    return getSuppliedTileKeys(this.state);
  }

  private queryFacilityProduction(): readonly ReturnType<typeof forecastFacilityProduction>[number][] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getFacilityProduction?.();
      if (value) return value;
    } catch {
      // Fall through to the pure Core helper.
    }
    return forecastFacilityProduction(this.state);
  }

  private queryCheckpointPositionCandidates(): readonly CheckpointPositionCandidate[] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getCheckpointPositionCandidates?.();
      if (value) return value;
    } catch {
      // Fall through to the read-only Headless/Core helper.
    }
    return this.engine?.getCheckpointPositionCandidates() ?? [];
  }

  private queryConstructibleFacilityPositionCandidates(facilityType: ConstructibleFacilityType): readonly ConstructibleFacilityPositionCandidate[] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getConstructibleFacilityPositionCandidates?.(facilityType);
      if (value) return value;
    } catch {
      // Fall through to the read-only Headless/Core helper.
    }
    return this.engine?.getConstructibleFacilityPositionCandidates(facilityType) ?? [];
  }

  private queryUnitMoveProjections(unitId: string): readonly unknown[] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getUnitMoveProjections?.(unitId);
      if (value) return value;
    } catch {
      // Fall through to the pure Core helper.
    }
    return getUnitLegalMoveFuelProjections(this.state, unitId);
  }

  private queryUnitAttackProjections(unitId: string): readonly unknown[] {
    if (!this.state) return [];
    try {
      const value = this.query()?.getUnitAttackProjections?.(unitId);
      if (value) return value;
    } catch {
      // Fall through to the pure Core helper.
    }
    return getUnitLegalAttackProjections(this.state, unitId);
  }

  private queryPublicUnit(unitId: string): AgentUnitObservation | undefined {
    if (!this.state) return undefined;
    try {
      const value = this.query()?.getPublicUnitProjection?.(unitId);
      if (value) return value;
    } catch {
      // Fall through to local Core projection.
    }
    const unit = this.state.units.find((candidate) => candidate.id === unitId);
    return unit ? createPublicUnitProjection(unit, this.state, this.publicEntityContext()) : undefined;
  }

  private queryPublicFacility(facilityId: string): AgentFacilityObservation | undefined {
    if (!this.state) return undefined;
    try {
      const value = this.query()?.getPublicFacilityProjection?.(facilityId);
      if (value) return value;
    } catch {
      // Fall through to local Core projection.
    }
    const facility = this.state.facilities.find((candidate) => candidate.id === facilityId);
    return facility ? createPublicFacilityProjection(facility, this.state, this.publicEntityContext()) : undefined;
  }

  private queryPublicCheckpoint(checkpointId: string): AgentCheckpointObservation | undefined {
    if (!this.state) return undefined;
    try {
      const value = this.query()?.getPublicCheckpointProjection?.(checkpointId);
      if (value) return value;
    } catch {
      // Fall through to local Core projection.
    }
    const checkpoint = this.state.checkpoints.find((candidate) => candidate.id === checkpointId);
    return checkpoint ? createPublicCheckpointProjection(checkpoint, this.state) : undefined;
  }

  private publicEntityContext(): PublicEntityProjectionContext {
    if (!this.state) return {};
    if (this.publicProjectionContextState === this.state && this.publicProjectionContext) {
      return this.publicProjectionContext;
    }
    const forecast = this.queryEndTurnForecast();
    const refills = new Map(forecast.militaryGoods.units.map((unit) => [unit.unitId, {
      demand: unit.refillDemand,
      amount: unit.projectedRefillAmount,
    }] as const));
    const context = {
      visibleTileKeys: this.queryVisibleTileKeys(),
      refillByUnitId: refills,
      militaryByUnitId: new Map(forecast.militaryGoods.units.map((unit) => [unit.unitId, unit] as const)),
      productionByFacility: new Map(this.queryFacilityProduction().map((projection) => [projection.facilityId, projection] as const)),
    };
    this.publicProjectionContextState = this.state;
    this.publicProjectionContext = context;
    return context;
  }

  private tutorial: Tutorial | null = null;
  private tutorialDetails = false;
  private tutorialTimer: ReturnType<typeof setTimeout> | undefined;

  private startTutorial(): void {
    const { seed, config } = resolveScenario({ scenarioId: 'una', mapMode: 'fixed', seed: 1 });
    const status = this.root.querySelector('.title-status');
    if (status) status.textContent = this.translator()('tutorial.preparing');
    this.root.querySelectorAll<HTMLButtonElement>('.title-actions button').forEach(b => { b.disabled = true; });
    this.tutorial = beginTutorial();
    void this.startGame(seed, config);
  }

  private tutorialLocation(): HexCoord | undefined {
    if (!this.tutorial || !this.state) return;
    const step = steps[this.tutorial.index];
    if (step === 'priority') {
      const alert = this.queryDisplayCrisis().alerts[0];
      if (!alert) return;
      const {q, r} = alert.publicFacts;
      if (typeof q === 'number' && typeof r === 'number') return { q, r };
      const target = crisisEntityTarget(alert);
      if (!target) return;
      if (target.kind === 'facility') return this.state.facilities.find(f => f.id === target.id)?.position;
      if (target.kind === 'checkpoint') return this.state.checkpoints.find(c => c.id === target.id)?.position;
      return this.queryPublicUnit(target.id)?.position;
    }
    return tutorialTarget(step, this.state, ['workers','power','move'].includes(step) ? this.legalActions() : []);
  }

  private showTutorialModal(kind: TutorialModal): void {
    this.dismissModal();
    this.closeUpperOverlay();
    this.root.insertAdjacentHTML('beforeend', tutorialModal(this.translator(), this.tutorial, kind));
    this.refreshTutorial();
  }

  private tutorialAction(action: string, element: HTMLElement): void {
    if (action === 'tutorial' && this.screen === 'title' && !this.tutorial) return this.startTutorial();
    if (action === 'tutorial-recap') return this.showTutorialModal('recap');
    if (!this.tutorial) return;
    switch (action) {
      case 'tutorial-details':
        this.tutorialDetails = !this.tutorialDetails;
        this.refreshTutorial();
        this.root.querySelector<HTMLElement>('[data-action="tutorial-details"]')?.focus({preventScroll:true});
        return;
      case 'tutorial-focus': {
        const position = this.tutorialLocation();
        if (position) this.boardScene?.focusHex(position);
        this.tutorialDetails = false;
        this.refreshTutorial();
        return;
      }
      case 'tutorial-badge':
        if (this.tutorial.guide === 'closed') return this.showTutorialModal('resume');
        if (this.tutorial.guide === 'complete') return;
        this.dismissModal();
        this.closeUpperOverlay();
        if (this.sheetState === 'expanded') this.sheetState = this.selection ? 'standard' : 'collapsed';
        this.updateView();
        return;
      case 'tutorial-skip': return this.refreshTutorial({type:'skip'});
      case 'tutorial-advance': return this.refreshTutorial({type:'advance'});
      case 'tutorial-list': return this.showTutorialModal('list');
      case 'tutorial-leave': return this.showTutorialModal('leave');
      case 'tutorial-title': return this.showTitle();
      case 'tutorial-start': this.showTitle(); return this.beginNewGame();
      case 'tutorial-cancel': this.dismissModal(); return this.refreshTutorial();
      case 'tutorial-close':
      case 'tutorial-resume':
      case 'tutorial-jump':
        this.dismissModal();
        this.closeUpperOverlay();
        this.refreshTutorial(action === 'tutorial-jump' ? {type:'jump',index:Number(element.dataset.index)}
          : {type:action === 'tutorial-close'?'close':'resume'});
    }
  }

  private refreshTutorial(event?: TutorialEvent): void {
    const mount = this.root.querySelector<HTMLElement>('[data-tutorial]');
    if (!this.tutorial || !this.state || !mount) return;
    const previous = this.tutorial;
    let next = event ? reduceTutorial(previous, event) : previous;
    const step = steps[next.index];
    if (step === 'capital' && this.selection?.kind === 'facility') {
      const selected = this.selection.id;
      if (this.state.facilities.some(f => f.id === selected && f.type === 'capital')) {
        next = reduceTutorial(next, {type:'capital'});
      }
    } else if (this.navMode === 'domestic' && (step === 'health' || step === 'priority')) {
      const section = step === 'health' ? 'forecast' : 'crisis';
      if (this.root.querySelector(`[data-action="toggle-overview"][data-section="${section}"][aria-expanded="true"]`)) {
        next = reduceTutorial(next, {type:section});
      }
    }
    this.tutorial = next;
    if (previous !== next) {
      clearTimeout(this.tutorialTimer);
      this.tutorialDetails = false;
      if (next.guide === 'complete' && !this.state.gameOver) return this.showTutorialModal('complete');
      if (next.done && next.guide === 'open') {
        this.tutorialTimer = setTimeout(() => this.refreshTutorial({type:'advance'}), 1500);
      }
    }
    const compact = Boolean(this.upperOverlay || this.resourceAccordion || this.root.querySelector('[data-modal]') || this.sheetState === 'expanded');
    if (compact) this.tutorialDetails = false;
    const t = this.translator();
    const target = this.tutorialLocation();
    const unavailable = !target && ['capital','workers','power','move'].includes(step);
    const html = tutorialMarkup(t, next, compact, this.tutorialDetails, !!target, unavailable);
    // Keep live region and focus stable on unrelated UI redraws.
    if (this.tutorialHtml !== html || !mount.childElementCount) {
      mount.innerHTML = html;
      this.tutorialHtml = html;
    }
    const live = this.root.querySelector('[data-tutorial-live]');
    const announcement = next.guide === 'open' ? tutorialAnnouncement(t, next, unavailable) : '';
    if (live && live.textContent !== announcement) live.textContent = announcement;
    this.positionUnitContextUi();
    this.root.querySelectorAll('.tutorial-target').forEach(e => e.classList.remove('tutorial-target'));
    if (next.guide !== 'open' || next.done) return;
    const domestic = this.navMode === 'domestic';
    const selectors = {
      capital: '',
      workers: '[data-worker-control], [data-action="assign-workers"]',
      power: next.stopped.length ? '[data-resource="food"][data-action="toggle-resource"]' : '[data-action="toggle-power-supply"]',
      health: domestic ? '[data-action="toggle-overview"][data-section="forecast"]' : '[data-nav="domestic"]',
      move: domestic ? '[data-nav="map"]' : '[data-action="unit-mode-move"]',
      priority: domestic ? '[data-action="toggle-overview"][data-section="crisis"]' : '[data-nav="domestic"]',
      endTurn: '[data-action="end-turn"]',
    };
    const selector = selectors[step];
    if (selector) this.root.querySelectorAll(selector).forEach(e => e.classList.add('tutorial-target'));
  }

  private tutorialHtml = '';

  private showTitle(): void {
    clearTimeout(this.tutorialTimer);
    this.tutorial = null;
    this.tutorialDetails = false;
    this.tutorialHtml = '';
    this.screen = 'title';
    this.state = null;
    this.engine = null;
    this.invalidateQueryContext();
    this.lastSaveCode = null;
    this.saveModalCode = null;
    this.lastSaveTiming = null;
    this.manualSavePending = false;
    this.lastSavedTurn = null;
    this.hasUnsavedChanges = false;
    this.saveStatus = 'none';
    this.selection = null;
    this.unitActionMode = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.checkpointPlacement = null;
    this.checkpointPreviewTarget = null;
    this.checkpointPlacementMessage = null;
    this.constructiblePlacement = null;
    this.constructiblePreviewTarget = null;
    this.constructiblePlacementMessage = null;
    this.supplyOverlay = false;
    this.resourceAccordion = null;
    this.upperOverlay = null;
    this.openPanelSection = null;
    this.overviewSections.clear();
    this.eventHistoryLimit = 10;
    this.notifiedEventIds.clear();
    this.destroyBoard();
    const t = this.translator();
    const canContinue = this.store.hasSave();
    document.documentElement.lang = this.locale;
    this.root.className = 'app-shell title-screen';
    this.root.innerHTML = `
      <main class="title-card" aria-labelledby="title-heading">
        <div class="title-mark" aria-hidden="true">◇</div>
        <p class="eyebrow">${escapeHtml(t('subtitle'))}</p>
        <h1 id="title-heading">${escapeHtml(t('title'))}</h1>
        <p class="title-version" data-app-version="${escapeHtml(APP_VERSION)}">${escapeHtml(titleVersionLabel(this.locale))}</p>
        <p class="title-copy">${escapeHtml(t('guideBody'))}</p>
        <div class="title-actions">
          <button class="primary-button large-button" data-action="new-game">${escapeHtml(t('start'))}</button>
          <button class="secondary-button large-button" data-action="continue" ${canContinue ? '' : 'disabled'}>${escapeHtml(t('continue'))}</button>
          <button class="ghost-button large-button" data-action="tutorial">${escapeHtml(t('tutorial.titleButton'))}</button>
          <button class="ghost-button large-button" data-action="watch-replay">${this.locale === 'ja' ? 'AIリプレイ観戦' : 'Watch AI replay'}</button>
          <button class="ghost-button large-button" data-action="load">${escapeHtml(t('load'))}</button>
          <button class="ghost-button large-button" data-action="options">${escapeHtml(t('options'))}</button>
          <button class="ghost-button large-button" data-action="help">${escapeHtml(t('help'))}</button>
          <button class="text-button" data-action="toggle-language">${escapeHtml(t('language'))}</button>
        </div>
        <p class="title-status" aria-live="polite">${canContinue ? escapeHtml(t('saved')) : ''}</p>
      </main>`;
    this.bindRootEvents();
    this.renderToast();
  }

  private beginNewGame(): void {
    const ja = this.locale === 'ja';
    this.root.className = 'app-shell modal-screen';
    this.root.innerHTML = `<section class="modal-card scenario-select"><h2>${ja ? 'シナリオ選択' : 'Choose a scenario'}</h2>${SCENARIOS.map(s => `<div><button class="secondary-button large-button" data-scenario="${s.id}" ${s.available ? '' : 'disabled'}>${escapeHtml(s.name)}</button>${s.available ? '' : '<p>currently unavailable</p>'}</div>`).join('')}<button class="ghost-button large-button" data-action="custom-game">${ja ? 'カスタムゲーム' : 'Custom game'}</button><button class="ghost-button" data-action="title">${ja ? '戻る' : 'Back'}</button></section>`;
    this.bindRootEvents();
    this.root.querySelector('[data-scenario="una"]')?.addEventListener('click', () => this.showScenarioSeed());
  }

  private showScenarioSeed(): void {
    const ja = this.locale === 'ja';
    this.root.innerHTML = `<section class="modal-card"><h2>${escapeHtml(SCENARIOS[0].name)}</h2><form data-form="scenario" class="settings-form"><label>Seed<input name="seed" type="number" step="1" min="${Number.MIN_SAFE_INTEGER}" max="${Number.MAX_SAFE_INTEGER}" required value="${Date.now() % 2147483647}"></label>${mapStartFields(ja)}<p>${ja ? 'ゲーム設定は標準値で固定です。' : 'All game settings use the default values.'}</p><button type="submit" class="primary-button">${ja ? '開始' : 'Start'}</button><p data-scenario-error role="alert"></p></form><button data-action="new-game" class="ghost-button">${ja ? '戻る' : 'Back'}</button></section>`;
    this.bindRootEvents();
    const form = this.root.querySelector<HTMLFormElement>('[data-form="scenario"]')!;
    bindMapStart(form,'una');
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const value = String(new FormData(form).get('seed'));
        if (!value.trim()) throw new Error('Seed is required');
        const resolved = resolveScenario({ scenarioId: 'una', ...readMapStart(form) });
        this.showScenarioIntro(resolved.seed, resolved.config);
      } catch (error) { this.root.querySelector('[data-scenario-error]')!.textContent = String(error); }
    });
  }

  private showScenarioIntro(seed: number, config: GameConfig): void {
    this.root.innerHTML = `<section class="modal-card scenario-intro"><h2>UNA</h2><div class="intro-text">${escapeHtml(UNA_INTRO[this.locale])}</div><button class="primary-button large-button" data-intro-start>${this.locale === 'ja' ? '開始' : 'Start'}</button></section>`;
    this.root.querySelector('[data-intro-start]')!.addEventListener('click', () => this.startGame(seed, config), { once: true });
  }

  private beginCustomGame(): void {
    const t = this.translator();
    const defaults = createDefaultConfig();
    const refugeeDefaults = newGameRefugeeDefaults(defaults);
    const schedule = defaults.horde.waves.map((wave, index) => {
      const composition = hordeCompositionLabel(wave, this.locale, defaults);
      return `<li><strong>${escapeHtml(t('wave'))} ${index + 1}</strong> · ${escapeHtml(t('spawnTurn'))} ${wave.turn} · ${escapeHtml(t('directionCount'))} ${wave.directionCount} · ${escapeHtml(composition)}${wave.final ? ` · ${escapeHtml(t('finalWave'))}` : ''}</li>`;
    }).join('');
    this.root.className = 'app-shell modal-screen';
    this.root.innerHTML = `
      <section class="modal-card" aria-labelledby="new-game-heading">
        <button class="icon-button modal-close" aria-label="${escapeHtml(t('back'))}" data-action="title">×</button>
        <p class="eyebrow">${escapeHtml(t('options'))}</p>
        <h2 id="new-game-heading">${escapeHtml(t('newGame'))}</h2>
        <p class="nuclear-intro">${escapeHtml(RULES_V163[this.locale].nuclear)}</p>
        <p class="muted">${escapeHtml(RULES_V163[this.locale].finalHorde)}</p>
        <form data-form="new-game" class="settings-form">
          <label>${escapeHtml(t('newSeed'))}<input name="seed" type="number" inputmode="numeric" value="${Date.now() % 2147483647}" /></label>
          ${mapStartFields(this.locale === 'ja')}
          <label>${this.locale === 'ja' ? '初期供給半径' : 'Initial supply radius'}<input name="initialSupplyRadius" type="number" min="0" step="1" value="5"></label>
          <section class="fixed-horde-schedule" aria-labelledby="horde-schedule-heading"><h3 id="horde-schedule-heading">${escapeHtml(t('hordeSchedule'))}</h3><p class="muted">${escapeHtml(t('fixedHordeScheduleHint'))}</p><ul>${schedule}</ul></section>
          <label>${escapeHtml(t('refugeeIntervalMin'))}<input name="refugeeIntervalMin" type="number" min="1" value="${refugeeDefaults.intervalMin}" /></label>
          <label>${escapeHtml(t('refugeeIntervalMax'))}<input name="refugeeIntervalMax" type="number" min="1" value="${refugeeDefaults.intervalMax}" /></label>
          <label>${escapeHtml(t('refugeePeopleMin'))}<input name="refugeePeopleMin" type="number" min="1" value="${refugeeDefaults.peopleMin}" /></label>
          <label>${escapeHtml(t('refugeePeopleMax'))}<input name="refugeePeopleMax" type="number" min="1" value="${refugeeDefaults.peopleMax}" /></label>
          <label>${escapeHtml(t('screeningCapacity'))}<input name="screeningCapacity" type="number" min="1" value="${defaults.refugees.screeningCapacity}" /></label>
          <label>${escapeHtml(t('resourceMultiplier'))}<input name="resourceMultiplier" type="number" min="0.25" max="4" step="0.25" value="1" /></label>
          <label>${escapeHtml(t('infectionMultiplier'))}<input name="infectionMultiplier" type="number" min="0.25" max="4" step="0.25" value="1" /></label>
          <div class="modal-actions"><button class="primary-button" type="submit">${escapeHtml(t('start'))}</button><button class="ghost-button" type="button" data-action="title">${escapeHtml(t('cancel'))}</button></div>
        </form>
      </section>`;
    this.bindRootEvents();
    const form = this.root.querySelector<HTMLFormElement>('[data-form="new-game"]');
    if(form) bindMapStart(form,'custom');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = new FormData(form);
      const refugeeIntervalMin = Math.max(1, Math.floor(numberValue(values.get('refugeeIntervalMin')?.toString(), refugeeDefaults.intervalMin)));
      const refugeeIntervalMax = Math.max(refugeeIntervalMin, Math.floor(numberValue(values.get('refugeeIntervalMax')?.toString(), refugeeDefaults.intervalMax)));
      const refugeePeopleMin = Math.max(1, Math.floor(numberValue(values.get('refugeePeopleMin')?.toString(), refugeeDefaults.peopleMin)));
      const refugeePeopleMax = Math.max(refugeePeopleMin, Math.floor(numberValue(values.get('refugeePeopleMax')?.toString(), refugeeDefaults.peopleMax)));
      const config = createDefaultConfig({
        refugees: {
          arrivalIntervalMin: refugeeIntervalMin,
          arrivalIntervalMax: refugeeIntervalMax,
          arrivalPeopleMin: refugeePeopleMin,
          arrivalPeopleMax: refugeePeopleMax,
          screeningCapacity: Math.max(1, Math.floor(numberValue(values.get('screeningCapacity')?.toString(), defaults.refugees.screeningCapacity))),
        },
      });
      const resourceMultiplier = Math.min(4, Math.max(0.25, numberValue(values.get('resourceMultiplier')?.toString(), 1)));
      const infectionMultiplier = Math.min(4, Math.max(0.25, numberValue(values.get('infectionMultiplier')?.toString(), 1)));
      for (const resource of ['food', 'civilianGoods', 'militaryGoods', 'fuel'] as const) {
        config.economy.initialResources[resource] = Math.round(config.economy.initialResources[resource] * resourceMultiplier);
      }
      for (const facility of Object.values(config.facilities)) {
        for (const resource of Object.keys(facility.production.outputs) as Array<keyof typeof facility.production.outputs>) {
          const value = facility.production.outputs[resource];
          if (value !== undefined) facility.production.outputs[resource] = Math.max(0, Math.round(value * resourceMultiplier));
        }
      }
      config.infection.facilitySpreadPerTurn = Math.max(1, Math.round(config.infection.facilitySpreadPerTurn * infectionMultiplier));
      config.infection.fallBackInfectionRate = Math.min(1, config.infection.fallBackInfectionRate * infectionMultiplier);
      for (const policy of Object.values(config.refugees.policies)) {
        policy.infectionRate = Math.min(1, policy.infectionRate * infectionMultiplier);
        policy.infectionPopulationRate = Math.min(1, policy.infectionPopulationRate * infectionMultiplier);
      }
      try {
        const input=readMapStart(form);
        config.checkpoint.initialSupplyRadius=Number(values.get('initialSupplyRadius'));
        const resolved=resolveScenario({...input,configOverrides:config});
        // mapId follows the explicit selection, not the form's initial default.
        resolved.config.mapId=input.mapMode==='fixed'?'fixed-51x51-v9':'inland-51x51-v1';
        void this.startGame(resolved.seed,resolved.config);
      } catch(error) { this.showToast(String(error)); }
    });
  }

  private async startGame(seed: number, config: GameConfig): Promise<void> {
    const ja=this.locale==='ja';
    if (!this.tutorial) this.root.innerHTML=`<section class="modal-card generation-panel"><h2>${ja?'マップ生成中':'Generating map'}</h2><progress aria-label="${ja?'生成処理中':'Generation in progress'}"></progress><p data-generation-stage role="status">${ja?'準備':'Preparing'}</p><button data-generation-cancel class="secondary-button">${ja?'キャンセル':'Cancel'}</button></section>`;
    const labels:Record<string,string> = ja?{terrain:'地形',hydrology:'河川・湖',layout:'施設',roads:'道路・橋',validation:'構造・供給の検証',fallback:'代替マップ',initialization:'初期配置',rejected:'候補の再検証'}:{};
    const task=generateGame(seed,config,p=>{const el=this.root.querySelector('[data-generation-stage]');if(el)el.textContent=`${labels[p.stage]??p.stage} · ${ja?'試行':'attempt'} ${p.attempt}/${p.maxAttempts}`;});
    this.root.querySelector('[data-generation-cancel]')?.addEventListener('click',()=>task.cancel(),{once:true});
    let snapshot: GameState;
    try { snapshot=await task.promise; }
    catch(error) {
      const message=error instanceof Error?error.message:String(error);
      if(this.tutorial){this.showTitle();this.showToast(message);return;}
      if(message==='generation_cancelled'){this.showTitle();return;}
      const proposal=proposeMapCorrections(config,message);
      this.root.innerHTML=`<section class="modal-card"><h2>${ja?'開始できません':'Cannot start'}</h2><p role="alert">${escapeHtml(message)}</p>${proposal.changes.length?`<h3>${ja?'補正案':'Proposed corrections'}</h3><ul>${proposal.changes.map(c=>`<li>${escapeHtml(c.field)}: ${escapeHtml(JSON.stringify(c.before))} → ${escapeHtml(JSON.stringify(c.after))}<p>${escapeHtml(c.reason)}</p></li>`).join('')}</ul><button data-correction-approve class="primary-button">${ja?'補正を承認して再検証':'Approve and validate again'}</button>`:''}<button data-generation-back class="ghost-button">${ja?'キャンセル':'Cancel'}</button></section>`;
      this.root.querySelector('[data-correction-approve]')?.addEventListener('click',()=>void this.startGame(seed,proposal.corrected),{once:true});
      this.root.querySelector('[data-generation-back]')!.addEventListener('click',()=>this.showTitle(),{once:true});return;
    }
    try {
      const nextEngine=this.createEngine(snapshot);
      this.engine=nextEngine;
      this.state=nextEngine.getState();
      if(snapshot.mapDescriptor.fallback)this.showToast(ja?'専用代替マップを使用しました':'Using the dedicated fallback map');
      this.screen = 'game';
      this.navMode = 'map';
      this.sheetState = 'collapsed';
      this.upperOverlay = null;
      this.openPanelSection = null;
      this.pendingAviationAction = null;
      this.droneTargetFacilityId = null;
      this.selection = null;
      this.unitActionMode = null;
      this.pendingMove = null;
      this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
      this.checkpointPlacement = null;
      this.checkpointPreviewTarget = null;
      this.checkpointPlacementMessage = null;
      this.constructiblePlacement = null;
      this.constructiblePreviewTarget = null;
      this.constructiblePlacementMessage = null;
      this.supplyOverlay = false;
      this.resourceAccordion = null;
      this.overviewSections.clear();
      this.crisisExpandedGroups.clear();
      this.eventHistoryLimit = 10;
      this.notifiedEventIds.clear();
      for (const event of this.state.events ?? []) this.notifiedEventIds.add(event.id);
      this.invalidateQueryContext();
      this.lastSaveCode = null;
      this.saveModalCode = null;
      this.lastSaveTiming = null;
      this.manualSavePending = false;
      this.lastSavedTurn = null;
      this.hasUnsavedChanges = true;
      this.saveStatus = 'none';
      this.guideShown = !this.tutorial && !this.hasSeenGuide();
      this.renderGame();
      if (!this.tutorial) this.autosave();
      if (this.guideShown) this.showGuide();
    } catch (error) {
      this.showToast(`${this.translator()('newGameError')}: ${error instanceof Error ? error.message : String(error)}`);
      this.showTitle();
    }
  }

  private hasSeenGuide(): boolean {
    try {
      return globalThis.localStorage?.getItem('nowhere-left-to-hide:guide:v1') === 'seen';
    } catch {
      return false;
    }
  }

  private markGuideSeen(): void {
    try {
      globalThis.localStorage?.setItem('nowhere-left-to-hide:guide:v1', 'seen');
    } catch {
      // The guide can be shown again on the next visit if storage is blocked.
    }
  }

  private renderGame(): void {
    if (!this.state || !this.engine) return;
    const t = this.translator();
    const phaseIndicator = phaseIndicatorViewModel(this.state.phase, this.locale);
    // Keep the debug mount point out of production markup entirely.  The
    // Core may opt into providing diagnostics, but the controller never
    // fabricates them and never stores them in GameState.
    const noiseDebugMount = IS_DEVELOPMENT_BUILD
      ? '<div class="noise-debug-mount" data-noise-debug-mount hidden></div>'
      : '';
    this.root.className = 'app-shell game-screen' + (this.tutorial ? ' practice-game' : '');
    this.root.innerHTML = `
      <header class="top-hud">
        <div class="hud-turn"><b data-bind="turn">—</b><small data-bind="turn-label">${escapeHtml(t('turn'))}</small><span class="phase-dot" data-bind="phase" aria-hidden="true"></span><span class="phase-label" data-bind="phase-label">${escapeHtml(phaseIndicator.shortLabel)}</span></div>
        <button class="hud-pop" data-action="toggle-upper" data-overlay="population" aria-expanded="false"><span>${escapeHtml(t('population'))}</span> <b data-bind="population">—</b></button>
        <button class="icon-button more-menu" data-action="toggle-upper" data-overlay="menu" aria-label="${this.locale==='ja'?'メニュー':'Menu'}" aria-expanded="false">⋯</button>
      </header>
      <section class="resource-strip" aria-label="${escapeHtml(t('resources'))}">${renderResourceAccordion(this.locale)}</section>
      <div class="situation-strip" data-situation-strip aria-label="${this.locale==='ja'?'状況':'Situation'}"></div>
      <aside class="upper-overlay" data-upper-overlay hidden></aside>
      <main class="board-region"><div id="board-canvas" class="board-canvas" aria-label="${escapeHtml(t('map'))}"></div><button class="supply-toggle" aria-label="${escapeHtml(t('supplyOverlay'))}" aria-pressed="${this.supplyOverlay}" data-action="toggle-supply">◎ ${escapeHtml(t('supply'))}</button><div class="unit-context-layer" data-unit-context-layer aria-live="polite"></div>${noiseDebugMount}
        ${this.tutorial ? `<aside data-tutorial role="region" aria-label="${t('tutorial.practiceLabel')}"></aside><span data-tutorial-live class="sr-only" aria-live="polite" aria-atomic="true"></span>` : ''}
        <div class="board-loading" data-board-loading role="status" aria-live="polite">${escapeHtml(t('boardLoading'))}</div><div id="toast" class="toast" role="status" aria-live="polite"></div></main>
      <section class="bottom-sheet" data-sheet="standard" aria-label="${escapeHtml(t('selected'))}">
        <button class="sheet-handle" type="button" data-action="sheet-toggle"><span></span><span class="sr-only">${escapeHtml(t('selected'))}</span></button>
        <div class="sheet-header"><div><strong data-bind="selection-title">${escapeHtml(t('selectUnit'))}</strong><small data-bind="selection-summary">${escapeHtml(stateSummary(this.state, this.locale))}</small></div><span class="sr-only" data-bind="sheet-state">${escapeHtml(sheetStateLabel(this.sheetState, this.locale))}</span></div>
        <div data-bind="same-hex-targets"></div><div data-panel-summary></div><div class="panel-actions" data-panel-actions></div><div class="sheet-body" data-bind="sheet-body"></div>
      </section>
      <nav class="bottom-nav" aria-label="${escapeHtml(t('map'))}"><button data-nav="map" class="${this.navMode === 'map' ? 'active' : ''}" aria-current="${this.navMode === 'map' ? 'page' : 'false'}" aria-pressed="${this.navMode === 'map'}">▦<span>${escapeHtml(t('map'))}</span></button><button data-nav="domestic" class="${this.navMode === 'domestic' ? 'active' : ''}" aria-current="${this.navMode === 'domestic' ? 'page' : 'false'}" aria-pressed="${this.navMode === 'domestic'}">⌂<span>${escapeHtml(t('domestic'))}</span></button><button data-action="end-turn" class="nav-end">▶<span>${escapeHtml(t('endTurn'))}</span></button></nav>`;
    this.bindRootEvents();
    this.createBoard();
    this.updateView();
  }

  private createBoard(): void {
    const parent = this.root.querySelector<HTMLElement>('#board-canvas');
    if (!parent) return;
    this.destroyBoard();
    this.setBoardLoading(true);
    const callbacks = {
      onTileTap: (position: HexCoord) => this.onTileTap(position),
      onBlankTap: () => { this.closeUpperOverlay(); this.cancelUnitInteractionLevel(); },
      onViewChange: () => { this.closeUpperOverlay(); this.positionUnitContextUi(); },
      // board.ts may call this while its runtime registry is preloading.  The
      // permissive input keeps the controller compatible with both boolean
      // and message-style loading callbacks without coupling the Core to UI.
      onLoading: (loading: unknown) => this.setBoardLoading(loading),
      onWarning: (warning: BoardAssetWarning) => {
        console.warn(`[board-assets] ${warning.kind}: ${warning.path} (${warning.message})`);
      },
    } as Parameters<typeof createBoardGame>[1];
    this.boardGame = createBoardGame(parent, callbacks);
    const game = this.boardGame;
    const resolveScene = (): void => {
      const scene = game.scene.getScene('hex-board');
      if (scene instanceof Object && 'updateState' in scene) {
        this.boardScene = scene as HexBoardScene;
        this.updateBoard();
        this.renderUnitContextUi();
      }
    };
    game.events.once('ready', resolveScene);
    window.setTimeout(resolveScene, 100);
  }

  private destroyBoard(): void {
    this.turnPlayback.cancel();
    this.playbackControls?.remove();this.playbackControls=null;
    for(const child of this.root.children)if(child instanceof HTMLElement)child.inert=false;
    this.boardScene = null;
    this.lastBoardRender = null;
    if (this.boardGame) {
      this.boardGame.destroy(true);
      this.boardGame = null;
    }
  }

  private setBoardLoading(status: unknown): void {
    let loading = true;
    let message: string | undefined;
    if (typeof status === 'boolean') {
      loading = status;
    } else if (typeof status === 'string') {
      message = status;
      loading = !/^(?:ready|loaded|complete|completed|done|success|error|failed|failure)$/iu.test(status.trim());
    } else if (status && typeof status === 'object') {
      const payload = status as { loading?: unknown; message?: unknown; status?: unknown; phase?: unknown };
      if (typeof payload.loading === 'boolean') loading = payload.loading;
      const label = payload.message ?? payload.status ?? payload.phase;
      if (typeof label === 'string') {
        message = label;
        if (typeof payload.loading !== 'boolean') loading = !/^(?:ready|loaded|complete|completed|done|success|error|failed|failure)$/iu.test(label.trim());
      }
    }
    const indicator = this.root.querySelector<HTMLElement>('[data-board-loading]');
    if (!indicator) return;
    if (message && message.length > 0) indicator.textContent = message;
    else if (loading) indicator.textContent = this.translator()('boardLoading');
    indicator.hidden = !loading;
    indicator.setAttribute('aria-hidden', String(!loading));
  }

  private bindRootEvents(): void {
    this.root.onclick = (event) => {
      const target = event.target as HTMLElement;
      const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
      const nav = target.closest<HTMLElement>('[data-nav]')?.dataset.nav;
      if (action && !(action === 'sheet-toggle' && this.sheetDragged)) this.onAction(action, target.closest<HTMLElement>('[data-action]') ?? target);
      if ((this.resourceAccordion || this.upperOverlay) && !target.closest('[data-resource-accordion], [data-upper-overlay], [data-action="toggle-upper"]')) this.closeUpperOverlay();
      this.sheetDragged = false;
      if (nav) this.onNav(nav);
      if (this.tutorial) this.refreshTutorial();
    };
    this.root.onpointerdown = (event) => {
      if ((event.target as HTMLElement).closest('.sheet-handle')) {
        this.sheetPointerY = event.clientY;
        this.sheetDragged = false;
      }
    };
    this.root.onpointerup = (event) => {
      if (this.sheetPointerY === null) return;
      const delta = event.clientY - this.sheetPointerY;
      this.sheetPointerY = null;
      if (Math.abs(delta) < 20) return;
      const index = SHEET_ORDER.indexOf(this.sheetState);
      this.sheetState = SHEET_ORDER[Math.max(0, Math.min(SHEET_ORDER.length - 1, index + (delta < 0 ? 1 : -1)))]!;
      this.sheetDragged = true;
      this.updateView();
    };
    this.root.oninput = (event) => this.onInput(event);
    this.root.onchange = (event) => this.onInput(event);
    const previewCandidate = (event: Event): void => {
      const target = event.target as HTMLElement;
      const checkpointElement = target.closest<HTMLElement>('.checkpoint-candidate');
      if (checkpointElement) this.previewCheckpointCandidate(checkpointElement);
      const constructibleElement = target.closest<HTMLElement>('.constructible-candidate');
      if (constructibleElement) this.previewConstructibleCandidate(constructibleElement);
    };
    this.root.onpointerover = previewCandidate;
    (this.root as HTMLElement & { onfocusin: ((event: FocusEvent) => void) | null }).onfocusin = previewCandidate;
  }

  private onAction(action: string, element: HTMLElement): void {
    if (action === 'tutorial' || action.startsWith('tutorial-')) return this.tutorialAction(action, element);
    if (this.tutorial) {
      if (action === 'title') return this.showTutorialModal('leave');
      if (['continue','save','manual-save','copy-code','download-json','load','load-code','file-import','guide-close'].includes(action)) return;
    }
    switch (action) {
      case 'watch-replay': this.destroyBoard(); showReplay(this.root, this.locale, () => this.showTitle()); break;
      case 'new-game': this.beginNewGame(); break;
      case 'continue': this.loadAutosave(); break;
      case 'load': this.showLoadModal(); break;
      case 'options': this.beginNewGame(); break;
      case 'toggle-language': this.locale = toggleLocale(this.locale); document.documentElement.lang = this.locale; if (!this.tutorial) persistLocale(this.locale); this.checkpointPlacementMessage = null; this.constructiblePlacementMessage = null; this.screen === 'game' ? this.renderGame() : this.showTitle(); if (this.screen === 'game' && this.state?.gameOver) this.showStatistics(this.state.result); break;
      case 'title': this.showTitle(); break;
      case 'custom-game': this.beginCustomGame(); break;
      case 'help': this.showHelp(); break;
      case 'board-legend': this.showBoardLegend(); break;
      case 'produce-ifv': this.produce('ifv'); break;
      case 'produce-helicopter': this.produce('multipurposeHelicopter'); break;
      case 'aviation-preview': this.showAviationPreview(JSON.parse(element.dataset.gameAction!)); break;
      case 'aviation-confirm': if(this.pendingAviationAction){const action=this.pendingAviationAction;this.pendingAviationAction=null;this.dismissModal();this.apply(action);} break;
      case 'drone-target': this.droneTargetFacilityId=element.dataset.facilityId!; this.sheetState='collapsed';this.updateView(); break;
      case 'drone-cancel': this.droneTargetFacilityId=null;this.updateView();break;
      case 'focus-important-event': this.focusImportantEvent(element); break;
      case 'focus-crisis-alert': this.focusCrisisAlert(element); break;
      case 'open-crisis': this.openCrisis(); break;
      case 'open-panel': this.openPanelSection = element.dataset.section ?? null; this.sheetState = 'expanded'; this.updateView(); break;
      case 'panel-details': this.openPanelSection = null; this.sheetState = this.sheetState === 'expanded' ? 'standard' : 'expanded'; this.updateView(); break;
      case 'toggle-upper': {
        const overlay = element.dataset.overlay as typeof this.upperOverlay;
        this.upperOverlay = this.upperOverlay === overlay ? null : overlay;
        this.resourceAccordion = null; this.updateHud(); break;
      }
      case 'toggle-resource': this.toggleResourceAccordion(element.dataset.resource as ResourceAccordionKey); break;
      case 'toggle-overview': this.toggleOverviewSection(element.dataset.section as OverviewSectionKey); break;
      case 'show-more-crisis': this.showMoreCrisis(element.dataset.crisisSeverity as CrisisAlertViewModel['severity']); break;
      case 'show-more-events': this.eventHistoryLimit = Math.min(50, this.eventHistoryLimit + 10); this.updateView(); break;
      case 'select-same-target': this.selectSameHexTarget(element); break;
      case 'toggle-supply': this.supplyOverlay = !this.supplyOverlay; this.updateView(); break;
      case 'sheet-toggle': this.toggleSheet(); break;
      case 'unit-mode-move': this.enterUnitActionMode('move'); break;
      case 'unit-mode-attack': this.enterUnitActionMode('attack'); break;
      case 'unit-clear-selection': this.clearUnitSelection(); break;
      case 'unit-mode-cancel': this.leaveUnitActionMode(); break;
      case 'unit-target-cancel': this.cancelUnitTarget(); break;
      case 'confirm-move': this.confirmMove(); break;
      case 'confirm-attack': this.confirmAttack(); break;
      case 'cancel-move': this.cancelUnitTarget(); break;
      case 'wait':
      case 'unit-wait': this.waitSelected(); break;
      case 'end-turn': this.endTurn(); break;
      case 'end-turn-confirm': this.dismissModal(); this.commitEndTurn(); break;
      case 'save': this.showSaveModal(); break;
      case 'manual-save': this.manualSave(); break;
      case 'copy-code': this.copySaveCode(element); break;
      case 'download-json': this.downloadJson(); break;
      case 'file-import': this.readJsonFile(element); break;
      case 'dismiss-modal': this.dismissModal(); break;
      case 'guide-close': this.markGuideSeen(); this.dismissModal(); break;
      case 'assign-workers': this.assignWorkers(); break;
      case 'transfer-population': this.transferPopulation(); break;
      case 'toggle-power-supply': this.setPowerSupply(element); break;
      case 'produce-police': this.produce('police'); break;
      case 'produce-guard': this.produce('nationalGuard'); break;
      case 'produce-riot-police': this.produce('riotPolice'); break;
      case 'produce-artillery': this.produce('fieldArtillery'); break;
      case 'change-artillery-mode': if(this.selection?.kind==='unit')this.apply({type:'ChangeUnitMode',unitId:this.selection.id,mode:element.dataset.mode as 'packed'|'deployed'}); break;
      case 'artillery-fire-confirm': this.confirmArtillery(true); break;
      case 'produce-recon': this.produce('reconTeam'); break;
      case 'toggle-recruitment': queueMicrotask(() => {
        const details = element.closest<HTMLDetailsElement>('[data-recruitment-accordion="true"]');
        element.setAttribute('aria-expanded', String(details?.open ?? false));
      }); break;
      case 'toggle-construction-candidate': queueMicrotask(() => {
        const details = element.closest<HTMLDetailsElement>('[data-construction-candidate]');
        element.setAttribute('aria-expanded', String(details?.open ?? false));
      }); break;
      case 'build-barbed-wire': this.apply({ type: 'BuildBarbedWire', position: { q: Number(element.dataset.q), r: Number(element.dataset.r) } }); break;
      case 'build-constructible-local': this.buildConstructibleAtSelectedHex(element.dataset.facilityType); break;
      case 'build-simple-farm': this.startConstructibleBuild('simpleFarm'); break;
      case 'build-civilian-drone-base': this.startConstructibleBuild('civilianDroneBase'); break;
      case 'build-temporary-housing': this.startConstructibleBuild('temporaryHousing'); break;
      case 'build-wind-power-plant': this.startConstructibleBuild('windPowerPlant'); break;
      case 'constructible-place-cancel': this.constructiblePlacement = null; this.constructiblePreviewTarget = null; this.constructiblePlacementMessage = null; this.updateView(); break;
      case 'constructible-build-at': this.executeConstructibleCandidate(element); break;
      case 'build-checkpoint': this.buildCheckpoint(); break;
      case 'relocate-checkpoint': this.startRelocation(); break;
      case 'checkpoint-place-cancel': this.checkpointPlacement = null; this.checkpointPreviewTarget = null; this.checkpointPlacementMessage = null; this.updateView(); break;
      case 'checkpoint-build-at': this.buildCheckpointAt(element); break;
      case 'checkpoint-relocate-at': this.relocateCheckpointAt(element); break;
      case 'build-checkpoint-local': this.buildCheckpoint(); break;
      case 'checkpoint-build-direct': this.executeCheckpointCandidate(element, 'BuildCheckpoint'); break;
      case 'checkpoint-relocate-direct': this.executeCheckpointCandidate(element, 'RelocateCheckpoint'); break;
      case 'activate-checkpoint': this.activateCheckpoint(element); break;
      case 'turn-away-refugees': this.turnAwayRefugees(element); break;
      case 'decommission-facility': this.decommissionFacility(element); break;
      default: break;
    }
    this.localizeReferences();
  }

  private onNav(nav: string): void {
    if (nav !== 'domestic' && nav !== 'map') return;
    const mode = nav as NavigationMode;
    this.closeUpperOverlay();
    this.navMode = mode;
    this.droneTargetFacilityId = null;
    this.unitActionMode = null;
    this.pendingAviationAction = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.checkpointPlacement = null;
    this.checkpointPreviewTarget = null;
    this.checkpointPlacementMessage = null;
    this.constructiblePlacement = null;
    this.constructiblePreviewTarget = null;
    this.constructiblePlacementMessage = null;
    if (this.state) this.selection = selectableSelection(this.state, this.selection);
    this.sheetState = mode === 'domestic' ? 'expanded' : this.selection ? 'standard' : 'collapsed';
    this.updateView();
  }

  private onInput(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    if (target.dataset.action === 'file-import' && event.type === 'change') this.readJsonFile(target);
    if (target.dataset.workerControl === 'true') this.syncWorkerControls(target as HTMLInputElement, event.type === 'change');
    if (target.dataset.transferPeople === 'true') this.syncTransferControls(target as HTMLInputElement);
    if (target.dataset.transferTarget === 'true') this.updateTransferPreview();
    if (target.dataset.policy && event.type === 'change') this.setPolicy(target.dataset.policy, target.value as CheckpointPolicy);
  }

  private toggleResourceAccordion(resource?: ResourceAccordionKey): void {
    if (!resource || !['food', 'civilianGoods', 'militaryGoods', 'fuel', 'electricity'].includes(resource)) return;
    this.upperOverlay = null;
    this.resourceAccordion = this.resourceAccordion === resource ? null : resource;
    this.updateView();
  }

  private toggleOverviewSection(section?: OverviewSectionKey): void {
    if (!section || !['crisis', 'population', 'branches', 'events', 'forecast', 'construction'].includes(section)) return;
    this.overviewSections.set(section, !(this.overviewSections.get(section) ?? false));
    this.updateView();
  }

  private showMoreCrisis(severity?: CrisisAlertViewModel['severity']): void {
    if (severity !== 'critical' && severity !== 'warning' && severity !== 'advisory') return;
    this.crisisExpandedGroups.add(severity);
    this.updateView();
  }

  private openCrisis(): void {
    this.resourceAccordion = null;
    this.onNav('domestic');
    this.overviewSections.set('crisis', true);
    this.sheetState = 'expanded';
    this.updateView();
  }

  private selectSameHexTarget(element: HTMLElement): void {
    if (!this.state || !this.selection) return;
    const position = this.selectedPosition();
    if (!position) return;
    const next = resolveTileTargets(this.state, position).find(target =>
      target.kind === element.dataset.selectionKind && ('id' in target
        ? target.id === element.dataset.selectionId
        : target.position.q === Number(element.dataset.q) && target.position.r === Number(element.dataset.r)));
    if (!next || targetKey(next) === targetKey(this.selection)) return;
    this.selection = next;
    this.onNav('map');
  }

  private focusCrisisAlert(element: HTMLElement): void {
    if (!this.state) return;
    const kind = element.dataset.entityKind;
    const id = element.dataset.entityId;
    const q = Number(element.dataset.q);
    const r = Number(element.dataset.r);
    let position: HexCoord | null = Number.isSafeInteger(q) && Number.isSafeInteger(r) ? { q, r } : null;
    if (kind === 'unit' || kind === 'zombie') {
      const unit = id ? this.state.units.find((candidate) => candidate.id === id) : undefined;
      if (unit) {
        this.selection = unit.isPlayerUnit ? { kind: 'unit', id: unit.id } : { kind: 'zombie', id: unit.id };
        position = { ...unit.position };
      }
    } else if (kind === 'facility' && id && this.state.facilities.some((candidate) => candidate.id === id)) {
      this.selection = { kind: 'facility', id };
      position = this.state.facilities.find((candidate) => candidate.id === id)?.position ?? position;
    } else if (kind === 'checkpoint' && id && this.state.checkpoints.some((candidate) => candidate.id === id)) {
      this.selection = { kind: 'checkpoint', id };
      position = this.state.checkpoints.find((candidate) => candidate.id === id)?.position ?? position;
    }
    this.selection = selectableSelection(this.state, this.selection);
    if (position) this.boardScene?.focusHex(position);
    this.navMode = 'map';
    this.sheetState = 'standard';
    this.updateView();
  }

  private toggleSheet(): void {
    const index = SHEET_ORDER.indexOf(this.sheetState);
    this.sheetState = SHEET_ORDER[(index + 1) % SHEET_ORDER.length]!;
    this.updateView();
  }

  private updateView(): void {
    if(this.turnPlayback.active)return;
    if (!this.state || !this.engine || this.screen !== 'game') return;
    this.selection = selectableSelection(this.state, this.selection);
    if (this.navMode === 'map' && !this.selection) this.sheetState = 'collapsed';
    this.updateHud();
    this.renderSheetBody();
    const sheetBody = this.root.querySelector<HTMLElement>('[data-bind="sheet-body"]');
    if (this.navMode === 'map' && this.selection?.kind === 'facility') this.updateFacilitySupplementalControls();
    const targets = this.root.querySelector<HTMLElement>('[data-bind="same-hex-targets"]');
    const position = this.selectedPosition();
    if (targets) targets.innerHTML = this.navMode === 'map' && this.selection && position ? this.renderSameHexTabs(position, this.selection) : '';
    // v1.5.0 keeps global branch/resource/event information inside the
    // unselected accordions. Constructible candidates are rendered only for a
    // selected Domestic Hex; never append a board-wide candidate list here.
    if (sheetBody && this.checkpointPlacement) sheetBody.insertAdjacentHTML('beforeend', this.renderCheckpointPlacement());
    this.updateBoard();
    this.renderUnitContextUi();
    this.updateNoiseDebugOverlay();
    const sheet = this.root.querySelector<HTMLElement>('.bottom-sheet');
    sheet?.setAttribute('data-sheet', this.sheetState);
    const handle = this.root.querySelector<HTMLElement>('.sheet-handle');
    handle?.setAttribute('aria-label', `${this.translator()('selected')} · ${sheetStateLabel(this.sheetState, this.locale)}`);
    handle?.setAttribute('aria-expanded', String(this.sheetState === 'expanded'));
    const sheetState = this.root.querySelector<HTMLElement>('[data-bind="sheet-state"]');
    if (sheetState) sheetState.textContent = sheetStateLabel(this.sheetState, this.locale);
    const supplyToggle = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-supply"]');
    if (supplyToggle) {
      supplyToggle.setAttribute('aria-pressed', String(this.supplyOverlay));
      supplyToggle.title = this.translator()(this.supplyOverlay ? 'supplyOn' : 'supplyOff');
    }
    this.updateNavigation();
    if (this.tutorial) this.refreshTutorial();
    this.renderToast();
    this.localizeReferences();
  }

  private localizeReferences(): void {
    if (this.state && this.screen === 'game' && !this.root.querySelector('.replay-view, .live-ai-view')) localizeHumanReferences(this.root,humanNames(this.state,this.locale));
  }

  private updateNavigation(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((button) => {
      const active = button.dataset.nav === this.navMode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
      button.setAttribute('aria-pressed', String(active));
    });
  }

  private updateHud(): void {
    if (!this.state) return;
    const t = this.translator();
    this.renderUpperOverlay();
    const population = populationLocationTotals(this.state);
    const forecast = this.queryEndTurnForecast();
    this.updateResourceAccordion(forecast);
    const forecastPower = forecast.electricity;
    const powerHud = powerHudViewModel(forecastPower, this.locale);
    const horde = this.state.horde;
    const warningType = horde.warningType;
    const finalHordeVisible = warningType === 'final' || horde.finalHordeStatus !== 'notStarted';
    const warningLabel = finalHordeVisible ? this.translator()('finalHordeWarning') : this.translator()('horde');
    const warnedDirections = warningType === 'none' ? [] : horde.warningDirections;
    const nextWave = hordeWaveForIndex(this.state.config, horde.nextWaveIndex);
    const finalTurn = finalWaveTurn(this.state.config);
    const nextWaveLabel = horde.nextWaveIndex === null ? '—' : String(horde.nextWaveIndex);
    const directionCount = nextWave ? String(nextWave.directionCount) : '—';
    const directionsLabel = warnedDirections.length > 0
      ? warnedDirections.map((direction) => formatDirection(direction, this.locale)).join(' / ')
      : '—';
    const scheduledSpawnTurn = horde.nextSpawnTurn ?? hordeWaveSpawnTurn(nextWave);
    const composition = hordeCompositionLabel(nextWave, this.locale, this.state.config);
    const publicWave = hordePublicCounts(horde, horde.nextWaveIndex);
    const hasPublicWaveCounts = publicWave.directionCount > 0
      || publicWave.baseWaveUnitCount > 0
      || publicWave.committedWaveUnitCount > 0
      || publicWave.spawnedSoFar > 0
      || publicWave.pendingCount > 0;
    const publicDirections = publicWave.directions.length > 0 ? publicWave.directions : warnedDirections;
    const publicDirectionCount = publicWave.directionCount > 0 ? publicWave.directionCount : (nextWave?.directionCount ?? 0);
    const remainingTurns = warningType === 'none' && !finalHordeVisible && scheduledSpawnTurn !== null
      ? Math.max(0, scheduledSpawnTurn - this.state.turn)
      : horde.turnsRemaining;
    const phaseIndicator = phaseIndicatorViewModel(this.state.phase, this.locale);
    const phaseDot = this.root.querySelector<HTMLElement>('[data-bind="phase"]');
    if (phaseDot) {
      phaseDot.dataset.phase = phaseIndicator.phase;
      phaseDot.textContent = '';
    }
    const phaseLabel = this.root.querySelector<HTMLElement>('[data-bind="phase-label"]');
    if (phaseLabel) {
      phaseLabel.textContent = phaseIndicator.shortLabel;
      phaseLabel.title = phaseIndicator.label;
    }
    const bindings: Record<string, string> = {
      turn: String(this.state.turn),
      'turn-label': t('turn'),
      population: String(population.total),
      food: String(this.state.resources.food),
      civilianGoods: String(this.state.resources.civilianGoods),
      militaryGoods: String(this.state.resources.militaryGoods),
      fuel: String(this.state.resources.fuel),
      electricity: powerHud.display,
      power: powerHud.display,
      'horde-warning': warningLabel,
      'horde-status': hordeStatusLabel(horde.finalHordeStatus, this.locale),
      'horde-wave-index': nextWaveLabel,
      'horde-direction-count': publicDirectionCount > 0 ? String(publicDirectionCount) : directionCount,
      'horde-directions': publicDirections.length > 0
        ? publicDirections.map((direction) => formatDirection(direction, this.locale)).join(' / ')
        : directionsLabel,
      'horde-composition': composition,
      'horde-final': nextWave?.final || finalHordeVisible && horde.nextWaveIndex === null ? t('finalWave') : '—',
      'horde-remaining': String(remainingTurns),
      'horde-spawn-turn': scheduledSpawnTurn === null ? '—' : String(scheduledSpawnTurn),
      'horde-base-count': hasPublicWaveCounts ? String(publicWave.baseWaveUnitCount) : '—',
      'horde-committed-count': hasPublicWaveCounts ? String(publicWave.committedWaveUnitCount) : '—',
      'horde-spawned-count': hasPublicWaveCounts ? String(publicWave.spawnedSoFar) : '—',
      'horde-pending-count': hasPublicWaveCounts ? String(publicWave.pendingCount) : '—',
      'healthy-civilians': String(population.healthyCivilians),
      infected: String(population.infected),
      'save-status': this.saveStatusLabel(),
    };
    for (const [key, value] of Object.entries(bindings)) {
      const element = this.root.querySelector<HTMLElement>(`[data-bind="${key}"]`);
      if (element) element.textContent = value;
    }
    const hordeCard = this.root.querySelector<HTMLElement>('[data-bind="horde-card"]');
    if (hordeCard) hordeCard.dataset.hordeState = finalHordeVisible ? 'final' : warningType;
    const crisis = this.queryDisplayCrisis();
    const progress = this.root.querySelector<HTMLElement>('[data-bind="victory-progress"]');
    if (progress) {
      progress.innerHTML = renderVictoryProgress(this.state, this.locale);
    }
    const powerElement = this.root.querySelector<HTMLElement>('[data-resource="electricity"]');
    if (powerElement) {
      powerElement.title = powerHud.tooltip;
      powerElement.setAttribute('aria-label', powerHud.accessibleName);
      powerElement.classList.toggle('is-shortage', powerHud.isShortage);
      powerElement.dataset.powerState = powerHud.isShortage ? 'shortage' : 'ok';
    }
    const fuelElement = this.root.querySelector<HTMLElement>('.fuel-pill');
    if (fuelElement) {
      const fuel = forecast.fuel;
      fuelElement.title = `${t('fuelForecast')}: ${t('currentFuel')} ${fuel.turnStartFuel} · ${t('powerFuelDemand')} ${fuel.projectedPowerFuelDemand} · ${t('unitRefillDemand')} ${fuel.projectedUnitRefillDemand} · ${t('projectedEndingFuel')} ${fuel.projectedEndingFuel}`;
      fuelElement.setAttribute('aria-label', `${t('fuel')}: ${fuel.turnStartFuel}. ${t('totalFuelDemand')}: ${fuel.projectedTotalFuelDemand}. ${t('projectedEndingFuel')}: ${fuel.projectedEndingFuel}`);
    }
    this.renderSituationStrip(crisis, remainingTurns);
    this.refreshSaveStatusUi();
    this.root.querySelectorAll<HTMLElement>('[data-overlay]').forEach(button => button.setAttribute('aria-expanded', String(button.dataset.overlay === this.upperOverlay)));
    this.root.querySelector<HTMLElement>('[data-bind="power"]')?.setAttribute('aria-label', powerHud.accessibleName);
  }

  private closeUpperOverlay(): void {
    if (!this.upperOverlay && !this.resourceAccordion) return;
    this.upperOverlay = null; this.resourceAccordion = null;
    this.updateHud();
    if (this.tutorial) this.refreshTutorial();
  }

  private renderUpperOverlay(): void {
    const mount = this.root.querySelector<HTMLElement>('[data-upper-overlay]');
    if (!mount || !this.state) return;
    const t = this.translator(), ja = this.locale === 'ja';
    mount.hidden = !this.upperOverlay;
    if (!this.upperOverlay) { mount.innerHTML = ''; return; }
    if (this.upperOverlay === 'menu') mount.innerHTML = this.tutorial ? tutorialMenu(t, this.tutorial) : `<p role="status">${escapeHtml(this.saveStatusLabel())}</p><button data-action="save">${escapeHtml(t('manualSave'))}</button><button data-action="help">${escapeHtml(t('help'))}</button><button data-action="toggle-language">日本語 / English</button>`;
    if (this.upperOverlay === 'population') {
      const p = populationLocationTotals(this.state);
      mount.innerHTML = `<h3>${t('population')} ${p.total}</h3><dl class="location-grid">${[['cityResidents',p.cityResidents],['productionWorkers',p.productionWorkers],['unitPopulation',p.unitPopulation],['waiting',p.waitingRefugees],['screening',p.screeningRefugees],['approved',p.approvedRefugees],['infected',p.infected],['healthyCivilians',p.healthyCivilians]].map(([key,value])=>`<div><dt>${escapeHtml(t(String(key)))}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
    }
    if (this.upperOverlay === 'horde') mount.innerHTML = renderHordeWarningCard(this.locale).replace('<details ', '<details open ') + `<p>${escapeHtml(t('finalWaveTurn'))} ${finalWaveTurn(this.state.config) ?? '—'}</p><div data-bind="victory-progress"></div>`;
    if (this.upperOverlay === 'more') mount.innerHTML = `<h3>${ja?'その他の状況':'Other situations'}</h3>${this.overflowChips.join('')}`;
  }

  private renderSituationStrip(crisis: CrisisSummaryViewModel, remaining: number | null): void {
    const mount = this.root.querySelector<HTMLElement>('[data-situation-strip]');
    if (!mount || !this.state) return;
    const t = this.translator(), ja = this.locale === 'ja', h = this.state.horde;
    const chip = (label: string, action: string, severity = '', overlay = '') => `<button class="situation-chip ${severity}" data-action="${action}"${overlay ? ` data-overlay="${overlay}"` : ''}>${escapeHtml(label)}</button>`;
    const hordeLabel = h.warningType === 'final' || h.finalHordeStatus !== 'notStarted' ? (ja?'最終襲撃':'Final Horde')
      : h.warningType === 'periodic' ? `${ja?'襲撃警告':'Horde warning'} ${h.warningDirections.length}${ja?'方向':' dirs'} · ${remaining ?? '—'}T`
      : `${ja?'襲撃':'Horde'} T${h.nextSpawnTurn ?? '—'} · ${ja?'あと':'in '}${remaining ?? '—'}`;
    const horde = chip(hordeLabel, 'toggle-upper', h.warningType === 'final' ? 'critical' : h.warningType === 'periodic' ? 'warning' : '', 'horde');
    const chips: Array<{html:string;rank:number}> = [];
    const alert = crisis.alerts[0];
    if (alert) {
      const names = humanNames(this.state,this.locale);
      const subject = alert.entityIds[0] ? (names.get(alert.entityIds[0]) ?? '').replace(/ \(.*\)$/, '') : '';
      const label = `${alert.severity==='critical'?'!':alert.severity==='warning'?'⚠':'i'} ${subject} ${compactCrisisText(alert,this.locale,crisisReasonLabel(alert,this.locale))}${crisis.alerts.length>1?` +${crisis.alerts.length-1}`:''}`;
      chips.push({html:chip(label,'open-crisis',alert.severity),rank:alert.severity==='critical'?0:alert.severity==='warning'?3:4});
    }
    if (this.saveStatus === 'failed') chips.push({html:chip(ja?'保存失敗':'Save failed','save','critical'),rank:1});
    const infection = populationLocationTotals(this.state).infected;
    if (infection > 0) chips.push({html:chip(`${t('infected')} ${infection}`,'toggle-upper','critical','population'),rank:2});
    const final = victoryProgressViewModel(this.state);
    if (h.finalHordeStatus !== 'notStarted' || (final.finalPendingCount > 0 || final.finalMapCount > 0)) chips.push({html:chip(`${ja?'最終 待機':'Final pending '}${final.finalPendingCount} / ${ja?'盤面':'map '}${final.finalMapCount}`, 'toggle-upper','','horde'),rank:5});
    chips.sort((a,b)=>a.rank-b.rank);
    mount.classList.remove('is-condensed','is-fit');
    mount.innerHTML = horde + chips.map(c=>c.html).join('');
    this.overflowChips = [];
    if (mount.scrollWidth > mount.clientWidth && chips.length > 1) {
      const keep = chips[0]!.rank < 5 ? 1 : 0;
      this.overflowChips = chips.slice(keep).map(c=>c.html);
      mount.classList.add('is-condensed');
      mount.innerHTML = horde + chips.slice(0,keep).map(c=>c.html).join('') + chip(ja?`ほか${this.overflowChips.length}件`:`+${this.overflowChips.length} more`,'toggle-upper','','more');
    }
    mount.classList.add('is-fit');
    if (this.upperOverlay === 'more') this.renderUpperOverlay();
  }

  private updateResourceAccordion(forecast: EndTurnForecast): void {
    const accordion = this.root.querySelector<HTMLElement>('[data-resource-accordion]');
    if (!accordion) return;
    const t = this.translator();
    for (const resource of RESOURCE_ACCORDION_KEYS) {
      const button = accordion.querySelector<HTMLButtonElement>(`[data-resource="${resource}"]`);
      const panel = accordion.querySelector<HTMLElement>(`[data-resource-panel="${resource}"]`);
      const shortage = resourceShortageAmount(resource, forecast);
      const open = this.resourceAccordion === resource;
      if (button) {
        button.setAttribute('aria-expanded', String(open));
        button.classList.toggle('is-open', open);
        button.classList.toggle('has-shortage', shortage > 0);
        button.title = shortage > 0 ? `${t('forecastShortage')}: ${shortage}` : t('forecastNormal');
        const warning = button.querySelector<HTMLElement>('[data-resource-warning]');
        if (warning) {
          warning.hidden = shortage <= 0;
          warning.textContent = shortage > 0 ? '!' : '';
        }
      }
      if (panel) {
        panel.hidden = !open;
        if (open) panel.innerHTML = renderResourceAccordionPanel(resource, forecast, this.locale);
      }
    }
  }

  private updateCrisisStrip(summary: CrisisSummaryViewModel): void {
    const mount = this.root.querySelector<HTMLElement>('[data-crisis-mount]');
    if (!mount) return;
    mount.innerHTML = renderCrisisStrip(summary, this.locale);
  }

  private updateBoard(): void {
    if (!this.state || !this.boardScene) return;
    const suppliedTileKeys = this.querySuppliedTileKeys();
    const supplyContext = this.supplyOverlay || Boolean(this.checkpointPlacement) || Boolean(this.constructiblePlacement) || selectionShowsSupplyOverlay(this.state, this.selection);
    const preview = this.checkpointPreview();
    const constructiblePreview = this.constructibleFacilityPreview();
    const previewTarget = this.checkpointPlacement ? this.checkpointPreviewTarget : null;
    const previewSuppliedTileKeys = previewTarget
      ? getSuppliedTileKeys(this.state, { branchId: previewTarget.branchId, checkpointPosition: previewTarget.position })
      : suppliedTileKeys;
    const render: BoardRenderState = {
      state: this.state,
      locale: this.locale,
      selectedPosition: this.selectedPosition(),
      selectedUnitId: this.selection?.kind === 'unit' ? this.selection.id : null,
      selectedZombieId: this.selection?.kind === 'zombie' ? this.selection.id : null,
      legalDestinations: this.selectedUnitLegalMoves(),
      attackTargetIds: this.selectedUnitAttackTargets(),
      artilleryTargetHexes: this.unitActionMode==='attack' && this.selection?.kind==='unit' ? this.legalActions().flatMap(a=>a.type==='AttackHex'&&this.selection?.kind==='unit'&&a.attackerId===this.selection.id?[a.position]:[]) : [],
      artilleryBlastHexes: this.pendingArtilleryTarget && this.selection?.kind==='unit' ? previewArtillery(this.state,findUnit(this.state,this.selection.id)!,this.pendingArtilleryTarget).possibleBlastHexes : [],
      artilleryImpactHexes: this.pendingArtilleryTarget && this.selection?.kind==='unit' ? previewArtillery(this.state,findUnit(this.state,this.selection.id)!,this.pendingArtilleryTarget).possibleImpactHexes.map(i=>i.position) : [],
      pendingPath: this.pendingMove?.path,
      hordeDirections: this.state.horde.warningType === 'none' ? [] : this.state.horde.warningDirections,
      hordeWarningType: this.state.horde.warningType,
      visibilityOverlay: true,
      visionCoverage: this.queryVision(),
      selectedVision: this.selectedVision(),
      supplyOverlay: supplyContext,
      suppliedTileKeys: previewSuppliedTileKeys,
      facilityProduction: this.queryFacilityProduction(),
      checkpointLegalPreviewPositions: preview.legalPositions,
      checkpointInvalidPreviewPositions: preview.invalidPositions,
      blockedZombieIds: preview.blockedZombieIds,
      checkpointPreviewSelected: previewTarget?.position,
      checkpointPreviewMode: this.checkpointPlacement?.mode ?? null,
      constructibleFacilityType: this.constructiblePlacement?.facilityType ?? null,
      constructibleFacilityLegalPreviewPositions: constructiblePreview.legalPositions,
      constructibleFacilityInvalidPreviewPositions: constructiblePreview.invalidPositions,
      constructibleFacilityPreviewSelected: this.constructiblePreviewTarget,
    };
    this.lastBoardRender=render;
    this.boardScene.updateState(render);
  }

  private updateNoiseDebugOverlay(): void {
    if (!IS_DEVELOPMENT_BUILD) return;
    const mount = this.root.querySelector<HTMLElement>('[data-noise-debug-mount]');
    if (!mount || !this.state) return;
    const state = this.state;
    const locale = this.locale;
    void import('./noiseDebug').then(({ renderDevelopmentNoiseDebug }) => {
      if (!mount.isConnected) return;
      const markup = renderDevelopmentNoiseDebug(state, locale);
      mount.innerHTML = markup;
      mount.hidden = markup.length === 0;
    });
  }

  private checkpointPreview(): { legalPositions: HexCoord[]; invalidPositions: HexCoord[]; blockedZombieIds: string[] } {
    // Build is a local action from a selected Domestic road Hex. Only
    // Relocate keeps board-wide legal/invalid candidate markers.
    if (!this.state || !this.checkpointPlacement || this.checkpointPlacement.mode !== 'relocate') {
      return { legalPositions: [], invalidPositions: [], blockedZombieIds: [] };
    }
    const candidates = this.checkpointCandidates();
    const legalPositions = candidates.filter((candidate) => candidate.legal).map((candidate) => ({ ...candidate.position }));
    const invalidPositions = candidates.filter((candidate) => !candidate.legal).map((candidate) => ({ ...candidate.position }));
    const visible = this.queryVisibleTileKeys();
    const blockedZombieIds = this.checkpointPreviewTarget
      ? getBlockingZombiesForCheckpoint(
        this.state,
        this.checkpointPreviewTarget.branchId,
        this.checkpointPreviewTarget.position,
      )
        .filter((zombie) => visible.has(hexKey(zombie.position)))
        .map((zombie) => zombie.id)
      : [];
    return { legalPositions, invalidPositions, blockedZombieIds };
  }

  private constructibleFacilityCandidates(
    facilityType = this.constructiblePlacement?.facilityType,
  ): ConstructibleFacilityPositionCandidate[] {
    if (!this.engine || !facilityType) return [];
    try {
      return this.queryConstructibleFacilityPositionCandidates(facilityType)
        .map((candidate) => ({ ...candidate, position: { ...candidate.position } }));
    } catch {
      return [];
    }
  }

  private constructibleFacilityPreview(): { legalPositions: HexCoord[]; invalidPositions: HexCoord[] } {
    if (!this.constructiblePlacement) return { legalPositions: [], invalidPositions: [] };
    const candidates = this.constructibleFacilityCandidates();
    return {
      legalPositions: candidates.filter((candidate) => candidate.legal).map((candidate) => ({ ...candidate.position })),
      invalidPositions: candidates.filter((candidate) => !candidate.legal).map((candidate) => ({ ...candidate.position })),
    };
  }

  private selectedVision(): BoardVisionSelection | null {
    if (!this.state || !this.selection) return null;
    const selected = this.selection;
    const selection = (
      origin: HexCoord,
      radius: number,
      visionMode: BoardVisionSelection['visionMode'],
      terrainLosBlocking: boolean,
    ): BoardVisionSelection | null => {
      if (!Number.isFinite(radius) || radius <= 0) return null;
      // These sets are produced by Core.  In particular, the UI does not
      // recreate a radius ring or trace hexLine for Ground LOS.
      const ground = visionMode === 'ground'
        ? getGroundVisionCoverageFrom(this.state!, origin, radius)
        : null;
      const aerial = ground ? null : getAerialVisibleTileKeys(this.state!, origin, radius);
      const visibleTileKeys = ground?.visible ?? aerial!;
      const potentialTileKeys = ground?.potential ?? aerial!;
      const blockedTileKeys = ground?.blocked ?? new Set<string>();
      return {
        origin: { ...origin },
        radius: Math.max(0, Math.trunc(radius)),
        visionMode,
        terrainLosBlocking,
        visibleTileKeys,
        potentialTileKeys,
        blockedTileKeys,
      };
    };
    if (selected.kind === 'unit') {
      const unit = findUnit(this.state, selected.id);
      return unit && unit.isPlayerUnit
        ? selection(unit.position, unit.vision, unit.flightState==='airborne'?'aerial':'ground', unit.flightState!=='airborne')
        : null;
    }
    if (selected.kind === 'facility') {
      const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
      if (!facility || facility.owner !== 'player' || facility.status === 'ruined') return null;
      const publicFacility = this.queryPublicFacility(facility.id);
      const visionMode = publicFacility?.visionMode ?? (facility.type === 'civilianDroneBase' ? 'aerial' : 'ground');
      const terrainLosBlocking = publicFacility?.terrainLosBlocking ?? visionMode === 'ground';
      const radius = publicFacility?.vision ?? (facility.type === 'capital'
        ? this.state.config.vision.capital
        : facility.type === 'civilianDroneBase'
          ? facility.workers * 2
          : this.state.config.vision.ownedFacility);
      return selection(facility.position, radius, visionMode, terrainLosBlocking);
    }
    if (selected.kind === 'road' || selected.kind === 'hex' || selected.kind === 'zombie') return null;
    const checkpoint = this.state.checkpoints.find((candidate) => candidate.id === selected.id);
    const publicCheckpoint = checkpoint ? this.queryPublicCheckpoint(checkpoint.id) : undefined;
    return checkpoint?.status === 'operational'
      ? selection(checkpoint.position, publicCheckpoint?.vision ?? 0, 'ground', true)
      : null;
  }

  private selectedPosition(): HexCoord | null {
    if (!this.state || !this.selection) return null;
    const selected = this.selection;
    if (selected.kind === 'unit') return findUnit(this.state, selected.id)?.position ?? null;
    if (selected.kind === 'facility') return this.state.facilities.find((facility) => facility.id === selected.id)?.position ?? null;
    if (selected.kind === 'road' || selected.kind === 'hex') return { ...selected.position };
    if (selected.kind === 'zombie') return findUnit(this.state, selected.id)?.position ?? null;
    return this.state.checkpoints.find((checkpoint) => checkpoint.id === selected.id)?.position ?? null;
  }

  private legalActions(): GameAction[] {
    try {
      const listed = this.query()?.getLegalActions?.();
      return listed ? [...listed] : this.engine?.getLegalActions() ?? [];
    } catch {
      return [];
    }
  }

  private checkpointCandidates(placement = this.checkpointPlacement): CheckpointPositionCandidate[] {
    if (!this.engine || !placement) return [];
    try {
      const actionType = placement.mode === 'build' ? 'BuildCheckpoint' : 'RelocateCheckpoint';
      return this.queryCheckpointPositionCandidates()
        .filter((candidate) => candidate.actionType === actionType)
        .filter((candidate) => !placement.branchId || candidate.branchId === placement.branchId)
        .filter((candidate) => placement.mode !== 'relocate' || candidate.checkpointId === placement.checkpointId)
        .map((candidate) => ({ ...candidate, position: { ...candidate.position } }));
    } catch {
      return [];
    }
  }

  /** Return every Core candidate for a branch, preserving Build/Relocate pairs. */
  private checkpointCandidatesForBranch(branchId: RoadBranchId): CheckpointPositionCandidate[] {
    if (!this.engine) return [];
    try {
      return this.queryCheckpointPositionCandidates()
        .filter((candidate) => candidate.branchId === branchId)
        .map((candidate) => ({ ...candidate, position: { ...candidate.position } }));
    } catch {
      return [];
    }
  }

  /**
   * Resolve the one BuildCheckpoint candidate represented by a selected road
   * Hex. Candidate legality and its reason are owned by Core; this helper only
   * narrows the already-returned candidate list to the selected tile.
   */
  private checkpointBuildCandidateAt(position: HexCoord): CheckpointPositionCandidate | null {
    if (!this.engine || !this.state) return null;
    const branchId = roadBranchForPosition(this.state, position);
    if (!branchId) return null;
    try {
      const candidate = this.queryCheckpointPositionCandidates().find((entry) =>
        entry.actionType === 'BuildCheckpoint' && entry.branchId === branchId && samePosition(entry.position, position),
      );
      return candidate ? { ...candidate, position: { ...candidate.position } } : null;
    } catch {
      return null;
    }
  }

  private selectedUnitLegalMoves(): HexCoord[] {
    if (this.unitActionMode !== 'move' || !this.selection || this.selection.kind !== 'unit') return [];
    return this.selectedUnitLegalMovesRaw();
  }

  private selectedUnitLegalMovesRaw(): HexCoord[] {
    if (!this.selection || this.selection.kind !== 'unit') return [];
    const unitActions = this.query()?.getLegalActionsForUnit?.(this.selection.id);
    return unitActions
      ? legalMoveDestinations([...unitActions], this.selection.id)
      : legalMoveDestinations(this.legalActions(), this.selection.id);
  }

  private selectedUnitAttackTargets(): string[] {
    if (this.unitActionMode !== 'attack' || !this.selection || this.selection.kind !== 'unit') return [];
    return this.selectedUnitAttackTargetsRaw();
  }

  private selectedUnitAttackTargetsRaw(): string[] {
    if (!this.selection || this.selection.kind !== 'unit') return [];
    const unitActions = this.query()?.getLegalActionsForUnit?.(this.selection.id);
    return unitActions
      ? legalAttackTargets([...unitActions], this.selection.id)
      : legalAttackTargets(this.legalActions(), this.selection.id);
  }

  private enterUnitActionMode(mode: Exclude<UnitActionMode, null>): void {
    if (this.selection?.kind !== 'unit') return;
    const availability = unitActionAvailability(this.legalActions(), this.selection.id);
    if (!availability[mode]) return;
    this.unitActionMode = mode;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.updateView();
  }

  private clearUnitSelection(): void {
    this.sheetState = 'collapsed';
    this.selection = null;
    this.checkpointPlacementMessage = null;
    this.unitActionMode = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.updateView();
  }

  private leaveUnitActionMode(): void {
    if (this.selection?.kind !== 'unit') return;
    this.unitActionMode = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.updateView();
  }

  private cancelUnitTarget(): void {
    if (this.selection?.kind !== 'unit') return;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.updateView();
  }

  private cancelUnitInteractionLevel(): void {
    if (this.constructiblePlacement) {
      this.constructiblePlacement = null;
      this.constructiblePreviewTarget = null;
      this.constructiblePlacementMessage = null;
      this.updateView();
      return;
    }
    if (this.checkpointPlacement) return;
    switch (unitInteractionCancelStep(this.unitActionMode, Boolean(this.pendingMove || this.pendingAttackTargetId || this.pendingArtilleryTarget), Boolean(this.selection))) {
      case 'target': this.cancelUnitTarget(); break;
      case 'mode': this.leaveUnitActionMode(); break;
      case 'selection': this.sheetState = 'collapsed'; this.selection = null; this.checkpointPlacementMessage = null; this.updateView(); break;
      default: break;
    }
  }

  private unitContextAnchorPosition(): HexCoord | null {
    if (!this.state || this.selection?.kind !== 'unit') return null;
    if (this.pendingArtilleryTarget) return this.pendingArtilleryTarget;
    if (this.pendingMove) return this.pendingMove.destination;
    if (this.pendingAttackTargetId) {
      return this.state.units.find((unit) => unit.id === this.pendingAttackTargetId)?.position ?? null;
    }
    return findUnit(this.state, this.selection.id)?.position ?? null;
  }

  private renderUnitContextUi(): void {
    const layer = this.root.querySelector<HTMLElement>('[data-unit-context-layer]');
    if (!layer) return;
    layer.innerHTML = '';
    if(this.droneTargetFacilityId){layer.innerHTML=`<div class="unit-mode-indicator" data-unit-context-ui role="status" style="top:60px"><strong>${this.translator()('selectDroneTarget')}</strong><button class="secondary-button" data-action="drone-cancel">${this.translator()('cancel')}</button></div>`;return;}
    if (!this.state || this.navMode !== 'map' || this.selection?.kind !== 'unit') return;
    const unit = findUnit(this.state, this.selection.id);
    if (!unit?.isPlayerUnit) return;
    const t = this.translator();

    if (this.pendingMove || this.pendingAttackTargetId || this.pendingArtilleryTarget) {
      const confirmAction = this.pendingMove ? 'confirm-move' : 'confirm-attack';
      const confirmLabel = this.pendingMove ? t('confirmMove') : t('confirmAttack');
      const publicUnit = this.queryPublicUnit(unit.id);
      const attackPreview = this.pendingAttackTargetId
        ? publicUnit?.attackPreviews.find((candidate) => candidate.targetUnitId === this.pendingAttackTargetId)
        : undefined;
      const movePreview = this.pendingMove
        ? previewMove(this.state, unit.id, this.pendingMove.destination)
        : undefined;
      const detail = this.pendingArtilleryTarget ? renderArtilleryPreview(previewArtillery(this.state,unit,this.pendingArtilleryTarget),this.locale) : attackPreview
        ? renderAttackPreview(attackPreview, this.locale, publicUnit?.attack)
        : movePreview
          ? `<div class="move-preview-detail" data-move-mode="${movePreview.movementMode}"><strong>${escapeHtml(t(movePreview.movementMode === 'emergency' ? 'emergencyMovement' : 'normalMovement'))}</strong><span>${escapeHtml(t('effectiveMovementCost'))} ${movePreview.effectiveMovementCost}</span><span>${escapeHtml(t('fuelCost'))} ${movePreview.fuelCost} · ${escapeHtml(t('fuelAfterMove'))} ${movePreview.projectedFuelAfterMove}</span>${movePreview.overruns?`<span>HP ${movePreview.projectedHpAfterMove} · ${escapeHtml(movePreview.arrivalReason ?? '')}</span><span>${movePreview.overruns.map(o=>`${escapeHtml(o.targetId)} −${o.impactDamage+o.gasDamage} HP${o.wouldExecute?'':' (stop)'}`).join(' · ')}</span>${movePreview.cargoDeathRisk?'<strong class="warning-text">Cargo: Gas chain risk</strong>':''}`:''}</div>`
          : '';
      layer.innerHTML = `<div class="unit-target-confirm" data-unit-context-ui role="group" aria-label="${escapeHtml(confirmLabel)}"><button type="button" class="unit-context-button unit-context-cancel" data-action="unit-target-cancel" data-unit-action="cancel" aria-label="${escapeHtml(t('cancelTarget'))}"><span aria-hidden="true">×</span><small>${escapeHtml(t('cancel'))}</small></button>${detail}<button type="button" class="unit-context-button unit-context-confirm" data-action="${confirmAction}" data-unit-action="confirm" aria-label="${escapeHtml(confirmLabel)}"><span aria-hidden="true">✓</span><small>${escapeHtml(confirmLabel)}</small></button></div>`;
      this.positionUnitContextUi();
      return;
    }

    if (this.unitActionMode) {
      const label = this.unitActionMode === 'move' ? t('moveMode') : t('attackMode');
      layer.innerHTML = `<div class="unit-mode-indicator" data-unit-context-ui role="status"><strong>${escapeHtml(label)}</strong><button type="button" class="unit-context-button unit-context-cancel" data-action="unit-mode-cancel" aria-label="${escapeHtml(t('cancelActionMode'))}">×</button></div>`;
      this.positionUnitContextUi();
      return;
    }

    const modeAction=this.legalActions().find(a=>a.type==='ChangeUnitMode'&&a.unitId===unit.id);
    const modeButton=unit.type==='fieldArtillery'?`<button type="button" class="unit-context-button" data-action="change-artillery-mode" data-mode="${unit.mode==='packed'?'deployed':'packed'}" ${modeAction?'':'disabled'}>${unit.mode==='packed'?(this.locale==='ja'?'展開':'Deploy'):(this.locale==='ja'?'梱包':'Pack')}</button>`:'';
    const availability = unitActionAvailability(this.legalActions(), unit.id);
    layer.innerHTML = `<div class="unit-action-menu" data-unit-context-ui role="toolbar" aria-label="${escapeHtml(t('unitActions'))}">${modeButton}<button type="button" class="unit-context-button" data-action="unit-mode-move" data-unit-action="move" ${availability.move ? '' : 'disabled'}><span aria-hidden="true">⇢</span><small>${escapeHtml(t('move'))}</small></button><button type="button" class="unit-context-button" data-action="unit-mode-attack" data-unit-action="attack" ${availability.attack ? '' : 'disabled'}><span aria-hidden="true">⌖</span><small>${escapeHtml(t('attack'))}</small></button><button type="button" class="unit-context-button" data-action="unit-wait" data-unit-action="wait" ${availability.wait ? '' : 'disabled'}><span aria-hidden="true">Ⅱ</span><small>${escapeHtml(t('wait'))}</small></button><button type="button" class="unit-context-button unit-context-close" data-action="unit-clear-selection" aria-label="${escapeHtml(t('clearSelection'))}">×</button></div>`;
    this.positionUnitContextUi();
  }

  private positionUnitContextUi(): void {
    const context = this.root.querySelector<HTMLElement>('[data-unit-context-ui]');
    const region = this.root.querySelector<HTMLElement>('.board-region');
    const position = this.unitContextAnchorPosition();
    if (!context || !region || !position || !this.boardScene) return;
    const anchor = this.boardScene.projectHexToScreen(position);
    if (!anchor) return;
    const band = this.tutorial && region.querySelector<HTMLElement>('.tutorial-band');
    const top = band ? band.getBoundingClientRect().bottom - region.getBoundingClientRect().top + 8 : 60;
    context.style.setProperty('--context-detail-height', `${Math.max(44, region.clientHeight - top - 16)}px`);
    const size = this.tutorial ? context.getBoundingClientRect() : { width: context.offsetWidth, height: context.offsetHeight };
    const placement = placeBoardContextUi(
      anchor,
      { width: region.clientWidth, height: region.clientHeight },
      size,
    );
    context.style.left = `${placement.left + size.width / 2}px`;
    placement.top = Math.max(top, placement.top);
    context.style.top = context.classList.contains('unit-mode-indicator')
      ? `${placement.top}px`
      : `${placement.top + size.height / 2}px`;
    context.dataset.vertical = placement.vertical;
  }

  private onTileTap(position: HexCoord): void {
    if(this.turnPlayback.active)return;
    if (!this.state || !this.engine) return;
    this.closeUpperOverlay();
    if (this.droneTargetFacilityId) { this.showAviationPreview({type:'LaunchMilitaryDrone',facilityId:this.droneTargetFacilityId,target:position}); return; }
    if (this.constructiblePlacement) {
      const candidate = this.constructibleFacilityCandidates().find((entry) => samePosition(entry.position, position));
      if (!candidate) return;
      this.constructiblePreviewTarget = { ...candidate.position };
      if (!candidate.legal) {
        this.constructiblePlacementMessage = localizeActionError(candidate.reasonCode ?? undefined, this.locale);
        this.updateView();
        return;
      }
      if (this.apply({ type: 'BuildConstructibleFacility', facilityType: candidate.facilityType, position: { ...candidate.position } })) {
        this.constructiblePlacement = null;
        this.constructiblePreviewTarget = null;
        this.constructiblePlacementMessage = null;
        this.supplyOverlay = true;
        this.updateView();
      }
      return;
    }
    if (this.checkpointPlacement) {
      const candidate = this.checkpointCandidates().find((entry) => samePosition(entry.position, position));
      if (!candidate) return;
      this.checkpointPreviewTarget = { branchId: candidate.branchId, position: { ...candidate.position } };
      if (!candidate.legal) {
        this.checkpointPlacementMessage = localizeActionError(candidate.reasonCode ?? undefined, this.locale) + (candidate.reasonCode === 'checkpoint_route_not_visible' ? ` ${candidate.routeVisibility?.missingVisibleHexes.map(p => `(${p.q},${p.r})`).join(' ') ?? ''}` : '');
        this.updateView();
        return;
      }
      if (this.apply(actionForCheckpointCandidate(candidate))) {
        this.checkpointPlacement = null;
        this.checkpointPreviewTarget = null;
        this.checkpointPlacementMessage = null;
        this.supplyOverlay = true;
        this.updateView();
      }
      return;
    }
    if (this.navMode === 'domestic') {
      this.selection = resolveTileSelection(this.state, position, 'map');
      this.onNav('map');
      return;
    }

    if (this.selection?.kind === 'unit') {
      const selected = findUnit(this.state, this.selection.id);
      if (selected && samePosition(selected.position, position) && (this.unitActionMode || this.pendingMove || this.pendingAttackTargetId || this.pendingArtilleryTarget)) {
        this.cancelUnitInteractionLevel();
        return;
      }

      if (this.unitActionMode === 'attack') {
        const artillery = this.legalActions().find(a=>a.type==='AttackHex'&&this.selection?.kind==='unit'&&a.attackerId===this.selection.id&&samePosition(a.position,position));
        if(artillery && artillery.type==='AttackHex') { this.pendingArtilleryTarget={...position}; this.pendingAttackTargetId=null;this.pendingMove=null;this.updateView();return; }

        const targetIds = this.selectedUnitAttackTargetsRaw();
        const target = this.state.units.find((candidate) =>
          targetIds.includes(candidate.id) && candidate.actionState !== 'destroyed' && samePosition(candidate.position, position));
        if (target) {
          this.pendingAttackTargetId = target.id;
          this.pendingMove = null;
          this.updateView();
          return;
        }
        if (this.pendingAttackTargetId) this.cancelUnitTarget();
        else this.leaveUnitActionMode();
        return;
      }

      if (this.unitActionMode === 'move') {
        const move = this.selectedUnitLegalMovesRaw().find((candidate) => samePosition(candidate, position));
        if (move) {
          this.pendingMove = this.preview(this.selection.id, move);
          this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
          this.sheetState = 'standard';
          this.updateView();
          return;
        }
        if (this.pendingMove) this.cancelUnitTarget();
        else this.leaveUnitActionMode();
        return;
      }
    }

    const previous = this.selectedPosition();
    this.selection = previous && samePosition(previous, position)
      ? nextPrincipalTarget(this.state, position, this.selection)
      : resolveTileSelection(this.state, position, 'map');
    this.sheetState = this.selection ? 'standard' : 'collapsed';
    this.checkpointPlacementMessage = null;
    this.unitActionMode = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.updateView();
  }

  private preview(unitId: string, destination: HexCoord): MovePreview {
    const unit = this.state ? findUnit(this.state, unitId) : undefined;
    if (!unit) return { path: [destination], destination, interceptionRisk: 'unknown' };
    let result: unknown;
    try {
      result = this.engine?.previewMove?.(unitId, destination);
    } catch (error) {
      this.showToast(`プレビューを取得できません: ${error instanceof Error ? error.message : String(error)}`);
    }
    return asPreview(result, { unit, destination });
  }

  private confirmMove(): void {
    if (!this.pendingMove || !this.selection || this.selection.kind !== 'unit') return;
    const action: GameAction = { type: 'Move', unitId: this.selection.id, destination: this.pendingMove.destination };
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.unitActionMode = null;
    this.apply(action);
  }

  private confirmAttack(): void {
    if(this.pendingArtilleryTarget){this.confirmArtillery();return;}
    if (!this.pendingAttackTargetId || !this.selection || this.selection.kind !== 'unit') return;
    const action: GameAction = { type: 'Attack', attackerId: this.selection.id, targetId: this.pendingAttackTargetId };
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.pendingMove = null;
    this.unitActionMode = null;
    this.apply(action);
  }

  private confirmArtillery(confirmed = false): void {
    if(!this.state || this.selection?.kind!=='unit' || !this.pendingArtilleryTarget)return;
    const unit=findUnit(this.state,this.selection.id);if(!unit)return;
    const preview=previewArtillery(this.state,unit,this.pendingArtilleryTarget);
    const revision=this.query()?.revision??this.state.nextEventNumber;
    if(preview.friendlyFirePossible && (!confirmed || this.artilleryConfirmationRevision!==revision)) {
      this.dismissModal();this.artilleryConfirmationRevision=revision;
      const ja=this.locale==='ja';
      this.root.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" data-modal="artillery"><section class="modal-card floating-card"><h2>${ja?'砲撃の巻き込み確認':'Confirm artillery friendly fire'}</h2>${renderArtilleryPreview(preview,this.locale)}<p>${ja?'味方と内部人口が死亡する可能性があります。発射しますか？':'Friendly units and internal populations may die. Fire?'}</p><div class="modal-actions"><button class="primary-button" data-action="artillery-fire-confirm">${ja?'危険を承知で発射':'Confirm fire'}</button><button class="ghost-button" data-action="dismiss-modal">${ja?'戻る':'Back'}</button></div></section></div>`);
      return;
    }
    const action:GameAction={type:'AttackHex',attackerId:unit.id,position:{...this.pendingArtilleryTarget}};
    this.dismissModal();this.pendingArtilleryTarget=null;this.unitActionMode=null;this.artilleryConfirmationRevision=null;this.apply(action);
  }

  private waitSelected(): void {
    if (this.selection?.kind !== 'unit') return;
    const unitId = this.selection.id;
    if (this.apply({ type: 'Wait', unitId })) {
      this.selection = null;
      this.unitActionMode = null;
      this.pendingMove = null;
      this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
      this.updateView();
    }
  }

  private endTurn(): void {
    if (!this.state) return;
    if (this.state.gameOver) { this.showStatistics(this.state.result); return; }
    const forecast = this.queryEndTurnForecast();
    const crisis = this.queryCrisisSummary();
    const endTurnRisk = this.queryEndTurnRisk();
    const t = this.translator();
    const projected: Array<[string, number]> = [];
    if (forecast.food.shortage > 0) projected.push([t('food'), forecast.food.shortage]);
    if (forecast.civilianGoods.maintenanceShortage > 0) {
      projected.push([`${t('civilianGoods')} · ${t('maintenanceShortage')}`, forecast.civilianGoods.maintenanceShortage]);
    }
    if (forecast.civilianGoods.productionInputShortage > 0) {
      projected.push([t('productionInputWarning'), forecast.civilianGoods.productionInputShortage]);
    }
    if (forecast.militaryGoods.totalUnfilledRefillDemand > 0) projected.push([t('militaryGoods'), forecast.militaryGoods.totalUnfilledRefillDemand]);
    if (forecast.fuel.generationFuelShortage > 0) {
      projected.push([t('generationFuelWarning'), forecast.fuel.generationFuelShortage]);
    }
    if (forecast.electricity.shortage > 0) projected.push([t('powerShortageWarning'), forecast.electricity.shortage]);
    const airborne=this.state.units.filter(u=>u.flightState==='airborne');
    const aviationNotice=airborne.map(u=>`<p class="${u.currentFuel<=1?'warning-text':'muted'}">${escapeHtml(u.id)} · ${t('fuel')} −1 · ${this.locale==='ja'?'終了時騒音 半径15':'End-turn noise radius15'}${u.currentFuel<=1?` · ${this.locale==='ja'?'緊急着陸の危険':'Emergency landing risk'}`:''}</p>`).join('')+(this.state.militaryDrone?.expiresBeforeTurn===this.state.turn+1?`<p>${this.locale==='ja'?'次ターン開始時に軍用ドローン視界終了':'Military Drone vision expires next turn'}</p>`:'');
    const riskConfirmation = shouldConfirmEndTurn(crisis, endTurnRisk)||airborne.length>0;
    if (riskConfirmation || projected.length > 0) {
      const details = projected
        .map(([resource, amount]) => `<li>${escapeHtml(resource)}: <b>${amount}</b></li>`)
        .join('');
      const overcrowding = forecast.overcrowding;
      const crowdDetails = overcrowding.cities.length > 0
        ? `<p class="muted">${escapeHtml(t('overcrowding'))}: ${escapeHtml(formatPercent(overcrowding.cities.reduce((total, city) => total + city.excess / Math.max(1, city.softCap), 0), this.locale))} · ${escapeHtml(t('additionalFood'))} ${overcrowding.additionalFood} · ${escapeHtml(t('additionalCivilianGoods'))} ${overcrowding.additionalCivilianGoods}</p>`
        : '';
      const riskItems = riskConfirmation
        ? `<section class="end-turn-risk" data-end-turn-risk="true"><h3>${escapeHtml(t('endTurnRisk'))}</h3>${crisis.criticalCount > 0 ? `<p class="warning-text">${escapeHtml(t('criticalAlertCount'))}: ${crisis.criticalCount}</p>` : ''}${endTurnRisk.unitsWithAttackChargesRemaining.length > 0 ? `<p>${escapeHtml(t('attackChargeRemainingUnits'))}: ${endTurnRisk.unitsWithAttackChargesRemaining.length}</p>` : ''}${endTurnRisk.uncontainedInfectedSites.length > 0 ? `<p>${escapeHtml(t('uncontainedInfectedSites'))}: ${endTurnRisk.uncontainedInfectedSites.length}</p>` : ''}${endTurnRisk.forecastGuaranteedDefeat ? `<p class="warning-text">${escapeHtml(t('guaranteedDefeat'))}</p>` : ''}</section>`
        : '';
      const title = riskConfirmation ? t('endTurnConfirmation') : t('shortageWarning');
      const body = riskConfirmation ? t('endTurnRiskBody') : t('shortageWarningBody');
      this.root.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" data-modal="shortage"><section class="modal-card floating-card" aria-labelledby="shortage-heading"><h2 id="shortage-heading">${escapeHtml(title)}</h2><p>${escapeHtml(body)}</p>${riskItems}${aviationNotice}${crowdDetails}${details ? `<ul class="warning-list">${details}</ul>` : ''}<div class="modal-actions"><button class="primary-button" data-action="end-turn-confirm">${escapeHtml(t('proceedAnyway'))}</button><button class="ghost-button" data-action="dismiss-modal">${escapeHtml(t('back'))}</button></div></section></div>`);
      return;
    }
    this.commitEndTurn();
  }

  private commitEndTurn(): void {
    const result = this.apply({ type: 'EndTurn' });
    if (result) {
      this.selection = null;
      this.sheetState = 'collapsed';
      this.unitActionMode = null;
      this.pendingMove = null;
      this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
      this.updateView();
      if (this.state?.gameOver && !this.turnPlayback.active) this.showStatistics(this.state.result);
    }
  }

  private setPowerSupply(element: HTMLElement): void {
    if (!this.state) return;
    const facilityId = element.dataset.facilityId ?? (this.selection?.kind === 'facility' ? this.selection.id : '');
    if (!facilityId) return;
    const enabled = element.dataset.enabled === 'true';
    const requested: Extract<GameAction, { type: 'SetPowerSupply' }> = {
      type: 'SetPowerSupply',
      facilityId,
      enabled,
    };
    const action = actionForPowerSupply(this.legalActions(), facilityId, enabled) ?? requested;
    const reason = actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      this.updateFacilitySupplementalControls();
      return;
    }
    this.apply(action);
  }

  private assignWorkers(): void {
    const selected = this.selection;
    if (!selected || selected.kind !== 'facility' || !this.state) return;
    const input = this.root.querySelector<HTMLInputElement>('[data-worker-number="true"]');
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    if (!input || !facility) return;
    const bounds = workerAssignmentBounds(this.state, facility);
    const workers = clampInteger(input.value, bounds.minimum, bounds.maximum, bounds.current);
    const requested: Extract<GameAction, { type: 'AssignWorkers' }> = {
      type: 'AssignWorkers',
      facilityId: facility.id,
      workers,
    };
    const action = actionForWorkerAssignment(this.legalActions(), facility.id, workers) ?? requested;
    const reason = actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      this.updateWorkerControlReason(reason);
      return;
    }
    this.apply(action);
  }

  private syncWorkerControls(source: HTMLInputElement, commit: boolean): void {
    const selected = this.selection;
    if (!this.state || !selected || selected.kind !== 'facility') return;
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    if (!facility || isCity(facility)) {
      // A city editor is handled by transfer controls; production facilities
      // are the only facilities whose worker controls are rendered here.
      return;
    }
    if (isCity(facility)) return;
    const bounds = workerAssignmentBounds(this.state, facility);
    const workers = clampInteger(source.value, bounds.minimum, bounds.maximum, bounds.current);
    const slider = this.root.querySelector<HTMLInputElement>('[data-worker-slider="true"]');
    const number = this.root.querySelector<HTMLInputElement>('[data-worker-number="true"]');
    if (slider) slider.value = String(workers);
    if (number) number.value = String(workers);
    const output = this.root.querySelector<HTMLOutputElement>('[data-worker-output="true"]');
    if (output) output.textContent = `${workers}/${bounds.maximum}`;
    const action: Extract<GameAction, { type: 'AssignWorkers' }> = { type: 'AssignWorkers', facilityId: facility.id, workers };
    const reason = actionReasonFor(this.state, action, this.locale);
    const button = this.root.querySelector<HTMLButtonElement>('[data-action="assign-workers"]');
    const changed = workers !== facility.workers;
    if (button) {
      button.disabled = !changed || Boolean(reason);
      button.title = reason ?? (changed ? '' : this.translator()('noChangeAction'));
    }
    this.updateWorkerControlReason(reason);
    // In the guided exercise the explicit Update button is part of the instruction.
    const practisingUpdate = this.tutorial?.guide === 'open' && steps[this.tutorial.index] === 'workers';
    if (commit && !reason && !practisingUpdate) this.assignWorkers();
  }

  private updateWorkerControlReason(reason: string | null): void {
    const element = this.root.querySelector<HTMLElement>('[data-worker-reason="true"]');
    if (!element) return;
    element.hidden = !reason;
    element.textContent = reason ?? '';
  }

  private syncTransferControls(source: HTMLInputElement): void {
    if (!this.state) return;
    const from = this.selectedCity();
    if (!from) return;
    const max = Math.max(0, from.workers);
    const people = clampInteger(source.value, 0, max, 0);
    const slider = this.root.querySelector<HTMLInputElement>('[data-transfer-slider="true"]');
    const number = this.root.querySelector<HTMLInputElement>('[data-transfer-number="true"]');
    if (slider) slider.value = String(people);
    if (number) number.value = String(people);
    this.updateTransferPreview();
  }

  private selectedCity(): FacilityState | undefined {
    const selected = this.selection;
    if (!this.state || !selected || selected.kind !== 'facility') return undefined;
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    return facility && isCity(facility) ? facility : undefined;
  }

  private selectedRecruitmentFacility(): FacilityState | undefined {
    const selected = this.selection;
    if (!this.state || selected?.kind !== 'facility') return undefined;
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    if (!facility) return undefined;
    return (['police', 'nationalGuard', 'riotPolice', 'reconTeam', 'ifv', 'fieldArtillery', 'multipurposeHelicopter'] as const).some((unitType) =>
      this.state!.config.units[unitType].recruitmentFacilityTypes.includes(
        facility.type as 'capital' | 'city' | 'armyBase' | 'airBase',
      )) ? facility : undefined;
  }

  private eligibleCities(): FacilityState[] {
    if (!this.state) return [];
    const snapshot = this.state.cityPopulationSnapshot;
    if (snapshot.turn !== this.state.turn) return [];
    const eligible = new Set(snapshot.supply.filter((entry) => entry.eligible).map((entry) => entry.facilityId));
    return this.state.facilities
      .filter((facility) => isCity(facility) && facility.owner === 'player' && facility.status === 'owned' && facility.infected === 0 && eligible.has(facility.id))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  private updateTransferPreview(): void {
    const from = this.selectedCity();
    if (!from || !this.state) return;
    const toInput = this.root.querySelector<HTMLSelectElement>('[data-transfer-target="true"]');
    const number = this.root.querySelector<HTMLInputElement>('[data-transfer-number="true"]');
    const max = Math.max(0, from.workers);
    const people = clampInteger(number?.value, 0, max, 0);
    const toId = toInput?.value ?? '';
    const output = this.root.querySelector<HTMLElement>('[data-transfer-preview="true"]');
    if (!output) return;
    const t = this.translator();
    const peopleOutput = this.root.querySelector<HTMLOutputElement>('[data-transfer-output="true"]');
    if (peopleOutput) peopleOutput.textContent = String(people);
    const forecast = this.queryEndTurnForecast();
    const projection = toId ? projectCityTransfer(this.state, from.id, toId, people, forecast) : null;
    if (!toId) {
      output.innerHTML = `<p class="warning-text">${escapeHtml(t('noTransferTarget'))}</p>`;
      return;
    }
    if (!projection) {
      output.innerHTML = `<p class="warning-text">${escapeHtml(t('invalidAction'))}</p>`;
      return;
    }
    const projectedForecast = projection.forecast;
    const projectedPower = powerHudViewModel(projectedForecast.electricity, this.locale);
    output.innerHTML = `<dl class="transfer-preview-grid"><div><dt>${escapeHtml(t('fromCity'))}</dt><dd>${projection.fromPopulation} → <b>${projection.fromAfter}</b></dd></div><div><dt>${escapeHtml(t('toCity'))}</dt><dd>${projection.toPopulation} → <b>${projection.toAfter}</b></dd></div><div><dt>${escapeHtml(t('projectedOvercrowding'))}</dt><dd>${escapeHtml(formatPercent(projection.overcrowdingRate, this.locale))}</dd></div><div><dt>${escapeHtml(t('additionalFood'))}</dt><dd>${projection.additionalFood}</dd></div><div><dt>${escapeHtml(t('additionalCivilianGoods'))}</dt><dd>${projection.additionalCivilianGoods}</dd></div></dl><section class="forecast-card transfer-forecast"><h4>${escapeHtml(t('endTurnForecast'))}</h4><p class="muted">${escapeHtml(t('food'))}: ${projectedForecast.food.startingStock} → ${projectedForecast.food.endingStock} · ${escapeHtml(t('shortage'))} ${projectedForecast.food.shortage}</p><p class="muted">${escapeHtml(t('civilianGoods'))}: ${projectedForecast.civilianGoods.startingStock} → ${projectedForecast.civilianGoods.endingStock} · ${escapeHtml(t('maintenanceShortage'))} ${projectedForecast.civilianGoods.maintenanceShortage} · ${escapeHtml(t('productionInputShortage'))} ${projectedForecast.civilianGoods.productionInputShortage}</p><p class="muted">${escapeHtml(t('powerHudLabel'))}: ${escapeHtml(projectedPower.display)}</p></section>`;
    const action: Extract<GameAction, { type: 'TransferPopulation' }> = { type: 'TransferPopulation', fromFacilityId: from.id, toFacilityId: toId, people };
    const reason = people <= 0 ? t('noPopulationToTransfer') : actionReasonFor(this.state, action, this.locale);
    const button = this.root.querySelector<HTMLButtonElement>('[data-action="transfer-population"]');
    if (button) {
      button.disabled = Boolean(reason);
      button.title = reason ?? '';
    }
    const reasonElement = this.root.querySelector<HTMLElement>('[data-transfer-reason="true"]');
    if (reasonElement) {
      reasonElement.hidden = !reason;
      reasonElement.textContent = reason ?? '';
    }
  }

  private transferPopulation(): void {
    const from = this.selectedCity();
    if (!from || !this.state) return;
    const to = this.root.querySelector<HTMLSelectElement>('[data-transfer-target="true"]')?.value ?? '';
    const max = Math.max(0, from.workers);
    const people = clampInteger(this.root.querySelector<HTMLInputElement>('[data-transfer-number="true"]')?.value, 0, max, 0);
    const requested: Extract<GameAction, { type: 'TransferPopulation' }> = {
      type: 'TransferPopulation',
      fromFacilityId: from.id,
      toFacilityId: to,
      people,
    };
    const action = actionForPopulationTransfer(this.legalActions(), from.id, to, people) ?? requested;
    const reason = people <= 0 ? this.translator()('noPopulationToTransfer') : actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      this.updateTransferPreview();
      return;
    }
    this.apply(action);
  }

  private setPolicy(branchId: string, policy: CheckpointPolicy): void {
    const requested: Extract<GameAction, { type: 'SetCheckpointPolicy' }> = { type: 'SetCheckpointPolicy', branchId, policy };
    const action = actionForCheckpointPolicy(this.legalActions(), branchId, policy) ?? requested;
    const reason = this.state ? actionReasonFor(this.state, action, this.locale) : this.translator()('invalidAction');
    if (reason) this.showToast(reason);
    else this.apply(action);
  }

  private produce(unitType: HumanUnitType): void {
    const facility = this.selectedRecruitmentFacility();
    const destination = facility?.position;
    const action = facility ? actionForUnitProduction(this.legalActions(), unitType as HumanUnitType, destination) : undefined;
    if (action) {
      this.apply(action);
      return;
    }
    const requested = {
      type: 'ProduceUnit',
      unitType,
      ...(destination ? { destination } : {}),
    } as GameAction;
    const reason = actionReasonFor(this.state!, requested, this.locale) ??
      (unitType === 'police' ? this.translator()('policeRecruitmentRule') : unitType === 'nationalGuard' ? this.translator()('guardRecruitmentRule') : unitType === 'reconTeam' ? this.translator()('reconRecruitmentRule') : this.translator()('riotPoliceRecruitmentRule'));
    this.showToast(reason);
    this.updateRecruitmentReasons();
  }

  private startConstructibleBuild(facilityType: ConstructibleFacilityType): void {
    // Legacy action names remain accepted for integrations, but v1.5 never
    // opens a board-wide placement mode. Build must begin from the selected
    // empty Domestic Hex so Core can validate exactly one coordinate.
    if (this.selection?.kind !== 'hex') {
      this.showToast(this.translator()('domesticBuildHint'));
      return;
    }
    this.buildConstructibleAtSelectedHex(facilityType);
  }

  /** Execute a Constructible build for the currently selected Domestic Hex.
   * The candidate is narrowed to that one position; no board-wide marker or
   * coordinate list is exposed to the Human UI. */
  private buildConstructibleAtSelectedHex(facilityType: string | undefined): void {
    if (!this.state || !this.engine || this.selection?.kind !== 'hex') return;
    const constructibleTypes: readonly ConstructibleFacilityType[] = ['simpleFarm', 'civilianDroneBase', 'temporaryHousing', 'windPowerPlant', 'reliefSupplyCenter'];
    if (!facilityType || !constructibleTypes.includes(facilityType as ConstructibleFacilityType)) return;
    const buildType = facilityType as ConstructibleFacilityType;
    const position = { ...this.selection.position };
    const candidate = this.constructibleFacilityCandidates(buildType).find((entry) => samePosition(entry.position, position));
    const action: Extract<GameAction, { type: 'BuildConstructibleFacility' }> = {
      type: 'BuildConstructibleFacility',
      facilityType: buildType,
      position,
    };
    if (!candidate || !candidate.legal) {
      const reason = candidate?.reasonCode
        ? localizeActionError(candidate.reasonCode, this.locale)
        : localizeActionError('constructible_invalid_terrain', this.locale);
      this.constructiblePlacementMessage = reason;
      this.updateView();
      return;
    }
    const legalAction = this.legalActions().find((entry) => entry.type === 'BuildConstructibleFacility'
      && entry.facilityType === buildType && samePosition(entry.position, position));
    if (!legalAction) {
      this.constructiblePlacementMessage = actionReasonFor(this.state, action, this.locale) ?? this.translator()('invalidAction');
      this.updateView();
      return;
    }
    if (this.apply(legalAction)) {
      this.constructiblePlacementMessage = null;
      this.supplyOverlay = true;
      if (this.state) this.selection = resolveTileSelection(this.state, position, 'domestic');
      this.updateView();
    }
  }

  private executeConstructibleCandidate(element: HTMLElement): void {
    if (!this.state || !this.engine || !this.constructiblePlacement) return;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!Number.isInteger(q) || !Number.isInteger(r)) return;
    const candidate = this.constructibleFacilityCandidates().find((entry) =>
      entry.position.q === q && entry.position.r === r,
    );
    if (!candidate) return;
    this.constructiblePreviewTarget = { ...candidate.position };
    if (!candidate.legal) {
      this.constructiblePlacementMessage = localizeActionError(candidate.reasonCode ?? undefined, this.locale);
      this.updateView();
      return;
    }
    if (this.apply({ type: 'BuildConstructibleFacility', facilityType: candidate.facilityType, position: { ...candidate.position } })) {
      this.constructiblePlacement = null;
      this.constructiblePreviewTarget = null;
      this.constructiblePlacementMessage = null;
      this.supplyOverlay = true;
      this.updateView();
    }
  }

  private buildCheckpoint(): void {
    // v1.4.5 makes Build a local Domestic-mode action. The selected road Hex
    // is matched against the Core candidate list; no UI-side legality checks
    // or board-wide build placement mode are used.
    if (this.selection?.kind === 'road') {
      const position = { ...this.selection.position };
      const candidate = this.checkpointBuildCandidateAt(position);
      const reason = candidate?.reasonCode
        ? localizeActionError(candidate.reasonCode, this.locale)
        : candidate
          ? null
          : localizeActionError('invalid_checkpoint_tile', this.locale);
      if (!candidate || !candidate.legal) {
        this.checkpointPlacementMessage = reason ?? this.translator()('invalidAction');
        this.updateView();
        return;
      }
      if (this.apply(actionForCheckpointCandidate(candidate))) {
        // The newly-created checkpoint now wins Domestic selection priority at
        // the same location, so its sheet is immediately inspectable.
        if (this.state) this.selection = resolveTileSelection(this.state, position, 'domestic');
        this.supplyOverlay = true;
        this.updateView();
      }
      return;
    }
    this.showToast(this.translator()('invalidAction'));
  }

  private startRelocation(): void {
    const selected = this.selection;
    if (!this.state || selected?.kind !== 'checkpoint') {
      this.showToast(this.translator()('unknownOperationalCheckpoint'));
      return;
    }
    const checkpoint = this.state.checkpoints.find((candidate) => candidate.id === selected.id);
    if (!checkpoint || checkpoint.status !== 'operational') {
      this.showToast(this.translator()('unknownOperationalCheckpoint'));
      return;
    }
    const placement: CheckpointPlacement = {
      mode: 'relocate',
      checkpointId: checkpoint.id,
      branchId: checkpoint.branchId ?? checkpoint.direction,
    };
    const candidates = this.checkpointCandidates(placement);
    if (candidates.length === 0) {
      this.showToast(this.checkpointActionReason('relocate', checkpoint.id));
      return;
    }
    this.checkpointPlacement = placement;
    this.checkpointPlacementMessage = null;
    const first = candidates.find((candidate) => candidate.legal) ?? candidates[0]!;
    this.checkpointPreviewTarget = { branchId: first.branchId, position: { ...first.position } };
    this.supplyOverlay = true;
    this.openPanelSection = null;
    this.sheetState = 'expanded';
    this.updateView();
  }

  private checkpointActionReason(mode: 'build' | 'relocate', checkpointId?: string): string {
    const checkpoint = checkpointId && this.state
      ? this.state.checkpoints.find((candidate) => candidate.id === checkpointId)
      : undefined;
    const candidates = this.checkpointCandidates({
      mode,
      checkpointId,
      branchId: checkpoint ? checkpoint.branchId ?? checkpoint.direction : undefined,
    });
    const reasonCode = candidates.find((candidate) => !candidate.legal)?.reasonCode;
    if (reasonCode) return localizeActionError(reasonCode, this.locale);
    return this.translator()('invalidAction');
  }

  private buildCheckpointAt(element: HTMLElement): void {
    if (!this.state) return;
    const branchId = element.dataset.branchId;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!branchId || !Number.isInteger(q) || !Number.isInteger(r)) return;
    const candidate = this.checkpointCandidates().find((entry) =>
      entry.branchId === branchId && entry.position.q === q && entry.position.r === r,
    );
    if (!candidate) return;
    this.checkpointPreviewTarget = { branchId: candidate.branchId, position: { ...candidate.position } };
    if (!candidate.legal) {
      this.checkpointPlacementMessage = localizeActionError(candidate.reasonCode ?? undefined, this.locale);
      this.updateView();
      return;
    }
    if (this.apply(actionForCheckpointCandidate(candidate))) {
      this.checkpointPlacement = null;
      this.checkpointPreviewTarget = null;
      this.checkpointPlacementMessage = null;
      this.supplyOverlay = true;
      this.updateView();
    }
  }

  /** Execute a branch-panel candidate while preserving its Action type. */
  private executeCheckpointCandidate(
    element: HTMLElement,
    actionType: 'BuildCheckpoint' | 'RelocateCheckpoint',
  ): void {
    if (!this.state || !this.engine) return;
    const branchId = element.dataset.branchId;
    const checkpointId = element.dataset.checkpointId;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!branchId || !Number.isInteger(q) || !Number.isInteger(r)) return;
    const candidate = this.checkpointCandidatesForBranch(branchId).find((entry) =>
      entry.actionType === actionType &&
      entry.position.q === q && entry.position.r === r &&
      (actionType !== 'RelocateCheckpoint' || entry.checkpointId === checkpointId),
    );
    if (!candidate) return;
    if (!candidate.legal) {
      this.showToast(localizeActionError(candidate.reasonCode ?? undefined, this.locale));
      return;
    }
    this.apply(actionForCheckpointCandidate(candidate));
  }

  private activateCheckpoint(element: HTMLElement): void {
    if (!this.state) return;
    const branchId = element.dataset.branchId;
    const checkpointId = element.dataset.checkpointId;
    if (!branchId || !checkpointId) return;
    const requested: Extract<GameAction, { type: 'ActivateCheckpoint' }> = {
      type: 'ActivateCheckpoint',
      branchId,
      checkpointId,
    };
    const action = actionForCheckpointActivation(this.legalActions(), branchId, checkpointId) ?? requested;
    const reason = actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      return;
    }
    this.apply(action);
  }

  /** Submit the user-selected Waiting-pool count through the Core validator. */
  private turnAwayRefugees(element: HTMLElement): void {
    if (!this.state || !this.engine) return;
    const checkpointId = element.dataset.checkpointId;
    if (!checkpointId) return;
    const input = [...this.root.querySelectorAll<HTMLInputElement>('[data-turn-away-count]')]
      .find((candidate) => candidate.dataset.checkpointId === checkpointId);
    const count = Math.trunc(numberValue(element.dataset.count ?? input?.value, 0));
    const action: Extract<GameAction, { type: 'TurnAwayCheckpointRefugees' }> = {
      type: 'TurnAwayCheckpointRefugees',
      checkpointId,
      count,
    };
    const reason = actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      const message = this.root.querySelector<HTMLElement>('[data-turn-away-reason="true"]');
      if (message) {
        message.textContent = reason;
        message.hidden = false;
      }
      return;
    }
    if (this.apply(action)) this.updateView();
  }

  /** Decommission is intentionally a Core action; this method only gathers the selected ID. */
  private decommissionFacility(element: HTMLElement): void {
    if (!this.state || !this.engine) return;
    const facilityId = element.dataset.facilityId;
    if (!facilityId) return;
    const action: Extract<GameAction, { type: 'DecommissionConstructibleFacility' }> = {
      type: 'DecommissionConstructibleFacility',
      facilityId,
    };
    const reason = actionReasonFor(this.state, action, this.locale);
    if (reason) {
      this.showToast(reason);
      return;
    }
    if (this.apply(action)) {
      this.selection = null;
      this.supplyOverlay = true;
      this.updateView();
    }
  }

  private relocateCheckpointAt(element: HTMLElement): void {
    if (!this.state || !this.checkpointPlacement?.checkpointId) return;
    const branchId = element.dataset.branchId;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!branchId || !Number.isInteger(q) || !Number.isInteger(r)) return;
    const candidate = this.checkpointCandidates().find((entry) =>
      entry.branchId === branchId && entry.position.q === q && entry.position.r === r,
    );
    if (!candidate) return;
    this.checkpointPreviewTarget = { branchId: candidate.branchId, position: { ...candidate.position } };
    if (!candidate.legal) {
      this.checkpointPlacementMessage = localizeActionError(candidate.reasonCode ?? undefined, this.locale);
      this.updateView();
      return;
    }
    if (this.apply(actionForCheckpointCandidate(candidate))) {
      this.checkpointPlacement = null;
      this.checkpointPreviewTarget = null;
      this.checkpointPlacementMessage = null;
      this.supplyOverlay = true;
      this.updateView();
    }
  }

  private previewCheckpointCandidate(element: HTMLElement): void {
    if (!this.state || !this.checkpointPlacement) return;
    const branchId = element.dataset.branchId;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!branchId || !Number.isInteger(q) || !Number.isInteger(r)) return;
    if (!this.state.map.roadBranches.some((branch) => branch.id === branchId)) return;
    const current = this.checkpointPreviewTarget;
    if (current?.branchId === branchId && current.position.q === q && current.position.r === r) return;
    this.checkpointPreviewTarget = { branchId, position: { q, r } };
    this.setCheckpointPlacementMessage(null);
    this.updateBoard();
  }

  private previewConstructibleCandidate(element: HTMLElement): void {
    if (!this.state || !this.constructiblePlacement) return;
    const q = numberValue(element.dataset.q, NaN);
    const r = numberValue(element.dataset.r, NaN);
    if (!Number.isInteger(q) || !Number.isInteger(r)) return;
    const candidate = this.constructibleFacilityCandidates().find((entry) => entry.position.q === q && entry.position.r === r);
    if (!candidate) return;
    const current = this.constructiblePreviewTarget;
    if (current?.q === q && current.r === r) return;
    this.constructiblePreviewTarget = { q, r };
    this.constructiblePlacementMessage = candidate.legal ? null : localizeActionError(candidate.reasonCode ?? undefined, this.locale);
    const message = this.root.querySelector<HTMLElement>('[data-constructible-inline-message]');
    if (message) {
      message.textContent = this.constructiblePlacementMessage ?? '';
      message.hidden = !this.constructiblePlacementMessage;
    }
    this.updateBoard();
  }

  private updateRecruitmentReasons(): void {
    if (!this.state) return;
    const facility = this.selectedRecruitmentFacility();
    const destination = facility?.position;
    for (const unitType of ['police', 'nationalGuard', 'riotPolice', 'reconTeam'] as const) {
      const actionName = unitType === 'police' ? 'police' : unitType === 'nationalGuard' ? 'guard' : unitType === 'reconTeam' ? 'recon' : 'riot-police';
      const button = this.root.querySelector<HTMLButtonElement>(`[data-action="produce-${actionName}"]`);
      if (!button) continue;
      const requested = { type: 'ProduceUnit', unitType, ...(destination ? { destination } : {}) } as GameAction;
      const reason = !facility
        ? (unitType === 'police' ? this.translator()('policeRecruitmentRule') : unitType === 'nationalGuard' ? this.translator()('guardRecruitmentRule') : unitType === 'reconTeam' ? this.translator()('reconRecruitmentRule') : this.translator()('riotPoliceRecruitmentRule'))
        : actionReasonFor(this.state, requested, this.locale) ?? (unitType === 'police' ? this.translator()('policeRecruitmentRule') : unitType === 'nationalGuard' ? this.translator()('guardRecruitmentRule') : unitType === 'reconTeam' ? this.translator()('reconRecruitmentRule') : this.translator()('riotPoliceRecruitmentRule'));
      const legal = Boolean(facility && actionForUnitProduction(this.legalActions(), unitType as HumanUnitType, destination));
      button.disabled = !legal;
      button.title = legal ? '' : reason;
      const reasonElement = this.root.querySelector<HTMLElement>(`[data-recruitment-reason="${unitType}"]`);
      if (reasonElement) {
        reasonElement.hidden = legal;
        reasonElement.textContent = legal ? '' : reason;
      }
    }
  }

  private apply(action: GameAction): boolean {
    if(this.turnPlayback.active)return false;
    if (!this.engine || !this.state) return false;
    const listed = isLegalAction(this.legalActions(), action);
    const reason = actionReasonFor(this.state, action, this.locale);
    // Legal-action enumeration intentionally stays compact for population
    // controls (it need not list every possible transfer amount). Validate the
    // requested atomic action with the same core validator before submitting.
    if (reason || (!listed && action.type !== 'EndTurn' && action.type !== 'AssignWorkers' && action.type !== 'TransferPopulation' && action.type !== 'TurnAwayCheckpointRefugees' && action.type !== 'DecommissionConstructibleFacility')) {
      this.showToast(reason ?? this.translator()('invalidAction'));
      return false;
    }
    const previousState = this.state;
    const result = this.engine.step(action);
    if (result.error) {
      this.showToast(localizeActionError(result.error.code, this.locale));
      return false;
    }
    this.state = result.state;
    this.invalidateQueryContext();
    this.hasUnsavedChanges = true;
    this.saveStatus = 'none';
    this.checkpointPlacementMessage = null;
    // v1.5.2 keeps one human autosave checkpoint per meaningful boundary:
    // new game, successful EndTurn at the next player turn, and final game
    // over. Other accepted actions remain dirty until that boundary or an
    // explicit Save action.
    if (!this.tutorial && (result.gameOver || (action.type === 'EndTurn' && this.state.phase === 'player'))) this.autosave();
    let preparedBoard:BoardRenderState|null=null;
    const finish = () => {
      this.playbackControls?.remove();this.playbackControls=null;
      for(const child of this.root.children)if(child instanceof HTMLElement)child.inert=false;
      this.notifyImportantEvents(result.events ?? [], previousState);
      if(preparedBoard)this.boardScene?.updateState(preparedBoard);else this.updateView();
      if (this.tutorial && (action.type !== 'EndTurn' || result.state.turn > previousState.turn)) {
        this.refreshTutorial({type:'accepted', action});
      }
      if (result.gameOver && result.result) this.showStatistics(result.result);
      if (this.tutorial && result.gameOver) this.refreshTutorial();
    };
    const presentation=action.type==='EndTurn'?turnPresentation(result.events??[]):null;
    if(presentation&&this.boardScene) {
      // Resolve final UI projections once before playback. Skip must not run
      // economy/legality queries or rebuild every panel on its input handler.
      this.selection=null;this.unitActionMode=null;this.pendingMove=null;this.pendingAttackTargetId=null;this.pendingArtilleryTarget=null;
      this.updateView();preparedBoard=this.lastBoardRender;
      for(const child of this.root.children)if(child instanceof HTMLElement)child.inert=true;
      this.playbackControls=createPlaybackControls(this.root,this.locale==='ja',()=>this.turnPlayback.skip());
      this.playbackControls.hidden=false;
      this.turnPlayback.play(presentation,(visual,presentationEffects)=>{
        const visible=new Set(visual.visibleTileKeys);
        this.boardScene?.updateState({state:presentationState(previousState,result.state,visual),presentationEffects,locale:this.locale,visibilityOverlay:true,
          visionCoverage:{visible,groundVisible:visible,groundPotential:visible,groundBlocked:new Set(),aerialVisible:new Set()},facilityProduction:[],suppliedTileKeys:[]});
      },finish);
    } else finish();
    return true;
  }

  private notifyImportantEvents(events: readonly GameEvent[], previousState: Readonly<GameState>): void {
    const fresh = events
      .map((event) => projectImportantEvent(event))
      .filter((event): event is ImportantEventViewModel => event !== null)
      .filter((event) => !this.notifiedEventIds.has(event.id));
    for (const event of fresh) this.notifiedEventIds.add(event.id);
    const startedSites = new Set(
      fresh
        .filter((event) => event.type === 'site_infection_started')
        .map((event) => importantEventSiteKey(event)),
    );
    const toastEvents = fresh.filter((event) => (
      event.type !== 'site_immediate_infection' ||
      (!startedSites.has(importantEventSiteKey(event)) && siteInfectedBeforeEvent(previousState, event) <= 0)
    ));
    const message = importantEventToastText(toastEvents, this.locale);
    const hordeEvents = events
      .map((event) => projectHordePublicEvent(event))
      .filter((event): event is HordePublicEventViewModel => event !== null)
      .filter((event) => !this.notifiedEventIds.has(event.id));
    for (const event of hordeEvents) this.notifiedEventIds.add(event.id);
    const hordeMessage = hordeEvents.length > 0
      ? formatHordePublicEvent(hordeEvents[hordeEvents.length - 1]!, this.locale)
      : null;
    const alertEvents = events
      .filter((event) => operationalAlertText(event, this.locale) !== null)
      .filter((event) => !this.notifiedEventIds.has(event.id));
    for (const event of alertEvents) this.notifiedEventIds.add(event.id);
    const alertMessage = alertEvents.length > 0
      ? operationalAlertText(alertEvents.some((event) => event.type === 'screamer_scream')
        ? alertEvents.find((event) => event.type === 'screamer_scream')!
        : alertEvents[alertEvents.length - 1]!, this.locale)
      : null;
    const messages = [message, hordeMessage, alertMessage].filter((value): value is string => Boolean(value));
    if (messages.length > 0) this.showToast(messages.join(' · '));
  }

  private focusImportantEvent(element: HTMLElement): void {
    if (!this.state) return;
    const q = Number(element.dataset.q);
    const r = Number(element.dataset.r);
    if (!Number.isSafeInteger(q) || !Number.isSafeInteger(r)) return;
    const position = { q, r };
    this.boardScene?.focusHex(position);
    const siteKind = element.dataset.siteKind;
    const siteId = element.dataset.siteId;
    if (siteKind === 'facility' && siteId && this.state.facilities.some((facility) => facility.id === siteId)) {
      this.selection = { kind: 'facility', id: siteId };
    } else if (siteKind === 'checkpoint' && siteId && this.state.checkpoints.some((checkpoint) => checkpoint.id === siteId)) {
      this.selection = { kind: 'checkpoint', id: siteId };
    } else {
      this.selection = null;
    }
    this.navMode = 'map';
    this.unitActionMode = null;
    this.pendingMove = null;
    this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
    this.sheetState = 'standard';
    this.updateView();
  }

  private saveStatusLabel(): string {
    const t = this.translator();
    if (this.tutorial) return t('tutorial.notSaved');
    const turn = this.lastSavedTurn === null ? '' : ` · ${t('lastSavedTurn')} ${this.lastSavedTurn}`;
    if (this.saveStatus === 'saving') return `${t('saving')}${turn}`;
    if (this.saveStatus === 'failed') return `${t('saveFailed')}${turn}`;
    if (this.hasUnsavedChanges) return `${t('unsavedChanges')}${turn}`;
    if (this.lastSavedTurn !== null) return `${t('saveStatusSaved')}${turn}`;
    return '';
  }

  private refreshSaveStatusUi(): void {
    const label = this.saveStatusLabel();
    this.root.querySelectorAll<HTMLElement>('[data-bind="save-status"], [data-bind="save-modal-status"], [data-terminal-save-status]')
      .forEach(status => { status.textContent = label; });
    // Loading renders before autosave. Save transitions must also update the
    // menu without requiring another gameplay action or a full view refresh.
    const menu = this.root.querySelector<HTMLElement>('.more-menu');
    if (menu) {
      menu.dataset.pending = String(!this.tutorial && (this.saveStatus === 'saving' || this.hasUnsavedChanges));
      menu.setAttribute('aria-label', `${this.locale === 'ja' ? 'メニュー' : 'Menu'} · ${label}`);
    }
    if (this.upperOverlay === 'menu') {
      const menuStatus = this.root.querySelector<HTMLElement>('[data-upper-overlay] [role="status"]');
      if (menuStatus) menuStatus.textContent = label;
    }
  }

  private saveState(): boolean {
    if (this.tutorial || !this.state) return false;
    this.saveStatus = 'saving';
    this.refreshSaveStatusUi();
    const result = this.store.save(this.state);
    if (!result.ok) {
      this.saveStatus = 'failed';
      this.showToast(this.translator()('saveFailed'));
      this.refreshSaveStatusUi();
      return false;
    }
    this.lastSaveCode = result.code;
    this.lastSaveTiming = result.timing ?? null;
    this.lastSavedTurn = this.state.turn;
    this.hasUnsavedChanges = false;
    this.saveStatus = 'saved';
    this.refreshSaveStatusUi();
    return true;
  }

  private autosave(): boolean {
    return this.saveState();
  }

  private loadAutosave(): void {
    if (this.tutorial) return;
    const loaded = this.store.load();
    if (!loaded.valid || !loaded.state) {
      const message = loaded.errors[0] ?? this.translator()('loadError');
      this.showToast(localizeSaveLoadError(message, this.locale));
      return;
    }
    this.loadState(loaded.state, Boolean(loaded.migrated));
  }

  private loadState(snapshot: GameState, migrated = false): void {
    if (this.tutorial) return;
    try {
      // The constructor validates the snapshot, including terminal states, before replacing the live engine.
      const nextEngine = this.createEngine(snapshot);
      const previousLocalSave = this.store.load();
      this.engine = nextEngine;
      this.state = nextEngine.getState();
      this.invalidateQueryContext();
      this.screen = 'game';
      this.navMode = 'map';
      this.sheetState = 'collapsed';
      this.upperOverlay = null;
      this.openPanelSection = null;
      this.pendingAviationAction = null;
      this.droneTargetFacilityId = null;
      this.selection = null;
      this.unitActionMode = null;
      this.pendingMove = null;
      this.pendingAttackTargetId = null;
    this.pendingArtilleryTarget = null;
      this.checkpointPlacement = null;
      this.checkpointPreviewTarget = null;
      this.checkpointPlacementMessage = null;
      this.constructiblePlacement = null;
      this.constructiblePreviewTarget = null;
      this.constructiblePlacementMessage = null;
      this.lastSaveCode = null;
      this.saveModalCode = null;
      this.lastSaveTiming = null;
      this.manualSavePending = false;
      // Importing a file is not a successful write to the shared local slot.
      // A failed autosave must continue to name the actual previous success.
      this.lastSavedTurn = previousLocalSave.valid && !previousLocalSave.migrated ? previousLocalSave.state?.turn ?? null : null;
      this.hasUnsavedChanges = true;
      this.saveStatus = 'none';
      this.resourceAccordion = null;
      this.overviewSections.clear();
      this.crisisExpandedGroups.clear();
      this.eventHistoryLimit = 10;
      // Loading restores the history but must not replay old event Toasts.
      this.notifiedEventIds.clear();
      for (const event of this.state.events ?? []) this.notifiedEventIds.add(event.id);
      this.renderGame();
      if (shouldAutosaveAfterLoad(migrated)) this.autosave();
      else this.showToast(this.translator()('migratedSaveNotice'));
      if (this.state.gameOver) this.showStatistics(this.state.result);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const localized = localizeSaveLoadError(detail, this.locale);
      const message = localized === detail ? `${this.translator()('loadError')}: ${detail}` : localized;
      if (this.root.querySelector('[data-load-error]')) this.showLoadModalError(message);
      else this.showToast(message);
    }
  }

  private showLoadModal(): void {
    if (this.tutorial) return;
    const t = this.translator();
    this.root.className = 'app-shell modal-screen';
    this.root.innerHTML = `<section class="modal-card" aria-labelledby="load-heading"><button class="icon-button modal-close" data-action="title">×</button><h2 id="load-heading">${escapeHtml(t('load'))}</h2><p class="muted legacy-save-notice">${escapeHtml(t('legacySaveNotice'))}</p><p class="warning-text load-error" data-load-error role="alert" aria-live="assertive" hidden></p><label>${escapeHtml(t('saveCode'))}<textarea data-input="save-code" rows="5" spellcheck="false" placeholder="Base64URL …"></textarea></label><div class="modal-actions"><button class="primary-button" data-action="load-code">${escapeHtml(t('load'))}</button><button class="ghost-button" data-action="title">${escapeHtml(t('cancel'))}</button></div><hr/><label>${escapeHtml(t('import'))}<input type="file" accept="application/json,.json" data-action="file-import" /></label></section>`;
    this.bindRootEvents();
    this.root.querySelector('[data-action="load-code"]')?.addEventListener('click', () => {
      const code = this.root.querySelector<HTMLTextAreaElement>('[data-input="save-code"]')?.value ?? '';
      const decoded = decodeSaveCode(code);
      const error = loadValidationError(decoded, t('loadError'));
      if (error || !decoded.state) {
        const message = error ?? t('loadError');
        this.showLoadModalError(localizeSaveLoadError(message, this.locale));
      }
      else this.loadState(decoded.state, Boolean(decoded.migrated));
    });
  }

  private showSaveModal(): void {
    if (this.tutorial) return;
    if (!this.state) return;
    const t = this.translator();
    // Opening the code export does not mutate the shared local slot. The
    // modal exposes an explicit Manual Save button for that operation.
    const code = encodeSaveCode(this.state);
    this.saveModalCode = code;
    this.root.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" data-modal="save"><section class="modal-card floating-card" aria-labelledby="save-heading"><button class="icon-button modal-close" data-action="dismiss-modal">×</button><h2 id="save-heading">${escapeHtml(t('saveCode'))}</h2><p class="muted" data-bind="save-modal-status" aria-live="polite">${escapeHtml(this.saveStatusLabel())}</p><textarea data-input="save-code" rows="7" spellcheck="false" readonly>${escapeHtml(code)}</textarea><div class="modal-actions"><button class="primary-button" data-action="manual-save">${escapeHtml(t('manualSave'))}</button><button class="secondary-button" data-action="copy-code">${escapeHtml(t('copy'))}</button><button class="secondary-button" data-action="download-json">${escapeHtml(t('download'))}</button><button class="ghost-button" data-action="dismiss-modal">${escapeHtml(t('close'))}</button></div></section></div>`);
  }

  private manualSave(): void {
    if (this.tutorial) return;
    if (!this.state) return;
    if (this.manualSavePending) return;
    this.manualSavePending = true;
    const requestedEngine = this.engine;
    this.saveStatus = 'saving';
    this.refreshSaveStatusUi();
    const modalStatus = this.root.querySelector<HTMLElement>('[data-modal="save"] [data-bind="save-modal-status"]');
    if (modalStatus) modalStatus.textContent = this.saveStatusLabel();
    const commit = (): void => {
      if (this.engine !== requestedEngine) return;
      this.manualSavePending = false;
      if (!this.state) return;
      const saved = this.saveState();
      const code = saved && this.lastSaveCode ? this.lastSaveCode : encodeSaveCode(this.state);
      this.saveModalCode = code;
      const textarea = this.root.querySelector<HTMLTextAreaElement>('[data-modal="save"] [data-input="save-code"]');
      if (textarea) textarea.value = code;
      const status = this.root.querySelector<HTMLElement>('[data-modal="save"] [data-bind="save-modal-status"]');
      if (status) status.textContent = this.saveStatusLabel();
      if (saved) this.showToast(this.translator()('manualSaved'));
    };
    if (typeof globalThis.requestAnimationFrame === 'function') globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(commit));
    else commit();
  }

  private copySaveCode(_element?: HTMLElement): void {
    if (this.tutorial) return;
    const code = this.saveModalCode ?? this.lastSaveCode;
    if (!code) return;
    void navigator.clipboard?.writeText(code).then(() => this.showToast(this.translator()('copy'))).catch(() => this.showToast(code));
  }

  private downloadJson(): void {
    if (this.tutorial) return;
    if (!this.state) return;
    const blob = new Blob([exportSaveJson(this.state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nowhere-left-to-hide-turn-${this.state.turn}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private readJsonFile(element: HTMLElement): void {
    if (this.tutorial) return;
    const input = element as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const loaded = importSaveJson(text);
      const error = loadValidationError(loaded, this.translator()('loadError'));
      if (error || !loaded.state) {
        const message = error ?? this.translator()('loadError');
        this.showLoadModalError(localizeSaveLoadError(message, this.locale));
      }
      else this.loadState(loaded.state, Boolean(loaded.migrated));
    }).catch((error: unknown) => {
      this.showLoadModalError(`${this.translator()('loadError')}: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private showLoadModalError(message: string): void {
    const error = this.root.querySelector<HTMLElement>('[data-load-error]');
    if (!error) return;
    error.hidden = false;
    error.textContent = message;
  }

  private dismissModal(): void {
    this.root.querySelector('[data-modal]')?.remove();
  }

  private showGuide(): void {
    const t = this.translator();
    this.root.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" data-modal="guide"><section class="modal-card floating-card guide-card" aria-labelledby="guide-heading"><div class="guide-icon">◇</div><h2 id="guide-heading">${escapeHtml(t('guideTitle'))}</h2><p>${escapeHtml(t('guideBody'))}</p><p>${escapeHtml(t('guideSteps'))}</p><p>${escapeHtml(RULES_V163[this.locale].nuclear)}</p><p>${escapeHtml(t('guideTutorialHint'))}</p><button class="primary-button" data-action="guide-close">${escapeHtml(t('close'))}</button></section></div>`);
  }

  private showAviationPreview(action: GameAction): void {
    if(!this.state)return;
    const preview=aviationPreview(this.state,action); if(!preview)return;
    const reason=validateAction(this.state,action),t=this.translator();
    this.pendingAviationAction=action;this.dismissModal();
    const labels:Record<string,string>={aircraftId:this.locale==='ja'?'輸送機':'Aircraft',cargoUnitId:this.locale==='ja'?'搭乗部隊':'Cargo unit',target:this.locale==='ja'?'派遣先':'Target',destination:this.locale==='ja'?'降機先':'Destination',distance:t('distance'),fuelCost:this.locale==='ja'?'消費燃料':'Fuel cost',currentFuel:action.type==='LaunchMilitaryDrone'?(this.locale==='ja'?'国家備蓄の燃料':'National fuel stock'):t('currentFuel'),resultingFuel:this.locale==='ja'?'実行後の燃料':'Fuel after action',visionRadius:t('vision'),activeThroughTurn:t('throughTurn'),transferredFuel:t('transferredFuel'),aircraftFuelBefore:this.locale==='ja'?'ヘリの移送前燃料':'Aircraft fuel before',infantryFuelBefore:this.locale==='ja'?'歩兵の移送前燃料':'Infantry fuel before',aircraftFuelAfter:t('aircraftFuelAfter'),infantryFuelAfter:t('infantryFuelAfter'),resultingMovement:t('movement'),resultingFlightState:t('flightState')};
    const rows=Object.entries(preview).filter(([key])=>key in labels).map(([key,value])=>`<p>${escapeHtml(labels[key]!)}: <strong>${escapeHtml(typeof value==='string'?t(value):value&&typeof value==='object'&&'q' in value&&'r' in value?`${value.q},${value.r}`:String(value))}</strong></p>`).join('');
    this.root.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" data-modal="aviation"><section class="modal-card floating-card"><h2>${this.locale==='ja'?'操作の確認':'Action preview'} · ${t(action.type)}</h2>${rows}${reason?`<p class="warning-text">${escapeHtml(t('error.'+reason.code,reason.code))}</p>`:''}<div class="action-row"><button class="primary-button" data-action="aviation-confirm" ${reason?'disabled':''}>${this.locale==='ja'?'実行':'Confirm'}</button><button class="ghost-button" data-action="dismiss-modal">${t('cancel')}</button></div></section></div>`);
    if(!reason)this.droneTargetFacilityId=null;
    this.localizeReferences();
  }

  private showBoardLegend(): void {
    this.dismissModal();const t=this.translator();
    this.root.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" data-modal="legend"><section class="modal-card floating-card help-modal"><button class="icon-button modal-close" data-action="dismiss-modal" aria-label="${t('close')}">×</button>${renderBoardLegend(this.state?.config,this.locale,BOARD_ASSET_REGISTRY)}</section></div>`);
  }

  private showHelp(): void {
    this.dismissModal();const t=this.translator(),ja=this.locale==='ja',r=RULES_V165[this.locale],old=RULES_V163[this.locale],artillery=RULES_V164[this.locale];
    const config=this.state?.config??createDefaultConfig();
    const factory=config.facilities.militaryFactory.production;
    const economyRules=r.economy.replace('{factoryInput}',String(factory.inputs.civilianGoods??0)).replace('{factoryOutput}',String(factory.outputs.militaryGoods??0));
    const foodRules=t('tipMilitaryFood').replace('{civilian}',String(config.economy.populationConsumption.food)).replace('{military}',String(config.economy.unitFoodConsumption));
    const pursuitRules=t('tipZombiePursuit').replace('{bonus}',String(config.zombiePursuitMovementBonus));
    const zombieTypes=['zombie','hordeZombie','policeZombie','soldierZombie','riotZombie','hunterZombie','gasZombie','screamerZombie','packZombie'] as const;
    const zombiePerformance=zombieTypes.map(type=>{const unit=config.units[type];return `${t(type)} · HP ${unit.hp} · ${t('attack')} ${unit.attack} · ${t('movement')} ${unit.movement} · ${t('range')} ${unit.range} · ${t('attackCharge')} ${unit.maxAttackCharges}`;});
    const sections:[string,string[]][]=[
      [ja?'操作の補足':'Operation notes',[t('assignWorkersHint'),t('checkpointPlacementLocalHint'),t('decommissionConditions'),t('localBuildOnly'),t('temporaryHousingUse'),t('tipFuel'),t('tipPopulation'),t('tipRecovery'),t('tipSuppression'),t('tipWaveRoster'),t('visibleEnemyOnly')]],
      [ja?'勝敗と基本操作':'Victory, defeat and controls',[ja?'標準UNAとカスタムはランダムマップが既定です。固定マップも選べます。詳細seed・再現キーで同じ地図を共有できます。生成中は段階と試行数を表示し、キャンセルできます。':'UNA and custom games default to Random; Fixed is also available. Advanced seeds and reproduction keys identify the same map. Generation shows its stage and attempt and can be cancelled.',t('guideSteps'),ja?'移動力（MP）は1ターンに移動できる量です。地形ごとに必要な移動力を消費します。':'Movement points (MP) are the movement budget for one turn. Each entered terrain consumes its movement cost.',t('tipVictory'),t('tipSave')]],
      [ja?'経済と人口':'Economy and population',[economyRules,foodRules,old.capital,old.health,old.starvation,old.grace,t('tipRecruitment')]],
      [ja?'電力':'Electricity',[t('tipPowerAllocation'),t('tipFuel')]],
      [ja?'施設':'Facilities',[r.airBase,r.drone,r.objectives,old.nuclear,t('armyBaseRewardRule'),t('armyBaseRecruitmentRule'),t('armyBaseForfeitRule')]],
      [ja?'人間部隊':'Human units',[t('tipProficiency'),t('tipRetreat'),old.specialForces,RULES_V169[this.locale].ifv,RULES_V169[this.locale].movement,RULES_V169[this.locale].transport,RULES_V169[this.locale].production,r.helicopter,r.flight,r.transport,r.emergency,artillery.artillery,artillery.modes,artillery.bombardment,t('tipSuppression')]],
      [ja?'ゾンビ':'Zombies',[r.enemies,pursuitRules,t('tipGasZombie'),old.packZombie,...zombiePerformance]],
      [ja?'補給':'Supply',[t('tipSupply'),t('tipFuel')]],
      [ja?'視界と騒音':'Vision and noise',[t('tipVision'),t('tipNoise')]],
      [ja?'襲撃':'Hordes',[t('tipWaveRoster'),old.finalHorde]],
      [ja?'建設と検問所':'Construction and checkpoints',[old.water,t('tipRefugeeRejection'),t('tipCheckpoint'),old.screening,old.waiting,t('tipCheckpointFallback'),t('tipCheckpointMove'),t('checkpointRouteNotVisible'),t('tipBuild'),t('barbedWireRule')]],
      [ja?'AIと公開情報のルール':'AI / Fair Play',[RULES_V169[this.locale].public,ja?'組み込みAIと外部AIは公開された観測情報と合法な行動を使用します。未発見の敵・未来の乱数・非公開状態は判断に利用できません。プレビューは状態を変えず、複数行動の一括プレビューも同じ状態の版から独立して評価します。':'Built-in and external AI use public Observations and legal Actions. Hidden enemies, future random outcomes and private state are unavailable. Previews do not change state; every batch item is evaluated independently at the same revision.']],
    ];
    this.root.insertAdjacentHTML('beforeend',`<div class="modal-backdrop" data-modal="help"><section class="modal-card floating-card help-modal" aria-labelledby="help-heading"><button class="icon-button modal-close" aria-label="${t('close')}" data-action="dismiss-modal">×</button><h2 id="help-heading">Nowhere Left to Hide · ${t('help')}</h2><div class="action-row"><button class="secondary-button" data-action="board-legend">${t('legendTitle')}</button><button class="secondary-button" data-action="tutorial-recap">${t('tutorial.helpRecapButton')}</button></div>${this.state?renderFacilityObjectives(this.state,this.locale):''}<details class="help-topic synopsis"><summary>${ja?'あらすじ':'Synopsis'}</summary>${renderSynopsis(this.locale)}</details>${sections.map(([title,texts])=>`<details class="help-topic"><summary>${escapeHtml(title)}</summary>${texts.map(text=>`<p>${escapeHtml(text)}</p>`).join('')}</details>`).join('')}</section></div>`);
  }

  private updateFacilitySupplementalControls(): void {
    const selected = this.selection;
    if (!this.state || selected?.kind !== 'facility') return;
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    const body = this.root.querySelector<HTMLElement>('[data-bind="sheet-body"]');
    if (!facility || !body) return;
    const t = this.translator();
    const supplied = getSuppliedTileKeys(this.state).includes(String(facility.position.q) + ',' + String(facility.position.r));
    const locationCard = body.querySelector<HTMLElement>('.location-card');
    if (locationCard) {
      locationCard.querySelector('[data-facility-supply-status="true"]')?.remove();
      locationCard.insertAdjacentHTML('afterbegin', '<p class="supply-status ' + (supplied ? 'is-supplied' : 'is-out-of-supply') + '">' +
        escapeHtml(supplied ? t('supplied') : t('outOfSupply')) + '</p>');
      locationCard.querySelector<HTMLElement>('.supply-status')?.setAttribute('data-facility-supply-status', 'true');
    }
    const powerEditor = body.querySelector<HTMLElement>('[data-power-supply-editor="true"]');
    if (powerEditor && isPowerSupplyFacility(facility)) {
      const targetEnabled = !facility.powerSupplyEnabled;
      const requested: Extract<GameAction, { type: 'SetPowerSupply' }> = {
        type: 'SetPowerSupply',
        facilityId: facility.id,
        enabled: targetEnabled,
      };
      const actionAvailable = Boolean(actionForPowerSupply(this.legalActions(), facility.id, targetEnabled));
      const reason = actionAvailable ? null : actionReasonFor(this.state, requested, this.locale) ?? t('invalidAction');
      const stateElement = powerEditor.querySelector<HTMLElement>('[data-power-supply-state="true"]');
      if (stateElement) stateElement.textContent = facility.powerSupplyEnabled ? t('powerOn') : t('powerOff');
      const button = powerEditor.querySelector<HTMLButtonElement>('[data-action="toggle-power-supply"]');
      if (button) {
        button.dataset.enabled = String(targetEnabled);
        button.disabled = !actionAvailable;
        button.textContent = t('powerSupply') + ': ' + (targetEnabled ? t('powerOn') : t('powerOff'));
        button.title = reason ?? '';
      }
      const reasonElement = powerEditor.querySelector<HTMLElement>('[data-power-supply-reason="true"]');
      if (reasonElement) {
        reasonElement.hidden = !reason;
        reasonElement.textContent = reason ?? '';
      }
    }
    // Checkpoint placement is intentionally separated from the Facility
    // sheet in v1.4.5. Domestic road selection owns the local Build action;
    // do not re-introduce a Facility-level button or reason here.
  }

  private showStatistics(result: GameResult | null): void {
    if (!result || this.root.querySelector('[data-modal="statistics"]')) return;
    const t = this.translator();
    const stats = result.statistics;
    const frozenScore = result.terminalScore?.status === 'scored' ? result.terminalScore : null;
    const finalPopulation = frozenScore?.healthyPopulation ?? (this.state ? populationLocationTotals(this.state).total : 0);
    const finalFacilities = frozenScore?.healthyInitialFacilities ?? (this.state?.facilities.filter((facility) => facility.owner === 'player' && facility.status === 'owned').length ?? 0);
    const progressHtml = this.state ? renderVictoryProgress(this.state, this.locale) : '';
    const terrainEntries = Object.entries(stats.terrainEntriesByType)
      .map(([terrain, count]) => `${escapeHtml(terrainLabel(terrain as AgentMapTileObservation['terrain'], this.locale))} ${count}`)
      .join(' · ');
    this.root.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" data-modal="statistics"><section class="modal-card floating-card" aria-labelledby="statistics-heading"><p class="eyebrow">${escapeHtml(t('gameOver'))}</p><h2 id="statistics-heading">${this.tutorial ? t('tutorial.resultPrefix')+' · ' : ''}${escapeHtml(result.outcome === 'won' ? t('victory') : t('defeat'))}</h2><div class="stats-grid"><span>${escapeHtml(t('survivedTurns'))}<b>${result.turn}</b></span><span>${escapeHtml(t('finalPopulation'))}<b>${finalPopulation}</b></span><span>${escapeHtml(t('maxPopulation'))}<b>${stats.maxPopulation}</b></span><span>${escapeHtml(t('finalFacilities'))}<b>${finalFacilities}</b></span><span>${escapeHtml(t('maxFacilities'))}<b>${stats.maxSecuredFacilities}</b></span><span>${escapeHtml(t('civilianLosses'))}<b>${stats.civilianLosses}</b></span><span>${escapeHtml(t('unitLosses'))}<b>${stats.unitLosses}</b></span><span>${escapeHtml(t('infectionLosses'))}<b>${stats.infectionLosses}</b></span><span>${escapeHtml(t('shortageLosses'))}<b>${stats.resourceShortageLosses}</b></span><span>${escapeHtml(t('hordeInterceptions'))}<b>${stats.hordeInterceptions}</b></span><span>${escapeHtml(t('finalHordeSpawned'))}<b>${stats.finalHordeSpawned}</b></span><span>${escapeHtml(t('finalHordeKilled'))}<b>${stats.finalHordeKilled}</b></span><span>${escapeHtml(t('normalZombiesKilled'))}<b>${stats.normalZombiesKilled}</b></span><span>${escapeHtml(t('hordeZombiesKilled'))}<b>${stats.hordeZombiesKilled}</b></span><span>${escapeHtml(t('barbedWireBuilt'))}<b>${stats.barbedWireBuilt}</b></span><span>${escapeHtml(t('barbedWireDestroyed'))}<b>${stats.barbedWireDestroyed}</b></span><span>${escapeHtml(t('barbedWireDamageTaken'))}<b>${stats.barbedWireDamageTaken}</b></span><span>${escapeHtml(t('barbedWireAbsorbedDamage'))}<b>${stats.barbedWireAbsorbedDamage}</b></span><span>${escapeHtml(t('barbedWireEmptyAttackCharges'))}<b>${stats.barbedWireEmptyAttackCharges}</b></span><span>${escapeHtml(t('barbedWireOccupiedAttackCharges'))}<b>${stats.barbedWireOccupiedAttackCharges}</b></span><span>${escapeHtml(t('victoryTurn'))}<b>${stats.victoryTurn ?? '—'}</b></span><span>${escapeHtml(t('defeatReason'))}<b>${escapeHtml(gameOverReasonLabel(result.reason, this.locale))}</b></span></div><p class="muted stats-barbed-wire-scope">${escapeHtml(t('barbedWireStatisticsScope'))}</p><section class="victory-progress stats-victory"><h3>${escapeHtml(t('victoryProgress'))}</h3><div>${progressHtml || `<span class="muted">${escapeHtml(t('unavailable'))}</span>`}</div></section><p class="muted stats-terrain-summary">${escapeHtml(t('terrain'))}: ${terrainEntries}</p><div class="modal-actions"><button class="primary-button" data-action="title">${escapeHtml(t('reset'))}</button><button class="ghost-button" data-action="dismiss-modal">${escapeHtml(t('close'))}</button></div></section></div>`);
    const statisticsGrid = this.root.querySelector<HTMLElement>('[data-modal="statistics"] .stats-grid');
    statisticsGrid?.insertAdjacentHTML('beforebegin', `${renderTerminalScore(result.terminalScore, this.locale)}<p class="muted" role="status" data-terminal-save-status>${escapeHtml(this.saveStatusLabel())}</p>`);
    statisticsGrid?.insertAdjacentHTML('beforeend', `<span>${escapeHtml(t('finalEconomyShortageLosses'))}<b>${stats.finalEconomyResourceShortageLosses}</b></span><span>${escapeHtml(t('enemyKillsTotal'))}<b>${stats.enemyKillsTotal}</b></span>`);
  }

  private renderBranchFlow(): string {
    if (!this.state) return '';
    const t = this.translator();
    const refugeeArrivalsStopped = this.state.horde.finalHordeStatus !== 'notStarted';
    const branches = [...this.state.map.roadBranches].sort((left, right) => left.id.localeCompare(right.id));
    const panels = branchPanelViewModel(this.state);
    const cards = branches.map((branch) => {
      const branchState = this.state!.roadBranches.find((candidate) => candidate.branchId === branch.id);
      const panel = panels.find((candidate) => candidate.branchId === branch.id);
      const checkpoint = panel?.activeCheckpointId
        ? this.state!.checkpoints.find((candidate) => candidate.id === panel.activeCheckpointId)
        : undefined;
      const publicCheckpoint = checkpoint
        ? this.queryPublicCheckpoint(checkpoint.id)
        : undefined;
      const policyKey: CheckpointPolicy = panel?.currentPolicy ?? 'passThrough';
      const policy = this.state!.config.refugees.policies[policyKey];
      const remaining = !refugeeArrivalsStopped && branchState?.nextArrivalTurn !== null && branchState?.nextArrivalTurn !== undefined
        ? Math.max(0, branchState.nextArrivalTurn - this.state!.turn)
        : null;
      const arrival=refugeeArrivalProjection(this.state!.config.refugees,this.state!.turn,branchState?.nextArrivalTurn??null);
      const range = `${arrival.current.min}–${arrival.current.max} · ${this.locale==='ja'?'上限':'Upper'} +${arrival.growth.peoplePerInterval}/${arrival.growth.intervalTurns}${this.locale==='ja'?'ターン':' turns'}${arrival.next?` · ${this.locale==='ja'?'次回':'Next'} ${arrival.next.min}–${arrival.next.max}`:''}`;
      const destination = checkpoint ? t('checkpoint') + ' · ' + checkpoint.id : t('noCheckpoint');
      const policyText = formatPercent(policy.workerRate, this.locale) + ' / ' + formatPercent(policy.infectionRate, this.locale);
      const radius = getBranchSupplyRadius(this.state!, branch.id);
      const screeningCapacity = publicCheckpoint?.screeningCapacity ?? this.state!.config.refugees.screeningCapacity;
      const screeningThroughput = publicCheckpoint?.estimatedScreeningThroughput ?? screeningCapacity / Math.max(1, policy.turns);
      const queuePressure = publicCheckpoint ? queuePressureLabel(publicCheckpoint.queuePressureClass, this.locale) : t('none');
      const screeningTurns = publicCheckpoint?.currentPolicyTurns ?? policy.turns;
      const roleSummary = panel
        ? `<p class="branch-role-summary"><strong>${escapeHtml(t('activeCheckpoint'))}</strong>: ${escapeHtml(panel.activeCheckpointId ?? t('none'))} · <strong>${escapeHtml(t('standbyCheckpoint'))}</strong>: ${panel.standbyCheckpointIds.length} · <strong>${escapeHtml(t('dormantCheckpoint'))}</strong>: ${panel.dormantCheckpointIds.length}</p>`
        : '';
      const arrivalStatus = refugeeArrivalsStopped
        ? t('refugeeArrivalsStopped')
        : remaining === null
          ? t('unavailable')
          : `${t('arrivalIn')} ${remaining}`;
      return '<article class="branch-flow-card' + (refugeeArrivalsStopped ? ' branch-flow-stopped' : '') + '"><div class="branch-flow-heading"><strong>' +
        escapeHtml(formatDirection(branch.direction, this.locale)) + ' · ' + escapeHtml(branch.id) +
        '</strong><span class="status-chip">' + escapeHtml(destination) + '</span></div><dl class="branch-flow-grid"><div><dt>' +
        escapeHtml(t('nextArrival')) + '</dt><dd>' + escapeHtml(arrivalStatus) +
        '</dd></div><div><dt>' + escapeHtml(t('arrivalRange')) + '</dt><dd>' + escapeHtml(range) +
        '</dd></div><div><dt>' + escapeHtml(t('screeningProbability')) + '</dt><dd>' + escapeHtml(policyText) +
        '</dd></div><div><dt>' + escapeHtml(t('screeningCapacity')) + '</dt><dd>' + String(screeningCapacity) +
        '</dd></div><div><dt>' + escapeHtml(t('screeningThroughput')) + '</dt><dd>' + String(screeningThroughput) + ' / ' + escapeHtml(t('turn')) +
        '</dd></div><div><dt>' + escapeHtml(t('policyTurns')) + '</dt><dd>' + String(screeningTurns) + '</dd></div><div><dt>' + escapeHtml(t('queuePressure')) + '</dt><dd>' + escapeHtml(queuePressure) +
        '</dd></div><div><dt>' + escapeHtml(t('supplyRadius')) + '</dt><dd>' + String(radius) +
        '</dd></div></dl>' + roleSummary + (!checkpoint ? '<p class="muted">' + escapeHtml(t('unmanagedPassThrough')) + '</p>' : '') + '</article>';
    }).join('');
    const stoppedNotice = refugeeArrivalsStopped
      ? `<p class="warning-text refugee-arrivals-stopped" data-refugee-arrivals-stopped="true">${escapeHtml(t('refugeeArrivalsStopped'))}</p>`
      : '';
    const rejectionNotice = `<p class="muted refugee-rejection-warning" data-refugee-rejection-warning="true">${escapeHtml(t(refugeeArrivalsStopped ? 'refugeeRejectionAfterFinal' : 'refugeeRejectionWarning'))}</p>`;
    return renderBranchPanel(this.state, this.locale) + '<section class="branch-flow-section" aria-labelledby="branch-flow-heading"><h3 id="branch-flow-heading">' +
      escapeHtml(t('arrivalSchedule')) + '</h3>' + stoppedNotice + rejectionNotice + cards + '</section>' + renderNoiseEventLog(this.state, this.locale);
  }

  /** Summary-only build information for the unselected Domestic accordion. */
  private renderConstructionOverview(): string {
    if (!this.state) return '';
    const t = this.translator();
    const types: ConstructibleFacilityType[] = ['simpleFarm', 'civilianDroneBase', 'temporaryHousing', 'windPowerPlant', 'reliefSupplyCenter'];
    const rows = types.map((facilityType) => {
      const config = this.state!.config.facilities[facilityType];
      const count = this.state!.facilities.filter((facility) => facility.constructible && facility.type === facilityType).length;
      const limit = facilityType === 'temporaryHousing' || facilityType === 'simpleFarm' || facilityType === 'reliefSupplyCenter'
        ? null
        : facilityType === 'windPowerPlant'
          ? this.state!.map.roadBranches.length * 2
          : Math.ceil(this.state!.map.roadBranches.length / Math.max(1, this.state!.config.constructibleFacility.limitPerTypeDivisor));
      const label = facilityType === 'simpleFarm'
        ? t('buildSimpleFarm')
        : facilityType === 'civilianDroneBase'
          ? t('buildCivilianDroneBase')
          : facilityType === 'temporaryHousing' ? t('buildTemporaryHousing') : facilityType === 'reliefSupplyCenter' ? t('buildReliefSupplyCenter') : t('buildWindPowerPlant');
      const usage = facilityType === 'simpleFarm'
        ? t('simpleFarmUse')
        : facilityType === 'civilianDroneBase'
          ? t('civilianDroneBaseUse')
          : facilityType === 'temporaryHousing' ? t('temporaryHousingUse') : facilityType === 'reliefSupplyCenter' ? t('reliefSupplyCenterUse') : t('windPowerPlantUse');
      const limitLabel = limit === null ? t('unlimited') : `${count}/${limit}`;
      const remaining = limit === null ? t('unlimited') : String(Math.max(0, limit - count));
      const selectedPosition = this.selection?.kind === 'hex' ? this.selection.position : null;
      const candidate = selectedPosition
        ? this.constructibleFacilityCandidates(facilityType).find((entry) => samePosition(entry.position, selectedPosition))
        : undefined;
      const reasonCode = candidate?.reasonCode ?? 'constructible_invalid_terrain';
      const legality = !selectedPosition
        ? t('domesticBuildHint')
        : candidate?.legal
          ? t('buildLegal')
          : `${t('buildIllegal')} · ${localizeActionError(reasonCode, this.locale)} (${reasonCode})`;
      const powerDemand = config.production.powerMode === 'required' ? config.production.powerCapacity : 0;
      const powerGeneration = config.production.fixedPowerGeneration + config.production.powerGeneration * config.workerCapacity;
      const inputs = formatResourceAmounts(config.production.inputs, this.locale, true);
      const outputs = formatResourceAmounts(config.production.outputs, this.locale, true);
      const distinctive = facilityType === 'temporaryHousing'
        ? `${t('housingCapacity')} ${config.workerCapacity} · ${t('vision')} ${config.visionRadius}`
        : facilityType === 'civilianDroneBase'
          ? `${t('vision')} 0–${config.visionRadius}`
          : `${t('vision')} ${config.visionRadius}`;
      return `<details class="recruitment-accordion construction-candidate-accordion" data-construction-candidate="${facilityType}"><summary data-action="toggle-construction-candidate" aria-expanded="false"><span>${escapeHtml(label)}</span><small>${escapeHtml(t('buildCost'))} ${config.buildCivilianGoods}</small></summary><div class="recruitment-accordion-panel"><p class="muted">${escapeHtml(usage)}</p><dl class="recruitment-performance"><div><dt>${escapeHtml(t('civilianGoods'))}</dt><dd>${config.buildCivilianGoods}</dd></div><div><dt>${escapeHtml(t('militaryGoods'))}</dt><dd>0</dd></div><div><dt>${escapeHtml(t('population'))}</dt><dd>0</dd></div><div><dt>${escapeHtml(t('buildTurn'))}</dt><dd>1</dd></div><div><dt>${escapeHtml(t('workerCapacity'))}</dt><dd>${config.workerCapacity}</dd></div><div><dt>${escapeHtml(t('powerDemand'))}</dt><dd>${powerDemand}</dd></div><div><dt>${escapeHtml(t('powerGeneration'))}</dt><dd>${powerGeneration}</dd></div><div><dt>${escapeHtml(t('legendInputs'))}</dt><dd>${escapeHtml(inputs)}</dd></div><div><dt>${escapeHtml(t('legendOutputs'))}</dt><dd>${escapeHtml(outputs)}</dd></div><div><dt>${escapeHtml(t('buildLimit'))}</dt><dd>${escapeHtml(limitLabel)}</dd></div><div><dt>${escapeHtml(t('remaining'))}</dt><dd>${escapeHtml(remaining)}</dd></div><div><dt>${escapeHtml(t('status'))}</dt><dd>${escapeHtml(distinctive)}</dd></div></dl><p class="${candidate?.legal ? 'is-contained' : 'warning-text'}" data-constructible-legality="${facilityType}">${escapeHtml(legality)}</p></div></details>`;
    }).join('');
    return `<div class="construction-overview" data-construction-overview="true">${rows}</div>`;
  }

  /**
   * Render the Core-backed Constructible Facility picker and candidate mode.
   * The complete candidate query remains on the board; the sheet keeps a
   * compact coordinate list so a 51×51 map does not become an unwieldy DOM
   * wall on mobile.
   */
  private renderConstructiblePlacement(): string {
    if (!this.state) return '';
    const t = this.translator();
    if (!this.constructiblePlacement) {
      return '';
    }
    const facilityType = this.constructiblePlacement.facilityType;
    const candidates = this.constructibleFacilityCandidates(facilityType);
    const legal = candidates.filter((candidate) => candidate.legal);
    const invalid = candidates.filter((candidate) => !candidate.legal);
    const selected = this.constructiblePreviewTarget
      ? candidates.find((candidate) => samePosition(candidate.position, this.constructiblePreviewTarget!))
      : undefined;
    // Keep the sheet usable on a phone while preserving a representative set
    // of invalid candidates for keyboard/touch users; every candidate remains
    // available as a map marker and is still validated by Core on selection.
    const listed = [...legal.slice(0, 40), ...invalid.slice(0, 12)];
    const buttons = listed.map((candidate) => `<button class="constructible-candidate ${candidate.legal ? 'legal' : 'invalid'}${selected && samePosition(selected.position, candidate.position) ? ' selected' : ''}" data-action="constructible-build-at" data-facility-type="${facilityType}" data-q="${candidate.position.q}" data-r="${candidate.position.r}" aria-invalid="${String(!candidate.legal)}" title="${escapeHtml(candidate.reasonCode ? localizeActionError(candidate.reasonCode, this.locale) : t('buildLegal'))}"><span aria-hidden="true">${candidate.legal ? '✓' : '×'}</span> ${escapeHtml(candidate.position.q + ',' + candidate.position.r)}</button>`).join('');
    const selectedReason = selected && !selected.legal
      ? localizeActionError(selected.reasonCode ?? undefined, this.locale)
      : this.constructiblePlacementMessage;
    return `<section class="constructible-placement" data-constructible-placement="true" data-facility-type="${facilityType}" aria-labelledby="constructible-placement-heading"><div class="section-heading"><h3 id="constructible-placement-heading">${escapeHtml(t('buildMode'))}: ${escapeHtml(facilityLabel(facilityType, this.locale))}</h3><button class="ghost-button compact-button" data-action="constructible-place-cancel">${escapeHtml(t('buildCancel'))}</button></div><p class="muted">${escapeHtml(t('buildModeHint'))}</p><dl class="forecast-detail-grid constructible-summary"><div><dt>${escapeHtml(t('buildLegal'))}</dt><dd>${legal.length}</dd></div><div><dt>${escapeHtml(t('buildIllegal'))}</dt><dd>${invalid.length}</dd></div><div><dt>${escapeHtml(t('buildCost'))}</dt><dd>${this.state.config.facilities[facilityType].buildCivilianGoods} ${escapeHtml(t('civilianGoods'))}</dd></div></dl><div class="constructible-candidates" aria-label="${escapeHtml(t('buildCandidate'))}">${buttons}</div><p class="checkpoint-inline-message constructible-inline-message" data-constructible-inline-message role="status" aria-live="polite"${selectedReason ? '' : ' hidden'}>${escapeHtml(selectedReason ?? '')}</p><p class="muted">${escapeHtml(t('buildCandidate'))}: ${legal.length} · ${escapeHtml(t('buildIllegal'))}: ${invalid.length}</p></section>`;
  }

  private renderCheckpointPlacement(): string {
    if (!this.state || !this.checkpointPlacement) return '';
    const t = this.translator();
    // Build no longer opens a board-wide candidate list. Keep this guard for
    // old UI state or integrations that may still request the former mode.
    if (this.checkpointPlacement.mode === 'build') return '';
    const actionName = t('relocatePreview');
    const hint = t('checkpointRelocateBoardHint');
    const inlineMessage = this.checkpointPlacementMessage ?? '';
    return '<section class="checkpoint-placement" aria-labelledby="checkpoint-placement-heading"><div class="section-heading"><h3 id="checkpoint-placement-heading">' +
      escapeHtml(actionName) + '</h3><button class="ghost-button compact-button" data-action="checkpoint-place-cancel">' +
      escapeHtml(t('cancelPlacement')) + '</button></div><p class="muted">' + escapeHtml(hint) +
      '</p><p class="checkpoint-inline-message" data-checkpoint-inline-message role="status" aria-live="polite"' +
      (inlineMessage ? '' : ' hidden') + '>' + escapeHtml(inlineMessage) + '</p><p class="muted">' + escapeHtml(t('checkpointCandidateHint')) + '</p></section>';
  }

  /** Render the selected Domestic trunk-road Hex and its single Core candidate. */
  private renderRoadSheet(
    position: HexCoord,
    body: HTMLElement,
    title: HTMLElement,
    summary: HTMLElement,
    publicTile?: AgentMapTileObservation,
  ): void {
    const t = this.translator();
    const branchId = this.state ? roadBranchForPosition(this.state, position) : null;
    const candidate = this.checkpointBuildCandidateAt(position);
    const reason = candidate
      ? candidate.legal
        ? null
        : localizeActionError(candidate.reasonCode ?? undefined, this.locale)
      : localizeActionError('invalid_checkpoint_tile', this.locale);
    const cost = this.state?.config.checkpoint.constructionCivilianGoods ?? 0;
    title.textContent = t('roadHex');
    summary.textContent = `${t('location')} ${position.q},${position.r} · ${t('branch')} ${branchId ?? t('unavailable')}`;
    const action = candidate?.legal && branchId
      ? `<button class="secondary-button" data-action="build-checkpoint-local" data-branch-id="${escapeHtml(branchId)}" data-q="${position.q}" data-r="${position.r}">${escapeHtml(t('roadCheckpointBuild'))} · ${escapeHtml(t('civilianGoods'))} ${cost}</button>`
      : `<p class="warning-text checkpoint-build-reason" data-checkpoint-build-reason="true" role="status">${escapeHtml(reason ?? t('checkpointBuildUnavailable'))}</p>`;
    body.innerHTML = `${this.renderTerrainDetails(publicTile, 0)}<section class="road-checkpoint-action" data-road-checkpoint-action="true"><h3>${escapeHtml(t('roadCheckpointBuild'))}</h3>${action}</section>`;
  }

  /** Render an empty public Hex with local Constructible actions only. */
  private renderHexSheet(
    position: HexCoord,
    body: HTMLElement,
    title: HTMLElement,
    summary: HTMLElement,
    publicTile?: AgentMapTileObservation,
  ): void {
    const t = this.translator();
    const types: ConstructibleFacilityType[] = ['simpleFarm', 'civilianDroneBase', 'temporaryHousing', 'windPowerPlant', 'reliefSupplyCenter'];
    const candidates = types.map((facilityType) => this.constructibleFacilityCandidates(facilityType)
      .find((candidate) => samePosition(candidate.position, position)));
    const legal = candidates.filter((candidate): candidate is ConstructibleFacilityPositionCandidate => Boolean(candidate?.legal));
    const buttons = legal.map((candidate) => {
      const label = candidate.facilityType === 'simpleFarm'
        ? t('buildSimpleFarm')
        : candidate.facilityType === 'civilianDroneBase'
          ? t('buildCivilianDroneBase')
          : candidate.facilityType === 'temporaryHousing' ? t('buildTemporaryHousing') : candidate.facilityType === 'reliefSupplyCenter' ? t('buildReliefSupplyCenter') : t('buildWindPowerPlant');
      const cost = this.state?.config.facilities[candidate.facilityType].buildCivilianGoods ?? 0;
      return `<button type="button" class="secondary-button constructible-build-button" data-action="build-constructible-local" data-facility-type="${escapeHtml(candidate.facilityType)}" data-q="${position.q}" data-r="${position.r}">${escapeHtml(label)} · ${escapeHtml(t('buildCost'))} ${cost}</button>`;
    }).join('');
    const reasonCode = candidates.find((candidate) => candidate && !candidate.legal)?.reasonCode;
    const selectedReason = this.constructiblePlacementMessage ?? (reasonCode ? localizeActionError(reasonCode, this.locale) : null);
    const wire = publicTile?.visibleToPlayer ? this.state?.barbedWire.find(w => samePosition(w.position, position)) : undefined;
    title.textContent = wire ? `${t('barbedWire')} · HP ${wire.hp}/${wire.maxHp}` : t('hex');
    summary.textContent = `${t('location')} ${position.q},${position.r} · ${publicTile?.road ? t('roadOverlay') : ''}${publicTile?.urban ? ` · ${t('urbanOverlay')}` : ''}`;
    const buildBody = `<section class="constructible-placement constructible-local" data-constructible-local="true"><h3>${escapeHtml(t('buildFacility'))}</h3>${buttons || `<p class="warning-text constructible-inline-message" data-constructible-inline-message role="status">${escapeHtml(selectedReason ?? t('noConstructibleHere'))}</p>`}</section>`;
    body.innerHTML = `${''}${this.renderWirePanel(position, publicTile)}${this.renderTerrainDetails(publicTile, 0)}${buildBody}`;
  }

  private renderWirePanel(position: HexCoord, publicTile?: AgentMapTileObservation): string {
    const wireCandidate = this.query()?.getBarbedWireCandidates?.().find(c => samePosition(c.position, position));
    const wire = this.state?.barbedWire.find(w => samePosition(w.position, position) && publicTile?.visibleToPlayer);
    const t = this.translator();
    const wireName = t('barbedWire');
    const wireControl = `<button class="secondary-button" data-action="build-barbed-wire" data-q="${position.q}" data-r="${position.r}" ${wireCandidate?.legal ? '' : 'disabled'}>${escapeHtml(wireName)} · 5/5</button><p>${escapeHtml(wireBuildReasonLabel(wireCandidate?.reason ?? (publicTile?.visibleToPlayer ? null : 'visibility_required'), this.locale))}</p>`;
    const runtimeAsset = escapeHtml(resolveBoardAssetUrl(BOARD_ASSET_REGISTRY.obstacles.barbedWire));
    return `<section data-wire-panel><h3>${escapeHtml(wireName)}${wire ? ` HP ${wire.hp}/${wire.maxHp}` : ''}</h3><img class="wire-panel-icon" src="${runtimeAsset}" alt="${escapeHtml(wireName)}" loading="lazy" />${wireControl}</section>`;
  }

  /** Same-Hex tabs expose alternate public targets without changing Core. */
  private renderSameHexTabs(position: HexCoord, selected: Exclude<Selection, null>): string {
    if (!this.state) return '';
    const targets = resolveTileTargets(this.state, position);
    if (targets.length < 2) return '';
    const names = humanNames(this.state,this.locale);
    return `<nav class="same-hex-tabs" data-same-hex-tabs role="tablist" aria-label="${escapeHtml(this.translator()('sameHexActions'))}">${targets.map(target => {
      const label = 'id' in target ? names.get(target.id)! : this.translator()(target.kind === 'road' ? 'roadHex' : 'hex');
      const attrs = 'id' in target ? `data-selection-id="${escapeHtml(target.id)}"` : `data-q="${position.q}" data-r="${position.r}"`;
      const active = targetKey(target) === targetKey(selected);
      return `<button type="button" class="same-hex-tab${active ? ' active' : ''}" role="tab" aria-selected="${active}" data-action="select-same-target" data-selection-kind="${target.kind}" ${attrs}>${escapeHtml(label)}</button>`;
    }).join('')}</nav>`;
  }

  private renderSheetBody(): void {
    if (!this.state) return;
    const key = `${this.navMode}:${targetKey(this.selection)}`;
    if (key !== this.panelKey) { this.panelKey = key; this.openPanelSection = null; }
    this.renderDetailedSheetBody();
    const body = this.root.querySelector<HTMLElement>('[data-bind="sheet-body"]')!;
    const fixed = this.root.querySelector<HTMLElement>('[data-panel-summary]');
    const actions = this.root.querySelector<HTMLElement>('[data-panel-actions]');
    if (!fixed || !actions) return;
    fixed.innerHTML = ''; actions.innerHTML = '';
    this.root.querySelector('.bottom-sheet')?.classList.toggle('is-unselected', this.navMode === 'map' && !this.selection);
    if (!this.selection || this.navMode === 'domestic') return;
    const selected = this.selection;
    let source: PanelSource | undefined;
    if (selected.kind === 'unit' || selected.kind === 'zombie') {
      const value = this.queryPublicUnit(selected.id);
      if (value) source = {
        kind: selected.kind, value, supplied: isHexSupplied(this.state, value.position),
        infectedSite: this.state.facilities.some(site => samePosition(site.position,value.position) && (this.queryPublicFacility(site.id)?.infectedPopulation ?? 0) > 0)
          || this.state.checkpoints.some(site => samePosition(site.position,value.position) && (this.queryPublicCheckpoint(site.id)?.infected ?? 0) > 0),
      };
    } else if (selected.kind === 'facility') {
      const value = this.queryPublicFacility(selected.id); if (value) source = {kind:'facility',value,stoppedReason:stoppedReasonLabel(value.production.stoppedReason,this.locale),infectionRisk:this.queryEndTurnForecast().publicHealth.facilities.find(f=>f.facilityId===value.id)?.probability};
    } else if (selected.kind === 'checkpoint') {
      const value = this.queryPublicCheckpoint(selected.id); if (value) source = {kind:'checkpoint',value,infectionRisk:this.queryEndTurnForecast().publicHealth.checkpoints.find(c=>c.checkpointId===value.id)?.probability};
    } else {
      const value = publicMapTileForPosition(this.state, selected.position, this.queryVisibleTileKeys());
      const wire = value?.visibleToPlayer ? this.state.barbedWire.find(w=>samePosition(w.position,selected.position)) : undefined;
      if (value) source = {kind:selected.kind,value,wireHp:wire?`${wire.hp}/${wire.maxHp}`:undefined,reason:body.querySelector('[data-constructible-inline-message], [data-checkpoint-build-reason]')?.textContent ?? undefined};
    }
    if (!source) { this.selection = null; this.sheetState = 'collapsed'; this.renderSheetBody(); return; }
    const model = panelViewModel(source, this.locale), t = this.translator(), ja = this.locale === 'ja';
    this.root.querySelector<HTMLElement>('[data-bind="selection-title"]')!.textContent = "id" in selected ? humanNames(this.state,this.locale).get(selected.id)! : model.title;
    this.root.querySelector<HTMLElement>('[data-bind="selection-summary"]')!.textContent = [model.status, ...(this.sheetState === 'collapsed' ? model.collapsed.slice(0,2) : [])].filter(Boolean).join(' · ');
    if (this.sheetState === 'collapsed') { body.innerHTML = ''; return; }
    fixed.innerHTML = `<dl class="panel-facts">${model.facts.map(f=>`<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.value)}${f.ratio===undefined?'':`<meter min="0" max="1" value="${f.ratio}" aria-label="HP"></meter>`}</dd></div>`).join('')}</dl>${model.exceptions.length?`<div class="panel-exceptions">${model.exceptions.slice(0,2).map(e=>`<span>⚠ ${escapeHtml(e)}</span>`).join('')}${model.exceptions.length>2?`<button data-action="open-panel" data-section="exceptions">${ja?'ほか':'More'} ${model.exceptions.length-2}</button>`:''}</div>`:''}`;
    // Existing forms remain authoritative for costs, legal actions and rejection reasons.
    // Group those forms into individually opened disclosures, without moving state into Core.
    const groups = new Map<string,{label:string;nodes:Node[];operation:boolean}>();
    const add = (key:string,label:string,node:Node,operation=false) => {
      const group=groups.get(key) ?? {label,nodes:[],operation}; group.nodes.push(node); groups.set(key,group);
    };
    const checkpoint = body.querySelector('.checkpoint-card');
    if (checkpoint) { while(checkpoint.firstChild) body.insertBefore(checkpoint.firstChild,checkpoint); checkpoint.remove(); }
    for (const node of Array.from(body.children)) {
      const element=node as HTMLElement;
      const heading=element.querySelector('h3, h4, summary')?.textContent?.trim();
      if (element.matches('.facility-editor')) add('population',t('workers'),node,true);
      else if (element.querySelector('[data-transfer-target]')) add('population',t('transferPopulation'),node,true);
      else if (element.matches('[data-power-supply-editor]')) add('power',t('powerSupply'),node,true);
      else if (element.matches('[data-recruitment-accordion]') || element.querySelector('[data-action="produce-unit"]')) add('recruitment',t('unitRecruitment'),node,true);
      else if (element.querySelector('[data-policy]') || (selected.kind === 'checkpoint' && element.matches('p.warning-text'))) add('policy',t('branchPolicy'),node,true);
      else if (element.matches('[data-aviation-unit]')) add('aviation',ja?'航空・輸送':'Flight / transport',node,true);
      else if (element.matches('[data-military-drone]')) add('drone',t('militaryDrone'),node,true);
      else if (element.matches('[data-constructible-local], [data-road-checkpoint-action], [data-wire-panel]')) add('construction',t('buildFacility'),node,true);
      else if (element.matches('.decommission-editor, .checkpoint-activation, .refugee-turn-away') || element.querySelector('[data-action="relocate-checkpoint"], [data-action="turn-away-refugees"]')) add('operations',ja?'その他の操作':'Other actions',node,true);
      else if (heading) add(`detail-${groups.size}`,heading,node);
      else add('general',ja?'基本情報':'General information',node);
    }
    if (model.exceptions.length>2) { const list=document.createElement('ul'); model.exceptions.forEach(message=>{const li=document.createElement('li');li.textContent=message;list.append(li);});add('exceptions',ja?'すべての例外':'All exceptions',list); }
    actions.innerHTML = [...groups].filter(([,g])=>g.operation).map(([key,g])=>`<button data-action="open-panel" data-section="${key}">${escapeHtml(g.label)}</button>`).join('') + `<button data-action="panel-details" aria-expanded="${this.sheetState==='expanded'}">${ja?'詳細':'Details'} ${this.sheetState==='expanded'?'▴':'▾'}</button>`;
    body.replaceChildren();
    if (this.sheetState !== 'expanded') return;
    for (const [key, group] of groups) {
      const details=document.createElement('details'); details.className='panel-section'; details.dataset.panelSection=key;
      const heading=document.createElement('summary'); heading.textContent=group.label; details.append(heading);
      for (const node of group.nodes) { if (node instanceof HTMLDetailsElement) { node.open=true; node.querySelector('summary')?.remove(); } details.append(node); }
      details.open = this.openPanelSection === key;
      heading.addEventListener('click',event=>{
        event.preventDefault();
        const open=!details.open;
        body.querySelectorAll<HTMLDetailsElement>(':scope > details').forEach(other=>{other.open=false;});
        details.open=open; this.openPanelSection=open?key:null;
      });
      body.append(details);
    }
  }

  private renderDetailedSheetBody(): void {
    if (!this.state) return;
    const body = this.root.querySelector<HTMLElement>('[data-bind="sheet-body"]');
    const title = this.root.querySelector<HTMLElement>('[data-bind="selection-title"]');
    const summary = this.root.querySelector<HTMLElement>('[data-bind="selection-summary"]');
    if (!body || !title || !summary) return;
    const t = this.translator();
    const selected = this.navMode === 'domestic' ? null : this.selection;
    if (!selected && this.navMode === 'map') {
      title.textContent = this.locale === 'ja' ? 'ユニットか施設を選択' : 'Select a unit or facility';
      summary.textContent = '';
      body.innerHTML = '';
      return;
    }
    if (!selected) {
      const prompt = unselectedPrompt(this.navMode, this.locale);
      const population = populationLocationTotals(this.state);
      const crisis = this.queryDisplayCrisis();
      title.textContent = prompt;
      summary.textContent = stateSummary(this.state, this.locale);
      const isOpen = (section: OverviewSectionKey): boolean => this.overviewSections.has(section)
        ? Boolean(this.overviewSections.get(section))
        : section === 'crisis' && crisis.criticalCount > 0;
      const populationContent = `<div class="population-overview"><div class="empty-state"><span class="empty-glyph">⌖</span><p>${escapeHtml(prompt)}</p></div><h3>${escapeHtml(t('populationLocations'))}</h3><dl class="location-grid"><div><dt>${escapeHtml(t('cityResidents'))}</dt><dd>${population.cityResidents}</dd></div><div><dt>${escapeHtml(t('productionWorkers'))}</dt><dd>${population.productionWorkers}</dd></div><div><dt>${escapeHtml(t('unitPopulation'))}</dt><dd>${population.unitPopulation}</dd></div><div><dt>${escapeHtml(t('waiting'))}</dt><dd>${population.waitingRefugees}</dd></div><div><dt>${escapeHtml(t('screening'))}</dt><dd>${population.screeningRefugees}</dd></div><div><dt>${escapeHtml(t('approved'))}</dt><dd>${population.approvedRefugees}</dd></div><div><dt>${escapeHtml(t('infected'))}</dt><dd>${population.infected}</dd></div><div><dt>${escapeHtml(t('population'))}</dt><dd>${population.total}</dd></div></dl></div>`;
      const risk = this.queryEndTurnRisk();
      const crisisSummary = `${crisis.criticalCount} ${t('crisisSeverity.critical')} · ${crisis.warningCount} ${t('crisisSeverity.warning')} · ${crisis.advisoryCount} ${t('crisisSeverity.advisory')}`;
      const branchContent = this.renderBranchFlow();
      const eventHistory = renderImportantEventHistory(this.state.events ?? [], this.locale, this.eventHistoryLimit);
      const hordeEventHistory = renderHordePublicEventHistory(this.state.events ?? [], this.locale, this.eventHistoryLimit);
      const operationalEventHistory = renderOperationalEventHistory(this.state.events ?? [], this.locale, this.eventHistoryLimit);
      const eventCount = importantEventViewModels(this.state.events ?? [], 50).length + hordePublicEventViewModels(this.state.events ?? [], 50).length
        + (this.state.events ?? []).filter((event) => operationalAlertText(event, this.locale) !== null).length;
      const moreEvents = this.eventHistoryLimit < 50 && eventCount > this.eventHistoryLimit
        ? `<button type="button" class="secondary-button overview-more-events" data-action="show-more-events">${escapeHtml(t('showMoreEvents'))}</button>`
        : '';
      const penaltyForecast = renderHealthDetails(this.state, this.locale) + renderNextTurnPenaltyForecast(this.queryStrategicForecast(), this.locale);
      const constructionContent = this.renderConstructionOverview();
      body.innerHTML = `${renderNuclearObjective(this.state, this.locale)}${overviewSectionMarkup('crisis', t('crisisSection'), crisisSummary, `${renderCrisisList(crisis, this.locale, this.crisisExpandedGroups)}${risk.forecastGuaranteedDefeat ? `<p class="warning-text">${escapeHtml(t('guaranteedDefeat'))}</p>` : ''}`, isOpen('crisis'), this.locale)}${overviewSectionMarkup('population', t('populationLocations'), `${population.total} ${t('population')}`, populationContent, isOpen('population'), this.locale)}${overviewSectionMarkup('branches', t('branchPanel'), t('arrivalSchedule'), branchContent, isOpen('branches'), this.locale)}${overviewSectionMarkup('events', t('importantEventHistory'), `${Math.min(50, eventCount)}/50`, `${eventHistory}${hordeEventHistory}${operationalEventHistory}${moreEvents}`, isOpen('events'), this.locale)}${overviewSectionMarkup('forecast', t('nextTurnPenaltyForecast'), nextTurnPenaltyForecastSummary(this.queryStrategicForecast(), this.locale), penaltyForecast, isOpen('forecast'), this.locale)}${overviewSectionMarkup('construction', t('buildFacility'), t('localBuildOnly'), constructionContent, isOpen('construction'), this.locale)}`;
      return;
    }
    if (selected.kind === 'unit') {
      const unit = findUnit(this.state, selected.id);
      if (!unit) return;
      const listedUnitActions = this.query()?.getLegalActionsForUnit?.(unit.id);
      const actions = listedUnitActions ? [...listedUnitActions] : legalActionsForUnit(this.state, this.legalActions(), unit.id);
      const publicUnit = this.queryPublicUnit(unit.id);
      const publicTile = publicMapTileForPosition(this.state, unit.position, this.queryVisibleTileKeys());
      const proficiency = unitProficiencyViewModel(unit, this.state.config);
      const proficiencySummary = proficiency
        ? ` · ${proficiencyLabel(proficiency.proficiency, this.locale)} · ${t('attackCharge')} ${proficiency.attackChargesRemaining}/${proficiency.maxAttackCharges}`
        : '';
      title.textContent = `${unitLabel(unit.type, this.locale)} · ${unit.id}`;
      const protectingWire = this.state.barbedWire.find(w => samePosition(w.position, unit.position));
      if (protectingWire) title.textContent += ` · ${t('barbedWire')} HP ${protectingWire.hp}/${protectingWire.maxHp}`;
      summary.textContent = `HP ${unit.hp}/${unit.maxHp}${proficiencySummary} · ${t('unitFuel')} ${publicUnit?.currentFuel ?? unit.currentFuel}/${publicUnit?.maxFuel ?? unit.maxFuel} · ${t('carriedMilitaryGoods')} ${publicUnit?.currentMilitaryGoods ?? unit.currentMilitaryGoods}/${publicUnit?.maxMilitaryGoods ?? unit.maxMilitaryGoods} · ${t('move')} ${unit.movement} · ${t('attack')} ${publicUnit?.attack ?? unit.attack} · ${t('effectiveRange')} ${publicUnit?.effectiveRange ?? unit.range} · ${t('vision')} ${publicUnit?.vision ?? unit.vision}`;
      const risk = this.pendingMove?.interceptionRisk;
      const riskText = typeof risk === 'number' ? risk <= 0.2 ? t('low') : risk <= 0.5 ? t('medium') : t('high') : String(risk ?? t('none'));
      const canWait = actions.some((action) => action.type === 'Wait');
      const supplied = isHexSupplied(this.state, unit.position);
      const supplyReason = supplied ? '' : localizeActionError('recovery_out_of_supply', this.locale);
      const incoming = publicUnit?.conditionalIncomingCombat?.map(p => `<li>${escapeHtml(p.enemyId)}: ${this.locale === 'ja' ? '攻撃された場合' : 'if attacked'} D${p.attack} → ${t('barbedWire')} -${p.wallDamage} / HP${p.remainingWallHp}; Human -${p.humanDamage} / HP${p.remainingHumanHp}</li>`).join('');
      body.innerHTML = '' + (incoming ? `<details><summary>${this.locale === 'ja' ? '条件付き被攻撃予測（移動予測を含まない）' : 'Conditional attacks (no movement prediction)'}</summary><ul>${incoming}</ul></details>` : '') + this.renderUnitSheet(unit, publicUnit, publicTile, actions, riskText, supplied, supplyReason);
      return;
    }
    if (selected.kind === 'zombie') {
      const zombie = findUnit(this.state, selected.id);
      if (!zombie || zombie.isPlayerUnit) return;
      const publicZombie = this.queryPublicUnit(zombie.id);
      const publicTile = publicMapTileForPosition(this.state, zombie.position, this.queryVisibleTileKeys());
      title.textContent = `${unitLabel(zombie.type, this.locale)} · ${zombie.id}`;
      const waveBadge = zombie.hordeKind === 'final'
        ? t('finalWave')
        : zombie.hordeKind === 'periodic'
          ? t('waveMembership')
          : '';
      summary.textContent = `HP ${zombie.hp}/${zombie.maxHp} · ${t('attack')} ${publicZombie?.attack ?? zombie.attack} · ${t('movement')} ${publicZombie?.effectiveMovement ?? zombie.movement} · ${t('range')} ${publicZombie?.effectiveRange ?? zombie.range}`;
      body.innerHTML = '' + this.renderZombieSheet(zombie, publicZombie, publicTile, waveBadge);
      return;
    }
    if (selected.kind === 'hex') {
      const publicTile = publicMapTileForPosition(this.state, selected.position, this.queryVisibleTileKeys());
      this.renderHexSheet(selected.position, body, title, summary, publicTile);
      return;
    }
    if (selected.kind === 'road') {
      const publicTile = publicMapTileForPosition(this.state, selected.position, this.queryVisibleTileKeys());
      body.innerHTML = '';
      const content = document.createElement('div');
      this.renderRoadSheet(selected.position, content, title, summary, publicTile);
      body.insertAdjacentHTML('beforeend', content.innerHTML + this.renderWirePanel(selected.position, publicTile));
      return;
    }
    if (selected.kind === 'checkpoint') {
      const checkpoint = this.state.checkpoints.find((candidate) => candidate.id === selected.id);
      if (!checkpoint) return;
      const publicCheckpoint = this.queryPublicCheckpoint(checkpoint.id);
      const publicTile = publicMapTileForPosition(this.state, checkpoint.position, this.queryVisibleTileKeys());
      body.innerHTML = '';
      const content = document.createElement('div');
      this.renderCheckpointSheet(checkpoint, content, title, summary, publicCheckpoint, publicTile);
      body.insertAdjacentHTML('beforeend', content.innerHTML);
      return;
    }
    const facility = this.state.facilities.find((candidate) => candidate.id === selected.id);
    if (!facility) return;
    const publicFacility = this.queryPublicFacility(facility.id);
    const publicTile = publicMapTileForPosition(this.state, facility.position, this.queryVisibleTileKeys());
    title.textContent = facilityLabel(facility.type, this.locale);
    const owned = facility.owner === 'player' && facility.status === 'owned';
    const statusText = facility.status === 'ruined' ? t('ruined') : facility.owner === 'player' ? t('owned') : t('unowned');
    const projectedProduction = publicFacility?.production;
    const projectedPowerUnavailable = projectedProduction?.powerMode === 'required' && !projectedProduction.projectedPowerSupplied;
    const operationText = facility.infected > 0
      ? t('infected')
      : facility.status === 'ruined'
        ? t('ruined')
        : facility.operationalStatus === 'building'
          ? t('stateBuilding')
          : facility.operationalStatus === 'disabled'
            ? t('stateDisabled')
            : facility.operationalStatus === 'recovering'
              ? t('stateRecovering')
        : facility.workers <= 0 && !['armyBase', 'temporaryHousing', 'windPowerPlant'].includes(facility.type)
          ? t('stopped')
          : projectedPowerUnavailable
            ? t('unpoweredForecast')
            : facility.operationalStatus === 'operational' ? t('operational') : t('stopped');
    summary.textContent = `${statusText} · ${operationText} · ${t('location')} ${facility.position.q},${facility.position.r} · ${t('vision')} ${publicFacility?.vision ?? 0}`;
    const city = isCity(facility);
    const facilityInSupply = publicFacility?.inSupply ?? getSuppliedTileKeys(this.state).includes(`${facility.position.q},${facility.position.r}`);
    const housingProjection = publicFacility?.temporaryHousing ?? null;
    const housingOutageForecast = facility.type === 'temporaryHousing'
      ? this.queryEndTurnForecast().housingOutage?.facilities.find((entry) => entry.facilityId === facility.id)
      : undefined;
    const housingOutageLabel = housingProjection?.outageReason === 'power_shortage'
      ? t('housingOutagePowerReason')
      : housingProjection?.outageReason === 'supply_disconnected'
        ? t('housingOutageSupplyReason')
        : t('none');
    const housingDetails = facility.type === 'temporaryHousing'
      ? `<section class="housing-detail" data-housing-detail="true"><div class="section-heading"><h3>${escapeHtml(t('temporaryHousing'))}</h3><span class="status-chip ${housingProjection?.outageReason ? 'is-warning' : 'is-clear'}">${escapeHtml(housingOutageLabel)}</span></div><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('housingCapacity'))}</dt><dd>${facility.workerCapacity}</dd></div><div><dt>${escapeHtml(t('housingPopulation'))}</dt><dd>${facility.workers + facility.infected}</dd></div><div><dt>${escapeHtml(t('housingWorkers'))}</dt><dd>${facility.workers}</dd></div><div><dt>${escapeHtml(t('housingInfected'))}</dt><dd>${facility.owner === 'player' ? facility.infected : escapeHtml(t('unknown'))}</dd></div><div><dt>${escapeHtml(t('facilitySupply'))}</dt><dd>${escapeHtml(facilityInSupply ? t('supplied') : t('outOfSupply'))}</dd></div></dl>${housingOutageForecast ? `<p class="warning-text" data-housing-next-outage="true">${escapeHtml(t('housingOutageForecast'))}: ${escapeHtml(housingOutageForecast.reason === 'power_shortage' ? t('housingOutagePowerReason') : t('housingOutageSupplyReason'))}</p>` : ''}</section>`
      : '';
    const powerSupplyEditor = isPowerSupplyFacility(facility)
      ? (() => {
        const targetEnabled = !facility.powerSupplyEnabled;
        const requested: Extract<GameAction, { type: 'SetPowerSupply' }> = {
          type: 'SetPowerSupply',
          facilityId: facility.id,
          enabled: targetEnabled,
        };
        const availableAction = actionForPowerSupply(this.legalActions(), facility.id, targetEnabled);
        const unavailableReason = availableAction ? null : actionReasonFor(this.state!, requested, this.locale) ?? t('invalidAction');
        const currentPower = facility.powerSupplyEnabled ? t('powerOn') : t('powerOff');
        const projectedPower = projectedProduction?.projectedPowerSupplied ? t('powerSupplied') : t('powerNotSupplied');
        return `<section class="population-editor power-supply-editor" data-power-supply-editor="true"><h3>${escapeHtml(t('powerSupply'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('powerSupply'))}</dt><dd data-power-supply-state="true">${escapeHtml(currentPower)}</dd></div><div><dt>${escapeHtml(t('powerMode'))}</dt><dd>${escapeHtml(powerModeLabel(projectedProduction?.powerMode ?? 'none', this.locale))}</dd></div><div><dt>${escapeHtml(t('projectedPower'))}</dt><dd data-projected-power="true">${escapeHtml(projectedPower)}</dd></div></dl><button class="secondary-button" data-action="toggle-power-supply" data-facility-id="${escapeHtml(facility.id)}" data-enabled="${String(targetEnabled)}" ${availableAction ? '' : 'disabled'}>${escapeHtml(t('powerSupply'))}: ${escapeHtml(targetEnabled ? t('powerOn') : t('powerOff'))}</button>${unavailableReason ? `<p class="warning-text" data-power-supply-reason="true">${escapeHtml(unavailableReason)}</p>` : '<p class="muted" data-power-supply-reason="true"></p>'}</section>`;
      })()
      : '';
    const bounds = workerAssignmentBounds(this.state, facility);
    const canOperatePopulation = owned && facility.infected === 0 && facility.populationOperationalTurn <= this.state.turn;
    const workerAction = actionForWorkerAssignment(this.legalActions(), facility.id, facility.workers);
    const workerProbe = facility.workers < bounds.maximum ? facility.workers + 1 : facility.workers > 0 ? facility.workers - 1 : 0;
    const workerProbeAction: Extract<GameAction, { type: 'AssignWorkers' }> = { type: 'AssignWorkers', facilityId: facility.id, workers: workerProbe };
    const workerReason = !owned
      ? t('invalidAction')
      : facility.infected > 0
        ? t('infected')
        : facility.populationOperationalTurn > this.state.turn
          ? t('facilityNotReady')
          : !workerAction
            ? actionReasonFor(this.state, workerProbeAction, this.locale) ?? t('noChangeAction')
            : null;
    const eligibleCities = city ? this.eligibleCities().filter((candidate) => candidate.id !== facility.id) : [];
    const fromEligible = city && canOperatePopulation && this.eligibleCities().some((candidate) => candidate.id === facility.id);
    const transferDefault = Math.min(1, Math.max(0, facility.workers));
    const cityCap = isCity(facility) ? this.state.config.facilities[facility.type].workerCapacity : null;
    const cityExcess = cityCap === null ? 0 : Math.max(0, facility.workers - cityCap);
    const cityTransfer = city && owned
      ? `<section class="population-editor" aria-labelledby="transfer-heading"><h3 id="transfer-heading">${escapeHtml(t('transferPopulation'))}</h3><label>${escapeHtml(t('toCity'))}<select data-transfer-target="true" ${eligibleCities.length > 0 && fromEligible ? '' : 'disabled'}>${eligibleCities.length > 0 ? eligibleCities.map((candidate) => `<option value="${escapeHtml(candidate.id)}">${escapeHtml(facilityLabel(candidate.type, this.locale))} · ${candidate.workers}/${this.state!.config.facilities[candidate.type].workerCapacity}</option>`).join('') : `<option value="">${escapeHtml(t('noSafeCity'))}</option>`}</select></label><label>${escapeHtml(t('people'))}<output data-transfer-output="true">${transferDefault}</output><input type="range" min="0" max="${Math.max(0, facility.workers)}" step="1" value="${transferDefault}" data-transfer-people="true" data-transfer-slider="true" /></label><input class="numeric-input" type="number" min="0" max="${Math.max(0, facility.workers)}" step="1" value="${transferDefault}" inputmode="numeric" aria-label="${escapeHtml(t('people'))}" data-transfer-people="true" data-transfer-number="true" /><div class="transfer-preview" data-transfer-preview="true"></div><p class="warning-text" data-transfer-reason="true" ${fromEligible && eligibleCities.length > 0 && facility.workers > 0 ? 'hidden' : ''}>${fromEligible && eligibleCities.length > 0 && facility.workers > 0 ? '' : escapeHtml(facility.populationOperationalTurn > this.state.turn ? t('facilityNotReady') : facility.infected > 0 ? t('infected') : t('noSafeCity'))}</p><button class="secondary-button" data-action="transfer-population" ${eligibleCities.length > 0 && fromEligible && facility.workers > 0 ? '' : 'disabled'}>${escapeHtml(t('transferPopulation'))}</button></section>`
      : '';
    const workerEditor = owned && !city
      ? `<section class="population-editor facility-editor" aria-labelledby="workers-heading"><h3 id="workers-heading">${escapeHtml(t('workers'))}</h3><label>${escapeHtml(t('workers'))}<output data-worker-output="true">${bounds.current}/${bounds.maximum}</output><input type="range" min="${bounds.minimum}" max="${bounds.maximum}" step="1" value="${bounds.current}" data-worker-control="true" data-worker-input="true" data-worker-slider="true" aria-label="${escapeHtml(t('workers'))}" /></label><input class="numeric-input" type="number" min="${bounds.minimum}" max="${bounds.maximum}" step="1" value="${bounds.current}" inputmode="numeric" aria-label="${escapeHtml(t('workers'))}" data-worker-control="true" data-worker-input="true" data-worker-number="true" /><p class="warning-text" data-worker-reason="true" ${workerReason ? '' : 'hidden'}>${workerReason ? escapeHtml(workerReason) : ''}</p><button class="secondary-button" data-action="assign-workers" ${workerAction && canOperatePopulation ? '' : 'disabled'}>${escapeHtml(t('assignWorkers'))}</button></section>`
      : '';
    const recruitment = renderRecruitmentAccordion(this.state, facility, this.legalActions(), this.locale);
    const armyBaseDetails = publicFacility ? renderArmyBaseDetails(publicFacility, this.locale) : '';
    const isDecommissionableType = facility.constructible && ['civilianDroneBase', 'reliefSupplyCenter'].includes(facility.type);
    const decommissionRefund = publicFacility?.decommissionRefundCivilianGoods ?? (facility.type === 'reliefSupplyCenter' ? Math.floor(this.state.config.facilities.reliefSupplyCenter.buildCivilianGoods / 2) : Math.ceil(this.state.config.facilities.civilianDroneBase.buildCivilianGoods / 2));
    const decommissionAction: Extract<GameAction, { type: 'DecommissionConstructibleFacility' }> = {
      type: 'DecommissionConstructibleFacility',
      facilityId: facility.id,
    };
    const decommissionReason = isDecommissionableType
      ? actionReasonFor(this.state, decommissionAction, this.locale)
      : null;
    const decommissionControl = isDecommissionableType
      ? `<section class="decommission-editor" data-decommission-editor="true"><h3>${escapeHtml(t('decommissionFacility'))}</h3><p>${escapeHtml(t('decommissionRefund'))}: <strong>${decommissionRefund} ${escapeHtml(t('civilianGoods'))}</strong></p><button class="secondary-button" data-action="decommission-facility" data-facility-id="${escapeHtml(facility.id)}" ${decommissionReason ? 'disabled' : ''}>${escapeHtml(t('decommissionFacility'))}</button>${decommissionReason ? `<p class="warning-text" data-decommission-reason="true">${escapeHtml(decommissionReason)}</p>` : '<p class="muted" data-decommission-reason="true"></p>'}</section>`
      : '';
    body.innerHTML = renderHealthDetails(this.state, this.locale, facility.id) + (facility.type === 'nuclearPowerPlant' ? renderNuclearObjective(this.state,this.locale) : '') + '' + `${powerSupplyEditor}<section class="location-card"><dl class="location-grid"><div><dt>${escapeHtml(city ? t('cityResidents') : t('workers'))}</dt><dd>${facility.owner === 'player' ? facility.workers : escapeHtml(t('unknown'))}${cityCap === null ? `/${facility.workerCapacity}` : `/${cityCap}`}</dd></div>${cityCap !== null ? `<div><dt>${escapeHtml(t('overcrowding'))}</dt><dd>${cityExcess > 0 ? escapeHtml(formatPercent(cityExcess / Math.max(1, cityCap), this.locale)) : '0%'}</dd></div>` : ''}<div><dt>${escapeHtml(t('infected'))}</dt><dd>${facility.owner === 'player' ? facility.infected : escapeHtml(t('unknown'))}</dd></div></dl>${facility.owner === 'player' && facility.infected > 0 ? `<p class="warning-text">${escapeHtml(t('infected'))}: ${facility.infected}</p>` : ''}${city && projectedPowerUnavailable ? `<p class="warning-text"><strong>${escapeHtml(t('unpoweredForecast'))}</strong>: ${escapeHtml(t('powerReason'))} · ${escapeHtml(powerReasonLabel(projectedProduction?.projectedPowerReason, this.locale))}</p>` : ''}${city && facility.populationOperationalTurn > this.state.turn ? `<p class="warning-text">${escapeHtml(t('facilityNotReady'))}</p>` : ''}</section>${housingDetails}${armyBaseDetails}${workerEditor}${cityTransfer}${recruitment}${decommissionControl}`;
    body.insertAdjacentHTML('beforeend', (facility.type==='airBase'?renderMilitaryDrone(this.state,facility.id,this.locale)+renderFacilityObjectives(this.state,this.locale):'')+this.renderFacilityForecast(publicFacility));
    this.updateTransferPreview();
    this.updateRecruitmentReasons();
  }

  private renderZombieSheet(
    zombie: UnitState,
    publicZombie: AgentUnitObservation | undefined,
    publicTile: AgentMapTileObservation | undefined,
    waveBadge: string,
  ): string {
    const t = this.translator();
    const publicAttack = publicZombie?.attack ?? zombie.attack;
    const publicMovement = publicZombie?.effectiveMovement ?? effectiveZombieMovement(zombie);
    const publicRange = publicZombie?.effectiveRange ?? publicZombie?.range ?? zombie.range;
    const publicAttackCharges = publicZombie?.attackChargesRemaining ?? zombie.attackChargesRemaining;
    const publicMaxAttackCharges = publicZombie?.maxAttackCharges ?? zombie.maxAttackCharges;
    const badge = waveBadge ? `<span class="status-chip zombie-wave-badge">${escapeHtml(waveBadge)}</span>` : '';
    const finalBadge = zombie.hordeKind === 'final' ? `<p class="warning-text">${escapeHtml(t('finalWaveMembership'))}</p>` : '';
    return `<section class="zombie-detail-panel" data-zombie-panel="true"><div class="section-heading"><h3>${escapeHtml(unitLabel(zombie.type, this.locale))}</h3>${badge}</div><dl class="location-grid"><div><dt>${escapeHtml(t('hp'))}</dt><dd>${zombie.hp}/${zombie.maxHp}</dd></div><div><dt>${escapeHtml(t('attack'))}</dt><dd>${publicAttack}</dd></div><div><dt>${escapeHtml(t('attackCharge'))}</dt><dd>${publicAttackCharges}/${publicMaxAttackCharges}</dd></div><div><dt>${escapeHtml(t('movement'))}</dt><dd>${publicMovement} (${t('baseMovement')} ${publicZombie?.baseMovement ?? zombie.movement} + ${publicZombie?.appliedMovementBonus ?? 0})</dd></div><div><dt>${escapeHtml(t('range'))}</dt><dd>${publicRange}</dd></div></dl>${finalBadge}</section>`;
  }

  private renderUnitSheet(
    unit: UnitState,
    publicUnit: AgentUnitObservation | undefined,
    publicTile: AgentMapTileObservation | undefined,
    actions: readonly GameAction[],
    riskText: string,
    supplied: boolean,
    supplyReason: string,
  ): string {
    const t = this.translator();
    const canWait = actions.some((action) => action.type === 'Wait');
    const proficiency = unitProficiencyViewModel(unit, this.state?.config);
    const proficiencyText = proficiency
      ? `${proficiencyLabel(proficiency.proficiency, this.locale)}${proficiency.veteranPromotionPending ? ` (${t('veteranPromotionPending')})` : ''}`
      : '';
    const proficiencyProgress = proficiency
      ? proficiency.proficiency === 'recruit'
        ? `${t('regularIn')} ${Math.max(0, proficiency.recruitSurvivalTurnsRequired - proficiency.recruitSurvivalTurns)} ${t('turns')}`
        : proficiency.proficiency === 'regular'
          ? `${t('veteranIn')} ${Math.max(0, proficiency.veteranZombieKillsRequired - proficiency.regularZombieKills)} / ${proficiency.veteranZombieKillsRequired} ${t('kills')}`
          : `${t('attackCharge')} ${proficiency.attackChargesRemaining} / ${proficiency.maxAttackCharges}`
      : '';
    const proficiencySection = proficiency
      ? `<section class="unit-proficiency" data-unit-proficiency="true"><div class="section-heading"><h3>${escapeHtml(t('proficiency'))}</h3><span class="status-chip">${escapeHtml(proficiencyText)}</span></div><p>${escapeHtml(proficiencyProgress)}</p><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('attackCharge'))}</dt><dd>${proficiency.attackChargesRemaining}/${proficiency.maxAttackCharges}</dd></div><div><dt>${escapeHtml(t('zombieKills'))}</dt><dd>${proficiency.regularZombieKills}/${proficiency.veteranZombieKillsRequired}</dd></div></dl></section>`
      : '';
    const recoveryClass = publicUnit?.recoveryClassIfTurnEndsNow ?? (supplied ? 'rest' : 'outOfSupply');
    const recoveryRate = publicUnit?.recoveryRateIfTurnEndsNow ?? (
      recoveryClass === 'combat'
        ? this.state?.config.naturalRecovery.combatRate ?? 0
        : recoveryClass === 'rest'
          ? this.state?.config.naturalRecovery.restRate ?? 0
          : 0
    );
    const recoveryBaseAmount = publicUnit?.recoveryBaseAmountIfTurnEndsNow ?? 0;
    const recoveryTiming = publicUnit?.recoveryTiming === 'nextPlayerTurnStart'
      ? t('nextPlayerTurnStart')
      : t('unavailable');
    const baseRange = publicUnit?.baseRange ?? unit.range;
    const effectiveRange = publicUnit?.effectiveRange ?? unit.range;
    const rangeReason = publicUnit?.rangeModifierReason === 'carried_military_goods_shortage'
      ? t('carriedMilitaryGoodsShortage')
      : '';
    const infectedFacility = this.state?.facilities.find((facility) =>
      facility.infected > 0 && samePosition(facility.position, unit.position));
    const infectedCheckpoint = this.state?.checkpoints.find((checkpoint) =>
      checkpoint.infected > 0 && samePosition(checkpoint.position, unit.position));
    const infectedTarget = infectedFacility ?? infectedCheckpoint;
    const noiseClass = noiseClassForUnit(unit.type);
    const noiseSection = noiseClass
      ? `<section class="noise-forecast" data-noise-class="${escapeHtml(noiseClass)}"><h3>${escapeHtml(t('noise'))}</h3><p><strong>${escapeHtml(t('noiseClass'))}</strong>: ${escapeHtml(t(`noiseClass${noiseClass[0]!.toUpperCase()}${noiseClass.slice(1)}`))}</p><p class="muted">${escapeHtml(unit.type==='ifv' ? (this.locale==='ja' ? `射撃・進入した各ヘックスから半径${this.state!.config.units.ifv.noiseRadius}の騒音を発生させます。` : `Firing and each entered hex emit noise with radius ${this.state!.config.units.ifv.noiseRadius}.`) : t('noiseCombatHint'))}</p></section>`
      : '';
    const currentFuel = publicUnit?.currentFuel ?? unit.currentFuel;
    const maxFuel = publicUnit?.maxFuel ?? unit.maxFuel;
    const selectedMove = this.pendingMove && publicUnit && this.state
      ? previewMove(this.state, unit.id, this.pendingMove.destination)
      : undefined;
    const refillDemand = publicUnit?.projectedRefillDemandIfTurnEndsNow ?? Math.max(0, maxFuel - currentFuel);
    const refillAmount = publicUnit?.projectedRefillAmountIfTurnEndsNow ?? 0;
    const refillReason = !supplied
      ? t('refillOutOfSupply')
      : refillDemand <= 0
        ? t('refillNotNeeded')
        : refillAmount < refillDemand
          ? t('refillStateFuelShortage')
          : t('refillAvailable');
    const movementMode = selectedMove?.movementMode ?? (publicUnit?.emergencyMovementAvailable ? 'emergency' : 'normal');
    const fuelSection = `<section class="unit-fuel-forecast" data-unit-fuel="true"><h3>${escapeHtml(t('unitFuel'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('currentFuel'))}</dt><dd>${currentFuel}/${maxFuel}</dd></div><div><dt>${escapeHtml(t('movementMode'))}</dt><dd data-movement-mode="${movementMode}">${escapeHtml(t(movementMode === 'emergency' ? 'emergencyMovement' : 'normalMovement'))}</dd></div><div><dt>${escapeHtml(t('emergencyMovementLimit'))}</dt><dd>${publicUnit?.emergencyMovementPoints ?? 0} MP</dd></div>${selectedMove ? `<div><dt>${escapeHtml(t('effectiveMovementCost'))}</dt><dd>${selectedMove.effectiveMovementCost} MP</dd></div><div><dt>${escapeHtml(t('fuelCost'))}</dt><dd>-${selectedMove.fuelCost}</dd></div><div><dt>${escapeHtml(t('fuelAfterMove'))}</dt><dd>${selectedMove.projectedFuelAfterMove}/${maxFuel}</dd></div>` : ''}<div><dt>${escapeHtml(t('refillDemand'))}</dt><dd>${refillDemand}</dd></div><div><dt>${escapeHtml(t('refillAmount'))}</dt><dd>${refillAmount}</dd></div><div><dt>${escapeHtml(t('refillReason'))}</dt><dd>${escapeHtml(refillReason)}</dd></div></dl>${publicUnit?.emergencyMovementAvailable ? `<p class="warning-text">${escapeHtml(t('emergencyMovementActive'))}</p>` : ''}</section>`;
    const militaryGoodsSection = publicUnit
      ? renderUnitMilitaryGoodsDetails(
        publicUnit,
        this.locale,
        unit.type === 'police' || unit.type === 'nationalGuard'
          ? this.state?.config.units[unit.type].militaryGoodsShortageAttackMultiplier ?? 0.2
          : 0.2,
      )
      : '';
    const infectionSection = infectedTarget
      ? `<section class="infection-forecast"><h3>${escapeHtml(t('infectionForecast'))}</h3><p class="${publicUnit?.infectionContainmentCapable ? 'is-contained' : 'warning-text'}">${escapeHtml(publicUnit?.infectionContainmentCapable ? t('infectionContained') : t('infectionNotContained'))}</p>${publicUnit?.suppressionAvailableIfTurnEndsNow ? `<p class="muted">${escapeHtml(t('automaticSuppression'))}: ${escapeHtml(t('projectedSuppression'))} ${Math.min(infectedTarget.infected, publicUnit.suppressionPower)} · ${escapeHtml(t('suppressionPower'))} ${publicUnit.suppressionPower} · ${escapeHtml(t('cost'))} ${publicUnit.suppressionMilitaryGoodsCost}</p>${publicUnit.suppressionCivilianDamage > 0 ? `<p class="warning-text">${escapeHtml(t('projectedCivilianDamage'))}: ${publicUnit.suppressionCivilianDamage}</p>` : `<p class="muted">${escapeHtml(t('noCivilianDamage'))}</p>`}` : publicUnit?.suppressionStatusIfTurnEndsNow === 'containment_only' ? `<p class="warning-text">${escapeHtml(t('containmentOnly'))}: ${escapeHtml(t('suppressionMilitaryGoodsUnavailable'))}</p>` : `<p class="muted">${escapeHtml(t('automaticSuppressionUnavailable'))}</p>`}</section>`
      : '';
    const selectedAttack = this.pendingAttackTargetId
      ? publicUnit?.attackPreviews.find((candidate) => candidate.targetUnitId === this.pendingAttackTargetId)
      : undefined;
    const preview = this.pendingMove
      ? `<div class="preview-card"><strong>${escapeHtml(t('preview'))} · ${escapeHtml(t(movementMode === 'emergency' ? 'emergencyMovement' : 'normalMovement'))}</strong><p>${escapeHtml(t('path'))}: ${Math.max(0, this.pendingMove.path.length - 1)} <span>→ ${this.pendingMove.destination.q},${this.pendingMove.destination.r}</span></p>${selectedMove ? `<p>${escapeHtml(t('effectiveMovementCost'))}: <b>${selectedMove.effectiveMovementCost} MP</b> · ${escapeHtml(t('fuelCost'))}: <b>-${selectedMove.fuelCost}</b> · ${escapeHtml(t('fuelAfterMove'))}: <b>${selectedMove.projectedFuelAfterMove}/${maxFuel}</b></p>` : ''}<p>${escapeHtml(t('interceptionRisk'))}: <b class="risk-${riskText.toLowerCase()}">${escapeHtml(riskText)}</b></p><div class="action-row"><button class="primary-button" data-action="confirm-move">${escapeHtml(t('confirm'))}</button><button class="ghost-button" data-action="cancel-move">${escapeHtml(t('cancel'))}</button></div></div>`
      : selectedAttack
        ? `<div class="preview-card attack-confirm-preview"><strong>${escapeHtml(t('attackPreview'))}</strong>${renderAttackPreview(selectedAttack, this.locale, publicUnit?.attack)}</div>`
        : '';
    const actionHint = this.pendingMove || this.pendingAttackTargetId || this.pendingArtilleryTarget
      ? t('confirmTargetNearby')
      : this.unitActionMode === 'move'
        ? t('selectDestination')
        : this.unitActionMode === 'attack'
          ? t('selectAttackTarget')
          : t('selectUnitAction');
    const artilleryDetails=unit.type==='fieldArtillery'?`<section class="artillery-details"><h3>${this.locale==='ja'?'野戦砲':'Field Artillery'} · ${unit.mode==='packed'?(this.locale==='ja'?'梱包':'Packed'):(this.locale==='ja'?'展開':'Deployed')}</h3><p>${escapeHtml(RULES_V164[this.locale].modes)}</p><p>${escapeHtml(RULES_V164[this.locale].bombardment)}</p><p>${escapeHtml(RULES_V164[this.locale].artillery)}</p><p>${this.locale==='ja'?'次ターンまで行動不可':'Locked until next turn'}: ${publicUnit?.modeLockedUntilTurn??'—'}</p><p>${this.locale==='ja'?'生涯生産 / 予約 / 残枠':'Lifetime / Reserved / Remaining'}: ${publicUnit?.production?.completed??0} / ${publicUnit?.production?.reserved??0} / ${publicUnit?.production?.remaining??0}</p></section>`:'';
    return `${this.state?renderAviationUnit(this.state,unit,this.locale,this.pendingMove?.destination):''}${artilleryDetails}<p class="supply-status ${supplied ? 'is-supplied' : 'is-out-of-supply'}">${escapeHtml(t(supplied ? 'supplied' : 'outOfSupply'))}${supplyReason ? ` · ${escapeHtml(supplyReason)}` : ''}</p>${proficiencySection}${fuelSection}${militaryGoodsSection}<section class="unit-forecast"><h3>${escapeHtml(t('recoveryForecast'))}</h3><p class="recovery-status recovery-${escapeHtml(recoveryClass)}"><strong>${escapeHtml(recoveryClassLabel(recoveryClass, this.locale))}</strong> · ${escapeHtml(formatPercent(recoveryRate, this.locale))} · +${recoveryBaseAmount} HP</p><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('recoveryTiming'))}</dt><dd>${escapeHtml(recoveryTiming)}</dd></div><div><dt>${escapeHtml(t('recoveryBaseAmount'))}</dt><dd>+${recoveryBaseAmount} HP</dd></div></dl><p class="muted">${escapeHtml(t('recoveryConditions'))}: ${escapeHtml(t('recoverySurvivalRequired'))} · ${escapeHtml(t('recoverySupplyRequired'))}</p></section><section class="range-forecast"><h3>${escapeHtml(t('range'))}</h3><p><span>${escapeHtml(t('baseRange'))} ${baseRange}</span> · <strong>${escapeHtml(t('effectiveRange'))} ${effectiveRange}</strong>${rangeReason ? ` · ${escapeHtml(rangeReason)}` : ''}</p></section>${noiseSection}${infectionSection}${preview}<div class="action-row">${canWait ? `<button class="secondary-button" data-action="wait">${escapeHtml(t('wait'))}</button>` : ''}</div><p class="muted">${escapeHtml(actionHint)}</p>`;
  }

  /**
   * Render the public terrain/overlay values for the selected hex. This uses
   * AgentObservation rather than internal map state so the human UI and the
   * public Agent surface stay on the same fair-information boundary.
   */
  private renderTerrainDetails(
    tile: AgentMapTileObservation | undefined,
    vision: number,
    source?: Partial<Pick<AgentUnitObservation, 'terrainDefenseSource' | 'terrainDamageMultiplier' | 'visionMode' | 'terrainLosBlocking'>>,
  ): string {
    if (!tile) return '';
    const t = this.translator();
    const overlays = [
      tile.movementRoad || tile.road ? `${t('roadOverlay')} (${(tile.roadRoles ?? []).map(r => this.locale === 'ja' ? ({trunk:'幹線',collector:'地区連絡道',access:'施設進入路'})[r] : r).join(' / ')})` : null,
      tile.urban ? t('urbanOverlay') : null,
    ].filter((value): value is string => Boolean(value));
    const defenseSource = source?.terrainDefenseSource ?? tile.terrainDefenseSource;
    const damageMultiplier = source?.terrainDamageMultiplier ?? tile.terrainDamageMultiplier;
    const movementCost = tile.effectiveMovementCost === null ? t('blocked') : String(tile.effectiveMovementCost);
    const visibility = tile.visibleToPlayer ? t('visible') : t('hidden');
    const occupancy = tile.playerOccupancyAllowed ? t('playerOccupancyAllowed') : t('playerOccupancyForbidden');
    const visionMode = source?.visionMode;
    const visionRule = visionMode === 'aerial'
      ? t('visionAerialRule')
      : visionMode === 'ground'
        ? t('visionGroundRule')
        : '';
    const visionDetails = visionMode
      ? `<div><dt>${escapeHtml(t('visionMode'))}</dt><dd>${escapeHtml(visionMode === 'aerial' ? t('visionAerial') : t('visionGround'))}</dd></div><div><dt>${escapeHtml(t('terrainLosBlocking'))}</dt><dd>${escapeHtml(source?.terrainLosBlocking ? t('yes') : t('no'))}</dd></div>`
      : '';
    return `<section class="terrain-detail terrain-forecast${tile.playerOccupancyAllowed ? '' : ' spawn-reserve-detail'}" data-terrain="${escapeHtml(tile.terrain)}"><div class="section-heading"><h3>${escapeHtml(t('terrain'))}</h3><span class="status-chip">${escapeHtml(visibility)}</span></div><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('baseTerrain'))}</dt><dd>${escapeHtml(terrainLabel(tile.terrain, this.locale))}</dd></div><div><dt>${escapeHtml(t('roadOverlay'))} / ${escapeHtml(t('urbanOverlay'))}</dt><dd>${escapeHtml(overlays.join(' · ') || t('none'))}</dd></div><div><dt>${escapeHtml(t('effectiveMovementCost'))}</dt><dd>${escapeHtml(movementCost)}</dd></div><div><dt>${escapeHtml(t('defenseSource'))}</dt><dd>${escapeHtml(terrainDefenseLabel(defenseSource, this.locale))}</dd></div><div><dt>${escapeHtml(t('damageMultiplier'))}</dt><dd>×${escapeHtml(String(damageMultiplier))}</dd></div><div><dt>${escapeHtml(t('vision'))}</dt><dd>${escapeHtml(String(Math.max(0, vision)))}</dd></div>${visionDetails}<div><dt>${escapeHtml(t('playerOccupancyAllowed'))}</dt><dd>${escapeHtml(occupancy)}</dd></div></dl>${visionRule ? `<p class="muted">${escapeHtml(visionRule)}</p>` : ''}${tile.playerOccupancyAllowed ? '' : `<p class="warning-text">${escapeHtml(t('spawnReserveReason'))}</p>`}</section>`;
  }

  private renderFacilityForecast(publicFacility: AgentFacilityObservation | undefined): string {
    if (!publicFacility) return '';
    const t = this.translator();
    const production = publicFacility.production;
    const statusLabel = publicFacility.operationalStatus === 'building'
      ? t('stateBuilding')
      : publicFacility.operationalStatus === 'disabled'
        ? t('stateDisabled')
        : publicFacility.operationalStatus === 'recovering'
          ? t('stateRecovering')
          : publicFacility.operationalStatus === 'operational'
            ? t('operational')
            : publicFacility.operationalStatus === 'stopped'
              ? t('stopped')
              : publicFacility.operationalStatus === 'infected'
                ? t('infected')
                : t('ruined');
    const type = publicFacility.type;
    const config = this.state?.config.facilities[type];
    const buildCost = config?.buildCivilianGoods ?? 0;
    const currentVision = publicFacility.vision;
    const visionLimit = type === 'civilianDroneBase' ? config?.visionRadius ?? 10 : currentVision;
    const publicPopulation = publicFacility.owner === 'player' ? `${publicFacility.healthyPopulation}/${publicFacility.populationCapacity}` : t('hidden');
    const publicTargetValue = publicFacility.owner === 'player' ? String(publicFacility.zombieTargetValue) : t('hidden');
    const survivorNotice = publicFacility.earlyCaptureSurvivorReward === 'possible'
      ? (this.locale === 'ja' ? '早期確保でSurvivorを救出できる可能性があります。' : 'Early capture may rescue Survivors.')
      : publicFacility.earlyCaptureSurvivorReward === 'lost'
        ? (this.locale === 'ja' ? '早期確保によるSurvivor救出機会は失われました。' : 'The early-capture Survivor rescue opportunity has been lost.')
        : publicFacility.earlyCaptureSurvivorReward === 'rescued'
          ? (this.locale === 'ja' ? 'Survivorを救出済みです。' : 'Survivors were rescued.')
          : null;
    const facilityFacts = `<section class="facility-facts" data-facility-facts="true"><h3>${escapeHtml(t('facilityStatus'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('facilityStatus'))}</dt><dd>${escapeHtml(statusLabel)}</dd></div><div><dt>${escapeHtml(t('healthyPopulation'))}</dt><dd>${escapeHtml(publicPopulation)}</dd></div><div><dt>${escapeHtml(t('facilitySupply'))}</dt><dd>${escapeHtml(publicFacility.inSupply ? t('supplied') : t('outOfSupply'))}</dd></div><div><dt>${escapeHtml(t('facilityVision'))}</dt><dd>${currentVision}${type === 'civilianDroneBase' ? `/${visionLimit}` : ''}</dd></div><div><dt>${escapeHtml(t('zombieTargetValue'))}</dt><dd>${escapeHtml(publicTargetValue)}</dd></div><div><dt>${escapeHtml(t('constructible'))}</dt><dd>${publicFacility.constructible ? t('owned') : t('none')}</dd></div>${publicFacility.constructible ? `<div><dt>${escapeHtml(t('buildTurn'))}</dt><dd>${publicFacility.builtTurn ?? '—'}</dd></div><div><dt>${escapeHtml(t('buildCost'))}</dt><dd>${buildCost} ${escapeHtml(t('civilianGoods'))}</dd></div><div><dt>${escapeHtml(t('recoveryTurn'))}</dt><dd>${publicFacility.recoveryOperationalTurn ?? '—'}</dd></div>` : ''}</dl>${survivorNotice ? `<p class="${publicFacility.earlyCaptureSurvivorReward === 'lost' ? 'warning-text' : 'muted'}" data-survivor-opportunity="${publicFacility.earlyCaptureSurvivorReward}">${escapeHtml(survivorNotice)}</p>` : ''}</section>`;
    const allowance = this.state?.refineryAllowance;
    const refineryLedger = type === 'refinery' && allowance
      ? `<section class="refinery-allowance-ledger" data-refinery-allowance="true"><h3>${this.locale === 'ja' ? '全国共有Refinery Allowance' : 'Shared national Refinery Allowance'}</h3><dl class="forecast-detail-grid"><div><dt>Initial Refinery Allowance</dt><dd>${allowance.initialAllowance}</dd></div><div><dt>Oil Credits Earned</dt><dd>${allowance.oilCreditsEarned}</dd></div><div><dt>Fuel Refined</dt><dd>${allowance.fuelRefined}</dd></div><div><dt>Remaining Refinery Allowance</dt><dd>${allowance.remainingAllowance}</dd></div></dl><p class="muted">${this.locale === 'ja' ? '全Refineryで共有される全国値です。施設固有在庫ではありません。' : 'This national ledger is shared by every Refinery; it is not facility-specific stock.'}</p>${allowance.remainingAllowance === 0 ? `<p class="warning-text">${escapeHtml(t('crisisReason.refinery_allowance_exhausted'))}</p>` : ''}</section>`
      : '';
    const powerMode = production.powerMode ?? (production.requiresPower ? 'required' : 'none');
    const powerRequirement = powerMode !== 'none' && production.requiredPowerCapacity > 0
      ? String(production.requiredPowerCapacity)
      : t('none');
    const powerGeneration = production.estimatedPowerGeneration > 0
      ? `${production.estimatedPowerGeneration} (${production.powerGenerationPerWorker} / ${t('perWorker')})`
      : t('none');
    const baseProduction = production.baseProduction ?? production.estimatedOutput;
    const projectedProduction = production.projectedProduction ?? production.estimatedOutput;
    const projectedInput = production.estimatedInputConsumption;
    const projectedPower = powerMode === 'none'
      ? t('none')
      : production.projectedPowerSupplied ? t('powerSupplied') : t('powerNotSupplied');
    const powerSupply = isPowerSupplyFacility(publicFacility)
      ? production.powerSupplyEnabled ? t('powerOn') : t('powerOff')
      : t('none');
    const powerReason = powerMode === 'none'
      ? ''
      : powerReasonLabel(production.projectedPowerReason, this.locale);
    const lastPower = powerMode === 'none'
      ? t('none')
      : production.lastPowerSupplied === null
        ? t('unavailable')
        : production.lastPowerSupplied ? t('powerSupplied') : t('powerNotSupplied');
    const recovery = publicFacility.recovery;
    const recoveryLabels: Record<string, string> = this.locale === 'ja' ? {
      cannot_recover: '復旧不可', conditions_required: '復旧条件が不足', ready: '復旧条件を充足',
      suppress_infection: '感染者を鎮圧', clear_visible_enemy: '施設上のゾンビを排除', station_human_unit: '人間ユニットを配置',
      wait_until_operational: '稼働開始ターンを待つ', healthy_population: '健康な人口を配置', supply: '供給網へ接続', allocated_power: '必要電力を確保',
    } : { cannot_recover: 'Cannot recover', conditions_required: 'Recovery conditions missing', ready: 'Recovery conditions met', suppress_infection: 'Suppress infection', clear_visible_enemy: 'Clear the visible enemy', station_human_unit: 'Station a human unit', wait_until_operational: 'Wait for the operational turn', healthy_population: 'Assign healthy population', supply: 'Connect supply', allocated_power: 'Secure allocated power' };
    const recoveryText = (keys: string[]) => escapeHtml(keys.map(key => recoveryLabels[key] ?? key).join(' · ') || t('none'));
    const garrison = recovery?.garrison;
    const garrisonDetail = garrison ? `<p>${this.locale==='ja'?'駐留部隊':'Garrison'}: ${escapeHtml(garrison.unitId)} · ${this.locale==='ja'?'鎮圧力':'Suppression power'} ${garrison.suppressionPower} · ${t('attackCharges')} ${garrison.attackChargesRemaining} · ${t('militaryGoods')} ${garrison.currentMilitaryGoods}/${garrison.suppressionCost} · ${this.locale==='ja'?(garrison.suppressionReadyNow?'現在の鎮圧実行条件を充足':'現在の鎮圧実行条件が不足'):(garrison.suppressionReadyNow?'Current suppression requirements met':'Current suppression requirements missing')}</p>` : `<p>${this.locale==='ja'?'鎮圧可能な駐留部隊の配置が必要です。':'A suppression-capable garrison is required.'}</p>`;
    const recoveryExplanation = recovery ? `<p>${this.locale==='ja'?'駐留による感染の封じ込めは、鎮圧完了・奪還成功を意味しません。':'Containment by a garrison does not mean infection is cleared or recovery has succeeded.'}</p>${garrisonDetail}<p>${this.locale==='ja'?'ターン終了時の公開鎮圧予測':'Public End Turn suppression prediction'}: ${recovery.endTurnPrediction.suppressionAlreadyPublic??t('unknown')} · ${this.locale==='ja'?'復旧した場合の稼働可能ターン':'Operational turn if recovered'} ${recovery.endTurnPrediction.nextOperationalTurnIfRecovered}</p><p class="muted">${this.locale==='ja'?'駐留部隊の生存、残攻撃回数、補給後の軍需品、人口・給電条件に依存します。敵の行動や非公開の感染によって結果が変わり、成功は保証されません。':'Depends on garrison survival, remaining charges, ammunition after resupply, population and power. Enemy actions and hidden infection may change the outcome; success is not guaranteed.'}</p>` : '';
    const recoveryDetail = recovery ? `<details><summary>${this.locale === 'ja' ? '復旧と生産再開条件' : 'Recovery and production requirements'}</summary><p>${recoveryText([recovery.status])} · ${recoveryText(recovery.missingConditions)}</p><p>${this.locale === 'ja' ? '復旧予定ターン' : 'Scheduled recovery turn'}: ${recovery.scheduledOperationalTurn ?? '—'}</p><p>${recoveryText(recovery.productionRequirements)}</p>${recoveryExplanation}<p>${this.locale === 'ja' ? '施設ヘックスの都市地形による被ダメージ補正' : 'Facility urban terrain damage multiplier'} ×${recovery.terrainDefense.multiplier}</p></details>` : '';
    const stopped = production.stoppedReason
      ? `<p class="warning-text"><strong>${escapeHtml(t('stoppedReason'))}</strong>: ${escapeHtml(stoppedReasonLabel(production.stoppedReason === 'power_unavailable' ? production.projectedPowerReason : production.stoppedReason, this.locale))}</p>`
      : '';
    const powerWarning = powerMode !== 'none' && !production.projectedPowerSupplied
      ? `<p class="warning-text"><strong>${escapeHtml(t('unpoweredForecast'))}</strong>: ${escapeHtml(powerReason || t('powerReason'))}</p>`
      : '';
    const infection = publicFacility.infectedPopulation === null ? `<section class="infection-forecast"><h3>${escapeHtml(t('infectionForecast'))}</h3><p>${escapeHtml(t('infected'))}: ${escapeHtml(t('unknown'))}</p></section>` : publicFacility.infectedPopulation > 0
      ? `<section class="infection-forecast"><h3>${escapeHtml(t('infectionForecast'))}</h3><p class="${publicFacility.infectionContained ? 'is-contained' : 'warning-text'}">${escapeHtml(publicFacility.infectionContained ? t('infectionContained') : t('infectionNotContained'))}</p><p class="muted">${escapeHtml(t('automaticSuppression'))}: ${publicFacility.projectedSuppression > 0 ? publicFacility.projectedSuppression : t('automaticSuppressionUnavailable')}</p>${publicFacility.projectedCivilianDamage > 0 ? `<p class="warning-text">${escapeHtml(t('projectedCivilianDamage'))}: ${publicFacility.projectedCivilianDamage}</p>` : `<p class="muted">${escapeHtml(t('noCivilianDamage'))}</p>`}</section>`
      : '';
    const specialRule = type === 'reliefSupplyCenter' ? `<p class="muted">${escapeHtml(t('reliefSupplyCenterUse'))}</p><p>${escapeHtml(t('workers'))}: ${production.healthyWorkers} / ${production.operatingWorkers} · ${escapeHtml(t('productionInputDemand'))}: ${escapeHtml(formatResourceAmounts(production.inputRequired, this.locale, true))} · ${escapeHtml(t('productionInputShortage'))}: ${escapeHtml(formatResourceAmounts(production.inputShortage, this.locale, true))}</p>` : type === 'windPowerPlant'
      ? `<p class="muted">${escapeHtml(t('windPowerGeneration'))}: ${publicFacility.windPower?.generation ?? 15} · ${escapeHtml(t('windFuelCost'))}: 0 · ${escapeHtml(t('windZombieTarget'))}: 0 · ${escapeHtml(t('facilityVision'))}: ${currentVision} · ${escapeHtml(t('powerMode'))}: ${escapeHtml(t('powerModeNone'))}${publicFacility.windPower ? ` · ${escapeHtml(t('windBuildLimit'))}: ${publicFacility.windPower.playerBuiltCount}/${publicFacility.windPower.playerBuildLimit}` : ''}</p>`
      : type === 'simpleFarm'
        ? `<p class="muted">${escapeHtml(t('foodPerWorker'))}: 5 · ${escapeHtml(t('powerMode'))}: ${escapeHtml(t('powerModeNone'))} · ${escapeHtml(t('buildCost'))}: ${buildCost}</p>`
        : type === 'civilianDroneBase'
          ? `<p class="muted">${escapeHtml(t('droneVisionFormula'))}: ${publicFacility.healthyPopulation} × 3 = ${currentVision} · ${escapeHtml(t('powerRequirement'))}: 5 · ${escapeHtml(t('buildCost'))}: ${buildCost}</p><p class="muted">${escapeHtml(t('droneVisionValues'))}</p>`
          : '';
    return `${facilityFacts}${refineryLedger}<section class="production-forecast"><h3>${escapeHtml(t('productionForecast'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('powerMode'))}</dt><dd>${escapeHtml(powerModeLabel(powerMode, this.locale))}</dd></div><div><dt>${escapeHtml(t('powerSupply'))}</dt><dd>${escapeHtml(powerSupply)}</dd></div><div><dt>${escapeHtml(t('projectedPower'))}</dt><dd>${escapeHtml(projectedPower)}</dd></div><div><dt>${escapeHtml(t('powerReason'))}</dt><dd>${escapeHtml(powerReason || t('none'))}</dd></div><div><dt>${escapeHtml(t('lastPowerSupplied'))}</dt><dd>${escapeHtml(lastPower)}</dd></div><div><dt>${escapeHtml(t('productionMultiplier'))}</dt><dd>×${production.projectedProductionMultiplier ?? 1}</dd></div><div><dt>${escapeHtml(t('baseProduction'))}</dt><dd>${escapeHtml(formatResourceAmounts(baseProduction, this.locale, true))}</dd></div><div><dt>${escapeHtml(t('projectedProduction'))}</dt><dd>${escapeHtml(formatResourceAmounts(projectedProduction, this.locale, true))}</dd></div><div><dt>${escapeHtml(t('projectedInput'))}</dt><dd>${escapeHtml(formatResourceAmounts(projectedInput, this.locale, true))}</dd></div><div><dt>${escapeHtml(t('powerRequirement'))}</dt><dd>${escapeHtml(powerRequirement)}</dd></div><div><dt>${escapeHtml(t('powerGeneration'))}</dt><dd>${escapeHtml(powerGeneration)}</dd></div></dl><p class="muted">${escapeHtml(t('perWorker'))}: ${escapeHtml(t('currentProduction'))} ${escapeHtml(formatResourceAmounts(production.outputsPerWorker, this.locale))} · ${escapeHtml(t('inputConsumption'))} ${escapeHtml(formatResourceAmounts(production.inputsPerWorker, this.locale))}</p>${specialRule}${powerWarning}${stopped}${recoveryDetail}<p class="muted">${escapeHtml(t('projectedLoss'))}: ${escapeHtml(formatResourceAmounts(production.projectedOutputLossIfInfectedOrOverrun, this.locale))} · ${escapeHtml(t('powerGeneration'))} ${production.projectedPowerLossIfInfectedOrOverrun}</p></section>${infection}`;
  }

  private renderCheckpointSheet(
    checkpoint: CheckpointState,
    body: HTMLElement,
    title: HTMLElement,
    summary: HTMLElement,
    publicCheckpoint?: AgentCheckpointObservation,
    publicTile?: AgentMapTileObservation,
  ): void {
    const t = this.translator();
    const branchId = checkpointBranchId(checkpoint);
    const role = checkpointRoleFor(this.state!, checkpoint);
    const statusLabel = t(checkpoint.status);
    const roleLabel = t(`checkpointRole.${role}`);
    const branch = this.state?.map.roadBranches.find((candidate) => candidate.id === branchId);
    const branchState = this.state?.roadBranches.find((candidate) => candidate.branchId === branchId);
    const branchPanel = this.state ? branchPanelViewModel(this.state, branchId)[0] : undefined;
    const supplied = this.state ? getSuppliedTileKeys(this.state).includes(String(checkpoint.position.q) + ',' + String(checkpoint.position.r)) : false;
    const branchPolicy = branchPanel?.currentPolicy ?? 'normal';
    const policyEditable = role === 'active' && checkpoint.status === 'operational';
    const newPolicyActionAvailable = this.legalActions().some((action) =>
      action.type === 'SetCheckpointPolicy' && action.branchId === branchId);
    const requestedPolicy: Extract<GameAction, { type: 'SetCheckpointPolicy' }> = {
      type: 'SetCheckpointPolicy',
      branchId,
      policy: branchPolicy === 'normal' ? 'strict' : 'normal',
    };
    const newPolicyReason = !policyEditable
      ? t('invalidAction')
      : newPolicyActionAvailable
        ? null
        : actionReasonFor(this.state!, requestedPolicy, this.locale) ?? t('invalidAction');
    const screeningCapacity = publicCheckpoint?.screeningCapacity ?? this.state?.config.refugees.screeningCapacity ?? 20;
    const screeningThroughput = publicCheckpoint?.estimatedScreeningThroughput ?? screeningCapacity / Math.max(1, this.state?.config.refugees.policies[branchPolicy].turns ?? 1);
    const screeningTurns = publicCheckpoint?.currentPolicyTurns ?? this.state?.config.refugees.policies[branchPolicy].turns ?? 0;
    const checkpointQueuePressure = publicCheckpoint ? queuePressureLabel(publicCheckpoint.queuePressureClass, this.locale) : t('none');
    const checkpointBonus = checkpointBonusValue(publicCheckpoint?.checkpointBonus ?? this.state?.config.checkpoint.checkpointBonus);
    const newRelocationAvailable = checkpoint.status === 'operational' && this.checkpointCandidates({
      mode: 'relocate',
      checkpointId: checkpoint.id,
      branchId: checkpoint.branchId ?? checkpoint.direction,
    }).length > 0;
    const activationRequested: Extract<GameAction, { type: 'ActivateCheckpoint' }> = { type: 'ActivateCheckpoint', branchId, checkpointId: checkpoint.id };
    const activationAvailable = Boolean(actionForCheckpointActivation(this.legalActions(), branchId, checkpoint.id));
    const activationReason = (role === 'standby' || role === 'dormant') && !activationAvailable
      ? actionReasonFor(this.state!, activationRequested, this.locale) ?? t('invalidAction')
      : null;
    const statusSummary = roleLabel + ' · ' + statusLabel + ' · ' + formatDirection(checkpoint.direction, this.locale);
    title.textContent = t('checkpoint') + ' · ' + checkpoint.id;
    summary.textContent = `${statusSummary} · ${t('vision')} ${publicCheckpoint?.vision ?? 0}`;
    const branchText = branch ? formatDirection(branch.direction, this.locale) + ' · ' + branch.id : branchId;
    const arrivalText = branchState?.nextArrivalTurn === null
      ? (this.state?.horde.finalHordeStatus !== 'notStarted' ? t('refugeeArrivalsStopped') : t('unavailable'))
      : branchState?.nextArrivalTurn !== undefined
        ? t('arrivalIn') + ' ' + String(Math.max(0, branchState.nextArrivalTurn - this.state!.turn))
        : t('unavailable');
    const queuePeople = Math.max(0, checkpoint.waiting + checkpoint.screening + checkpoint.approved);
    const queueFoodMaintenance = queuePeople * this.state!.config.economy.populationConsumption.food;
    const queueCivilianGoodsMaintenance = queuePeople * this.state!.config.economy.populationConsumption.civilianGoods;
    const arrivalsStopped = this.state!.horde.finalHordeStatus !== 'notStarted';
    const turnAwayRequestedCount = Math.min(1, Math.max(0, checkpoint.waiting));
    const turnAwayAction: Extract<GameAction, { type: 'TurnAwayCheckpointRefugees' }> = {
      type: 'TurnAwayCheckpointRefugees',
      checkpointId: checkpoint.id,
      count: turnAwayRequestedCount,
    };
    const turnAwayEligible = (role === 'active' || role === 'remnant') && checkpoint.waiting > 0;
    const turnAwayReason = turnAwayEligible
      ? actionReasonFor(this.state!, turnAwayAction, this.locale)
      : (role === 'active' || role === 'remnant' ? null : t('checkpointTurnAwayRole'));
    const away = publicCheckpoint?.turnAwayPreview;
    const awayDetails = away ? `<details><summary>${this.locale === 'ja' ? '全審査待ち人口を拒否した場合の維持費' : 'Upkeep if all waiting people are turned away'}</summary><p>${away.maxPeople}${this.locale === 'ja' ? '人が対象。通常食料維持費' : ' waiting people. Base food upkeep'} −${away.foodMaintenanceReduction} · ${this.locale === 'ja' ? '通常民需品維持費' : 'base Civilian Goods upkeep'} −${away.civilianGoodsMaintenanceReduction}</p><p>${this.locale === 'ja' ? '審査中・合格済み人口は対象外です。追加維持費は拒否後の人口で再計算します。' : 'Screening and approved people are excluded. Additional penalties are recalculated after rejection.'}</p></details>` : '';
    const turnAwayControl = `<section class="checkpoint-turn-away" data-turn-away-section="true"><h3>${escapeHtml(t('turnAwayRefugees'))}</h3><p class="muted">${escapeHtml(t('turnAwayHint'))}</p><label>${escapeHtml(t('turnAwayCount'))}<input type="number" min="1" max="${checkpoint.waiting}" step="1" value="${turnAwayRequestedCount || 1}" inputmode="numeric" data-turn-away-count="true" data-checkpoint-id="${escapeHtml(checkpoint.id)}" ${turnAwayEligible ? '' : 'disabled'} /></label><button class="secondary-button" data-action="turn-away-refugees" data-checkpoint-id="${escapeHtml(checkpoint.id)}" ${turnAwayReason || !turnAwayEligible ? 'disabled' : ''}>${escapeHtml(t('turnAwayRefugees'))}</button>${turnAwayReason ? `<p class="warning-text" data-turn-away-reason="true">${escapeHtml(turnAwayReason)}</p>` : '<p class="warning-text" data-turn-away-reason="true" hidden></p>'}<p class="muted">${escapeHtml(t(arrivalsStopped ? 'refugeeRejectionAfterFinal' : 'refugeeRejectionWarning'))}</p>${awayDetails}</section>`;
    const grandfatheredWaiting = publicCheckpoint?.grandfatheredWaiting ?? checkpoint.grandfatheredWaiting ?? 0;
    const grandfatheredPolicy = publicCheckpoint?.grandfatheredPolicy ?? checkpoint.grandfatheredPolicy ?? null;
    const waitingRiskPercent = (forecastEndTurn(this.state!).publicHealth.checkpoints.find(c => c.checkpointId === checkpoint.id)?.probability ?? 0) * 100;
    const queueMaintenance = `<section class="checkpoint-queue-maintenance" data-checkpoint-queue-maintenance="true"><h3>${escapeHtml(t('checkpointQueueMaintenance'))}</h3><dl class="forecast-detail-grid"><div><dt>${escapeHtml(t('checkpointMaintenanceHealthy'))}</dt><dd>${queuePeople}</dd></div><div><dt>${this.locale === 'ja' ? '切替前待機中' : 'Grandfathered waiting'}</dt><dd>${grandfatheredWaiting}${grandfatheredPolicy ? ` · ${escapeHtml(t(grandfatheredPolicy))}` : ''}</dd></div><div><dt>${this.locale === 'ja' ? '待機1人あたりの感染確率' : 'Infection probability per waiting person'}</dt><dd>${waitingRiskPercent}%</dd></div><div><dt>${escapeHtml(t('checkpointMaintenanceFood'))}</dt><dd>${queueFoodMaintenance}</dd></div><div><dt>${escapeHtml(t('checkpointMaintenanceCivilianGoods'))}</dt><dd>${queueCivilianGoodsMaintenance}</dd></div></dl><p class="muted">${escapeHtml(t('infected'))}: ${checkpoint.infected} · ${escapeHtml(t('checkpointMaintenanceHealthy'))} ${escapeHtml(t('checkpointMaintenanceHealthyHint'))}</p>${branchPolicy === 'deny' ? `<p class="muted" data-deny-policy-help="true">${this.locale === 'ja' ? '切替後の新規Arrivalだけを自動拒否します。切替前待機中は保存された旧Policyで審査を続け、既存審査中 / 受入先待ちは維持されます。' : 'Only arrivals after the switch are denied automatically. Grandfathered waiting continues under its saved prior policy; existing screening and approved groups remain.'}</p>` : ''}</section>`;
    const arrivalStopNotice = arrivalsStopped ? `<p class="warning-text refugee-arrivals-stopped" data-refugee-arrivals-stopped="true">${escapeHtml(t('refugeeArrivalsStopped'))}</p>` : '';
    const newPolicies: CheckpointPolicy[] = ['passThrough', 'normal', 'strict', 'deny'];
    const newPolicyOptions = newPolicies.map((policy) => '<option value="' + policy + '" ' + (branchPolicy === policy ? 'selected' : '') + '>' + escapeHtml(t(policy)) + '</option>').join('');
    const policyDetails = checkpointPolicyDetails(this.state!.config.refugees.policies, this.locale);
    const infectionSection = checkpoint.infected > 0
      ? '<section class="infection-forecast"><h3>' + escapeHtml(t('infectionForecast')) + '</h3><p class="' + (publicCheckpoint?.infectionContained ? 'is-contained' : 'warning-text') + '">' + escapeHtml(publicCheckpoint?.infectionContained ? t('infectionContained') : t('infectionNotContained')) + '</p><p class="muted">' + escapeHtml(t('automaticSuppression')) + ': ' + String(publicCheckpoint?.projectedSuppression ?? 0) + '</p>' + ((publicCheckpoint?.projectedCivilianDamage ?? 0) > 0 ? '<p class="warning-text">' + escapeHtml(t('projectedCivilianDamage')) + ': ' + String(publicCheckpoint?.projectedCivilianDamage) + '</p>' : '<p class="muted">' + escapeHtml(t('noCivilianDamage')) + '</p>') + '</section>'
      : '';
    const recoveryLabels: Record<string,string> = this.locale==='ja'
      ? {not_ruined:'陥落していません',suppress_infection:'感染者を0にする',clear_visible_enemy:'同じヘックスの敵を排除する',station_recovery_capable_unit:'復旧可能な部隊を駐留させる'}
      : {not_ruined:'Not ruined',suppress_infection:'Clear the infection',clear_visible_enemy:'Clear the enemy on this Hex',station_recovery_capable_unit:'Station a recovery-capable unit'};
    const recoveryDetails = checkpoint.status==='ruined' && publicCheckpoint?.recovery
      ? `<section><h3>${this.locale==='ja'?'自動復旧条件':'Automatic recovery'}</h3><p>${escapeHtml(RULES_V164[this.locale].checkpoints)}</p><p>${publicCheckpoint.recovery.missing.map(reason=>escapeHtml(recoveryLabels[reason]??reason)).join(' / ')}</p></section>` : '';
    body.innerHTML = '<section class="checkpoint-card checkpoint-status-' + escapeHtml(checkpoint.status) + '" data-checkpoint-id="' + escapeHtml(checkpoint.id) + '" data-checkpoint-role="' + escapeHtml(role) + '" data-checkpoint-status="' + escapeHtml(checkpoint.status) + '"><div class="checkpoint-heading"><strong>' +
      escapeHtml(t('checkpointStatus')) + ': ' + escapeHtml(roleLabel) + ' · ' + escapeHtml(statusLabel) + '</strong><span class="status-chip ' + (supplied ? 'is-supplied' : 'is-out-of-supply') +
      '">' + escapeHtml(supplied ? t('supplied') : t('outOfSupply')) + '</span></div><dl class="location-grid"><div><dt>' +
      escapeHtml(t('branch')) + '</dt><dd>' + escapeHtml(branchText) + '</dd></div><div><dt>' + escapeHtml(t('nextArrival')) +
      '</dt><dd>' + escapeHtml(arrivalText) + '</dd></div><div><dt>' + escapeHtml(t('waiting')) + '</dt><dd>' + String(checkpoint.waiting) +
      '</dd></div><div><dt>' + escapeHtml(t('screening')) + '</dt><dd>' + String(checkpoint.screening) + '</dd></div><div><dt>' +
      escapeHtml(t('approved')) + '</dt><dd>' + String(checkpoint.approved) + '</dd></div><div><dt>' + escapeHtml(t('infected')) +
      '</dt><dd>' + String(checkpoint.infected) + '</dd></div><div><dt>' + escapeHtml(t('checkpointBonus')) + '</dt><dd>' + String(checkpointBonus) + '</dd></div><div><dt>' + escapeHtml(t('screeningCapacity')) + '</dt><dd>' + String(screeningCapacity) + '</dd></div><div><dt>' + escapeHtml(t('screeningThroughput')) + '</dt><dd>' + String(screeningThroughput) + ' / ' + escapeHtml(t('turn')) + '</dd></div><div><dt>' + escapeHtml(t('policyTurns')) + '</dt><dd>' + String(screeningTurns) + '</dd></div><div><dt>' + escapeHtml(t('queuePressure')) + '</dt><dd>' + escapeHtml(checkpointQueuePressure) + '</dd></div><div><dt>' + escapeHtml(t('remainingScreeningTurns')) +
      '</dt><dd>' + String(checkpoint.remainingTurns) + '</dd></div></dl><p class="muted">' + escapeHtml(t('tipCheckpoint')) +
      '</p>' + recoveryDetails + renderHealthDetails(this.state!, this.locale, checkpoint.id) + arrivalStopNotice + queueMaintenance + turnAwayControl + '<p class="checkpoint-role-help"><strong>' + escapeHtml(t('checkpointRole')) + '</strong>: ' + escapeHtml(roleLabel) + '</p><label>' + escapeHtml(t('branchPolicy')) + '<select data-policy="' + escapeHtml(branchId) + '" ' +
       (policyEditable ? '' : 'disabled') + '>' + newPolicyOptions + '</select></label><p class="muted">' + escapeHtml(t('checkpointPolicy')) + ': ' + escapeHtml(t(branchPolicy)) + ' · ' + escapeHtml(t('nextPolicy')) + ': ' + escapeHtml(t(checkpoint.screeningPolicy)) + '</p>' + infectionSection + '<section class="policy-details"><h3>' + escapeHtml(t('policyDetails')) + '</h3><p class="muted">' + escapeHtml(t('policyTradeoff')) + '</p><ul class="policy-list">' + policyDetails + '</ul></section>' +
      (newPolicyReason ? '<p class="warning-text">' + escapeHtml(newPolicyReason) + '</p>' : '') +
      ((role === 'standby' || role === 'dormant') ? '<section class="checkpoint-activation"><p class="muted">' + escapeHtml(t('activateCheckpointHint')) + '</p><button class="secondary-button" data-action="activate-checkpoint" data-branch-id="' + escapeHtml(branchId) + '" data-checkpoint-id="' + escapeHtml(checkpoint.id) + '" ' + (activationAvailable ? '' : 'disabled') + '>' + escapeHtml(t('activateCheckpoint')) + '</button>' + (activationReason ? '<p class="warning-text">' + escapeHtml(activationReason) + '</p>' : '') + '</section>' : '') +
      (newRelocationAvailable ? '<div class="action-row"><button class="secondary-button" data-action="relocate-checkpoint">' +
        escapeHtml(t('relocateCheckpoint')) + '</button></div>' : '') + '</section>';
    return;
  }

  private showToast(message: string): void {
    this.toastMessage = message;
    this.renderToast();
    this.localizeReferences();
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    const timer = setTimeout(() => {
      this.toastMessage = null;
      this.renderToast();
    }, 4500);
    this.noticeTimer = timer;
  }

  private setCheckpointPlacementMessage(message: string | null): void {
    this.checkpointPlacementMessage = message;
    const element = this.root.querySelector<HTMLElement>('[data-checkpoint-inline-message]');
    if (!element) return;
    element.textContent = message ?? '';
    element.hidden = !message;
  }

  private renderToast(): void {
    const toast = this.root.querySelector<HTMLElement>('#toast');
    if (toast) {
      toast.textContent = this.toastMessage ?? '';
      toast.classList.toggle('visible', Boolean(this.toastMessage));
    }
    const status = this.root.querySelector<HTMLElement>('.title-status');
    if (status && this.toastMessage) status.textContent = this.toastMessage;
  }
}

function wireBuildReasonLabel(reason: string | null, locale: Locale): string {
  if (!reason) return '';
  const reasons: Record<string, [string, string]> = {
    wrong_phase: ['現在は建設できません。', 'Construction is unavailable now.'],
    action_limit: ['内政Action枠が残っていません。', 'No action budget remains.'],
    insufficient_resources: ['民需品5と軍需品5が必要です。', 'Requires Civilian Goods 5 and Military Goods 5.'],
    impassable: ['通行禁止地形・出現用外周には建設できません。', 'Cannot build on impassable terrain or the Spawn Reserve.'],
    visibility_required: ['建設先・隣接6ヘックス・隣接する壁の周囲を視認してください。', 'Reveal the destination, its neighbors and the neighbors of adjacent walls.'],
    out_of_supply: ['補給圏内で建設してください。', 'Build inside supply.'],
    occupied: ['施設・検問所跡・部隊・壁のないヘックスが必要です。', 'Requires a Hex without a facility, checkpoint site, unit or wall.'],
    enemy_adjacent: ['敵に隣接する場所には建設できません。', 'Cannot build next to an enemy.'],
    too_many_adjacent_walls: ['新設・既存の各壁に隣接する生存壁は2枚までです。', 'Each living wall can have at most two adjacent living walls.'],
  };
  return reasons[reason]?.[locale === 'ja' ? 0 : 1] ?? reason;
}
