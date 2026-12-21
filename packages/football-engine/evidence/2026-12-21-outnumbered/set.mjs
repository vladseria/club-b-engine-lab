// Outnumbered defence (21 Dec 2026, evidence only): the task list for row.ts. The league pairings as the friendly-modes
// studies used them: the tiredness calibration's block L (Global's round-7 sides, all 72 ordered pairings of the nine
// clubs, the league injuries key, the AI clubs' planned orders), every ninth pairing left out (64 pairings), at seeds
// 0..OB_SEEDS-1 (seeds 4 and on: the same block L design further on, as the lane read's set.mjs builds them).
//   OB_SEEDS=<n>    seeds (default 4: 256 matches an arm)
//   OB_ARMS=<a,b>   arms: base (the plain league match), survival, jar; default base,survival
//   node set.mjs    prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';

export function tasks(){
 const seeds=Number(process.env.OB_SEEDS??4),arms=(process.env.OB_ARMS??'base,survival').split(',');
 for(const a of arms)if(!['base','survival','jar'].includes(a))throw Error(`unknown arm ${a}`);
 const l=lTasks().filter(t=>t.block==='L');
 const byPair=new Map();for(const t of l){if(!byPair.has(t.pair))byPair.set(t.pair,byPair.size);}
 const l0=l.filter(t=>t.n===0&&byPair.get(t.pair)%9!==8);
 const salt=seed=>Math.imul(seed,2654435761)>>>0,kept=[];
 for(let n=0;n<seeds;n++)for(const t of l0){
  if(n<4){kept.push(l.find(q=>q.pair===t.pair&&q.n===n));continue;}
  const pi=(t.seed-31000)/8,seed=31000+pi*8+n;kept.push({...t,n,seed,kickoff:(pi+n)%2,injuries:{...t.injuries,salt:salt(seed)}});
 }
 return kept.flatMap(t=>arms.map(arm=>({...t,id:`OB:${t.pair}:${t.n}:${arm}`,block:'OB',arm})));
}
if(process.argv[1]?.endsWith('2026-12-21-outnumbered/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, seeds ${[...new Set(t.map(x=>x.n))].join(' ')}, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}`);
}
