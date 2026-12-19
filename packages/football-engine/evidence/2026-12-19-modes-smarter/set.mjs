// Friendly modes, "are the men still smart?" (19 Dec 2026, evidence only): the task list for row.ts. 64 league pairings
// (the tiredness calibration's block L at seed 0, every ninth of its 72 ordered pairings left out, as the headcount
// trial's directional run) x three arms (base: no mode; survival; jar) = 192 matches.
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const ARMS=['base','survival','jar'];
export function tasks(){
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8);
 return l0.flatMap(t=>ARMS.map(arm=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm})));
}
if(process.argv[1]?.endsWith('2026-12-19-modes-smarter/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, arms ${ARMS.join(' ')}`);
}
