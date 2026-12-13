import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, unzlibSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { createAgentObservation } from '../agent/observation';
import { hexKey } from '../core/hex';
import { getPlayerVisibleTileKeys } from '../core/visibility';
import type { GameState } from '../core/types';
import { boardFixture } from '../testing/v174-board-fixtures';
import { createTerminalSessionFixture, terminalFixtureAction } from '../testing/v171-session-fixture';
import { publicBoardFrame } from '../ui/publicBoard';
import { createAgentSessionGameFactory, resolveSessionIdentity } from './agent-adapter';
import { writeBoardImage, type ImageRequest } from './board-image';
import { parseSessionCliArgs, sessionCliHelp } from './session-cli';
import { SessionService } from './service';
import { SessionStore } from './store';
import { BOARD_IMAGE_HELP } from './board-image-help';
import { sha256Json } from './hash';

const identity=resolveSessionIdentity({NLTH_BUILD_ID:'v174-test',NLTH_GIT_COMMIT:'c'.repeat(40)});
const factory=createAgentSessionGameFactory(identity.buildId);
const temp=()=>mkdtempSync(join(tmpdir(),'nlth-v174-'));
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const request:ImageRequest={view:'current',frame:{kind:'area',center:{q:25,r:25},radius:3}};
function setup(game=factory) {
  const dir=temp(), root=join(dir,'sessions'), store=new SessionStore(root);
  const api=new SessionService(store,game,identity);
  api.newSession({sessionId:'sample',seed:1,mapMode:'fixed'});
  return {api,store,dir,root};
}
function files(root:string) {
  return Object.fromEntries(readdirSync(root,{recursive:true,encoding:'utf8'}).sort()
    .filter(f=>!f.includes('.lock-history') && statSync(join(root,f)).isFile())
    .map(f=>[f,sha(readFileSync(join(root,f)))]));
}
function checkPng(p:ReturnType<typeof writeBoardImage>) {
  const {width,height,bytes,sha256,path}=p.image;
  const data=readFileSync(path);
  expect(data.length).toBe(bytes);
  expect(sha(data)).toBe(sha256);
  expect(data.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
  let cursor=8;
  for(const type of ['IHDR','IDAT','IEND']){
    const length=data.readUInt32BE(cursor);
    expect(data.toString('ascii',cursor+4,cursor+8)).toBe(type);
    const chunk=data.subarray(cursor+8,cursor+8+length);
    if(type==='IHDR') {
      expect([chunk.readUInt32BE(0),chunk.readUInt32BE(4)]).toEqual([width,height]);
      expect([...chunk.subarray(8)]).toEqual([8,2,0,0,0]);
    } else if(type==='IDAT') expect(unzlibSync(chunk).length).toBe((width*3+1)*height);
    else expect(length).toBe(0);
    cursor+=12+length;
  }
  expect(cursor).toBe(data.length);
}

it('only accepts the public switches and exposes additive help and API metadata',()=>{
  const args=['board-image','--session=sample'];
  expect(parseSessionCliArgs(args).image).toEqual({view:'current',frame:{kind:'full'}});
  expect(parseSessionCliArgs([...args,'--frame=area','--center=0,0','--view=turn-start']).image)
    .toEqual({view:'turn-start',frame:{kind:'area',center:{q:0,r:0},radius:8}});
  for (const invalid of ['--view=all','--frame=map','--frame=area','--frame=area --center=1.1,2','--frame=area --center=3,4,5',
    '--frame=area --center=0,0 --radius=2','--frame=area --center=0,0 --radius=13','--frame=area --center=3,4 --radius=3.4',
    '--center=1,1','--radius=8','--out=x.jpg','--input=x','--target=api','--cursor=x','--viewer=player','--side=player',
    '--fog=off','--debug','--reveal','--seed=1','--revision=-1','--help','--view=current --view=current']) {
    expect(()=>parseSessionCliArgs([...args,...invalid.split(' ')]),invalid).toThrowError(expect.objectContaining({code:'invalid_cli_argument'}));
  }
  expect(()=>parseSessionCliArgs([...args,'--out=a/../x.png'])).toThrowError(expect.objectContaining({code:'unsafe_path'}));
  const help=sessionCliHelp();
  expect((help.commands as string[]).at(-1)).toBe('board-image');
  expect(help.boardImage).toEqual(BOARD_IMAGE_HELP);
  const {api}=setup();
  expect(api.query('sample',{target:'api'}).value).toMatchObject({sessionBoardImage:BOARD_IMAGE_HELP});
});

it.each([2,3])('synthetic F%i private mutations never influence bytes or the response, while a visible enemy does', index=>{
  const dir=temp(), root=join(dir,'sessions');
  const s=boardFixture(index);
  const visible=getPlayerVisibleTileKeys(s);
  // Vary nonzero counts without crossing public recovery / outage thresholds.
  const site=s.facilities.find(f=>f.owner==='none' && f.status==='unowned')!;
  site.workers=2; site.infected=1;
  const original=createAgentObservation(s), projection=()=>({frame:publicBoardFrame(createAgentObservation(s)),revision:0,sourceRevision:0});
  const render=(file='original')=>writeBoardImage('test',root,{view:'current',frame:{kind:'full'}},projection(),join(dir,file+'.png'));
  const first=render(), before=render();
  expect(before).toEqual({...first,image:{...first.image,reused:true}});
  const hidden=s.units.filter(u=>!u.isPlayerUnit && !visible.has(hexKey(u.position)));
  const free=s.map.tiles.filter(t=>t.movementCost!==null && !s.units.some(u=>hexKey(u.position)===t.key));
  const spots=free.filter(t=>!visible.has(t.key)).map(({q,r})=>({q,r}));
  expect(hidden.length).toBeGreaterThan(1);
  s.units.splice(s.units.indexOf(hidden[1]),1);
  const z=hidden[0];
  z.hp=z.hp>1?z.hp-1:2;
  z.type=z.type==='zombie'?'policeZombie':'zombie';
  z.position=spots[0]; z.noiseTarget=spots[1]; z.inheritedTarget=spots[2]; z.fallbackTarget=spots[3];
  const extra={...z,id:'synthetic-only',position:spots[4]};
  s.units.push(extra);
  s.rngState.calls++; s.rngState.state^=1;
  s.rejectedRefugeesByDirection.north.strictRejected++;
  s.pendingNoisePulses.push({id:'synthetic',center:spots[0],radius:1,sourceKind:'humanCombat',sourceUnitType:'police',emittedTurn:s.turn});
  site.workers++; site.infected++;
  const changed=createAgentObservation(s);
  expect(sha256Json(changed)).toBe(sha256Json(original));
  expect(render()).toEqual(before);
  const {q,r}=free.find(t=>visible.has(t.key))!;
  extra.position={q,r};
  const positive=render('visible');
  expect(positive.drawn.visibleEnemies).toBe(first.drawn.visibleEnemies+1);
  expect(positive.image.sha256).not.toBe(first.image.sha256);
},60000);

it('emits only the public PNG contract and keeps the complete store unchanged across failures and retries',()=>{
  const {api,store,root,dir}=setup();
  const head=api.boardProjection('sample','current',0);
  const out=join(dir,'image.png');
  const before=files(root);
  const full=writeBoardImage('sample',root,{view:'current',frame:{kind:'full'}},head,out);
  checkPng(full);
  const obs=head.frame.observation;
  expect(full.drawn).toEqual({visibleTiles:obs.visibleTileKeys.length,fogTiles:head.frame.map.tiles.length-obs.visibleTileKeys.length,
    playerUnits:obs.units.length,visibleEnemies:obs.zombies.length,facilities:obs.facilities.length,checkpoints:obs.checkpoints.length,barbedWire:obs.barbedWire.length});
  expect(Object.keys(full)).toEqual(['ok','command','sessionId','revision','source','frame','image','coordinates','drawn','renderer','warnings','assetLicense']);
  expect(Object.keys(full.image)).toEqual(['path','mediaType','width','height','bytes','sha256','reused']);
  expect(Buffer.byteLength(JSON.stringify(full))).toBeLessThanOrEqual(2048);
  expect(JSON.stringify(full)).not.toMatch(/data:|base64|police-1|farm-1|unitId|facilityId/i);
  expect(files(root)).toEqual(before);
  const attempt=(path:string,io?:Parameters<typeof writeBoardImage>[5])=>writeBoardImage('sample',root,request,head,path,io);
  const fail=(code:string,run:()=>unknown)=>{
    expect(run).toThrowError(expect.objectContaining({code}));
    expect(files(root)).toEqual(before);
  };
  fail('stale_revision',()=>api.boardProjection('sample','current',1));
  fail('invalid_cli_argument',()=>writeBoardImage('sample',root,{view:'current',frame:{kind:'area',center:{q:99,r:99},radius:4}},head,out));
  fail('output_exists',()=>attempt(out));
  expect(sha(readFileSync(out))).toBe(full.image.sha256);
  fail('unsafe_path',()=>attempt(join(root,'x.png')));
  const link=join(dir,'link');
  symlinkSync(root,link,'junction');
  fail('unsafe_path',()=>attempt(join(link,'x.png')));
  const path=join(dir,'partial.png');
  for(const code of ['EACCES','ENOSPC']){
    fail('board_image_write_failed',()=>attempt(path,{write:(fd,data)=>{
      writeFileSync(fd,data.subarray(0,32)); throw Object.assign(Error('disk fault'),{code});
    }}));
    expect(existsSync(path)).toBe(false);
    expect(existsSync(path+'.pending')).toBe(false);
  }
  fail('board_image_render_failed',()=>attempt(path,{render:()=>{throw Error('render fault');}}));
  expect(existsSync(path)).toBe(false);
  writeFileSync(path+'.pending','other process');
  fail('board_image_write_failed',()=>attempt(path));
  expect(readFileSync(path+'.pending','utf8')).toBe('other process');
  const asset='facilities/facility_capital.png';
  for (const fault of ['missing','crc','interlaced']) {
    const result=attempt(join(dir,fault+'.png'),{readAsset:name=>{
      const bytes=readFileSync(join('public/assets/board',name));
      if(name===asset) {
        if(fault==='missing') throw Error('missing');
        if(fault==='crc') bytes[31]^=1;
        if(fault==='interlaced') bytes[28]=1;
      }
      return bytes;
    }});
    expect(result.warnings).toEqual([{code:'asset_fallback',assets:[asset]}]);
    checkPng(result);
    expect(files(root)).toEqual(before);
  }
  const plan=api.playTurnPlan('sample',{expectedRevision:0,actions:[{action:{type:'EndTurn'},decisionSummary:'continue',requestId:'after'}]});
  expect(plan.executedIndexes).toEqual([0]);
  expect(api.step('sample',{action:{type:'EndTurn'},expectedRevision:1}).accepted).toBe(true);
  expect(store.load('sample').active.decision).toBe(2);
},90000);

it('reconstructs the first matching public turn across branches, including non-advancing decisions and terminal states',()=>{
  const {api}=setup();
  const start=(id='sample')=>api.boardProjection(id,'turn-start').sourceRevision;
  expect(start()).toBe(0);
  expect(api.step('sample',{action:{type:'Wait',unitId:'missing'}}).accepted).toBe(false);
  expect(start()).toBe(0);
  const cp=api.saveCheckpoint('sample');
  api.loadCheckpoint('sample',cp.checkpointId,'child');
  expect(start('child')).toBe(0);
  for (let i=0;i<2;i++) expect(api.step('child',{action:{type:'EndTurn'}}).accepted).toBe(true);
  const first=api.boardProjection('child','current');
  expect(first.revision).toBe(3);
  expect(api.step('child',{action:{type:'Wait',unitId:'police-1'}}).accepted).toBe(true);
  const after=api.boardProjection('child','turn-start');
  expect(after.sourceRevision).toBe(3);
  expect(sha256Json(after.frame)).toBe(sha256Json(first.frame));
  const terminal=setup(createTerminalSessionFixture(identity.buildId,'lost'));
  const initial=terminal.store.load('sample').privateState as unknown as GameState;
  const result=terminal.api.step('sample',{action:terminalFixtureAction(initial,'lost')});
  expect(result.gameOver).toBe(true);
  const end=terminal.api.boardProjection('sample','current');
  expect(end.frame.observation.gameOver).toBe(true);
  expect(terminal.api.boardProjection('sample','turn-start').sourceRevision).toBe(end.frame.observation.turn===initial.turn?0:1);
},90000);

it('produces identical decision chains and full Artifact entries when only one copy requests images',({onTestFinished})=>{
  // Commit and checkpoint hashes also include wall-clock timestamps.
  vi.useFakeTimers({toFake:['Date']});
  onTestFinished(()=>{vi.useRealTimers();});
  const {dir,root,api,store}=setup();
  const other=join(dir,'control');
  cpSync(root,other,{recursive:true});
  const controlStore=new SessionStore(other);
  const control=new SessionService(controlStore,factory,identity);
  for(let i=0;i<2;i++) {
    const head=api.boardProjection('sample','current',i);
    writeBoardImage('sample',root,request,head,join(dir,i+'.png'));
    const input={action:{type:'EndTurn'},expectedRevision:i};
    const clock=Date.UTC(2026,11,13,0,0,i);
    vi.setSystemTime(clock);
    const withImages=api.step('sample',input);
    vi.setSystemTime(clock);
    const plain=control.step('sample',input);
    expect(sha256Json(withImages)).toBe(sha256Json(plain));
  }
  expect(Array.from(store.iterateAllDecisionRecords('sample'),r=>r.decisionHash))
    .toEqual(Array.from(controlStore.iterateAllDecisionRecords('sample'),r=>r.decisionHash));
  const entries=(service:SessionService,name:string)=>{
    const out=service.exportArtifact('sample',join(dir,name+'.zip'));
    return Object.entries(unzipSync(readFileSync(out.artifactPath))).map(([path,bytes])=>[path,sha(bytes)]);
  };
  expect(entries(api,'with-images')).toEqual(entries(control,'control'));
},90000);

it('does not create or repair missing or corrupt storage, write diagnostics, or need private payloads',()=>{
  const {api,store,root,dir}=setup();
  const absent=join(dir,'absent');
  expect(()=>new SessionStore(absent,undefined,{publicReader:true})).toThrow();
  expect(existsSync(absent)).toBe(false);
  const expected=api.boardProjection('sample','current');
  const independent=join(dir,'public-only');
  mkdirSync(independent);
  cpSync(root,independent,{recursive:true,filter:path=>!path.endsWith('private')});
  const publicOnly=new SessionService(new SessionStore(independent,undefined,{publicReader:true}),factory,identity);
  expect(sha256Json(publicOnly.boardProjection('sample','current'))).toBe(sha256Json(expected));
  const loaded=store.load('sample');
  const reader=new SessionStore(root,undefined,{publicReader:true});
  expect(()=>reader.readPayload(loaded.active.privateState)).toThrow();
  writeFileSync(join(root,'sample','run.partial.json'),'invalid');
  const before=files(root);
  expect(()=>api.boardProjection('sample','turn-start')).toThrow();
  expect(files(root)).toEqual(before);
},30000);

it('does not treat a rejected EndTurn as a turn boundary in a synthetic wrong-phase session',()=>{
  const {api}=setup({...factory,createNew(options){
    const privateState=factory.createNew(options).exportPrivateState();
    (privateState as unknown as GameState).phase='economy';
    return factory.restore({privateState,seed:options.seed,agentId:options.agentId,sessionId:'sample',decision:0,traceHeadHash:'0'.repeat(64)});
  }});
  const result=api.step('sample',{action:{type:'EndTurn'}});
  expect(result.accepted).toBe(false);
  expect(result.error?.code).toBe('wrong_phase');
  expect(api.boardProjection('sample','turn-start')).toMatchObject({revision:1,sourceRevision:0});
},30000);


it('uses a 7px glyph for the unselected board’s 9px power marker',()=>{
  const dir=temp(), frame=publicBoardFrame(createAgentObservation(boardFixture(1)));
  const p=writeBoardImage('marker',join(dir,'sessions'),{view:'current',frame:{kind:'area',center:{q:25,r:25},radius:8}},
    {frame,revision:0,sourceRevision:0},join(dir,'power.png'));
  const data=readFileSync(p.image.path), stride=3*p.image.width;
  const rows=unzlibSync(data.subarray(41,41+data.readUInt32BE(33)));
  let run=0, max=0;
  for(let j=0;j<p.image.height;j++) {
    const base=j*(stride+1);
    expect(rows[base]).toBe(1);
    let any=false;
    for(let k=1;k<=stride;k++){
      if (k>3) rows[base+k]+=rows[base+k-3];
      if(k%3===0 && rows[base+k-2]===255 && rows[base+k-1]===207 && rows[base+k]===102) any=true;
    }
    run=any?run+1:0;
    max=Math.max(max,run);
  }
  expect(max).toBe(7);
},30000);


it('does not strand a lock when the read lock archive is unusable',()=>{
  const {dir,root}=setup();
  const broken=join(dir,'bad-archive');
  cpSync(root,broken,{recursive:true,filter:p=>!p.endsWith('.lock-history')});
  writeFileSync(join(broken,'sample','.lock-history'),'not a directory');
  const service=new SessionService(new SessionStore(broken,undefined,{publicReader:true}),factory,identity);
  const before=files(broken);
  expect(()=>service.boardProjection('sample','current')).toThrow();
  expect(files(broken)).toEqual(before);
  expect(existsSync(join(broken,'sample','.active-lock'))).toBe(false);
});
