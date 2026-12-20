// The lane read (20 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-20-lane-read/row.ts --set ../2026-12-20-lane-read/set.mjs), one league match per task.
//
// The match is the tiredness calibration's league match (../2026-11-02-tiredness-calibration/row.ts: Global's round-7
// sides, real squads with their benches, the league injuries key, the AI clubs' planned orders, the human clubs' own
// frozen orders), through parity.ts play (computeMatch's own runMatch call). A task may add the engine's opt-in
// `laneRead` key (the prototype); without it the call is exactly the calibration's.
//
// With the engine's lane probe (src/practice-lane-probe.ts; a revision without it is played as it is and keeps no
// probe rows) the row keeps, as `extra`:
//  - kicks: every pass, through ball, loft and throw as struck: what it was (kind, length, depth gained, into space, the
//    defenders near its lane), the risk the man priced it at when he chose it (`dr`, his own read: perception and his
//    forecast to the kick), the risk the plan re-read at the strike carries (`sr`, the exact picture at the strike, no
//    forecast, no misread), the same read re-computed here (`er`, a check), and for ground passes the read's variants at
//    the strike (reaction time, pace, catch margin, body term, only free men: `v`), each opponent's two terms there
//    (`op`: reach, body), what each opponent did while the ball was out (`ip`: when he became the defence's man for the
//    ball, how close he got to it) and what became of the kick (`o`: the first touch was a team-mate's, an opponent's,
//    out of play, his own, or none; `w` who, `wt` when; `ps`: which side next had it);
//  - choices: each pass the man chose (its risk as he read it), and whether it was struck or dropped before the kick;
//  - feints: each take-on he chose, with the engine's read of it (takeOnRead: stopped, fail, contact, other), resolved
//    from the events (beat, lost, released);
//  - carries, from the result's own choices (obstruction, beaten) resolved from the events;
//  - match: score, the engine's stats per side, the styles, and the per-match CPU of this thread.
// The probe and everything here only read: no random number is drawn and nothing is written to the match.
import {setCall,setExtra,play as play0,sideOf} from '../2026-10-21-engine-as-data/parity';
import {compact} from '../../../../lib/ballers/compute';
import {gzipSync} from 'node:zlib';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import * as P from '../../src/practice';
import {groundPassRisk,passFlightTime,groundPassCandidates} from '../../src/practice-passing';
import {arrivalTime} from '../../src/practice-arrival';
import {steer} from '../../src/movement';
import {takeOnRead} from '../../src/practice-feints';
import {launchRisk,readKickHorizon,kickHorizon,caughtOnBall,possessionSafety} from '../../src/practice-possession';
import {WORLD} from '../../src/world';
import {L,BOX_DEPTH,BOX_HALF} from '../../src/pitch';
export {init,setDry} from '../2026-10-21-engine-as-data/parity';

const RR=WORLD.reaction.passing.RECEIVER_REACTION.v,DR=WORLD.reaction.defender.reaction.v;
const dist=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const depth=(side:number,x:number)=>side===0?x:L-x;
const r2=(v:number)=>Number.isFinite(v)?Math.round(v*100)/100:null;
const r1=(v:number)=>Number.isFinite(v)?Math.round(v*10)/10:null;

/** The read's variants: groundPassRisk's opponent loop with its constants as parameters (base = the engine's). */
interface Cfg {react:number;paceK:number;margin:number;marginGK:number;body:number;bodyGK:number;bodyOn:boolean;elig:boolean}
const BASE:Cfg={react:DR,paceK:1,margin:1.1,marginGK:1.25,body:.72,bodyGK:1.25,bodyOn:true,elig:false};
const VARIANTS:Record<string,Partial<Cfg>>={r35:{react:.35},r50:{react:.5},r70:{react:.7},p93:{paceK:.93},m06:{margin:.6,marginGK:.75},m00:{margin:0,marginGK:.15},
 nb:{bodyOn:false},elig:{elig:true}};
