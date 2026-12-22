// Rewind spike (22 Dec 2026, evidence only): the stored runs for a later screen mock. One input of the friendly modes'
// demo (../2026-12-21-modes-demo/inputs.json: the sealed recorded world's men, as the demo nights play them), played as
// the server plays a friendly (lib/ballers/compute.ts computeMatch's own runMatch call, copied below because the app's
// FrozenInput has no cards yet) plus a rewind card, kept the way the demo keeps a run (header, chunks, score, stats, the
// men's lines) and, beside it, every rewind:
//  - `rewinds[i]` the engine's RewindRecord as it is (practice-rewind.ts): the point, the cancelled goal, the first take's
//    raw frames and events;
//  - `rewinds[i].compact` the first take in the replay's own shape (chunk frames `f` and events `e`, replay indices, ms),
//    made by compacting the first take's own timeline (the main timeline to the point, then the take) and keeping what is
//    after the point: a mock reads it exactly like a chunk.
// A `mode` of 'plain' drops the demo input's mode (the same men, a normal friendly).
import {runMatch} from '../../src/index';
import {engineTeam,sidePlans,sideOrders,sideSwitches,compact,validateInput,type FrozenInput} from '../../../../lib/ballers/compute';
import {engineMode} from '../../../../lib/ballers/modes';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';

export interface Task {arm:string;mode:'plain'|'jar'|'survival';seed:number;input:FrozenInput;cards:{id:string;side:0|1;power:'rewind'}[]}

export function play(t:Task){
 const frozen=validateInput(t.mode==='plain'?(({mode:_m,glass:_g,sight:_s,...rest})=>rest)(t.input as any):t.input);
 const input=frozen as FrozenInput,teams=input.sides.map(engineTeam) as any,mode=engineMode(input.mode);
 const plans=input.sides.map(sidePlans),playbooks=mode?[]:plans.flatMap((p,side)=>p.plans.length?[{side:side as 0|1,plans:p.plans,adaptive:true}]:[]);
 const subs=sideOrders(input,teams),sw=sideSwitches(input,teams),t0=Date.now();
 const run=runMatch({fixture:{teams,seed:input.seed,kickoff:input.kickoff},durationSeconds:input.duration,policy:'coordinated',substitutions:'none',record:true,
  ...(playbooks.length?{playbooks}:{}),...(subs.orders.length?{substitutionOrders:subs.orders}:{}),...(sw.switches.length?{tacticsSwitches:sw.switches}:{}),
  ...(input.injuries?{injuries:input.injuries}:{}),...(mode?{mode}:{}),cards:t.cards} as any);
 const r=run.result as any,cm=compact(input,r);
 const header={...cm.header,engineBuild:run.engineBuild},stats=cm.stats.map((st:any,i:number)=>({...st,...(cm.styles?cm.styles[i]:{})}));
 const players=computedPlayerLines({compact:{header,chunks:cm.chunks,score:cm.score}},{marks:true});
 const rewinds=(r.rewinds??[]).map((rec:any)=>{
  // the first take's own timeline: the main timeline to the point (its card events left out), then the take
  const E=r.events.findIndex((e:any)=>e.kind==='card'&&e.card?.id===rec.id&&e.card.on),pre=(x:any)=>x.time<=rec.at+1e-9;
  const before=r.frames.filter(pre),lastEv=before.length?before[before.length-1].event:-1;
  const frames=[...before,...rec.take.frames.map((f:any)=>({...f,event:f.event<0?Math.min(lastEv,E-1):E+f.event}))];
  const events=[...r.events.slice(0,E),...rec.take.events];
  let compactTake:any=null;
  try{
   const c=compact(input,{...r,frames,events,score:rec.take.frames.at(-1)?.score??r.score});
   const inTake=(ms:number)=>ms>rec.at*1000+0.5&&ms<=rec.take.until*1000+0.5;
   compactTake={f:c.chunks.flatMap((ch:any)=>ch.f.filter((f:any)=>inTake(f.t))),e:c.chunks.flatMap((ch:any)=>ch.e.filter((e:any)=>inTake(e.t)))};
  }catch(e){compactTake={error:String(e)};}
  return {...rec,compact:compactTake};
 });
 const events=cm.chunks.flatMap((c:any)=>c.e),name=(i:number|undefined)=>i===undefined?'?':header.players.find((p:any)=>p.i===i)?.short??String(i);
 const row={arm:t.arm,mode:t.mode,seed:t.seed,build:run.engineBuild.slice(0,12),score:cm.score,wallS:+((Date.now()-t0)/1000).toFixed(1),
  goals:events.filter((e:any)=>e.k==='goal').map((e:any)=>`${Math.round(e.t/1000)}s ${name(e.a)}`),
  rewinds:rewinds.map((x:any)=>({side:x.side,at:+x.at.toFixed(2),goalAt:+x.goalAt.toFixed(2),scorer:x.scorer??x.goal.lastTouch,again:!!x.again,takeFrames:x.take.frames.length,compactFrames:x.compact?.f?.length??null,compactError:x.compact?.error??null}))};
 return {row,run:{arm:t.arm,mode:t.mode,seed:t.seed,cards:t.cards,header,chunks:cm.chunks,score:cm.score,stats,players,subNotes:cm.substitutionNotes??[],engine:{cards:r.cards,duration:r.duration,played:r.played},rewinds}};
}
