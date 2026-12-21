// The lane read (20 Dec 2026, evidence only): the task list for row.ts. League matches only: the tiredness
// calibration's block L (Global's round-7 sides, all 72 ordered pairings of the nine clubs, the league injuries key, the
// AI clubs' planned orders), every ninth pairing left out as the headcount trial and the friendly-modes study did: 64
// pairings, at seeds 0-3 (256 matches an arm).
//   LANE_ARMS unset (the measurement): one arm, no key (256 tasks). Run with --revs base=<main>,probe=working: the same
//     match on main and on this branch with the probe set, so `same` is the probe's parity.
//   LANE_ARMS=<a,b,...> (the prototype's A/B): each named arm of ARMS below, the same 256 matches each.
//   LANE_SEEDS=<n>: seeds 0..n-1 (default 4).
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';

/** The prototype's arms: the engine's opt-in `laneRead` key (src/practice-passing.ts LaneReadInput), or none. */
export const ARMS={
 base:null,
 // the study's calibrated read (practice-lane-read.ts LANE_READ_CURVE): the measured curve, any opponent getting there
 cal:{},
 // the same curve, the kick at its worst opponent as today (does the union matter?)
 calmax:{combine:'max'},
 // (A/B 2) today's read with only the measured ceilings put on it (reach 0.44, keepers 0.55, body 0.36), worst opponent as
 // today: the pessimism at the top taken out, the low end left as it is (the owner's question on its own)
 capped:{shape:'capped',combine:'max'},
 // (follow-up A/B 3) the calibrated set: the lane curve, the carry read with every opponent coming after him (pursuit,
 // a mechanism), the block at the kick and the loft priced on their measured curves
 set:{pursuit:true,launch:true,loft:true},
 // the pursuit alone (today's lane, launch and loft reads): the carry read's mechanism on its own
 pursuit:{lane:false,pursuit:true},
 // (pursuit as the default) the engine as it was before, on a build where pursuit is the default
 frozen:{lane:false,pursuit:false},
 // (follow-up 2) pursuit with only the man who would get to the carrier first coming after him (practice-lane-read.ts presser)
 presser:{lane:false,pursuit:true,presser:true},
 // (follow-up 2) the honest caught read (a tackle from a challenge's reach) on today's engine, and with pursuit
 caught:{lane:false,pursuit:false,caught:true},
 combo:{lane:false,pursuit:true,caught:true},
 // (after the review, v2) pursuit and the caught read that counts a man from a challenge's reach only when he can go in now
 combo2:{lane:false,pursuit:true,caughtNow:true},
 // (the corner deadlock) v2 with the corner step, and today's engine with the corner step alone
 combo2step:{lane:false,pursuit:true,caughtNow:true,cornerStep:true},
 step:{lane:false,pursuit:false,cornerStep:true},
};
export function tasks(){
 const seeds=Number(process.env.LANE_SEEDS??4);
 const l=lTasks().filter(t=>t.block==='L'&&t.n<seeds);
 // the same 64 pairings at every seed (pairing index pi = position within one seed's 72)
 const byPair=new Map();for(const t of l){if(!byPair.has(t.pair))byPair.set(t.pair,byPair.size);}
 let kept=l.filter(t=>byPair.get(t.pair)%9!==8);
 // (follow-up 2) LANE_SEEDS above 4: seeds 4.. the same block L design further on (as confirm.mjs builds them)
 if(seeds>4){const salt=seed=>Math.imul(seed,2654435761)>>>0,l0=kept.filter(t=>t.n===0);
  for(let n=4;n<seeds;n++)for(const t of l0){const pi=(t.seed-31000)/8,seed=31000+pi*8+n;kept.push({...t,id:`LR:${t.pair}:${n}`,n,seed,kickoff:(pi+n)%2,injuries:{...t.injuries,salt:salt(seed)}});}}
 const arms=process.env.LANE_ARMS?process.env.LANE_ARMS.split(','):null;
 if(!arms)return kept.map(t=>({...t,id:`LR:${t.pair}:${t.n}`,block:'LR',arm:'base'}));
 for(const a of arms)if(!(a in ARMS))throw Error(`unknown arm ${a}`);
 return kept.flatMap(t=>arms.map(arm=>({...t,id:`LR:${t.pair}:${t.n}:${arm}`,block:'LR',arm,...(ARMS[arm]?{lane:ARMS[arm]}:{})})));
}
if(process.argv[1]?.endsWith('2026-12-20-lane-read/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, seeds ${[...new Set(t.map(x=>x.n))].join(' ')}, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}`);
}
