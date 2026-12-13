import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GameEngine } from '../core/engine';
import { resolveScenario } from '../core/scenarios';
import type { GameAction } from '../core/types';
import { createAgentObservation } from '../agent/observation';
import { exportSaveJson } from '../persistence/save';
import { beginTutorial, reduceTutorial, steps, tutorialTarget, type TutorialEvent } from './tutorial';
import { createTranslator } from './i18n';
import { tutorialModal } from './tutorialView';

const accepted = (action: GameAction): TutorialEvent => ({type:'accepted', action});
const power = (enabled: boolean, facilityId = 'farm-1') => accepted({type:'SetPowerSupply',facilityId,enabled});
const events: TutorialEvent[] = [
  {type:'capital'}, accepted({type:'AssignWorkers',facilityId:'any',workers:0}), power(true),
  {type:'forecast'}, accepted({type:'Move',unitId:'unit',destination:{q:0,r:0}}), {type:'crisis'}, accepted({type:'EndTurn'}),
];
it('requires each matching UI event or accepted action, including OFF before ON at the same site', () => {
  let state = beginTutorial();
  for (const [i, event] of events.entries()) {
    expect(state.index).toBe(i);
    for (const other of events.filter(e=>e!==event)) expect(reduceTutorial(state,other)).toEqual(state);
    if (i===2) {
      expect(reduceTutorial(state, power(true))).toEqual(state);
      state = reduceTutorial(state, power(false));
      expect(reduceTutorial(state, power(true,'other'))).toEqual(state);
    }
    state=reduceTutorial(state,event);
    expect(state.done).toBe(true);
    state=reduceTutorial(state,{type:'advance'});
  }
  expect(state.guide).toBe('complete');
  expect(state.status).toEqual(Array(7).fill('done'));
});
it('keeps progress across free practice and translations, and permits replaying skipped and done steps',()=>{
  let state=reduceTutorial(beginTutorial(),{type:'skip'});
  expect(state.status[0]).toBe('skipped');
  const closed=reduceTutorial(state,{type:'close'});
  expect(reduceTutorial(closed,events[1])).toEqual(closed);
  expect(reduceTutorial(closed,{type:'resume'})).toEqual(state);
  for (const locale of ['ja','en'] as const) {
    const t=createTranslator(locale);
    expect(tutorialModal(t,state,'list')).toContain(t('tutorial.status.skipped'));
    const recap=tutorialModal(t,null,'recap');
    expect(recap).not.toContain('tutorial-start');
    for(const step of steps) {
      expect(recap).toContain(t('tutorial.step.'+step+'.why'));
      expect(recap).not.toContain(t('tutorial.step.'+step+'.instruction'));
    }
  }
  state=reduceTutorial(state,events[1]);
  state=reduceTutorial(state,{type:'jump',index:0});
  expect(reduceTutorial(state,events[0]).done).toBe(true);
  expect(reduceTutorial(state,{type:'jump',index:1}).done).toBe(false);
});
it('can do all seven tasks in UNA on the first player turn without adding any persisted tutorial fields',()=>{
  const {seed,config}=resolveScenario({scenarioId:'una',mapMode:'fixed',seed:1});
  const engine=new GameEngine(seed,config);
  let state=beginTutorial();
  const act=(action:GameAction)=>{
    const result=engine.step(action);
    expect(result.error).toBeFalsy();
    state=reduceTutorial(state,accepted(action));
  };
  for (const step of steps) {
    const s=engine.getState(), legal=engine.getLegalActions();
    const at=tutorialTarget(step,s,legal);
    const same=(p:{q:number;r:number})=>p.q===at?.q && p.r===at?.r;
    expect(s.turn).toBe(1);
    if (step==='capital') {
      expect(s.facilities.find(f=>same(f.position))?.type).toBe('capital');
      state=reduceTutorial(state,{type:'capital'});
    } else if (step==='workers'||step==='power') {
      const farm=s.facilities.find(f=>same(f.position))!;
      expect(farm.type).toBe('farm');
      if(step==='workers') act({type:'AssignWorkers',facilityId:farm.id,workers:farm.workers+1});
      else for(const enabled of [false,true]) act({type:'SetPowerSupply',facilityId:farm.id,enabled});
    } else if(step==='move') {
      const id=s.units.find(u=>u.isPlayerUnit && same(u.position))!.id;
      act(legal.find(a=>a.type==='Move' && a.unitId===id)!);
      expect(tutorialTarget(step,s,[])).toBeUndefined();
    } else if(step==='endTurn') act({type:'EndTurn'});
    else state=reduceTutorial(state,{type:step==='health'?'forecast':'crisis'});
    expect(state.done).toBe(true);
    state=reduceTutorial(state,{type:'advance'});
  }
  const s=engine.getState();
  expect(s.turn).toBe(2);
  expect(state.guide).toBe('complete');
  for (const text of [JSON.stringify(s),exportSaveJson(s),JSON.stringify(createAgentObservation(s))]) {
    expect(text.includes('"tutorial')).toBe(false);
  }
});
it('uses all approved bilingual strings with the agreed length and digit limits',()=>{
  const keys=Array.from(readFileSync('src/ui/i18n.ts','utf8').matchAll(/'(tutorial\.[^']+)':/g),m=>m[1]);
  expect(new Set(keys).size).toBeGreaterThanOrEqual(70);
  for(const locale of ['ja','en'] as const) {
    const t=createTranslator(locale);
    for(const key of new Set(keys)) {
      const text=t(key);
      expect(text).not.toBe(key);
      expect(text).not.toMatch(/[0-9０-９]/);
      for(const [suffix,ja,en] of [['title',11,20],['instruction',38,76],['why',120,260]] as const) {
        if(key.endsWith('.'+suffix)) expect(Array.from(text).length,key).toBeLessThanOrEqual(locale==='ja'?ja:en);
      }
    }
  }
});
