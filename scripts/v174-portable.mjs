// Usage: node scripts/v174-portable.mjs <clean extracted Player directory> <new QA output>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, cpSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
const player=resolve(process.argv[2]), work=resolve(process.argv[3]), win=process.platform==='win32';
mkdirSync(work);
const digest=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(readFileSync(join(player,'assets/board/SHA256.json')));
assert.deepEqual(manifest,JSON.parse(readFileSync('src/render/board-hashes.json')));
for(const [file,sha] of Object.entries(manifest)) assert.equal(digest(readFileSync(join(player,'assets/board',file))),sha);
for(const path of ['src','node_modules','public','fixtures']) assert.ok(!existsSync(join(player,path)));
for(const path of ['ASSETS_LICENSE.md','assets/board/ASSET_MANIFEST.md']) assert.ok(statSync(join(player,path)).size>100);
const info=readFileSync(join(player,'BUILD_INFO.txt'),'utf8');
const offline=[
 "import {syncBuiltinESMExports} from 'node:module';import net from 'node:net';import http from 'node:http';import https from 'node:https';import dns from 'node:dns';",
 "function deny(){process.stderr.write('NETWORK_DENIED');throw Error('offline')}",
 "globalThis.fetch=net.connect=net.createConnection=net.Socket.prototype.connect=http.get=http.request=https.get=https.request=deny;",
 "for(const ns of [dns,dns.promises])for(const key of Object.keys(ns))if(/^(lookup|resolve|reverse)/.test(key))ns[key]=deny;",
 "syncBuiltinESMExports();process.on('exit',()=>process.stderr.write('\\nRSS='+process.resourceUsage().maxRSS+'\\n'));"
].join('');
const env={...process.env,NLTH_GIT_COMMIT:info.match(/Commit: (.+)/)[1],NLTH_BUILD_ID:info.match(/Build ID: (.+)/)[1],
 NODE_OPTIONS:'--import=data:text/javascript;base64,'+Buffer.from(offline).toString('base64')};
