// Cards, first set (22 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-22-cards-first-set/row.ts --set ../2026-12-22-cards-first-set/set.mjs --revs cand=working), one
// league match per task on the public lab: the tiredness calibration's block L (Global's round-7 sides, real squads with
// their benches, the league injuries key with ages, the AI clubs' planned orders), as friendlies play with fitness on.
// The row adds the task's friendly mode (none, jar, survival) and, but for the base arm, one card: `{id, side, power}`,
// with the card's printed rule, or (a forced task) the override trigger `always` at the printed minute. It reads the raw
// result with read.ts; it changes nothing in the match.
// (CPU pairs, block CPU2) a task with `cpuPair` plays the same match twice, without the card and with it, back to back on
// the same worker, the order alternating by task: the row's `pair` holds both runs' wall and CPU time. (A first CPU block
// that played each arm as its own task in one long-lived worker read the base and the first card fast and every later
// task about 45% slower, the card or not: the worker slows as it goes, so only adjacent, alternated runs compare.)
import {setCall,setExtra,play as parityPlay} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {readCards} from './read';
export {init,setDry} from '../2026-10-21-engine-as-data/parity';

let withoutCard=false;
setCall((t:any,teams:any[])=>{
 const call=callFor(t,teams)??{};
 const card=t.power&&!withoutCard?[{id:`card-${t.power}`,side:t.side,power:t.power,...(t.forced?{trigger:{kind:'always'}}:{})}]:undefined;
 return {...call,...(t.mode?{mode:t.mode}:{}),...(card?{cards:card}:{})};
});
setExtra((runs:any[],_teams:any[],t:any)=>{
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 return {arm:t.arm,pair:t.pair,mode:t.mode??'plain',power:t.power??null,side:t.side??null,forced:!!t.forced,...readCards(r,t)};
});
export function play(t:any){
 if(!t.cpuPair)return parityPlay(t);
 const runs:Record<string,any>={},order=t.cpuPair%2?['card','base']:['base','card'];
 for(const k of order){withoutCard=k==='base';try{runs[k]=parityPlay(t);}finally{withoutCard=false;}}
 const c=runs.card;c.extra={...c.extra,cpuPair:{order,base:{ms:runs.base.ms,cpuMs:runs.base.cpuMs,end:runs.base.extra?.end},card:{ms:c.ms,cpuMs:c.cpuMs}}};
 return c;
}
