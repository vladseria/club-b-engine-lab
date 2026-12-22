// Jar saves diagnosis (22 Dec 2026, evidence only): the task list for row.ts. 20 league pairings (the tiredness
// calibration's block L at seed 0) x {plain, the Jar} = 40 matches, each with the Phantom Penalty card as printed for
// side k % 2. The first twelve pairings are the cards tuning round's T2 (every sixth of the 72, pi % 6 === 0), with T2's
// own task fields and ids, so their rows can be checked against T2's stored lab rows; eight more (pi % 6 === 3) are new.
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const MODES=['plain','jar'];
export function tasks(){
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0);
 const t2=l0.filter((_,pi)=>pi%6===0),more=l0.filter((_,pi)=>pi%6===3).slice(0,8);
 const power='phantom-penalty';
 return [...t2.map(t=>[t,'T2']),...more.map(t=>[t,'JX'])].flatMap(([t,B],k)=>MODES.map(m=>({...t,id:`${B}:${t.pair}:${m}:${power}`,block:B,arm:power,
  ...(m==='plain'?{}:{mode:m}),power,side:k%2})));
}
if(process.argv[1]?.endsWith('2026-12-22-jar-saves/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, blocks ${[...new Set(t.map(x=>x.block))].join(' ')}`);
}