/** The receiver's end of the lane, exactly groundPassRisk's. */
function laneEnd(from:any,dx:number,dy:number,length:number,speed:number,receiver:any):number{
 if(!receiver)return 1;
 const reacting={...receiver,x:receiver.x+receiver.vx*RR,y:receiver.y+receiver.vy*RR};
 for(let fraction=.1;fraction<=1;fraction+=.05){
  const point={x:from.x+dx*fraction,y:from.y+dy*fraction},flight=passFlightTime(length*fraction,speed);
  if(RR+arrivalTime(reacting,point)>flight)continue;
  const preview={...reacting};
  for(let t=.12;t<flight;t+=.05)steer(preview,point,Math.min(.05,flight-t),preview.pace);
  if(dist(preview,point)<.75)return fraction;
 }
 return 1;
}
/** Each opponent's two terms (reach, body) under one configuration, at the read's two points of the lane. */
function terms(from:any,aim:any,p:any,speed:number,end:number,cfg:Cfg){
 const dx=aim.x-from.x,dy=aim.y-from.y,length=Math.hypot(dx,dy);
 const projection=clamp(((p.x-from.x)*dx+(p.y-from.y)*dy)/(length*length),.06,end);
 let reachT=0,bodyT=0,best:{f:number;t:number;gap:number}|null=null,margin=-Infinity,bodyR=Infinity;
 const pace=p.pace*cfg.paceK;
 for(const fraction of [projection,Math.min(end,projection+.15)]){
  const flight=passFlightTime(length*fraction,speed),available=Math.max(0,flight-cfg.react);
  const point={x:from.x+dx*fraction,y:from.y+dy*fraction},gap=dist(p,point);
  const towards=clamp(((point.x-p.x)*p.vx+(point.y-p.y)*p.vy)/Math.max(.001,gap),-pace,pace);
  const accelerating=Math.min(available,(pace-towards)/p.acceleration);
  const reach=Math.max(0,towards*accelerating+.5*p.acceleration*accelerating*accelerating+pace*(available-accelerating));
  const hands=p.role==='GK'&&depth(p.side,point.x)<BOX_DEPTH&&Math.abs(point.y)<BOX_HALF;
  const bodyGap=Math.hypot(point.x-p.x-p.vx*flight,point.y-p.y-p.vy*flight);
  const a=clamp((reach+(hands?cfg.marginGK:cfg.margin)-gap)/2,0,1),b=cfg.bodyOn?clamp(1-bodyGap/Math.max(.3,hands?cfg.bodyGK:cfg.body),0,1):0;
  if(a>reachT||!best)best={f:fraction,t:flight,gap};
  reachT=Math.max(reachT,a);bodyT=Math.max(bodyT,b);
  // (run 2) the reach margin before the ramp (m: reach + catch margin - gap) and the body gap over its limit
  margin=Math.max(margin,reach+(hands?cfg.marginGK:cfg.margin)-gap);bodyR=Math.min(bodyR,bodyGap/Math.max(.3,hands?cfg.bodyGK:cfg.body));
 }
 return {reachT,bodyT,margin,bodyR,...best!};
}
function variantRisk(from:any,aim:any,opps:any[],speed:number,end:number,cfg:Cfg,marks:ReadonlyMap<string,string>,intended:string){
 let risk=0;
 for(const p of opps){
  const t=terms(from,aim,p,speed,end,cfg);
  const busy=cfg.elig&&p.role!=='GK'&&marks.has(p.id)&&marks.get(p.id)!==intended;
  risk=Math.max(risk,busy?t.bodyT:t.reachT,t.bodyT);
 }
 return risk;
}

