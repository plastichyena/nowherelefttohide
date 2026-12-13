import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { boardFixture } from '../src/testing/v174-board-fixtures';
import { createAgentObservation } from '../src/agent/observation';
import { publicBoardFrame } from '../src/ui/publicBoard';
import { writeBoardImage } from '../src/session/board-image';
import { createTerminalSessionFixture, terminalFixtureAction } from '../src/testing/v171-session-fixture';
import { GameEngine } from '../src/core/engine';
import type { GameState } from '../src/core/types';

const dir='output/v174-board/public-final';
mkdirSync(dir,{recursive:true});
const entries=[];
for (let n=1;n<=7;n++) {
  const id='F'+n;
  const seed=n===7?42:n===3?7:1;
  const stage=n===7?createTerminalSessionFixture('regression','lost').createNew({seed,agentId:'test'}).exportPrivateState() as unknown as GameState:undefined;
  const s=stage ? GameEngine.fromSnapshot(stage).step(terminalFixtureAction(stage,'lost')).state as GameState : boardFixture(n);
  const observation=createAgentObservation(s);
  const frame=publicBoardFrame(observation);
  const revision=stage?1:s.turn-1;
  const center=observation.facilities.find(f=>f.type==='capital')!.position;
  const images=[];
  for (const kind of ['full','area'] as const) {
    const result=writeBoardImage(id,'output/v174-local',{view:'current',frame:kind==='full'?{kind}:{kind,center,radius:12}},
      {frame,revision,sourceRevision:revision},dir+'/'+id+'-'+kind+'.png');
    if (result.warnings.length) throw Error(JSON.stringify(result.warnings));
    images.push({kind,sha256:result.image.sha256,drawn:result.drawn});
  }
  entries.push({id,seed,turn:s.turn,stateSha256:createHash('sha256').update(JSON.stringify(s)).digest('hex'),
    actions:stage?[terminalFixtureAction(stage,'lost')]:Array.from({length:revision},()=>({type:'EndTurn'})),images});
  console.log(id,s.turn);
}
writeFileSync('validation/v174-board-public.json',JSON.stringify(entries,null,2)+'\n');
