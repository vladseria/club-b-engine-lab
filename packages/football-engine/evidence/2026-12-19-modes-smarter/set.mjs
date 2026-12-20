// Friendly modes, "are the men still smart?" (19 Dec 2026, evidence only): the task list for row.ts. 64 league pairings
// (the tiredness calibration's block L at seed 0, every ninth of its 72 ordered pairings left out, as the headcount
// trial's directional run) x three arms (base: no mode; survival; jar) = 192 matches.
// (20 Dec) With MODES_ARMS=glass: the livelier glass's arms instead (the owner: "does a faster ball bounce off the glass
// more?"): base, the Jar as it is (keep 0.6, slide 0.85), and the Jar with keep 0.75 or 0.85, slide 0.85 or 0.9 = 6 arms,
// 384 matches. Each Jar arm carries the engine's `glass` key (practice-walls.ts GlassInput) except today's.
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const ARMS=['base','survival','jar'];
export const GLASS_ARMS={base:null,jar:{},k75:{keep:.75,slide:.85},k85:{keep:.85,slide:.85},k75s90:{keep:.75,slide:.9},k85s90:{keep:.85,slide:.9}};
export function tasks(){
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8);
 if(process.env.MODES_ARMS==='glass')return l0.flatMap(t=>Object.entries(GLASS_ARMS).map(([arm,g])=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm,
  ...(g?{mode:'jar'}:{}),...(g&&g.keep!==undefined?{glass:g}:{})})));
 return l0.flatMap(t=>ARMS.map(arm=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm})));
}
if(process.argv[1]?.endsWith('2026-12-19-modes-smarter/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}`);
}