// ------------------------------------------------------------------ the match's accumulators
let K:any=null;
const idx=(id:string)=>{if(!K.ids.has(id))K.ids.set(id,K.ids.size);return K.ids.get(id);};
const KIND=(o:any,k:any)=>k.throwing?'w':o.kind==='loft'?'l':o.kind==='through'?'t':'p';
function resolveKick(kk:any,o:string,who:string|undefined,time:number){
 if(kk.o)return;
 kk.o=o;kk.wt=r2(time-kk.t);if(who!==undefined){kk.w=idx(who);const q=K.pl.get(who);if(q){kk.ws=q.side===kk.side?'m':'o';kk.wg=q.role==='GK'?1:0;kk.wi=who===kk.tid?1:0;}}
}
function closeKick(kk:any){
 // the defenders' response while the ball was out, then nothing more is tracked
 kk.ip=kk.track.map((x:any)=>[x.i,x.h===null?-1:r2(x.h),r1(x.m)]);
 delete kk.track;
}
// ------------------------------------------------------------------ possessions (follow-up, 20 Dec: losing it right after receiving)
// Every spell a man has the ball: how it began (a team-mate's pass he received, a regain, other), the picture at its start
// (the nearest opponent, his arrival, the plan read in flight, the safe passes he had there), what he did tick by tick
// (settling before his first decision, thinking between decisions, setting a kick, carrying, a take-on), and how it ended.
const DT=1/60;
function census(p:any,players:readonly any[]){
 const opps=players.filter((q:any)=>q.side!==p.side);let safe=0,safeF=0,best=1;
 for(const q of players){if(q.side!==p.side||q.id===p.id||q.role==='GK')continue;const d=dist(p,q);if(d<3||d>30)continue;
  const c=groundPassCandidates(p,q,false,undefined,p,opps)[0];if(!c)continue;best=Math.min(best,c.risk);
  if(c.risk<.1){safe++;if(depth(p.side,c.aim.x)-depth(p.side,p.x)>=3)safeF++;}}
 return {safe,safeF,best};
}
function startPoss(t:any,id:string,firstTime=false){
 const p=t.players.find((q:any)=>q.id===id);if(!p)return null;
 const pk=K.pend,last=K.lastSide;
 const fromPass=!!pk&&pk.kid!==id&&K.pl.get(pk.kid)?.side===p.side&&pk.w===idx(id)&&t.time-pk.t<6;
 const src=fromPass?'pass':last!==undefined&&last!==p.side?'regain':'other';
 const opps=t.players.filter((q:any)=>q.side!==p.side&&q.role!=='GK');
 let near=Infinity,arr=Infinity,nq:any=null;for(const q of opps){const d=dist(q,p);if(d<near){near=d;nq=q;}arr=Math.min(arr,arrivalTime(q,p));}
 const plan=t.plan&&t.plan.receiver===id&&pk&&Math.abs(t.plan.release-pk.t)<.011?t.plan:null;
 const c=firstTime?{safe:-1,safeF:-1,best:NaN}:census(p,t.players);
 return {id,side:p.side,t0:t.time,src,ft:firstTime?1:0,role:p.role,rd:p.skills.reading,ct:p.skills.control,
  plan:plan?{k:plan.kind,f:plan.first?1:0,room:r2(plan.room),held:r2(t.time-plan.since)}:null,prep0:t.prepared?.kind??0,car0:t.carrying?1:0,nt0:r2(t.nextThink-t.time),
  near0:r1(near),arr0:r2(arr),safe:c.safe,safeF:c.safeF,best:r2(c.best),ph:{s:0,t:0,p:0,w:0,c:0,f:0},tDec:null,decK:null,kickT:null,kickK:null,kick:null,tOn:null,
  at:{x:r1(p.x),y:r1(p.y),ox:nq?r1(nq.x):null,oy:nq?r1(nq.y):null,oid:nq?.id??null},d0:depth(p.side,p.x)};
}
function endPoss(rec:any,t:any,how:string){rec.end=how;rec.dur=r2(t.time-rec.t0);
 // (confirmation) the ground he gained on the ball in the spell (m towards their goal)
 const p=t.players?.find((q:any)=>q.id===rec.id);rec.gain=p?r1(depth(rec.side,p.x)-rec.d0):0;
 // (follow-up 2) where the spell ended (m from his own goal line; |y|)
 rec.dEnd=p?r1(depth(rec.side,p.x)):r1(rec.d0);rec.yEnd=p?r1(Math.abs(p.y)):null;K.poss.push(rec);if(how==='knocked'||how==='loose')K.lossCheck=rec;}
