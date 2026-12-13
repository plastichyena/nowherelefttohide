import type { CardinalDirection, GameState } from '../core/types';
import { deriveCheckpointRole } from '../core/supply';
import { effectiveMovementCost } from '../core/terrain';
import { hexKey } from '../core/hex';
import type { forecastFacilityProduction } from '../core/engine';
import { hordeWarningTileKeys, spawnReserveTileKeys, type BoardSource } from './board-scene';

/** Human-only edge. The CLI never imports this adapter or visibility queries. */
export function humanBoardSource(state: Readonly<GameState>, visible: ReadonlySet<string>,
  projections: ReadonlyMap<string,ReturnType<typeof forecastFacilityProduction>[number]>,
  directions:readonly CardinalDirection[]=state.horde.warningDirections,
  warning:BoardSource['warning']=state.horde.warningType, reserve?:readonly string[]): BoardSource {
  return {
    tiles:state.map.tiles, roads:state.map.roads, visible, warning,
    blocked:t=>effectiveMovementCost(state,t)===null,
    routes:new Set(hordeWarningTileKeys(state.map,directions)),
    entrances:new Set(state.map.hordeEntrances.filter(e=>directions.includes(e.direction)).map(e=>hexKey(e.tile))),
    reserve:new Set(reserve ?? spawnReserveTileKeys(state.map)),
    facilities:state.facilities.map(site=>({site,projection:projections.get(site.id)})),
    checkpoints:state.checkpoints.map(c=>({...c,role:deriveCheckpointRole(state,c)})),
    wire:state.barbedWire, units:state.units, drone:state.militaryDrone,
  };
}
