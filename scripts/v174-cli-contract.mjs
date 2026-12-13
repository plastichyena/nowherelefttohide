// Compare the original locally bundled HEAD against the updated checkout.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const original=resolve('output/v173-original');
const work=resolve(process.argv[2]);
mkdirSync(work);
const commit=JSON.parse(readFileSync('validation/v174-original.json')).commit;
const env={...process.env,NLTH_GIT_COMMIT:commit,NLTH_BUILD_ID:commit};
const cli=[join(original,'session-cli.mjs'), resolve('dist/portable/session-cli.mjs')];
function call(index,args,input,cwd=work,fail=false) {
  const result=spawnSync(process.execPath,[cli[index],...args],{env,cwd,input:JSON.stringify(input),windowsHide:true,encoding:'utf8',maxBuffer:96*1024*1024});
  assert.equal(result.status,fail?1:0,args[0]+' '+result.stderr.slice(0,400));
  if (fail) assert.equal(result.stdout,'');
  return JSON.parse(fail?result.stderr:result.stdout);
}
const digest=contents=>createHash('sha256').update(contents).digest('hex');
function files(root) {
  return Object.fromEntries(readdirSync(root,{recursive:true}).filter(p=>!p.includes('.lock-history')&&statSync(join(root,p)).isFile()).sort()
    .map(p=>[p,digest(readFileSync(join(root,p)))]));
}
const copy=join(work,'legacy-sessions');
cpSync(join(original,'sessions'),copy,{recursive:true});
const legacy=[];
for(const [command,extra] of [['board-image',[]],['status',[]],['load-checkpoint',['--checkpoint=final-turn-002-d000003','--new-session-id=refused']]]){
  const before=files(copy);
  const response=call(1,[command,'--root='+copy,'--session=won',...extra],undefined,work,true);
  assert.equal(response.code,'session_version_mismatch');
  if(command==='board-image')assert.deepEqual(Object.keys(response),['ok','code','error']);
  const after=files(copy);
  const paths=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k]);
  assert.ok(paths.every(k=>command!=='board-image'&&k.includes('diagnostics')&&!(k in before)));
  assert.ok(!existsSync(join(copy,'refused')));
  legacy.push({command,code:response.code,gameAndCheckpointBytesUnchanged:true,diagnosticsAppended:paths.length});
}
console.log('Legacy checks',legacy);
const roots=[join(work,'reference'),join(work,'current')];
for(const root of roots)mkdirSync(root);
const help=call(0,['--help']);
const {boardImage,commands,...other}=call(1,['--help']);
assert.deepEqual({...other,commands:commands.slice(0,-1)},help);
assert.equal(commands.at(-1),'board-image');
const differences={};
function compare(a,b,where,record) {
  if (a===b)return;
  if (a && b && typeof a==='object' && typeof b==='object'){
    assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),where);
    for(const k of Object.keys(a))compare(a[k],b[k],where+'.'+k,record);
    return;
  }
  assert.equal(typeof a,typeof b,where);
  const path=where.replace(/\.\d+\./g,'.[].');
  if(!record.includes(path))record.push(path);
}
const common=['--session=check'];
function pair(command,args=[],input) {
  const [a,b]=roots.map((root,i)=>call(i,[command,...common,...args],input,root));
  const paths=[];
  if(command==='query'){
    assert.deepEqual(b.value.sessionBoardImage,boardImage);
    delete b.value.sessionBoardImage;
  }
  compare(a,b,'$',paths);
  // A release changes version strings, digests of versioned documents and
  // their compressed sizes. Each store also has its own id, clock and paths.
  for(const path of paths) assert.match(path,/\.(appVersion|descriptor\.build|createdAt|committedAt|storeId|hash|\w+Hash|compressedBytes|artifactPath|replayZipPath|rules\.v169\.(ja|en)\.compatibility)$/,command+' '+path);
  differences[command]=paths;
  assert.equal(b.ok,true);
  console.log(command,paths.length);
  return b;
}
const end={type:'EndTurn'};
pair('new',['--seed=1','--map-mode=fixed']);
pair('status');
pair('preview',['--revision=0'],end);
pair('preview-batch',['--revision=0'],[end]);
pair('step',[],{action:end,expectedRevision:0});
const checkpoint=pair('save-checkpoint').checkpoint.checkpointId;
pair('list-checkpoints');
pair('load-checkpoint',['--checkpoint='+checkpoint,'--new-session-id=branch']);
pair('query',['--target=api','--revision=1']);
const plan={expectedRevision:1,actions:[{action:end,decisionSummary:'Portable validation',requestId:'end'}]};
for(const root of roots)writeFileSync(join(root,'plan.json'),JSON.stringify(plan));
pair('play-turn',['--input=plan.json']);
pair('artifact',['--out=result.zip']);
assert.equal(Object.keys(differences).length,11);
for(const root of roots)assert.ok(!readdirSync(root,{recursive:true}).some(f=>/\.png(\.pending)?$/i.test(f)));
const defaults=call(1,['board-image',...common,'--frame=area','--center=25,25'],undefined,roots[1]);
assert.equal(defaults.image.path,join(roots[1],'output/board-images/check/check-r2-current-area-q25r25x8.png'));
assert.equal(defaults.image.sha256,digest(readFileSync(defaults.image.path)));
assert.deepEqual(defaults.warnings,[]);
const report={legacy,helpOnlyAdded:true,noImplicitPng:true,commandsCompared:11,differences};
writeFileSync(join(work,'summary.json'),JSON.stringify(report,null,2)+'\n');
writeFileSync('validation/v174-contract.json',JSON.stringify(report,null,2)+'\n');
console.log('Compared');
