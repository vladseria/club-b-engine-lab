// The glass pass (21 Dec 2026, evidence only): what really becomes of a pass struck for the glass in The Glass House (the
// Jar, the engine's `mode: 'jar'`). Played through ../2026-10-21-engine-as-data/run.mjs (--entry ../2026-12-21-glass-pass/row.ts
// --set ../2026-12-21-glass-pass/set.mjs --revs a=<rev>,b=<rev>), one league match per task (the tiredness calibration's
// block L: Global's round-7 sides, real squads, the league injuries key, the AI clubs' planned orders), on the public lab.
// The row adds only the friendly mode of the task's arm (jar, or none for the plain match) and reads the raw result; it
// changes nothing in the match.
//
// `banks`: each pass the engine struck for the glass (an event with `bank`), as an array (BANK_COLS): what touched the ball
// first after the strike, the glass or a man (the target, another team-mate, an opponent, a keeper), when, where (along the
// first leg, from the glass), the receiver at the strike, and his side's next touch. The glass is read from the result's own
// rebound record (mode.at); the men's touches from controlContacts (every foot or body on the ball) and the touch events.
// With BANK_PROBE=1 (the engine's steer probe, practice-glass.ts STEER_PROBE, read only) also where the intended receiver
// was running during the ball's first leg: at each tick, the point of the ball's real way (the engine's own forecast, the
// glass in it) nearest his aim, before the glass or after it.
// Also, per match: goals, the longest spell one man had on the ball and spells over 8 / 15 s (the league fix's review's
// measure, copied from the league-fix-v2-merged modes row), the pinball side (../2026-12-19-modes-smarter/measure.ts), and
// the glass plays' sums by the modes study's own read (measure.ts: tried, reaching their man, kept).
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {measure,pinball} from '../2026-12-19-modes-smarter/measure';
import {setSteerProbe} from '../../src/practice-glass';
import {flightSamples} from '../../src/practice-flight';
import {raiseWalls,lowerWalls,JAR_WALLS} from '../../src/practice-walls';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

const L=48,W=30,EDGE=W/2,DRAG=.65;
const r1=(x:number)=>Math.round(x*10)/10,r2=(x:number)=>Math.round(x*100)/100;
const dist=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const sideOf=(id?:string)=>id?Number(id.split(':')[0]):-1;

// the intended receiver at each tick while a pass is free (BANK_PROBE=1 only)
type Tick={t:number;b:{x:number;y:number;z:number;vx:number;vy:number;vz:number};id:string;x:number;y:number;aim:{x:number;y:number};kind:string};
let ticks:Tick[]=[];
if(process.env.BANK_PROBE==='1')setSteerProbe(tick=>{
 if(tick.ball.mode!=='pass')return;
 const m=tick.men.find(q=>q.intended);if(!m)return;
 const b=tick.ball;ticks.push({t:tick.time,b:{x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz},id:m.id,x:m.x,y:m.y,aim:{x:m.aim.x,y:m.aim.y},kind:m.kind});
});
setCall((t:any,teams:any[])=>{ticks=[];const call=callFor(t,teams)??{};return {...call,...(t.arm==='jar'?{mode:'jar'}:{})};});