function trackPoss(t:any){
 const own=t.ball.owner,cur=K.cur;
 if(K.lossCheck){if(own){K.lossCheck.next=K.pl.get(own)?.side===K.lossCheck.side?'k':'l';K.lossCheck=null;}else if(t.restart){K.lossCheck.next='-';K.lossCheck=null;}}
 if(cur&&own!==cur.id){
  if(cur.kickT!==null&&Math.abs(cur.kickT-t.time)<.009)endPoss(cur,t,'kick');
  else if(own&&K.pl.get(own)?.side!==cur.side)endPoss(cur,t,'taken');
  else if(!own&&t.restart)endPoss(cur,t,'dead');
  else if(!own)endPoss(cur,t,K.pl.get(t.lastTouch)?.side!==cur.side?'knocked':'loose');
  else endPoss(cur,t,'mate');
  K.cur=null;K.lastSide=cur.side;
 }
 if(own&&(!K.cur||K.cur.id!==own)){for(const q of t.players)if(!K.pl.has(q.id))K.pl.set(q.id,{side:q.side,role:q.role});K.cur=startPoss(t,own);}
 const c=K.cur;if(!c||own!==c.id)return;
 // a kick being set: winding up until it is due (p), then waiting on his stance and the ball (w)
 const ph=t.prepared?(t.time<t.prepared.at?'p':'w'):t.feinting?'f':t.carrying?'c':c.tDec===null?'s':'t';c.ph[ph]+=DT;
 if(c.tOn===null){const p=t.players.find((q:any)=>q.id===c.id);if(p&&t.players.some((q:any)=>q.side!==c.side&&q.role!=='GK'&&dist(q,p)<1))c.tOn=r2(t.time-c.t0);}
}
const probe={
 kick(k:any){
  // (possessions) the spell this kick ends; a first-time ball is a spell of its own with no time on the ball
  if(K.cur&&K.cur.id===k.p.id){K.cur.kickT=k.time;K.cur.kickK=k.shot?'shot':k.clear?'clear':k.o.kind;}
  const firstSpell=k.firstTime&&!(K.cur&&K.cur.id===k.p.id);
  if(k.shot||k.clear){if(firstSpell){const rec=startPoss({time:k.time,players:k.players,plan:null,prepared:null,carrying:false,nextThink:k.time},k.p.id,true);if(rec){rec.plan={k:k.o.kind,f:1,room:null,held:null};rec.kickT=k.time;rec.kickK=k.shot?'shot':'clear';endPoss(rec,{time:k.time},'kick');}}return;}
  const o=k.o,p=k.p,target=k.target;if(!target)return;
  const pend=K.pend;
  if(pend&&!pend.o)resolveKick(pend,pend.kid===p.id?'s':(K.pl.get(p.id)?.side===pend.side?'m':'o'),p.id,k.time);
  if(pend&&!pend.ps)pend.ps=p.id===pend.kid||p.side===pend.side?'k':'l';
  if(pend&&!pend.closed){pend.closed=true;closeKick(pend);}
  // (possessions) a first-time ball: a spell of its own, with no time on the ball (after the last kick's first touch is known)
  if(firstSpell){const rec=startPoss({time:k.time,players:k.players,plan:null,prepared:null,carrying:false,nextThink:k.time},p.id,true);if(rec){rec.plan={k:o.kind,f:1,room:null,held:null};rec.kickT=k.time;rec.kickK=o.kind;K.ftRec=rec;}}
  for(const q of k.players)K.pl.set(q.id,{side:q.side,role:q.role});
  const kind=KIND(o,k),opps=k.players.filter((q:any)=>q.side!==p.side);
  const plan=k.ground??k.loft,aim=plan?.aim??o.aim,from=k.from,len=dist(from,aim);
  const fd=depth(p.side,from.x),ad=depth(p.side,aim.x);
  // defenders near the lane (perpendicular distance to the segment, the passer's first metre excluded)
  const near=(r:number)=>opps.filter((q:any)=>{const dx=aim.x-from.x,dy=aim.y-from.y,l2=dx*dx+dy*dy||1,u=clamp(((q.x-from.x)*dx+(q.y-from.y)*dy)/l2,0,1);
   return u*Math.sqrt(l2)>1&&Math.hypot(q.x-from.x-dx*u,q.y-from.y-dy*u)<r;}).length;
  const kk:any={t:r2(k.time),side:p.side,k:kind,kr:p.role,rd:p.skills.reading,pa:p.skills.passing,rt:r2(p.traits.risk),tr:target.role,
   ft:k.firstTime?1:0,rs:k.restart??0,hu:o.hurried?1:0,sp:o.receivingSpace?1:0,run:o.run?1:0,mt:plan?.meetingTime!==undefined?1:0,ae:k.aerial??0,
   len:r1(len),spd:r1(plan?.speed??NaN),fl:r2(plan?.flight??NaN),fd:r1(fd),ad:r1(ad),ay:r1(aim.y),
   dr:r2(o.pass?.risk??o.loft?.risk??o.throwRisk??NaN),sr:r2(plan?.risk??NaN),cr:r2(plan?.controlRisk??NaN),rm:r2(plan?.reachMargin??NaN),
   n2:near(2),n4:near(4),tid:target.id,kid:p.id};
  if(k.ground){
   const speed=k.ground.speed;
   kk.er=r2(groundPassRisk(from,aim,opps,speed,target));
   // the calibrated read of the same kick at the strike (practice-lane-read.ts's curve, raised for this one read and put back as it was)
   const PP=P as any;if(PP.currentLaneRead){const was=PP.currentLaneRead();PP.raiseLaneRead(PP.LANE_READ_CURVE);try{kk.ca=r2(groundPassRisk(from,aim,opps,speed,target));}finally{if(was)PP.raiseLaneRead(was);else PP.lowerLaneRead();}}
   // (run 2) the launch read at the strike (a foot in the first metres, practice-possession launchRisk, exact) and the
   // lane read of the ball actually struck (its direction and pace after the execution error): how far that ball
   // ended from the planned aim (m, sideways) and its pace over the plan's
   kk.lr=r2(launchRisk(p,aim,k.players as any,0,4));
   const bs=Math.hypot(k.ball.vx,k.ball.vy);
   if(bs>.1){const real={x:from.x+k.ball.vx/bs*len,y:from.y+k.ball.vy/bs*len};kk.ar=r2(groundPassRisk(from,real,opps,bs,target));kk.dev=r2(Math.hypot(real.x-aim.x,real.y-aim.y));kk.sv=r2(bs/speed);}
   const dx=aim.x-from.x,dy=aim.y-from.y,end=laneEnd(from,dx,dy,len,speed,target);
   kk.end=r2(end);
   kk.v=Object.fromEntries([['base',{}],...Object.entries(VARIANTS)].map(([n,c])=>[n,r2(variantRisk(from,aim,opps,speed,end,{...BASE,...c as any},k.marks,target.id))]));
   kk.op=opps.map((q:any)=>{const t=terms(from,aim,q,speed,end,BASE);return [idx(q.id),q.role==='GK'?1:0,r2(t.reachT),r2(t.bodyT),r2(t.t),r1(t.gap),k.marks.has(q.id)?(k.marks.get(q.id)===target.id?2:1):0,r2(t.margin),r2(t.bodyR)];});
  }
  kk.track=opps.map((q:any)=>({id:q.id,i:idx(q.id),h:null,m:dist(q,k.ball)}));
  // the choice this kick came from (the man's read when he chose it)
  const c=K.chooseP.get(p.id);
  if(c){K.chooseP.delete(p.id);c.s=c.tg===target.id&&c.k===kind?1:2;c.d=r2(k.time-c.t);c.sd=kk.dr;delete c.tg;}
  K.kicks.push(kk);K.pend=kk;
  if(K.cur&&K.cur.id===p.id)K.cur.kick=kk;
  if(K.ftRec){K.ftRec.kick=kk;endPoss(K.ftRec,{time:k.time},'kick');K.ftRec=null;}
 },
 choose(c:any){
  const o=c.option,p=c.p,prev=K.chooseP.get(p.id);
  // (follow-up 2) his last decision in the spell: what, when, and its priced loss (a pass's lane read, a carry's two loss
  // reads, a take-on's stopped read) and, for a kick, how caught he read it
  if(K.cur&&K.cur.id===p.id){const lk=o.kind;K.cur.lastK=lk+(o.hurried?'!':'');K.cur.lastT=r2(c.time-K.cur.t0);
   K.cur.lastR=lk==='pass'||lk==='through'?r2(o.pass?.risk??NaN):lk==='loft'?r2(o.loft?.risk??NaN):lk==='carry'&&o.carry?r2(1-(1-(o.carry.beaten??0))*(1-.35*o.carry.obstruction)):null;
   K.cur.lastC=['pass','through','loft','clear','shoot'].includes(lk)?r2(caughtOnBall(p,c.players as any,readKickHorizon(p,o.aim,lk),c.time)):null;}
  if(K.cur&&K.cur.id===p.id&&K.cur.tDec===null){K.cur.tDec=r2(c.time-K.cur.t0);K.cur.decK=o.kind+(o.hurried?'!':'');
   // his read of when a kick chosen now is away, the engine's own figure, the man closing him (exact) and how caught he reads the kick
   if(['pass','through','loft','clear','shoot'].includes(o.kind)){const hz=readKickHorizon(p,o.aim,o.kind);K.cur.hz=r2(hz);K.cur.hzE=r2(kickHorizon(p,o.aim,o.kind));K.cur.ct0=r2(possessionSafety(p,c.players as any).contactTime);K.cur.caught=r2(caughtOnBall(p,c.players as any,hz,c.time));}}
  if(prev){K.chooseP.delete(p.id);prev.s=0;delete prev.tg;}
  if(o.kind==='pass'||o.kind==='through'||o.kind==='loft'){
   const r={t:r2(c.time),k:o.kind==='loft'?'l':o.kind==='through'?'t':'p',r:r2(o.pass?.risk??o.loft?.risk??NaN),sp:o.receivingSpace?1:0,tg:o.target,s:-1,rs:c.restart?1:0,
    // (follow-up) his read of when it is away, the engine's figure, and the man closing him (exact contact time)
    hz:r2(readKickHorizon(p,o.aim,o.kind)),he:r2(kickHorizon(p,o.aim,o.kind)),ct:r2(possessionSafety(p,c.players as any).contactTime),hu:o.hurried?1:0};
   K.choices.push(r);K.chooseP.set(p.id,r);
  }else if(o.kind==='feint'){
   const m=c.players.find((q:any)=>q.id===o.target);if(!m)return;
   const rd=takeOnRead(p,m,c.players as any,o.aim);
   K.feints.push({t:r2(c.time),a:p.id,m:m.id,st:r2(rd.stopped),fa:r2(rd.fail),co:r2(rd.contact),ot:r2(rd.other),sc:r2(o.score)});
   if(K.cur&&K.cur.id===p.id)K.cur.lastR=r2(rd.stopped);
  }
 },
 tick(t:any){
  // a choice dropped: he no longer has the ball and never struck it
  for(const [id,c] of K.chooseP)if(t.ball.owner!==id){K.chooseP.delete(id);c.s=0;delete c.tg;}
  trackKick(t);trackPoss(t);
  // (LANE_STALL) every 0.1 s in the window: him (x, y, vx, vy, facing), the ball (x, y, vx, vy), when he next looks, the
  // kick he is setting, a carry under way, a first touch to settle, the carry's aim, the first touch's aim, when his next
  // touch may come, the foot set to play it, his control's intent, touches this tick, and the nearest opponent (distance,
  // speed)
  if(K.stallWin&&t.time>=K.stallWin[0]&&t.time<=K.stallWin[1]&&(K.stallTick++%6===0)){
   const o=t.ball.owner?t.players.find((p:any)=>p.id===t.ball.owner):null,c=t.control;
   const opp=o?t.players.filter((q:any)=>q.side!==o.side&&q.role!=='GK').sort((a:any,b:any)=>dist(a,o)-dist(b,o))[0]:null;
   K.stall.push([r2(t.time),o?[o.role,r2(o.x),r2(o.y),r2(o.vx),r2(o.vy),r2(o.angle)]:null,[r2(t.ball.x),r2(t.ball.y),r2(t.ball.vx),r2(t.ball.vy),t.ball.mode],
    r2(t.nextThink-t.time),t.prepared?.kind??null,t.carrying,t.firstTouch,c?[r2(c.carry.x),r2(c.carry.y)]:null,c?.firstTouchAim?[r2(c.firstTouchAim.x),r2(c.firstTouchAim.y)]:null,
    c?r2(c.readyAt-t.time):null,c?.active??null,c?.intent??null,c?.contacts??null,c?.precise??null,opp?[opp.role,r2(dist(opp,o)),r2(Math.hypot(opp.vx,opp.vy)),r2(opp.x),r2(opp.y)]:null]);
  }
 },
};
function trackKick(t:any){
  const kk=K.pend;if(!kk||kk.closed)return;
  const age=t.time-kk.t;
  if(!kk.o){
   for(const x of kk.track){
    const q=t.players.find((p:any)=>p.id===x.id);if(q)x.m=Math.min(x.m,dist(q,t.ball));
    if(x.h===null&&t.hunters.includes(x.id))x.h=age;
   }
   if(t.lastTouch!==kk.kid)resolveKick(kk,K.pl.get(t.lastTouch)?.side===kk.side?'m':'o',t.lastTouch,t.time);
   else if(t.restart)resolveKick(kk,'x',undefined,t.time);
   else if(t.ball.owner===kk.kid)resolveKick(kk,'s',kk.kid,t.time);
   else if(age>8)resolveKick(kk,'n',undefined,t.time);
  }
  if(!kk.ps){
   const own=t.ball.owner;
   if(own&&own!==kk.kid)kk.ps=K.pl.get(own)?.side===kk.side?'k':'l';
   else if(t.restart||age>8)kk.ps='-';
  }
  if(kk.o&&kk.ps){kk.closed=true;closeKick(kk);}
}
const setProbe=(P as any).setLaneProbe as undefined|((p:any)=>void);

