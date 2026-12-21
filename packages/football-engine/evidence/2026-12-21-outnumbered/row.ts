// Outnumbered defence (21 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-21-outnumbered/row.ts --set ../2026-12-21-outnumbered/set.mjs --revs a=<rev>,b=<rev>), one league
// match per task (the tiredness calibration's block L: Global's round-7 sides, real squads, the league injuries key, the
// AI clubs' planned orders). The row adds only the friendly mode of the task's arm (survival, jar, or none for the plain
// league match) and reads the raw result with read.ts (what the side without the ball does about the man on it, by how
// many men each side has); it changes nothing in the match. Also, per match: goals, and the longest spell one man had on
// the ball with spells over 8 / 15 s (the league fix's review's measure).
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {outnumbered} from './read';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

setCall((t:any,teams:any[])=>{const call=callFor(t,teams)??{};return {...call,...(t.arm==='base'?{}:{mode:t.arm})};});
const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 let cur:any=null,start=0,last=0,longest=0,o8=0,o15=0;
 const close=(end:number)=>{if(cur==null)return;const d=end-start;if(d>longest)longest=d;if(d>8)o8++;if(d>15)o15++;};
 for(const f of r.frames){const o=f.restart?null:(f.ball.owner??null);if(o!==cur){close(f.time);cur=o;start=f.time;}last=f.time;}
 close(last);
 const left=r.mode?.kind==='survival'?r.mode.departures.filter((d:any)=>d.status==='gone').length:undefined;
 const {o,ex}=outnumbered(r);
 return {arm:t.arm,pair:t.pair,n:t.n,goals,spell:[r1(longest),o8,o15],...(left!==undefined?{left}:{}),o,ex,played:r1(r.played??r.duration)};
}
setExtra(read);
