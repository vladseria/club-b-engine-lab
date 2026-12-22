// Jar saves diagnosis (22 Dec 2026, evidence only): the lab row. Played through run.mjs (this folder), which bundles
// it with hook.mjs's read-only probes. The match is the cards tuning round's (../2026-12-22-cards-first-set on branch
// cards-engine, row.ts there): the tiredness calibration's league match (Global's round-7 sides, real squads with
// benches, the league injuries key with ages, the AI clubs' planned orders), plain or in the Jar, with the Phantom
// Penalty card as printed for side k % 2, so its first twelve pairings are exactly T2's tasks (same fields, same ids:
// their print and full must equal T2's stored rows). The card is the base match until it fires, so every shot before
// it is an ordinary shot of that match.
// The row keeps, for every shot: the strike (origin, velocity, aim, the shooter's error, hurry), the keeper at the strike
// (where, how still, his edge and skills), the free ball checked tick by tick against a shadow ball stepped with the same
// integrator from the strike (does anything slow it?), its speed at 0.1, 0.2 and 0.3 s, the keeper's read and when his
// reaction let him act on it, the closest the ball came to his hands against the radius he was given, the first contact
// (who, where, when, the gap and the reach) and the outcome. Penalties also keep every tick. Nothing here changes the match.
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {advanceFlight} from '../../src/practice-flight';
import {keeperReach} from '../../src/practice-football';
import {L} from '../../src/pitch';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

const r3=(x:number)=>Math.round(x*1000)/1000;
type Shot=any;
let shots:Shot[]=[],cur:Shot|null=null,shadow:any=null;
const G=globalThis as any;
const goalXOf=(keeperSide:number)=>keeperSide===0?0:L;
const reset=()=>{shots=[];cur=null;shadow=null;};

G.__jsStrike=(o:any)=>{
 const b=o.ball,k=o.k,goalX=goalXOf(k.side),speed=Math.hypot(b.vx,b.vy);
 const aimAngle=Math.atan2(o.aim.y-b.y,o.aim.x-b.x),vAngle=Math.atan2(b.vy,b.vx);
 let err=vAngle-aimAngle;while(err>Math.PI)err-=2*Math.PI;while(err<-Math.PI)err+=2*Math.PI;
 // where the struck line crosses the goal line, and how far the keeper stands from that line (perpendicular)
 const f=(goalX-b.x)/(b.vx||1e-9),crossY=b.y+b.vy*f,ux=b.vx/(speed||1),uy=b.vy/(speed||1);
 const kLine=Math.abs((k.x-b.x)*uy-(k.y-b.y)*ux),aimSide=Math.sign(crossY||o.aim.y||1);
 cur={t0:o.time,ks:k.side,t:r3(o.time),side:o.p.side,shooter:o.p.id,keeper:k.id,restart:o.restart??null,fk:o.freeKick||undefined,air:o.aerial||undefined,
  ox:r3(b.x),oy:r3(b.y),oz:r3(b.z),vx:r3(b.vx),vy:r3(b.vy),vz:r3(b.vz),speed:r3(speed),dist:r3(Math.hypot(goalX-b.x,b.y)),
  aimY:r3(o.aim.y),crossY:f>0?r3(crossY):null,err:r3(err),dev:o.deviation!==undefined?r3(o.deviation):null,
  hurry:r3(o.hurry),rush:o.contest?r3(o.contest.rush):null,
  k:{x:r3(k.x),y:r3(k.y),vx:r3(k.vx),vy:r3(k.vy),depth:r3(Math.abs(k.x-goalX)),line:r3(kLine),toward:r3(k.y*aimSide),reading:k.skills.reading,keeping:k.skills.keeping,reach:k.form?.reach??1,energy:r3(k.energy)},
  set:r3(o.set),readyGap:r3(Math.hypot(k.x-o.ready.x,k.y-o.ready.y)),face:r3(o.face),edge:{cut:r3(o.edge.reactionCut),add:r3(o.edge.reachAdd)},
  at:{},free:{ticks:0,maxPos:0,maxSpeed:0},read:null,gate:null,hand:{min:Infinity,at:null},contact:null};
 if(o.restart==='penalty')cur.ticks=[];
 shadow={...b};shots.push(cur);
};
G.__jsTick=(time:number,_before:any,ball:any)=>{
 if(!cur||!shadow)return;
 const age=time-cur.t0;
 if(age>1.2||ball.mode!=='shot'){shadow=null;return;}
 advanceFlight(shadow);cur.free.ticks++;
 const dp=Math.hypot(ball.x-shadow.x,ball.y-shadow.y,ball.z-shadow.z),dv=Math.abs(Math.hypot(ball.vx,ball.vy)-Math.hypot(shadow.vx,shadow.vy));
 if(dp>cur.free.maxPos)cur.free.maxPos=r3(dp);if(dv>cur.free.maxSpeed)cur.free.maxSpeed=r3(dv);
 for(const m of [.1,.2,.3])if(cur.at[m]===undefined&&age>=m-1e-9)cur.at[m]=[r3(age),r3(Math.hypot(ball.vx,ball.vy)),r3(Math.hypot(ball.x-cur.ox,ball.y-cur.oy)),r3(ball.x),r3(ball.y)];
 if(cur.ticks)cur.ticks.push({a:r3(age),b:[r3(ball.x),r3(ball.y),r3(ball.z),r3(Math.hypot(ball.vx,ball.vy))]});
};
G.__jsRead=(p:any,read:any,time:number,releaseAt:number,mode:string,edge:any,kind:string)=>{
 if(!cur||p.id!==cur.keeper||mode!=='shot'||Math.abs(releaseAt-cur.t0)>1e-9)return;
 const age=time-cur.t0,reaction=.2+(10-p.skills.reading)*.015-edge.reactionCut,gate=age>reaction;
 const r={a:r3(age),aim:[r3(read.aim.x),r3(read.aim.y)],ct:r3(read.contactTime),reach:read.reachable,dive:read.dive,gate,kind};
 cur.read??=r;if(gate&&!cur.gate)cur.gate=r;
 const last=cur.ticks?.at(-1);if(last&&Math.abs(last.a-age)<1e-6)last.read=r;else if(cur.ticks)cur.ticks.push({a:r3(age),read:r});
};
G.__jsHand=(p:any,radius:number,catchAt:number|null,before:any,ball:any,previous:any,time:number,releaseAt:number,threat:boolean)=>{
 if(!cur||p.id!==cur.keeper||Math.abs(releaseAt-cur.t0)>1e-9)return;
 // the closest the ball came to his body centre over this tick (both moving), against the radius he was given
 const sx=before.x-previous.x,sy=before.y-previous.y,dx=ball.x-p.x-sx,dy=ball.y-p.y-sy,a=dx*dx+dy*dy;
 const u=a<1e-12?0:Math.max(0,Math.min(1,-(sx*dx+sy*dy)/a)),d=Math.hypot(sx+dx*u,sy+dy*u),age=time-cur.t0,margin=d-radius;
 if(margin<cur.hand.min){cur.hand={min:r3(margin),at:r3(age),d:r3(d),radius:r3(radius),threat,z:r3(before.z+(ball.z-before.z)*u),kx:r3(previous.x+(p.x-previous.x)*u),ky:r3(previous.y+(p.y-previous.y)*u)};}
 const last=cur.ticks?.find((q:any)=>Math.abs(q.a-age)<1e-6);if(last)last.h=[r3(radius),r3(d),catchAt===null?null:r3(catchAt),r3(p.x),r3(p.y),r3(p.vx),r3(p.vy)];
};
G.__jsSave=(p:any,hit:any,handling:any,time:number,releaseAt:number,ball:any,edge:any)=>{
 if(!cur||cur.contact||Math.abs(releaseAt-cur.t0)>1e-9)return;
 const age=time-cur.t0,goalX=goalXOf(cur.ks);
 cur.contact={a:r3(age),who:p.id===cur.keeper?'keeper':p.role,hands:!!hit.hands,gap:r3(hit.gap),
  reach:p.id===cur.keeper?r3(keeperReach(p,age,edge)):null,catch:handling?r3(handling.catchChance):null,
  bx:r3(ball.x),by:r3(ball.y),bz:r3(ball.z),offLine:r3(Math.abs(ball.x-goalX)),kx:r3(p.x),ky:r3(p.y)};
};

