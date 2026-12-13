import type { BaseTerrain, CardinalDirection, CheckpointRole, CheckpointState, FacilityState, FixedMap, HexCoord, HexDirection, PowerMode, UnitState } from '../core/types';
import { hexDirectionBetween, hexDistance, hexKey } from '../core/hex';
import { roadConnections, type RoadNetwork } from '../core/roads';
import { deriveRoadConnectionDirections, BOARD_LOD_ZOOM_THRESHOLD, getFacilityUnitOffset, mapCheckpointAssetLayers, mapFacilityAssetLayers, mapTerrainAsset, mapUnitAssetLayers } from './board-registry';
import type { PublicBoardFrame } from './publicBoard';

export const BOARD_RENDER_LAYER_ORDER = [
  'terrain',
  'road',
  'urban',
  'facility-base',
  'facility-state',
  'fog',
  'obstacle',
  'unit',
  'dynamic',
] as const;

export const BOARD_FALLBACK_LAYER_ORDER = BOARD_RENDER_LAYER_ORDER;
export const BOARD_LOD_THRESHOLD = BOARD_LOD_ZOOM_THRESHOLD;

export const HEX_SIZE = 30;
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;
export const HEX_HEIGHT = HEX_SIZE * 2;
export const WORLD_PADDING = 120;
export const TERRAIN_TEXTURE_SIZE = HEX_SIZE * 2;
export const OVERLAY_TEXTURE_SIZE = HEX_SIZE * 1.85;
export const FACILITY_TEXTURE_SIZE = HEX_SIZE * 1.75;
export const UNIT_TEXTURE_SIZE = HEX_SIZE * 0.95;
// The source has transparent padding; this keeps the visible Fence silhouette
// near the existing 24–34px board readability target without covering Units.
export const OBSTACLE_TEXTURE_SIZE = HEX_SIZE * 1.55;
export const ROAD_TEXTURE_WIDTH = HEX_WIDTH * 2.2;
export const ROAD_TEXTURE_HEIGHT = HEX_HEIGHT;

export const TERRAIN_FILL: Record<'plain' | 'forest' | 'mountain' | 'water', number> = {
  plain: 0x12222d,
  forest: 0x1d3d34,
  mountain: 0x3c3b49,
  water: 0x112b48,
};

export const TERRAIN_LINE: Record<'plain' | 'forest' | 'mountain' | 'water', number> = {
  plain: 0x344b56,
  forest: 0x477c64,
  mountain: 0x777891,
  water: 0x39749b,
};

export const ROAD_DIRECTION_ANGLE: Record<HexDirection, number> = {
  east: 0,
  northEast: -Math.PI / 3,
  northWest: -(2 * Math.PI) / 3,
  west: Math.PI,
  southWest: (2 * Math.PI) / 3,
  southEast: Math.PI / 3,
};

export function roadTextureRotations(directions: readonly HexDirection[]): readonly number[] {
  const rotations: number[] = [];
  const axes = new Set<number>();
  for (const direction of directions) {
    const angle = ROAD_DIRECTION_ANGLE[direction];
    const normalized = ((angle % Math.PI) + Math.PI) % Math.PI;
    const rounded = Math.round(normalized * 1000000) / 1000000;
    if (!axes.has(rounded)) {
      axes.add(rounded);
      rotations.push(angle);
    }
  }
  if (rotations.length === 0) rotations.push(0);
  return rotations;
}

export const getRoadTextureRotations = roadTextureRotations;

/** Limit a Horde warning to the warned capital-outward road branches. */
export function hordeWarningTileKeys(
  map: Readonly<FixedMap>,
  directions: readonly CardinalDirection[],
): readonly string[] {
  const keys = new Set<string>();
  for (const direction of directions) {
    const branch = map.roadBranches.find((candidate) => candidate.direction === direction);
    if (branch) {
      for (const position of branch.roadTiles) keys.add(hexKey(position));
      continue;
    }
    const entrance = map.hordeEntrances.find((candidate) => candidate.direction === direction);
    if (entrance) keys.add(hexKey(entrance.tile));
  }
  return [...keys];
}

/** Public static overlay for the fixed outer-edge Horde Spawn Reserve. */
export function spawnReserveTileKeys(map: Readonly<FixedMap>): readonly string[] {
  return map.tiles.filter((tile) => tile.playerOccupancyAllowed === false).map((tile) => hexKey(tile));
}

export const UNPOWERED_FACILITY_MARKER = '⚡×';

export function shouldShowUnpoweredFacilityMarker(
  facility: Pick<FacilityState, 'owner'>,
  projection: { powerMode: PowerMode; projectedPowerSupplied: boolean } | null | undefined,
): boolean {
  return facility.owner === 'player'
    && projection?.powerMode === 'required'
    && projection.projectedPowerSupplied === false;
}

