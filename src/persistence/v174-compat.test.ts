import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SessionService } from '../session/service';
import { SessionStore } from '../session/store';
import { createAgentSessionGameFactory, resolveSessionIdentity } from '../session/agent-adapter';
import { createHash } from 'node:crypto';
import { gunzipSync, strFromU8 } from 'fflate';
import { it, expect } from 'vitest';
import * as versions from '../core/versions';
import { GameEngine } from '../core/engine';
import { canonicalMapValue } from '../core/map-generation';
import { ReplayPackage, ReplayZip } from '../replay/package';
import { AutoSaveStore, checksum, decodeSaveCode, DEFAULT_AUTOSAVE_KEY, importSaveJson } from './save';
import original from '../../validation/v174-original.json';

it('bumps only the release identity and adds explicit compatibility boundaries', () => {
  const { BOARD_IMAGE_RENDERER_VERSION, PUBLIC_ARTIFACT_COMPATIBLE_APP_VERSIONS, SAVE28_COMPATIBLE_APP_VERSIONS, ...existing } = versions;
  expect(existing).toEqual({...original.versions, APP_VERSION:'1.7.4'});
  expect(BOARD_IMAGE_RENDERER_VERSION).toBe('1.0.0');
  for (const list of [PUBLIC_ARTIFACT_COMPATIBLE_APP_VERSIONS, SAVE28_COMPATIBLE_APP_VERSIONS]) expect(list).toEqual(['1.7.3','1.7.4']);
  const lock = JSON.parse(readFileSync('package-lock.json','utf8'));
  expect([lock.version,lock.packages[''].version,JSON.parse(readFileSync('package.json','utf8')).version]).toEqual(Array(3).fill('1.7.4'));
  expect(new GameEngine(1).getState().mapDescriptor.appVersion).toBe('1.7.4');
});

it.each(original.cases)('reads real v1.7.3 $name fixture without migrating or changing its origin', async entry => {
  const bytes = readFileSync(entry.path);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256);
  if (entry.name==='public') {
    const replay = await new ReplayPackage(new ReplayZip(new Blob([bytes]), new AbortController().signal)).open();
    expect((await replay.decision(0)).record.accepted).toBe(false);
    expect((await replay.decision(1)).record.accepted).toBe(true);
    expect((await replay.decision(2)).after.result?.outcome).toBe('won');
    const identity=resolveSessionIdentity({NLTH_BUILD_ID:original.commit, NLTH_GIT_COMMIT:original.commit});
    const store=new SessionStore(mkdtempSync(join(tmpdir(),'nlth-174-replay-')));
    const service=new SessionService(store,createAgentSessionGameFactory(identity.buildId),identity);
    expect(()=>service.replayArtifact(entry.path)).toThrow(/appVersion/);
    expect(readFileSync(entry.path).equals(bytes)).toBe(true);
    return;
  }
  const {autosave,code,json,key} = JSON.parse(strFromU8(gunzipSync(bytes)));
  const store = new AutoSaveStore({storage:{getItem:k=>k===key?autosave:null, setItem:()=>{throw Error('unexpected write');}}});
  expect(key).toBe('nowhere-left-to-hide:auto-save:v28:v173');
  expect(DEFAULT_AUTOSAVE_KEY).toBe(key);
  const {checksum:_old, ...payload}=JSON.parse(json);
  for (const loaded of [store.load(), decodeSaveCode(code), importSaveJson(json)]) {
    expect(loaded.errors).toEqual([]);
    expect(loaded.migrated).not.toBe(true);
    expect(loaded.state).toEqual(payload.state);
  }
  const engine = GameEngine.fromSnapshot(store.load().state!);
  const result = engine.step({type:'EndTurn'});
  if (entry.name==='ongoing') {
    expect(result.error).toBeNull();
    expect(result.state.mapDescriptor).toEqual(payload.state.mapDescriptor);
  } else expect(result.error?.code).toBe('game_over');
  const originalBuild = payload.state.mapDescriptor.build;
  payload.state.mapDescriptor.build='1.7.4/inland-v1/inland-settings-v1';
  expect(importSaveJson(JSON.stringify({...payload, checksum:checksum(canonicalMapValue(payload))})).errors.join(' ')).toContain('map_descriptor_hash_or_config');
  payload.state.mapDescriptor.build=originalBuild;
  payload.state.mapDescriptor.appVersion='1.7.5';
  const future = importSaveJson(JSON.stringify({...payload, checksum:checksum(canonicalMapValue(payload))}));
  expect(future.valid).toBe(false);
  expect(future.errors.join(' ')).toContain('Unsupported App version');
});
