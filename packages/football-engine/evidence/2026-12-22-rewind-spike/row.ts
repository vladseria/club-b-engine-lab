// Rewind spike (22 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-22-rewind-spike/row.ts --set ../2026-12-22-rewind-spike/set.mjs --revs cand=working), on the public
// lab. One task = one friendly pairing in one mode, played TWICE back to back on the same worker through parity.ts play
// (computeMatch's own runMatch call, the tiredness calibration's keys: the injuries key, the AI clubs' orders) plus the
// task's mode: first with no card (the base), then with the rewind card (side 0, or both sides for the -both arms).
// The row keeps both matches' CPU and score, and reads every rewind: when, how far back, who scored the goal that did
// not count, whether the second take's move ended in their goal again (and within 5 / 10 / 30 s of the cancelled goal),
// what ended it instead, and (Survival) whether the scorer is back on. And the correctness checks of method (b) on the
// first rewind: the base match and the rewind match are the same match up to the rewind point; the first take is the
// base match from the point to the take's end, frames and events; the cancelled goal is the base's goal; the main
// timeline's goals, score and stats agree. Nothing here changes either match.
import {setCall,setExtra,play as parityPlay} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
export {init,setDry} from '../2026-10-21-engine-as-data/parity';

let cards:any[]|null=null,last:any=null;
setCall((t:any,teams:any[])=>{const call=callFor(t,teams)??{},mode=t.arm.split('-')[0];return {...call,...(mode==='plain'?{}:{mode}),...(cards?{cards}:{})};});
setExtra((runs:any[])=>{last=runs[0];return null;});

const r2=(x:number)=>Math.round(x*100)/100;
const fnv=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;};
const pose=(f:any)=>JSON.stringify([f.time,f.half,f.lineup??null,f.players,f.ball,f.score,f.restart]);
const ENDS=new Set(['goal','out','foul','offside','stoppage','half','end']);

function readRewind(rec:any,r:any,base:any,first:boolean){
 const at=rec.at,goalAt=rec.goalAt,side=rec.goal.side,ev=r.events as any[];
 const after=ev.filter(e=>e.time>at+1e-9);
 const goalsAfter=after.filter(e=>e.kind==='goal'&&e.side===side);
 const within=(s:number)=>{const g=goalsAfter.find(e=>e.time<=goalAt+s+1e-9);return g?r2(g.time):null;};
 const end=after.find(e=>ENDS.has(e.kind));
 const shot=after.find(e=>e.kind==='shot'&&e.side===side);
 const shotNext=shot?after.find(e=>e.time>shot.time&&['goal','save','block','out','turnover','receive','clearance'].includes(e.kind)):undefined;
 const takeShots=rec.take.events.filter((e:any)=>e.kind==='shot').length;
 const o:any={holder:rec.side,side,at:r2(at),goalAt:r2(goalAt),back:r2(rec.back),half:goalAt>(r.duration/2)?2:1,scorer:rec.scorer??null,toucher:rec.goal.lastTouch??null,
  again:!!rec.again,againAt:rec.again?r2(rec.again.time):null,within5:within(5),within10:within(10),within30:within(30),
  againSame:rec.again?(ev[rec.again.event].lastTouch??null)===(rec.goal.lastTouch??null):null,
  end:end?[end.kind,end.side??null,r2(end.time)]:null,shot:shot?[r2(shot.time),shotNext?.kind??null]:null,
  take:{frames:rec.take.frames.length,events:rec.take.events.length,shots:takeShots,until:r2(rec.take.until)}};
 // Survival: the cancelled goal's scorer is on the pitch right after the point (the base match let him go at its goal)
 if(r.mode?.kind==='survival'){
  const id=rec.scorer,ri=id?r.players.findIndex((p:any)=>p.id===id):-1;
  const fr=r.frames.find((f:any)=>f.time>at+1e-9);
  const onAt=ri<0||!fr?null:(fr.lineup??r.players.slice(0,fr.players.length).map((_:any,i:number)=>i)).includes(ri);
  const gone=(d:any)=>d.player===id&&d.status==='gone';
  o.survival={scorerOn:onAt,baseLeft:id?base.mode?.departures?.some(gone)??false:null,leftLater:id?r.mode.departures.find(gone)?.at??null:null};
 }
 if(!first)return o;
 // method (b)'s checks, the first rewind only (the base is pass 1 until its cut)
 const pre=(f:any)=>f.time<=at+1e-9,inTake=(f:any)=>f.time>at+1e-9&&f.time<=rec.take.until+1e-9;
 const E=base.events.filter(pre).length;
 o.check={
  framesBefore:fnv(r.frames.filter(pre).map(pose).join('|'))===fnv(base.frames.filter(pre).map(pose).join('|')),
  eventsBefore:JSON.stringify(r.events.slice(0,E))===JSON.stringify(base.events.slice(0,E)),
  takeFrames:JSON.stringify(rec.take.frames.map(pose))===JSON.stringify(base.frames.filter(inTake).map(pose)),
  takeEvents:JSON.stringify(rec.take.events)===JSON.stringify(base.events.filter(inTake)),
  goal:JSON.stringify(rec.goal)===JSON.stringify(base.events.find((e:any)=>e.kind==='goal'&&Math.abs(e.time-goalAt)<1e-9)),
  baseFirstConceded:(()=>{const g=base.events.find((e:any)=>e.kind==='goal'&&e.side!==rec.side);return !!g&&Math.abs(g.time-goalAt)<1e-9;})(),
  cardEvents:r.events.slice(E,E+2).map((e:any)=>e.kind).join(',')==='card,cardMoment',
  diverged:r.frames.filter(inTake).map(pose).join('|')!==base.frames.filter(inTake).map(pose).join('|'),
 };
 return o;
}

export function play(t:any){
 cards=null;const b=parityPlay(t),base=last;
 cards=t.arm.endsWith('-both')?[{id:'rw0',side:0,power:'rewind'},{id:'rw1',side:1,power:'rewind'}]:[{id:'rw0',side:0,power:'rewind'}];
 const r=parityPlay(t),rw=last;cards=null;last=null;
 const goals=(x:any)=>x.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r2(e.time),e.side]);
 const consistent=[0,1].every(s=>rw.stats[s].goals===rw.events.filter((e:any)=>e.kind==='goal'&&e.side===s).length&&rw.score[s]===rw.stats[s].goals);
 const extra={arm:t.arm,mode:t.arm.split('-')[0],pair:t.pair,
  base:{ms:b.ms,cpuMs:b.cpuMs,score:base.score,goals:goals(base),played:r2(base.played??base.duration)},
  rw:{ms:r.ms,cpuMs:r.cpuMs,score:rw.score,goals:goals(rw),played:r2(rw.played??rw.duration),cards:rw.cards,consistent},
  rewinds:(rw.rewinds??[]).map((rec:any,i:number)=>readRewind(rec,rw,base,i===0))};
 return {...r,extra};
}
