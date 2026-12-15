// Headcount windows (16 Dec 2026, evidence only): the DIRECTIONAL row. Played through
// ../2026-10-21-engine-as-data/run.mjs (--entry ../2026-12-16-headcount/row.ts --set ../2026-12-16-headcount/set.mjs
// --revs cand=working), one match per task, on the public lab.
//
// The match is the tiredness calibration's league match (../2026-11-02-tiredness-calibration/row.ts: Global's round-7
// sides, real squads with their 8-man benches, the league injuries key, the AI clubs' planned orders, the human clubs'
// own frozen orders), through parity.ts play (computeMatch's own runMatch call). This row only adds the opt-in
// `headcount` key for the task's arm:
//  - base:  no key (the control);
//  - join:  the task's side gets three extra men (the first three bench outfielders) from the first stoppage at or
//           after `at`, for 60 s;
//  - leave: the task's side loses its forward-most outfielder from the same stoppage, for 45 s.
// The three arms of one pairing share the seed, so they are the same match until the window opens.
// The row keeps (as `extra`) what the analysis reads: the window as it went, every goal and shot (time, side), the side
// on the ball at every whole second ('0', '1', '-' loose, 'r' dead), and the actions of the window's men inside it.
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

/** The headcount key a task adds (none for the base arm). */
export function windowFor(t:any){
 if(t.arm==='base')return null;
 const common={id:'hc',side:t.hc.side,trigger:{kind:'always'},notBefore:t.hc.at};
 return [t.arm==='join'?{...common,change:'join',count:3,seconds:60}:{...common,change:'leave',count:1,seconds:45}];
}
setCall((t:any,teams:any[])=>{const call=callFor(t,teams)??{},hc=windowFor(t);return {...call,...(hc?{headcount:hc}:{})};});

const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0],rec=r.headcount?.[0]??null,side=(id?:string)=>id?Number(id.split(':')[0]):-1;
 if(!r.frames.length)return {arm:t.arm,dry:true};// --build-only: nothing was played
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 const shots=r.events.filter((e:any)=>e.kind==='shot').map((e:any)=>[r1(e.time),side(e.actor)]);
 let own='',i=0;const end=r.played??r.duration;
 for(let s=0;s<=end;s++){while(i+1<r.frames.length&&r.frames[i+1].time<=s+1e-9)i++;const f=r.frames[i];own+=f.restart?'r':f.ball.owner?String(side(f.ball.owner)):'-';}
 const men=new Set(rec?.men??[]),inWin=(e:any)=>rec&&e.time>=rec.from&&e.time<(rec.until??Infinity);
 const acts=r.events.filter((e:any)=>inWin(e)&&men.has(e.actor)&&['pass','receive','shot','tackle','beat','feint','turnover','clearance','block','goal'].includes(e.kind)).length;
 const all=r.events.filter((e:any)=>inWin(e)&&['pass','receive','shot','tackle','beat','feint','turnover','clearance','block','goal'].includes(e.kind)).length;
 const hurt=(r.injuries??[]).filter((j:any)=>men.has(j.player)).length;
 return {arm:t.arm,pair:t.pair,hc:t.hc,rec,goals,shots,own,acts,all,hurt,played:r1(end)};
}
setExtra(read);