/** One glass pass, as an array: the columns, in order. */
export const BANK_COLS=['t','kind','side','reading','fate','dt','tGlass','hitDt','along','fromGlass','legGap','rGap','rToGlass','rToVia','d1','speed','kept','contact','aimLeg1','aimLeg1Last','rKindLast','legDist','at','labelled','after','afterDt'] as const;
// fate: 'glass' (the ball met the glass before any man touched it), 'target' (its man, before the glass), 'mate' (another
// team-mate), 'opp' (an outfield opponent), 'gk' (a keeper of either side), 'none' (nothing within 4 s).
// dt: strike to the first touch (s; the glass's own time when it met the glass first). tGlass: the planned time to the glass
// (the struck speed over the straight way to the glass, with drag). hitDt: strike to the first rebound, if any.
// along: how far along the first leg the touch was (0 at the strike, 1 at the glass). fromGlass: the touch's distance from the
// glass line (m). legGap: the touch's distance from the first leg's line (m). rGap: the intended receiver's distance from the
// first leg's segment at the strike. rToGlass: his distance from the glass line. rToVia: from the glass point. d1: the first
// leg's length. speed: struck (m/s). kept: his side's next touch (1) or not (0). contact: the first man's touch kind (settle,
// push, cut, pass, shot, clearance, body; 'event' when it was only an event, e.g. a keeper's hands). aimLeg1: the share of
// first-leg ticks the intended receiver was running at a point of the first leg (probe). aimLeg1Last: at the last tick before
// the touch (1 leg one, 0 after the glass). rKindLast: his duty then (receive, intercept, ...). legDist: at that last tick,
// his distance from the ball's path before the glass (m). at: [the strike frame's time, the ball there (x, y), the aim
// (x, y), the glass point (x, y), the intended receiver (x, y), the first touch's point (x, y)], for reading cases.
// labelled: the event still says it went off the glass at full time (`bank`; since 21 Dec only when it met the glass first;
// `bankTry` is what was struck). after / afterDt: a glass pass that met the glass, the first man to touch it then (target,
// mate, opp, gk, none within 4 s) and how long after the glass (s).