export function isUnitVisible(unit: Pick<UnitState, 'transportedByUnitId' | 'actionState' | 'isPlayerUnit' | 'position'>, visibleTileKeys: ReadonlySet<string>): boolean {
  return !unit.transportedByUnitId && unit.actionState !== 'destroyed' && (unit.isPlayerUnit || visibleTileKeys.has(hexKey(unit.position)));
}

export function stackUnitOffset(facilityOffset: { x: number; y: number }, index: number, total: number): { x: number; y: number } {
  if (total <= 1) return facilityOffset;
  return { x: facilityOffset.x + (index % 3) * 5, y: facilityOffset.y + Math.floor(index / 3) * 5 };
}

export type Point = { x:number; y:number };
export type BoardLayer = typeof BOARD_RENDER_LAYER_ORDER[number];
const HALF_ROOT3 = Math.sqrt(3) / 2;
export const AXES = [[1,0], [.5,HALF_ROOT3], [-.5,HALF_ROOT3], [-1,0], [-.5,-HALF_ROOT3], [.5,-HALF_ROOT3]] as const;
const CORNERS = [[HALF_ROOT3,.5],[0,1],[-HALF_ROOT3,.5],[-HALF_ROOT3,-.5],[0,-1],[HALF_ROOT3,-.5]] as const;
export const WORLD_ORIGIN = {x:WORLD_PADDING+HEX_WIDTH/2, y:WORLD_PADDING+HEX_HEIGHT/2};
export function hexToWorld({q,r}:HexCoord): Point {
  return {x:WORLD_ORIGIN.x + HEX_WIDTH*(q+r/2), y:WORLD_ORIGIN.y + HEX_SIZE*1.5*r};
}
export function hexPoints(center:Point):Point[] {
  return CORNERS.map(([x,y])=>({x:center.x+HEX_SIZE*x, y:center.y+HEX_SIZE*y}));
}

type BoardUnit = Pick<UnitState,'position'|'isPlayerUnit'|'type'|'hp'|'maxHp'|'mode'|'flightState'|'hordeKind'|'transportedByUnitId'|'actionState'>;
type Site = Pick<FacilityState,'position'|'type'|'status'|'owner'|'operationalStatus'|'infected'>;
type Post = Pick<CheckpointState,'position'|'status'|'infected'> & { role:CheckpointRole };
type Projection = {powerMode: PowerMode; projectedPowerSupplied:boolean; stoppedReason?:string|null};
export interface BoardSource {
  tiles: readonly (HexCoord & { terrain:BaseTerrain; road:boolean; playerOccupancyAllowed:boolean; facilityId?:string|null })[];
  roads?: RoadNetwork;
  blocked: (tile:HexCoord)=>boolean;
  visible: ReadonlySet<string>;
  reserve: ReadonlySet<string>;
  units: readonly BoardUnit[];
  facilities: readonly {site:Site; projection?:Projection}[];
  checkpoints: readonly Post[];
  wire: readonly {position:HexCoord;hp:number;maxHp:number}[];
  warning: 'none'|'periodic'|'final';
  routes: ReadonlySet<string>;
  entrances: ReadonlySet<string>;
  drone?: {center:HexCoord; radius:number}|null;
}

/** The only input adapter used by board-image. Current visibility and occupancy
 * come from the document, never from the first turn's static map payload. */
export function publicBoardSource({map,observation:o}:PublicBoardFrame): BoardSource {
  const warned = o.roadBranches.filter(b=>o.horde.warningDirections.includes(b.direction));
  const drone = o.militaryDrone;
  const blocked = new Set(map.tiles.filter(t=>(t.unobstructedMovementCost === undefined ? t.effectiveMovementCost : t.unobstructedMovementCost)===null).map(hexKey));
  return {
    tiles:[...map.tiles].sort((a,b)=>a.r-b.r || a.q-b.q), roads:map.roads,
    visible:new Set(o.visibleTileKeys), blocked:t=>blocked.has(hexKey(t)),
    reserve:new Set(map.tiles.filter(t=>!t.playerOccupancyAllowed).map(hexKey)),
    units:[...o.units,...o.zombies].map((u,i)=>({
      position:u.position, isPlayerUnit:i<o.units.length, type:u.type, hp:u.hp, maxHp:u.maxHp,
      mode:u.mode, flightState:u.flightState, actionState:u.actionState, transportedByUnitId:u.transportedByUnitId,
      hordeKind:u.isFinalWaveMember?'final':u.isScheduledWaveMember?'periodic':null,
    })),
    facilities:o.facilities.map(f=>({
      site:{ position:f.position,type:f.type,owner:f.owner,status:f.status,operationalStatus:f.operationalStatus,
        infected:f.owner==='player' ? (f.infectedPopulation ?? 0) : Number(f.operationalStatus==='infected') },
      projection:f.production,
    })),
    checkpoints:o.checkpoints, wire:o.barbedWire,
    warning:o.horde.warningType, routes:new Set(warned.flatMap(b=>b.roadTiles.map(hexKey))),
    entrances:new Set(warned.map(b=>hexKey(b.entrance))),
    drone:drone?.active && drone.center ? {center:drone.center,radius:drone.radius} : null,
  };
}
export function facilityMarkers(f:Site, p?:Projection) {
  return { infected:f.infected>0, unpowered:shouldShowUnpoweredFacilityMarker(f,p),
    warning:Boolean(p?.stoppedReason) && f.operationalStatus!=='stopped' && f.status!=='ruined' && f.operationalStatus!=='ruined' && !f.infected };
}
export interface SceneUnit {
  type:BoardUnit['type']; hordeKind:BoardUnit['hordeKind']; player:boolean; airborne:boolean;
  at:Point; health:number|null; asset:ReturnType<typeof mapUnitAssetLayers>;
}
export interface SceneCell extends HexCoord {
  key:string; center:Point; terrain:BaseTerrain; texture:string|null; fog:boolean; urban:boolean; blocked:boolean;
  roads:{ to:Point; role:string; rotation:number }[]; legacyRoad:{rotations:readonly number[]; directions:number[]}|null;
  facility?: {type:Site['type']; asset:ReturnType<typeof mapFacilityAssetLayers>; markers: ReturnType<typeof facilityMarkers>};
  checkpoint?: {role:CheckpointRole; infected:boolean; asset:ReturnType<typeof mapCheckpointAssetLayers>};
  wire?: {health:number|null}; units:SceneUnit[];
  reserve:boolean; warning:number|null; arrow:Point|null; drone:'center'|'edge'|'inside'|null;
}
export interface BoardScene { lod:boolean; cells:SceneCell[] }
const health = (u:{hp:number;maxHp:number})=>u.hp < u.maxHp ? u.hp/Math.max(1,u.maxHp) : null;