// ------------------------------------------------------------------ the call
setCall((t:any,teams:any[])=>{
 K={ids:new Map(),pl:new Map(),kicks:[],choices:[],feints:[],chooseP:new Map(),pend:null,cur:null,poss:[],lossCheck:null,lastSide:undefined,ftRec:null};
 // LANE_STALL=<task id>,<from s>,<to s> (the corner deadlock): the man on the ball's feet traced in that window
 {const [sid,sf,st]=(process.env.LANE_STALL??'').split(',');K.stallWin=sid&&String(t.id)===sid?[Number(sf),Number(st)]:null;K.stall=[];K.stallTick=0;}
 if(setProbe)setProbe(process.env.LANE_NOPROBE==='1'?null:probe);
 const call=callFor(t,teams)??{};
 return {...call,...(t.lane?{laneRead:t.lane}:{})};
});

// ------------------------------------------------------------------ the read
function feintOutcomes(r:any){
 const ev=r.events as any[];
 for(const f of K.feints){
  const side=Number(f.a.split(':')[0]);let out='n';
  for(const e of ev){
   if(e.time<=f.t)continue;if(e.time>f.t+3)break;
   if(e.kind==='beat'&&e.actor===f.a){out='b';break;}
   if((e.kind==='pass'||e.kind==='shot'||e.kind==='clearance')&&e.actor===f.a){out='r';break;}
   if(e.kind==='turnover'&&e.side!==side){out='l';break;}
   if(e.kind==='receive'&&e.actor!==f.a){out='r';break;}
   if(e.kind==='out'||e.kind==='foul'||e.kind==='restart'){out=e.kind==='foul'?'f':'x';break;}
  }
  f.o=out;f.a=idx(f.a);f.m=idx(f.m);
 }
}
function carries(r:any){
 const ev=r.events as any[],P_=r.players as any[],out:any[]=[];
 let j=0;
 const ch=(r.choices as any[]).filter(c=>c.kind==='carry'&&c.carry);
 for(const c of ch){
  const p=P_[c.player];if(!p||p.role==='GK')continue;
  const until=Math.min(c.carry.committedUntil??c.time+2,c.time+2.5);
  while(j<ev.length&&ev[j].time<c.time)j++;
  let o='k';
  for(let i=j;i<ev.length&&ev[i].time<=until+.3;i++){
   const e=ev[i];
   if((e.kind==='pass'||e.kind==='shot'||e.kind==='clearance')&&e.actor===p.id)break;
   if(e.kind==='turnover'&&e.side!==p.side){o='l';break;}
   if(e.kind==='out'||e.kind==='restart'||e.kind==='foul'){o=e.kind==='foul'?'f':'x';break;}
  }
  out.push([r2(c.carry.obstruction),r2(c.carry.beaten??0),c.carry.purpose?.[0]??'-',c.continuing?1:0,o]);
 }
 return out;
}
/** The spells, as arrays (POSS_COLS), and a few quick losses after a reception spelled out (names, places). */
export const POSS_COLS=['src','ft','role','rd','ct','planK','planFirst','planRoom','planHeld','prep0','car0','nt0','near0','arr0','safe','safeF','best','settle','think','prepare','wait','carry','feint','tDec','decK','kickT','tOn','dur','out','end','hz','hzE','contact','caught','gain','t0','dEnd','yEnd','lastK','lastR','lastC','lastT','goalA','shotA'];
function possessions(r:any,end:number){
 if(K.cur){K.cur.end='open';K.cur.dur=r2(end-K.cur.t0);K.cur.gain=0;K.poss.push(K.cur);K.cur=null;}
 if(K.lossCheck){K.lossCheck.next='-';K.lossCheck=null;}
 const name=new Map((r.players as any[]).map((p:any)=>[p.id,p.name]));
 const outOf=(c:any)=>{
  if(c.end==='kick'){if(c.kickK==='shot')return 'shot';if(c.kickK==='clear')return 'clear';const k=c.kick;if(!k)return 'kick?';return k.o==='o'?(k.wt<.12?'blocked':'cut'):k.o==='x'?'out':'kept';}
  if(c.end==='taken')return 'tackled';if(c.end==='knocked')return c.next==='l'?'tackled':c.next==='k'?'kept':'dead';
  if(c.end==='loose')return c.next==='l'?'miscontrol':c.next==='k'?'kept':'dead';if(c.end==='dead')return 'dead';return 'kept';
 };
 const rows:any[]=[],ex:any[]=[];
 // (follow-up 2) the other side scored (shot) within 8 s of the spell's end
 const goals=(r.events as any[]).filter(e=>e.kind==='goal'),shots=(r.events as any[]).filter(e=>e.kind==='shot');
 const after=(xs:any[],side:number,t:number)=>xs.some(e=>e.side!==side&&e.time>=t-1e-6&&e.time<=t+8)?1:0;
 for(const c of K.poss){
  const out=outOf(c),tEnd=c.t0+c.dur;
  rows.push([c.src,c.ft,c.role,c.rd,c.ct,c.plan?.k??0,c.plan?.f??null,c.plan?.room??null,c.plan?.held??null,c.prep0,c.car0,c.nt0,c.near0,c.arr0,c.safe,c.safeF,c.best,
   r2(c.ph.s),r2(c.ph.t),r2(c.ph.p),r2(c.ph.w),r2(c.ph.c),r2(c.ph.f),c.tDec,c.decK,c.kickT===null?null:r2(c.kickT-c.t0),c.tOn,c.dur,out,c.end,c.hz??null,c.hzE??null,c.ct0??null,c.caught??null,c.gain??0,r1(c.t0),c.dEnd??r1(c.d0),c.yEnd??null,c.lastK??null,c.lastR??null,c.lastC??null,c.lastT??null,after(goals,c.side,tEnd),after(shots,c.side,tEnd)]);
  if(c.src==='pass'&&!c.ft&&c.dur<=1.5&&['tackled','blocked','cut','miscontrol'].includes(out)&&ex.length<4)
   ex.push({t:r2(c.t0),who:name.get(c.id),role:c.role,at:c.at,opp:c.at.oid?name.get(c.at.oid):null,near0:c.near0,arr0:c.arr0,plan:c.plan,prep0:c.prep0,nt0:c.nt0,tDec:c.tDec,decK:c.decK,kickT:c.kickT===null?null:r2(c.kickT-c.t0),tOn:c.tOn,dur:c.dur,out,safe:c.safe,best:c.best,ph:Object.fromEntries(Object.entries(c.ph).map(([k,v])=>[k,r2(v as number)]))});
 }
 return {rows,ex};
}
/** (the owner's reason, 20 Dec) Where each goal came from, read from the frames (every 0.1 s): the scoring side's possession
 * began where the engine's possession side last turned to it before the goal. That moment was a restart of theirs
 * (a set piece, a throw, a goal kick, a kick-off: restartInfo), or a regain (the ball won from the other side), placed
 * where the ball was. Within 8 s of the goal it is the goal's origin: 'high' = won in the conceding side's own third (the
 * cheap goal: a ball lost near their goal), 'mid' = a regain elsewhere, 'restart' = a set piece or restart (its kind);
 * beyond 8 s it is 'settled' (a possession built up). Each goal: [side, origin, seconds from the origin, restart kind or
 * the regain's depth in m from the scoring side's own line]. */
