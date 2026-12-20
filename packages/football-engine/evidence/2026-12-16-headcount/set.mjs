// Headcount windows (16 Dec 2026, evidence only): the directional task list for row.ts. 64 league pairings (the
// tiredness calibration's block L at seed 0: Global's round-7 sides, all 72 ordered pairings of the nine clubs, every
// ninth left out to stay under 200 matches) x three arms (base, join, leave) = 192 matches. Per pairing: the side the
// window is for alternates (home, away, home, ...), and `at` (the window's not-before, on the clock the match shows) is
// 2:00 to 11:59 from a hash of the pairing, so windows fall in both halves.
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
const fnv=(s,h=2166136261)=>{for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;};
export const ARMS=['base','join','leave'];
export function tasks(){
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8);
 return l0.flatMap((t,i)=>{const hc={side:i%2,at:120+fnv(`${t.pair}#hc`)%600};
  return ARMS.map(arm=>({...t,id:`HC:${t.pair}:${arm}`,block:'HC',arm,hc}));});
}
if(process.argv[1]?.endsWith('2026-12-16-headcount/set.mjs')){
 const t=tasks(),pairs=new Set(t.map(x=>x.pair));
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${pairs.size} pairings; sides ${JSON.stringify([0,1].map(s=>t.filter(x=>x.hc.side===s).length/3))}; at ${Math.min(...t.map(x=>x.hc.at))}-${Math.max(...t.map(x=>x.hc.at))} s`);
}
