// Friendly modes, "are the men still smart?" (19 Dec 2026, evidence only): the lab row. Played through
// ../2026-10-21-engine-as-data/run.mjs (--entry ../2026-12-19-modes-smarter/row.ts --set ../2026-12-19-modes-smarter/set.mjs
// --revs cand=working), one match per task, on the public lab.
//
// The match is the tiredness calibration's league match (../2026-11-02-tiredness-calibration/row.ts: Global's round-7
// sides, real squads with their benches, the league injuries key, the AI clubs' planned orders, the human clubs' own
// frozen orders), through parity.ts play (computeMatch's own runMatch call). This row only adds the friendly mode of the
// task's arm: base (no key, the control), survival or jar. The three arms of one pairing share the seed.
// The row keeps (as `extra`) measure.ts's sums by situation (what the men do, side on the ball against side without it,
// keepers counted) and, in the Jar, what became of each ball that met the glass. Nothing here changes the match.
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {measure,jar} from './measure';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

setCall((t:any,teams:any[])=>{const call=callFor(t,teams)??{};return {...call,...(t.arm==='base'?{}:{mode:t.arm})};});

const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};// --build-only: nothing was played
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 const left=r.mode?.kind==='survival'?r.mode.departures.map((d:any)=>[d.side,d.status,r1(d.at??d.goal)]):undefined;
 return {arm:t.arm,pair:t.pair,goals,left,m:measure(r),jar:jar(r),rebounds:r.mode?.kind==='jar'?r.mode.rebounds:undefined,played:r1(r.played??r.duration)};
}
setExtra(read);