export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 const P=r.players as any[],idOf=new Map<string,number>(P.map((p:any,i:number)=>[p.id,i]));
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 // spells on the ball (the league fix's review, S1): one man's unbroken time on it in live play; a restart breaks it
 let cur:any=null,start=0,last=0,longest=0,o8=0,o15=0,who:any=null,from=0;
 const close=(end:number)=>{if(cur==null)return;const d=end-start;if(d>longest){longest=d;who=cur;from=start;}if(d>8)o8++;if(d>15)o15++;};
 for(const f of r.frames){const o=f.restart?null:(f.ball.owner??null);if(o!==cur){close(f.time);cur=o;start=f.time;}last=f.time;}
 close(last);
 const spell=[r1(longest),o8,o15];
 // a spell over 15 s, traced as the league-fix-v2-merged modes row traced one (copied): who, his on-ball choices in it (a
 // run of the same one kept once with its count), and every 2 s each man on the pitch (side, role, x, y, vx, vy, duty, on
 // the ball) and the ball, so the picture can be read without watching
 let stall:any;
 if(longest>15){
  const wi=P.findIndex((p:any)=>p.id===who),to=from+longest,cs:any[]=[];
  for(const c of r.choices as any[]){if(c.player!==wi||c.time<from-1e-9||c.time>to+1e-9)continue;const a=c.action??c.kind,lc=cs[cs.length-1];if(lc&&lc[1]===a&&lc[2]===c.reason){lc[3]++;continue;}cs.push([r1(c.time),a,c.reason,1]);}
  const fr:any[]=[];let next=from;
  for(const f of r.frames as any[]){if(f.time<next-1e-9||f.time>to+1e-9)continue;next=f.time+2;const on=f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
   fr.push([r1(f.time),[r1(f.ball.x),r1(f.ball.y)],on.map((i:number,slot:number)=>{const q=f.players[slot];return [P[i].side,P[i].role,r1(q.x),r1(q.y),r1(q.vx),r1(q.vy),q.duty??null,i===wi?1:0];})]);}
  stall={side:P[wi]?.side,role:P[wi]?.role,from:r1(from),to:r1(to),choices:cs.slice(0,200),frames:fr.slice(0,160)};
 }
 // the engine's own pass stats (what the app's Report prints): passes struck, completed (a team-mate's reception of a pass)
 const stats=[0,1].map(s=>[r.stats?.[s]?.passes??null,r.stats?.[s]?.completed??null]);
 const ms=measure(r) as any,sums:Record<string,number>={};
 for(const [k,a] of Object.entries(ms))if(k!=='lone')for(const [q,v] of Object.entries(a as Record<string,number>))if(/^(bank|self|gp)[A-Z]|^(shots|goals|passes|completed)$/.test(q)&&!/_r\d+|_w\d/.test(q))sums[q]=r2((sums[q]??0)+(v as number));
 // where each goal came from (the lane read's goalOrigins, ../2026-12-20-lane-read on branch lane-read-study, copied): the
 // scoring side's possession at the goal began with 'high' a ball won in the conceding side's own third within 8 s, 'mid' a
 // ball won elsewhere within 8 s, 'restart' a set piece or restart within 8 s, or 'settled' more than 8 s before (built up)
 const goalsBy:any[]=[];{const F=r.frames as any[];let i=0;const depth=(s:number,x:number)=>s===0?x:L-x;
  for(const e of r.events as any[]){if(e.kind!=='goal')continue;const S=e.side;while(i<F.length-1&&F[i+1].time<=e.time)i++;
   let j=i;while(j>0&&!(F[j].side===S&&F[j-1].side!==S))j--;const f=F[j],dt=e.time-f.time;
   if(j===0||dt>8){goalsBy.push([S,'settled',r1(dt)]);continue;}
   if(f.restart||F[j-1].restart){goalsBy.push([S,'restart',r1(dt)]);continue;}
   goalsBy.push([S,depth(S,f.ball.x)>=L*2/3?'high':'mid',r1(dt)]);}}
 const out:any={arm:t.arm,pair:t.pair,n:t.n,goals,goalsBy,spell,stats,...(stall?{stall}:{}),m:sums,played:r1(r.played??r.duration)};
 if(r.mode?.kind!=='jar')return out;
 out.pin=pinball(r);out.rebounds=r.mode.rebounds;
 const frames=r.frames as any[],ev=r.events as any[],at=r.mode.at as number[],contacts=(r.controlContacts??[]) as any[];
 const fIdx=(tt:number)=>{let lo=0,hi=frames.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(frames[m].time<=tt+1e-9)lo=m;else hi=m-1;}return lo;};
 const onPitch=(f:any):number[]=>f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
 const posOf=(f:any,id:string)=>{const i=idOf.get(id),on=onPitch(f),slot=i===undefined?-1:on.indexOf(i);return slot<0?null:f.players[slot];};
 const TOUCH=new Set(['receive','turnover','save','tackle','block','clearance','shot','pass','foul','goal','half','end','stoppage','injury','feint']);
 const segGap=(p:{x:number;y:number},a:{x:number;y:number},b:{x:number;y:number})=>{const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1,u=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l2));return {gap:Math.hypot(a.x+dx*u-p.x,a.y+dy*u-p.y),u};};
 const banks:any[]=[];
 for(let e=0;e<ev.length;e++){
  const x=ev[e],struck=x.bankTry??x.bank;if(x.kind!=='pass'||!struck||!x.actor||!x.pass)continue;
  const t0=x.time,f0=frames[fIdx(t0)],o={x:f0.ball.x,y:f0.ball.y},img=x.pass.aim;
  // the glass point: where the line from the strike to its aim (the point beyond the glass) crosses the touchline
  const edge=Math.sign(img.y||1)*EDGE,s=Math.abs(img.y-o.y)>1e-6?(edge-o.y)/(img.y-o.y):1,via={x:o.x+(img.x-o.x)*s,y:edge};
  const d1=dist(o,via),u0=x.pass.actualSpeed??x.pass.intendedSpeed,disc=u0*u0-2*DRAG*d1,tGlass=disc>0?(u0-Math.sqrt(disc))/DRAG:Infinity;
  const hit=at.find(tt=>tt>t0+1e-9);
  // the first man to touch it after the strike (the passer's own strike excluded; a self-pass's later touch is his)
  const c=contacts.find(q=>q.time>t0+1e-6&&!(q.actor===x.actor&&q.time<t0+.1));
  const evTouch=ev.slice(e+1).find(q=>q.time>t0+1e-9&&TOUCH.has(q.kind));
  let who:string|undefined,tt=Infinity,point:{x:number;y:number}|undefined,contact='';
  if(c){who=c.actor;tt=c.time;point={x:c.x,y:c.y};contact=c.kind;}
  if(evTouch&&evTouch.time<tt-1e-9){tt=evTouch.time;who=evTouch.actor;const fb=frames[fIdx(tt)].ball;point={x:fb.x,y:fb.y};contact='event';}
  let fate:string;
  if(hit!==undefined&&hit<=tt+1e-9&&hit-t0<4)fate='glass';
  else if(!who||tt-t0>4)fate='none';
  else{const i=idOf.get(who),gk=i!==undefined&&P[i].role==='GK';fate=who===x.target?'target':gk?'gk':sideOf(who)===sideOf(x.actor)?'mate':'opp';}
  // kept: his side's next possession (a receive or turnover by anyone) within 8 s is his side's
  const next=ev.slice(e+1).find(q=>q.time>t0&&(q.kind==='receive'||q.kind==='turnover'||q.kind==='save')&&q.actor);
  const kept=next&&next.time-t0<8&&sideOf(next.actor)===sideOf(x.actor)?1:0;
  const rp=x.target?posOf(f0,x.target):null,rg=rp?segGap(rp,o,via):null;
  const tp=fate!=='glass'&&point?segGap(point,o,via):null;
  // the probe: the intended receiver's aim during the first leg, against the ball's real way from that tick
  let aimLeg1:number|null=null,aimLeg1Last:number|null=null,rKindLast:string|null=null,legDist:number|null=null;
  const end=Math.min(tt,hit??Infinity);
  const mine=ticks.filter(k=>k.t>t0+1e-9&&k.t<end-1e-9&&k.id===x.target);
  if(mine.length){
   let leg1=0;
   raiseWalls(JAR_WALLS);
   try{
    mine.forEach((k,i)=>{
     const ball={...k.b,owner:null,mode:'pass'} as any,samples=flightSamples(ball,3,1/60);
     const turn=samples.findIndex((q,j)=>j>0&&(Math.sign(q.vy)!==Math.sign(samples[j-1].vy)&&Math.abs(samples[j-1].vy)>.2||Math.sign(q.vx)!==Math.sign(samples[j-1].vx)&&Math.abs(samples[j-1].vx)>.2));
     const tTurn=turn>0?samples[turn].time:Infinity;
     let best=samples[0],bd=Infinity;for(const q of samples){const d=dist(q,k.aim);if(d<bd){bd=d;best=q;}}
     const isLeg1=best.time<tTurn-1e-9?1:0;leg1+=isLeg1;
     if(i===mine.length-1){aimLeg1Last=isLeg1;rKindLast=k.kind;const before=samples.filter(q=>q.time<tTurn);legDist=before.length?r2(Math.min(...before.map(q=>dist(q,{x:k.x,y:k.y})))):null;}
    });
   }finally{lowerWalls();}
   aimLeg1=r2(leg1/mine.length);
  }
  // after the glass (a glass pass that met it): the first man to touch it then, and how long after the glass
  let after:string|null=null,afterDt:number|null=null;
  if(fate==='glass'){
   const c2=contacts.find(q=>q.time>hit!+1e-9),e2=ev.slice(e+1).find(q=>q.time>hit!+1e-9&&TOUCH.has(q.kind));
   let w:string|undefined,t2=Infinity;if(c2){w=c2.actor;t2=c2.time;}if(e2&&e2.time<t2-1e-9){w=e2.actor;t2=e2.time;}
   if(w&&t2-hit!<=4){const i=idOf.get(w),gk=i!==undefined&&P[i].role==='GK';after=w===x.target?'target':gk?'gk':sideOf(w)===sideOf(x.actor)?'mate':'opp';afterDt=r2(t2-hit!);}else after='none';
  }
  const reading=P[idOf.get(x.actor)!]?.skills?.reading??null;
  banks.push([r2(t0),struck,sideOf(x.actor),reading,fate,r2((fate==='glass'?hit!:tt)-t0),Number.isFinite(tGlass)?r2(tGlass):null,hit!==undefined?r2(hit-t0):null,
   tp?r2(tp.u):null,point&&fate!=='glass'?r2(EDGE-Math.abs(point.y)):null,tp?r2(tp.gap):null,rg?r2(rg.gap):null,rp?r2(EDGE-Math.abs(rp.y)):null,rp?r2(dist(rp,via)):null,r2(d1),r2(u0),kept,contact,aimLeg1,aimLeg1Last,rKindLast,legDist,
   [r2(f0.time),r1(o.x),r1(o.y),r1(img.x),r1(img.y),r1(via.x),r1(via.y),rp?r1(rp.x):null,rp?r1(rp.y):null,point?r1(point.x):null,point?r1(point.y):null],x.bank?1:0,after,afterDt]);
 }
 out.banks=banks;
 return out;
}
setExtra(read);