export function buildBoardScene(source:BoardSource, view:{zoom:number; fog?:boolean}): BoardScene {
  const facilities = new Map(source.facilities.map(f=>[hexKey(f.site.position),f]));
  const checkpoints = new Map(source.checkpoints.map(c=>[hexKey(c.position),c]));
  const wires = new Map(source.wire.filter(w=>w.hp>0 && source.visible.has(hexKey(w.position))).map(w=>[hexKey(w.position),w]));
  const units = new Map<string,BoardUnit[]>();
  for (const u of source.units) {
    if (!isUnitVisible(u,source.visible)) continue;
    const key=hexKey(u.position), stack=units.get(key) ?? [];
    stack.push(u);
    units.set(key,stack);
  }
  const capital=source.facilities.find(f=>f.site.type==='capital')?.site.position;
  const roads = source.roads && roadConnections(source.roads);
  const legacy = !roads && new Set(source.tiles.filter(t=>t.road).map(hexKey));
  const cells = source.tiles.map((tile):SceneCell=>{
    const {q,r,terrain}=tile, key=hexKey(tile), center=hexToWorld(tile);
    const f=facilities.get(key), cp=checkpoints.get(key), wire=wires.get(key);
    const droneDistance = source.drone && hexDistance(tile,source.drone.center);
    const directions=legacy && tile.road ? deriveRoadConnectionDirections(tile,legacy) : null;
    const offset = getFacilityUnitOffset(Boolean(f||cp||wire));
    const warning=source.warning!=='none' && source.routes.has(key) ? source.warning==='final'?0xff8b69:0xf0c867 : null;
    const stack=units.get(key) ?? [];
    return {
      q,r,key,center,terrain,texture:mapTerrainAsset(terrain).path,urban:Boolean(tile.facilityId||f||cp),
      fog:view.fog!==false && !source.visible.has(key), blocked:source.blocked(tile),
      reserve:source.reserve.has(key), warning, arrow:warning && source.entrances.has(key) && capital ? hexToWorld(capital):null,
      drone:source.drone && droneDistance!=null && droneDistance<=source.drone.radius ? droneDistance===0?'center':droneDistance===source.drone.radius?'edge':'inside' : null,
      roads:(roads?.get(key)??[]).map(edge=>({to:hexToWorld(edge.position),role:edge.role,
        rotation:ROAD_DIRECTION_ANGLE[hexDirectionBetween(tile,edge.position)!]})),
      legacyRoad:directions && {rotations:roadTextureRotations(directions), directions:directions.map(d=>ROAD_DIRECTION_ANGLE[d])},
      facility:f && {type:f.site.type,asset:mapFacilityAssetLayers(f.site),markers:facilityMarkers(f.site,f.projection)},
      checkpoint:cp && {role:cp.role,infected:cp.infected>0,asset:mapCheckpointAssetLayers(cp)},
      wire:wire && {health:health(wire)},
      units:stack.map((u,index)=>{
        const delta=stackUnitOffset(offset,index,stack.length);
        return { type:u.type, hordeKind:u.hordeKind, player:u.isPlayerUnit, airborne:u.flightState==='airborne',
          at:{x:center.x+delta.x,y:center.y+delta.y}, health:health(u), asset:mapUnitAssetLayers(u) };
      }),
    };
  });
  return { lod:view.zoom<BOARD_LOD_THRESHOLD, cells };
}