setCall((t:any,teams:any[])=>{
 reset();
 const call=callFor(t,teams)??{};
 // exactly the cards row's card (../2026-12-22-cards-first-set/row.ts on cards-engine), so T2's tasks replay as they were
 const card=t.power?[{id:`card-${t.power}`,side:t.side,power:t.power,...(t.forced?{trigger:{kind:'always'}}:{})}]:undefined;
 return {...call,...(t.mode?{mode:t.mode}:{}),...(card?{cards:card}:{})};
});
const OUTCOMES=new Set(['goal','save','block','out','glass','receive','turnover','tackle','clearance','pass','shot','restart','foul','offside','half','end']);
setExtra((runs:any[],_teams:any[],t:any)=>{
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 const ev=r.events,card=r.cards?.[0];
 // the card as the cards read keeps it (../2026-12-22-cards-first-set/read.ts): its status and when it fired
 const phantom=ev.find((e:any)=>e.kind==='cardMoment'&&e.cardMoment?.kind==='phantom')??null;
 for(const s of shots){
  const i=ev.findIndex((e:any)=>e.kind==='shot'&&Math.abs(e.time-s.t0)<1e-9&&e.actor===s.shooter);
  const next=i>=0?ev.slice(i+1).find((e:any)=>OUTCOMES.has(e.kind)):undefined;
  s.out=next?.kind??null;s.outAt=next?r3(next.time-s.t0):null;s.found=i>=0;
  if(s.hand.min===Infinity)s.hand=null;
  delete s.t0;
 }
 return {arm:t.arm,pair:t.pair,mode:t.mode??'plain',side:t.side,score:r.score,played:r3(r.played??r.duration),
  card:card?{status:card.status,from:card.from===undefined?null:r3(card.from)}:null,phantomAt:phantom?r3(phantom.time):null,shots};
});
