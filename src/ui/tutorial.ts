import { hexDistance } from '../core/hex';
import type { GameAction, GameState, HexCoord } from '../core/types';

export const steps = ['capital', 'workers', 'power', 'health', 'move', 'priority', 'endTurn'] as const;
type Status = 'done' | 'skipped' | 'todo';
export interface Tutorial {
  index: number;
  status: Status[];
  stopped: string[];
  guide: 'open' | 'closed' | 'complete';
  done: boolean;
}
export const beginTutorial = (): Tutorial => ({
  index: 0, status: steps.map(() => 'todo'), stopped: [], guide: 'open', done: false,
});

export type TutorialEvent =
  | { type: 'capital' | 'forecast' | 'crisis' | 'skip' | 'advance' | 'close' | 'resume' }
  | { type: 'jump'; index: number }
  | { type: 'accepted'; action: GameAction };

export function reduceTutorial(state: Tutorial, event: TutorialEvent): Tutorial {
  if (event.type === 'close') return { ...state, guide: 'closed' };
  if (event.type === 'resume') return { ...state, guide: 'open' };
  if (state.guide !== 'open') return state;
  if (event.type === 'jump') {
    if (!steps[event.index] || event.index === state.index) return state;
    return { ...state, index: event.index, done: false, stopped: [] };
  }
  const status = [...state.status];
  if (event.type === 'skip' || (state.done && event.type === 'advance')) {
    if (!state.done) status[state.index] = 'skipped';
    const last = state.index === steps.length - 1;
    return { status, index: last ? state.index : state.index + 1, stopped: [], done: false,
      guide: last ? 'complete' : 'open' };
  }
  if (state.done) return state;
  const step = steps[state.index];
  const action = event.type === 'accepted' ? event.action : undefined;
  if (step === 'power' && action?.type === 'SetPowerSupply' && !action.enabled) {
    return { ...state, stopped: [...new Set([...state.stopped, action.facilityId])] };
  }
  if ((step === 'capital' && event.type === 'capital')
    || (step === 'workers' && action?.type === 'AssignWorkers')
    || (step === 'power' && action?.type === 'SetPowerSupply' && action.enabled && state.stopped.includes(action.facilityId))
    || (step === 'health' && event.type === 'forecast')
    || (step === 'move' && action?.type === 'Move')
    || (step === 'priority' && event.type === 'crisis')
    || (step === 'endTurn' && action?.type === 'EndTurn')) {
    status[state.index] = 'done';
    return { ...state, status, done: true };
  }
  return state;
}

function byId(a: {id: string}, b: {id: string}) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Already public player actions only. A location is never a selection or an order. */
export function tutorialTarget(step: typeof steps[number], state: Readonly<GameState>,
  legal: readonly GameAction[], crisis?: HexCoord): HexCoord | undefined {
  const capital = state.facilities.find(f => f.type === 'capital');
  if (step === 'capital') return capital?.position;
  if (step === 'workers' || step === 'power') {
    const type = step === 'workers' ? 'AssignWorkers' : 'SetPowerSupply';
    const sites = state.facilities.filter(f => f.owner === 'player' &&
      legal.some(a => a.type === type && a.facilityId === f.id)).sort(byId);
    return (sites.find(f => f.type === 'farm') ?? sites[0])?.position;
  }
  if (step === 'move' && capital) {
    const units = state.units.filter(u => u.isPlayerUnit && legal.some(a => a.type === 'Move' && a.unitId === u.id));
    return units.sort((a,b) => hexDistance(a.position,capital.position) - hexDistance(b.position,capital.position)
      || byId(a,b))[0]?.position;
  }
  return step === 'priority' ? crisis : undefined;
}