function goalOrigins(r:any){
 const F=r.frames as any[],out:any[]=[];let i=0;
 for(const e of r.events as any[]){
  if(e.kind!=='goal')continue;const S=e.side;
  while(i<F.length-1&&F[i+1].time<=e.time)i++;
  let j=i;while(j>0&&!(F[j].side===S&&F[j-1].side!==S))j--;
  const f=F[j],dt=e.time-f.time;
  if(j===0){out.push([S,'settled',r1(dt),null]);continue;}
  const restart=f.restart||F[j-1].restart;
  if(dt>8){out.push([S,'settled',r1(dt),restart?(f.restartInfo?.kind??F[j-1].restartInfo?.kind??'restart'):r1(depth(S,f.ball.x))]);continue;}
  if(restart){out.push([S,'restart',r1(dt),f.restartInfo?.kind??F[j-1].restartInfo?.kind??'restart']);continue;}
  const d=depth(S,f.ball.x);out.push([S,d>=L*2/3?'high':'mid',r1(dt),r1(d)]);
 }
 return out;
}
export function read(runs:any[],teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm??'base',dry:true};
 const match={arm:t.arm??'base',pair:t.pair,n:t.n,score:r.score,styles:teams.map((x:any)=>x.tactics.style??'balanced'),stats:r.stats,
  goals:r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]),played:r1(r.played??r.duration),
  // every shot: side, the shot's quality as anyone reads it from outside (practice-football assessShot), distance
  shots:r.events.filter((e:any)=>e.kind==='shot').map((e:any)=>[e.side,r2(e.shot?.assessment?.quality??NaN),r1(e.shot?.assessment?.distance??NaN),r1(e.time)]),
  goalsBy:goalOrigins(r)};
 // LANE_REPLAY=<task id prefix> (the review's corner stall): the compact replay of that match, as the app stores it
 // (lib/ballers/compute compact), gzipped and base64, so the moment can be watched
 if(K.stallWin)(match as any).stall=K.stall;
 if(process.env.LANE_REPLAY&&String(t.id).startsWith(process.env.LANE_REPLAY)){
  const input={v:1,match:t.id,seed:t.seed,kickoff:t.kickoff,duration:t.duration??900,sides:t.sides.map((x:any)=>sideOf(x,null))};
  (match as any).replay=gzipSync(JSON.stringify(compact(input as any,r as any))).toString('base64');
 }
 // LANE_GOALS=1 (the goal-origin run): the match read only
 if(process.env.LANE_GOALS==='1')return {match};
 if(!setProbe)return {match};
 if(K.pend&&!K.pend.closed){if(!K.pend.o)resolveKick(K.pend,'n',undefined,r.played??r.duration);if(!K.pend.ps)K.pend.ps='-';K.pend.closed=true;closeKick(K.pend);}
 for(const [,c] of K.chooseP){c.s=0;delete c.tg;}
 feintOutcomes(r);
 const ps=possessions(r,r.played??r.duration);
 return {match,poss:ps.rows,possEx:ps.ex,kicks:K.kicks.map((k:any)=>{const {kid:_a,tid:_b,closed:_c,...rest}=k;
  // LANE_LITE=1 (the confirmation runs): only what the A/B reads of a kick
  return process.env.LANE_LITE==='1'?{k:rest.k,ae:rest.ae,rs:rest.rs,ft:rest.ft,sp:rest.sp,fd:rest.fd,ad:rest.ad,len:rest.len,o:rest.o,wt:rest.wt,dr:rest.dr,sr:rest.sr}:rest;}),choices:K.choices.map((c:any)=>[c.k,c.r,c.s,c.d??null,c.sd??null,c.sp,c.rs,c.hz,c.he,c.ct,c.hu]),feints:K.feints.map((f:any)=>[f.st,f.fa,f.co,f.ot,f.o]),carries:carries(r)};
}
setExtra(read);

/** parity.ts play, plus this thread's CPU for the match (process.cpuUsage counts every worker in the process). */
export function play(t:any){
 const tc=(process as any).threadCpuUsage?.();
 const row=play0(t);
 if(tc&&row.extra&&typeof row.extra==='object'){const d=(process as any).threadCpuUsage(tc);row.extra.cpu=Math.round((d.user+d.system)/1000);}
 return row;
}
