// Rewind spike (22 Dec 2026, evidence only): the task list for row.ts. The friendly modes' studies' pairings: the
// tiredness calibration's block L (Global's round-7 sides, real squads with their benches, the league injuries key a
// friendly also carries, the AI clubs' planned orders), seed 0, every ninth of its 72 ordered pairings left out (as
// ../2026-12-19-modes-smarter/set.mjs), the first RW_PAIRS of them.
//   RW_PAIRS=<n>   pairings (default 40)
//   RW_ARMS=<a,b>  arms: plain | jar | survival (the card held by side 0), and <mode>-both (both sides hold one);
//                  default plain,jar,survival
//   node set.mjs   prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const ARMS=['plain','jar','survival','plain-both','jar-both','survival-both'];
export function tasks(){
 const n=Number(process.env.RW_PAIRS??40),arms=(process.env.RW_ARMS??'plain,jar,survival').split(',');
 for(const a of arms)if(!ARMS.includes(a))throw Error(`unknown arm ${a}`);
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8).slice(0,n);
 return l0.flatMap(t=>arms.map(arm=>({...t,id:`RW:${t.pair}:${arm}`,block:'RW',arm})));
}
if(process.argv[1]?.endsWith('2026-12-22-rewind-spike/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}`);
}
