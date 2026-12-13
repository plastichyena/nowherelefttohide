import { it, expect } from 'vitest';
import { boardFixture } from '../testing/v174-board-fixtures';
import { createTerminalSessionFixture, terminalFixtureAction } from '../testing/v171-session-fixture';
import { GameEngine, forecastFacilityProduction } from '../core/engine';
import { createAgentObservation } from '../agent/observation';
import { getPlayerVisibleTileKeys } from '../core/visibility';
import { publicBoardFrame } from './publicBoard';
import { publicBoardSource, buildBoardScene } from './board-scene';
import { humanBoardSource } from './board-human';
import type { GameState } from '../core/types';

function terminal() {
  const s = createTerminalSessionFixture('regression','lost').createNew({seed:42,agentId:'test'}).exportPrivateState() as unknown as GameState;
  return GameEngine.fromSnapshot(s).step(terminalFixtureAction(s,'lost')).state as GameState;
}
it.each([1,2,3,4,5,6,7])('compares every public layer with the unselected human board F%i', index=>{
  const state=index===7?terminal():boardFixture(index);
  const visible=getPlayerVisibleTileKeys(state);
  const production=new Map(forecastFacilityProduction(state).map(p=>[p.facilityId,p]));
  const human=humanBoardSource(state,visible,production);
  const o=createAgentObservation(state);
  const projected=publicBoardSource(publicBoardFrame(o));
  // BI-18: only non-owned sites may hide their infection counter. Rebuild
  // the expected scene with precisely that single source of information removed.
  const differences=human.facilities.filter(({site})=>site.owner==='none' && (site.infected>0)!==(site.operationalStatus==='infected'));
  const expected=buildBoardScene({...human,facilities:human.facilities.map(entry=>{
    if (!differences.includes(entry)) return entry;
    return {...entry,site:{...entry.site,infected:Number(entry.site.operationalStatus==='infected')}};
  })},{zoom:1});
  console.log('F'+index,'unowned overlay exceptions',differences.length);
  const actual=buildBoardScene(projected,{zoom:1});
  const changes=actual.cells.flatMap((cell,i)=>{
    const reference=expected.cells[i];
    return Object.keys(cell).filter(k=>JSON.stringify(cell[k as keyof typeof cell])!==JSON.stringify(reference[k as keyof typeof cell]))
      .map(k=>[cell.key,k]);
  });
  expect(changes.slice(0,12)).toEqual([]);
  expect(actual).toEqual(expected);
  if (index===4) expect(actual.cells.some(c=>c.drone==='center')).toBe(true);
  if (index===5) expect(actual.cells.some(c=>c.arrow)).toBe(true);
  if (index===6) expect(actual.cells.some(c=>c.facility?.markers.unpowered)).toBe(true);
  if (index===7) expect(o.gameOver).toBe(true);
});