const root=join(work,'sessions');
function fingerprint(directory=root) {
 const files=readdirSync(directory,{recursive:true}).filter(f=>!f.split(/[\\/]/).includes('.lock-history') && statSync(join(directory,f)).isFile()).sort();
 return digest(JSON.stringify(files.map(path=>[path,digest(readFileSync(join(directory,path)))])));
}
function command(args,checkout=false){
 if(checkout)return [process.execPath,[resolve('dist/portable/session-cli.mjs'),...args]];
 if(!win)return ['./run-session.sh',args];
 // All paths for this local smoke are trusted, unquoted CLI arguments.
 for(const value of args) assert.ok(!/[\s&<>|"%!^()]/.test(value));
 return [process.env.ComSpec,['/d','/c','.\\run-session.cmd',...args]];
}
const options={cwd:player,env,windowsHide:true,encoding:'utf8',maxBuffer:64*1024*1024,timeout:45000};
function run(args,{checkout=false,fail,input}={}) {
 const [exe,argv]=command(args,checkout);
 const start=performance.now();
 const r=spawnSync(exe,argv,{...options,input:input && JSON.stringify(input)});
 const ms=Math.round(performance.now()-start);
 assert.ok(!r.error,r.error?.message);
 assert.doesNotMatch(r.stderr,/NETWORK_DENIED/);
 assert.equal(r.status===0,!fail,r.stderr.slice(0,700)+' '+r.stdout.slice(0,150));
 const rss=Number(r.stderr.match(/RSS=(\d+)/)?.[1]);
 assert.ok(rss>0,r.stderr);
 if(fail) assert.equal(r.stdout,'');
 const payload=JSON.parse(fail?r.stderr.replace(/\s*RSS=\d+\s*$/,''):r.stdout);
 if(fail) assert.equal(payload.code,fail);
 return {payload,ms,rss};
}
const matrix=[],performanceRuns=[],integrity=[];
for(const seed of [1,7]) {
 const id='portable-'+seed;
 const common=['--root='+root,'--session='+id];
 let current=run(['new',...common,'--seed='+seed,'--agent-id=qa','--map-mode='+(seed===1?'fixed':'random')]).payload;
 const center=current.observation.facilities.find(f=>f.type==='capital').position;
 const area=['--frame=area','--center='+center.q+','+center.r];
 for(const revision of [0,3]) {
   if (revision) for(let i=0;i<3;i++){
     current=run(['step',...common],{input:{action:{type:'EndTurn'},expectedRevision:i,decisionSummary:'Portable validation.'}}).payload;
     assert.ok(current.accepted);
   }
   assert.equal(current.revision,revision);
   for(const frame of ['full','area']) for(const view of ['current','turn-start']){
     const file=join(work,[id,revision,frame,view].join('-')+'.png');
     const args=['board-image',...common,'--view='+view,'--revision='+revision,'--out='+file,...(frame==='area'?area:[])];
     const before=fingerprint();
     const {payload:p}=run(args);
     assert.equal(fingerprint(),before);
     assert.deepEqual(p.warnings,[]);
     assert.equal(p.source.turn,revision+1);
     assert.equal(p.source.revision,revision);
     assert.equal(p.image.reused,false);
     assert.equal(digest(readFileSync(file)),p.image.sha256);
     const {payload:second}=run(args,{checkout:true});
     assert.deepEqual(second,{...p,image:{...p.image,reused:true}});
     assert.equal(fingerprint(),before);
     matrix.push({seed,revision,frame,view,center,sha256:p.image.sha256,bytes:p.image.bytes});
     console.log(id,revision,frame,view,p.image.bytes);
   }
 }
 const file=join(work,id+'-protected.png');
 writeFileSync(file,'protected');
 for(const [extra,fail] of [[['--out='+file],'output_exists'],[['--view=hidden'],'invalid_cli_argument'],[['--revision=0'],'stale_revision'],[['--out='+join(root,'refused.png')],'unsafe_path']]) {
   const before=fingerprint();
   run(['board-image',...common,...extra],{fail});
   assert.equal(fingerprint(),before);
   assert.equal(readFileSync(file,'utf8'),'protected');
   assert.ok(!existsSync(file+'.pending'));
   integrity.push({seed,fail,before,after:fingerprint()});
 }
 const reserved=join(work,id+'-reserved.png');
 writeFileSync(reserved+'.pending','busy',{flag:'wx'});
 const before=fingerprint();
 run(['board-image',...common,'--out='+reserved],{fail:'board_image_write_failed'});
 assert.equal(fingerprint(),before);
 assert.equal(readFileSync(reserved+'.pending','utf8'),'busy');
 assert.ok(!existsSync(reserved));
 integrity.push({seed,fail:'board_image_write_failed',before,after:fingerprint()});
 const snapshot=run(['status',...common]).payload;
 assert.equal(snapshot.revision,current.revision);
 assert.deepEqual(snapshot.observation,current.observation);
 if(seed===1) {
   for(const frame of ['full','area']){
     const samples=[];
     for(let i=0;i<10;i++) {
       const file=join(work,frame+'-'+i+'.png');
       const {ms,rss,payload}=run(['board-image',...common,'--out='+file,...(frame==='area'?[...area,'--radius=12']:[])]);
       assert.deepEqual(payload.warnings,[]);
       samples.push({ms,peakKiB:rss,bytes:payload.image.bytes,sha256:payload.image.sha256});
     }
     assert.equal(new Set(samples.map(s=>s.sha256)).size,1);
     const times=samples.map(s=>s.ms).sort((a,b)=>a-b);
     const stats={frame,medianMs:(times[4]+times[5])/2,p95Ms:times[9],maxKiB:Math.max(...samples.map(s=>s.peakKiB)),bytes:samples[0].bytes};
     performanceRuns.push({...stats,samples});
     console.log(stats);
   }
 }
}
const concurrent=['--root='+root,'--session=concurrent'];
const created=run(['new',...concurrent,'--seed=1','--agent-id=qa']).payload;
const pinned=join(work,'pinned');
cpSync(root,pinned,{recursive:true});
const [exe,args]=command(['play-turn',...concurrent]);
const child=spawn(exe,args,options);
const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
async function receive(kind){
 const line=await lines.next();
 assert.ok(!line.done,kind);
 const value=JSON.parse(line.value);
 assert.equal(value.kind,kind);
 return value;
}
const start=await receive('start');
const board=['board-image',...concurrent,'--revision=0','--out='+join(work,'concurrent.png')];
const first=run(board).payload;
child.stdin.write(JSON.stringify({type:'preview',action:{type:'EndTurn'},expectedRevision:0})+'\n');
assert.ok((await receive('preview-result')).preview.legal);
assert.equal(run(board).payload.image.reused,true);
const wait=created.legalActions?.find(a=>a.type==='Wait') ?? run(['query',...concurrent,'--target=full-snapshot','--revision=0']).payload.value.legalActions.find(a=>a.type==='Wait');
assert.ok(wait);
for (const [i,action] of [wait,{type:'EndTurn'}].entries()){
 child.stdin.write(JSON.stringify({type:'action',action,expectedRevision:i,decisionSummary:'Portable validation.',requestId:'concurrent-'+i})+'\n');
 assert.ok((await receive('action-result')).accepted);
}
assert.equal((await receive('closed')).reason,'successful_end_turn');
assert.equal(run(['status',...concurrent]).payload.revision,2);
const later=run(board.map(arg=>arg.startsWith('--root=')?'--root='+pinned:arg)).payload;
assert.deepEqual(later,{...first,image:{...first.image,reused:true}});
writeFileSync(join(pinned,'concurrent','run.partial.json'),'invalid');
const damaged=fingerprint(pinned);
const readFailure=run(board.map(arg=>arg.startsWith('--root=')?'--root='+pinned:arg),{fail:'session_corrupt'}).payload;
assert.deepEqual(Object.keys(readFailure),['ok','code','error']);
assert.equal(fingerprint(pinned),damaged);
integrity.push({fail:readFailure.code,before:damaged,after:fingerprint(pinned)});
assert.equal(run(['board-image',...concurrent,'--view=turn-start','--out='+join(work,'next.png')]).payload.source.revision,2);
const report={build:env.NLTH_BUILD_ID,platform:process.platform,assets:Object.keys(manifest).length,networkDenied:true,matrix,performanceRuns,integrity,concurrent:{from:start.revision,source:first.source,to:2}};
writeFileSync('validation/v174-portable-'+process.platform+'.json',JSON.stringify(report,null,2)+'\n');
console.log('Complete');
