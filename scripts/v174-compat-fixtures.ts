// Run once in a clean checkout of 69178c4 with vite-node --script.
// All staging is confined to regression tests. The public ZIP uses real Session commits.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, strToU8 } from 'fflate';
import { GameEngine } from '../src/core/engine';
import { createDefaultConfig } from '../src/core/config';
import * as versions from '../src/core/versions';
import type { GameState } from '../src/core/types';
import { createTerminalSessionFixture, terminalFixtureAction } from '../src/testing/v171-session-fixture';
import { AutoSaveStore, encodeSaveCode, exportSaveJson } from '../src/persistence/save';
import { SessionStore } from '../src/session/store';
import { SessionService } from '../src/session/service';
import { resolveSessionIdentity } from '../src/session/agent-adapter';

if (versions.APP_VERSION !== '1.7.3') throw Error('Generate on the original v1.7.3 checkout only');
const commit = '69178c4e3385d3dea2a257c4e61cd6aeda3ac414';
const identity = resolveSessionIdentity({ NLTH_BUILD_ID: commit, NLTH_GIT_COMMIT: commit });
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const seed = 42;
const cases = [];
const dir = 'output/v173-original';
mkdirSync(dir, { recursive: true });
function save(name: string, state: GameState, actions: unknown[]) {
  let autosave = '', key = '';
  const storage = { getItem: () => autosave, setItem(k: string, value: string) { key = k; autosave = value; } };
  if (!new AutoSaveStore({ storage }).save(state).ok) throw Error('autosave');
  const code = encodeSaveCode(state), json = exportSaveJson(state);
  const path = 'src/testing/fixtures/v173-' + name + '.json.gz';
  writeFileSync(path, gzipSync(strToU8(JSON.stringify({ key, autosave, code, json })), { mtime: 0 }));
  cases.push({ name, actions, path, sha256: sha(readFileSync(path)), formats: { autosave: sha(autosave), code: sha(code), json: sha(json) } });
}
const game = new GameEngine(seed, createDefaultConfig({ mapMode: 'fixed' }));
const turns = Array.from({ length: 3 }, () => ({ type:'EndTurn' } as const));
for (const action of turns) if (game.step(action).error) throw Error('EndTurn');
save('ongoing', game.getState() as GameState, turns);
for (const outcome of ['lost','won'] as const) {
  const store = new SessionStore(join(dir, 'sessions'));
  const api = new SessionService(store, createTerminalSessionFixture(identity.buildId, outcome), identity);
  api.newSession({ sessionId: outcome, seed, mapMode: 'fixed' });
  const actions = [{ type:'Wait', unitId:'missing' }, { type:'Wait', unitId:'police-1' },
    terminalFixtureAction(store.load(outcome).privateState as unknown as GameState, outcome)];
  for (const action of actions) api.step(outcome, { action });
  const state = store.load(outcome).privateState as unknown as GameState;
  if (state.result?.outcome !== outcome) throw Error(outcome);
  save(outcome, state, actions);
  if (outcome === 'won') {
    const path = 'src/replay/fixtures/v173-public.zip';
    api.exportArtifact(outcome, path);
    cases.push({ name: 'public', path, actions, sha256: sha(readFileSync(path)), checkpoint: api.listCheckpoints(outcome)[0]?.checkpointId });
  }
}
writeFileSync('validation/v174-original.json', JSON.stringify({ commit, seed, versions, cases }, null, 2) + '\n');
