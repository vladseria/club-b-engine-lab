// Cards, first set (22 Dec 2026): the demo replays for the app builder's sealed world. One demo match of the friendly
// modes' demo inputs (../2026-12-21-modes-demo/inputs.json: Ceata Mentala v F.C Chior Dior, the demo night's two real
// Global squads; `draft-*` is Picking teams, a plain match) played exactly as computeMatch plays it (lib/ballers/compute.ts,
// the same runMatch call), plus one card. Kept as:
//  - `input`: the FrozenInput as played (its mode set or cleared for the task) and `cards`, the engine's card input;
//  - `result`: the RAW engine result (what the app's compact will read once it knows cards: the `card` and `cardMoment`
//    events, `result.cards`, `played`), slimmed of what compact never reads (choices, control contacts, the duel logs),
//    every number rounded to 4 decimals (far finer than the replay's own rounding);
//  - `compact`: today's compact of it (header, chunks, score), card fields not yet carried, for a first look.
import {engineTeam,sidePlans,sideOrders,sideSwitches,compact,validateInput,type FrozenInput} from '../../../../lib/ballers/compute';
import {engineMode} from '../../../../lib/ballers/modes';
import {runMatch} from '../../src/index';

export interface DemoTask {id:string;from:string;mode:'plain'|'jar'|'survival';seed:number;card:{id:string;side:0|1;power:string;trigger?:{kind:'always'}};input:FrozenInput}
const SLIM=new Set(['choices','controlContacts','receptionDuels','aerialDuels','aerialChallenges']);
const round=(v:unknown):unknown=>typeof v==='number'?Math.round(v*1e4)/1e4:Array.isArray(v)?v.map(round):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,round(x)])):v;

export function play(t:DemoTask){
 const input=validateInput(t.input),teams=input.sides.map(engineTeam) as any;
 const mode=engineMode(input.mode),plans=input.sides.map(sidePlans),subs=sideOrders(input,teams),sw=sideSwitches(input,teams);
 const playbooks=mode?[]:plans.flatMap((p,side)=>p.plans.length?[{side,plans:p.plans,adaptive:true}]:[]);
 const call:any={fixture:{teams,seed:input.seed,kickoff:input.kickoff},durationSeconds:input.duration,policy:'coordinated',substitutions:'none',record:true,
  ...(playbooks.length?{playbooks}:{}),...(subs.orders.length?{substitutionOrders:subs.orders}:{}),...(sw.switches.length?{tacticsSwitches:sw.switches}:{}),
  ...(input.injuries?{injuries:input.injuries}:{}),...(mode?{mode}:{}),cards:[t.card]};
 const t0=Date.now(),run=runMatch(call),ms=Date.now()-t0,r:any=run.result;
 const cm=compact(input,r);
 const fired=r.cards?.[0];
 const moments=r.events.filter((e:any)=>e.kind==='cardMoment').map((e:any)=>[Math.round(e.time*10)/10,e.cardMoment.kind]);
 const row={id:t.id,from:t.from,mode:t.mode,seed:t.seed,power:t.card.power,side:t.card.side,forced:!!t.card.trigger,score:r.score,played:r.played??r.duration,
  status:fired?.status,fired:fired?.from,until:fired?.until,times:fired?.times,moments,ms,build:run.engineBuild.slice(0,12)};
 const result=round(Object.fromEntries(Object.entries(r).filter(([k])=>!SLIM.has(k))));
 return {row,run:{id:t.id,power:t.card.power,mode:t.mode,seed:t.seed,engineBuild:run.engineBuild,input,cards:[t.card],result,compact:{header:{...cm.header,engineBuild:run.engineBuild},chunks:cm.chunks,score:cm.score}}};
}
