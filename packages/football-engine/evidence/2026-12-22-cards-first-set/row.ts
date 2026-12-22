// Cards, first set (22 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-22-cards-first-set/row.ts --set ../2026-12-22-cards-first-set/set.mjs --revs cand=working), one
// league match per task on the public lab: the tiredness calibration's block L (Global's round-7 sides, real squads with
// their benches, the league injuries key with ages, the AI clubs' planned orders), as friendlies play with fitness on.
// The row adds the task's friendly mode (none, jar, survival) and, but for the base arm, one card: `{id, side, power}`,
// with the card's printed rule, or (a forced task) the override trigger `always` at the printed minute. It reads the raw
// result with read.ts; it changes nothing in the match.
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {readCards} from './read';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

setCall((t:any,teams:any[])=>{
 const call=callFor(t,teams)??{};
 const card=t.power?[{id:`card-${t.power}`,side:t.side,power:t.power,...(t.forced?{trigger:{kind:'always'}}:{})}]:undefined;
 return {...call,...(t.mode?{mode:t.mode}:{}),...(card?{cards:card}:{})};
});
setExtra((runs:any[],_teams:any[],t:any)=>{
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 return {arm:t.arm,pair:t.pair,mode:t.mode??'plain',power:t.power??null,side:t.side??null,forced:!!t.forced,...readCards(r,t)};
});
