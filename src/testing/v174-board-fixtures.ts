/** Synthetic regression stages only. Never imported by either application entry point. */
import { GameEngine } from '../core/engine';
import { createDefaultConfig } from '../core/config';
import { getPlayerVisibleTileKeys } from '../core/visibility';
import { createUnit } from '../core/state';
import { hexKey, hexDistance } from '../core/hex';
import type { GameState, UnitType } from '../core/types';

export function boardFixture(index: number): GameState {
  const game = new GameEngine(index === 3 ? 7 : 1, createDefaultConfig({ mapMode: index === 3 ? 'random' : 'fixed' }));
  const turns = [0, 0, 3, 9, 0, 7, 0][index];
  for (let i=0; i<turns; i++) {
    const result = game.step({ type:'EndTurn' });
    if (result.error) throw Error(result.error.message);
  }
  const s = game.getState() as GameState;
  const capital = s.facilities.find(f=>f.type==='capital')!;
  const vision = getPlayerVisibleTileKeys(s);
  const occupied = new Set([...s.units,...s.facilities,...s.checkpoints].map(u=>hexKey(u.position)));
  const free = s.map.tiles.filter(t => t.movementCost !== null && !occupied.has(t.key))
    .sort((a,b)=>hexDistance(a,capital.position)-hexDistance(b,capital.position));
  function spot(visible=true) {
    const tile = free.splice(free.findIndex(t=>vision.has(t.key)===visible), 1)[0];
    return { q:tile.q, r:tile.r };
  }
  function add(type:UnitType) {
    const u = createUnit(s, 'regression-' + s.units.length, type, spot());
    s.units.push(u);
    return u;
  }
  if (index === 2 || index === 3) {
    if (!s.units.some(u=>!u.isPlayerUnit && vision.has(hexKey(u.position)))) add('zombie');
    if (!s.units.some(u=>!u.isPlayerUnit && !vision.has(hexKey(u.position)))) s.units.push(createUnit(s,'regression-fog','zombie',spot(false)));
  }
  if (index === 3) {
    const cp = s.checkpoints.find(c=>c.status==='operational')!;
    for (const status of ['operational','remnant','ruined'] as const) {
      const id = 'regression-' + status;
      s.checkpoints.push({...cp, id, position:spot(), status, waiting:0, screening:0, approved:0, infected:0});
      if (status==='operational') s.roadBranches.find(b=>b.activeCheckpointId===cp.id)!.standbyCheckpointIds.push(id);
    }
    s.barbedWire = [true,false].map((visible,i)=>({ id:'wire-'+i, position:spot(visible), hp:12, maxHp:30, builtTurn:s.turn }));
    const farm = s.facilities.find(f=>f.owner==='player' && f.type==='farm')!;
    farm.infected=1; farm.operationalStatus='infected';
    const fallen = s.facilities.find(f=>f.owner==='none')!;
    fallen.status='ruined'; fallen.operationalStatus='ruined'; fallen.infected=2;
  }
  if (index === 4) {
    const air = add('multipurposeHelicopter'), passenger = add('police');
    air.flightState='airborne'; air.cargoUnitId=passenger.id;
    passenger.transportedByUnitId=air.id; passenger.position=air.position;
    add('multipurposeHelicopter').flightState='landed';
    add('fieldArtillery').mode='deployed';
    add('ifv').position=air.position;
    s.militaryDrone={sourceFacilityId:capital.id, center:capital.position, radius:3, startedTurn:s.turn, expiresBeforeTurn:s.turn+2};
  }
  if (index === 5) {
    for (const kind of ['periodic','final'] as const) {
      const u=add('hordeZombie'); u.hordeKind=kind; u.spawnGroupId='regression-'+kind;
    }
  }
  if (index === 6) {
    for (const f of s.facilities) if (f.type==='farm' || f.type==='powerPlant') f.powerSupplyEnabled=false;
    s.resources.fuel=0;
  }
  return s;
}
