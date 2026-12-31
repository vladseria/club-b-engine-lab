import {L,W,GH,HEIGHT,SPOT,BOX_DEPTH,BOX_HALF,pitch} from './pitch.js';
import {clamp,rng} from './model.js';
import type {Fixture,Role,Side,Skills,Traits} from './model.js';
import {STEP,steer} from './movement.js';
import type {MovingBall,Vec} from './movement.js';
import {advanceFlight,flightContact} from './practice-flight.js';
import {assessShot,goalBoundFlight,keeperReach,pitchExit,strikeShot} from './practice-football.js';
import type {KeeperEdge} from './practice-football.js';
import {keeperHandling,readKeeperFlight} from './practice-keeper.js';
import {captureControl,deflectBodyBall,receivingContact} from './practice-control.js';
import {PENALTY_DIVE_FOR,PENALTY_LAND,PENALTY_LAND_GRIP,PENALTY_LEAD,penaltyEdge,planPenalty,readPenalty} from './practice-penalty.js';
import type {PenaltyDive} from './practice-penalty.js';
import {choosePenaltyTaker} from './practice-set-pieces.js';
import {energyTop,legs} from './practice-match.js';
import {forwardRank} from './practice-headcount.js';
import {STATE_EFFECTS,earnedAmong,underEarned} from './practice-states.js';
import type {Form} from './practice-states.js';
import type {PracticePlayer,PracticeResult} from './practice.js';
import {WORLD} from './world.js';

/**
 * The penalty shootout (23 Dec 2026; deliverables/ballers-penalty-shootout/DESIGN.md).
 *
 * Opt-in: the match input's `shootout` key, and only when the match is level at full time. index.ts calls it once the match
 * is over and complete: practice.ts doesn't know it, so with or without the key the match itself is the same to the last
 * number. What happens here is kept apart (`result.shootout`): no goal in the score, no event, frame or statistic of the match.
 *
 * The rules are football's: five kicks each by five different men, over as soon as one side cannot be caught; level after
 * five, one kick each until one scores and the other doesn't. The takers are the men on the pitch at full time, keepers too,
 * but not a man playing on hurt, nor one whose blue isn't served (the owner, 23 Dec). Both sides have as many takers: the side
 * with more leaves out its last. Nobody goes twice before all of them have, then the same order again.
 *
 * One kick is the match's own penalty (practice-penalty.ts): the same plan, the same read by the keeper, the same strike, dive,
 * hands and handling, with the skills and the energy each man ends the match with. Nothing knows it is a shootout. There is no
 * rebound: a kick is over once it is in, stopped, or off target.
 *
 * Its own random stream. Lengths are metres, times seconds. All kicks are at the goal at x = L, in the engine's coordinates.
 */
export interface ShootoutInput {v:1;
 /** Each side's order by squad id, first taker first (null: the usual). Men not on the pitch at full time are passed over; the
  * men it leaves out follow in the usual order. */order?:[string[]|null,string[]|null]}

export type KickResult='goal'|'saved'|'post'|'bar'|'wide'|'over';
/** What the next kick can settle: the side that has won if it goes in, and the side that has won if it doesn't. */
export interface Stake {in?:Side;out?:Side}
export interface ShootoutKick {
 /** which kick of the shootout, from 1 */n:number;/** his side's how many-th, from 1 (past five: sudden death) */round:number;side:Side;taker:string;keeper:string;
 /** seconds of the match timeline: he sets off, he starts his run-up, the strike, the kick is over */from:number;run:number;at:number;end:number;
 dive:PenaltyDive;result:KickResult;/** after it */score:[number,number];stake?:Stake}
export interface ShootoutEvent {time:number;kind:'start'|'kick'|'end';text:string;side?:Side;actor?:string;keeper?:string}
/** `lineup`: roster indices (`result.players`), as a match frame's. `cut`: someone appears (a man back from a blue). */
export interface ShootoutFrame {time:number;cut?:true;lineup:number[];players:{x:number;y:number;angle:number}[];ball:{x:number;y:number;z:number};/** the man about to kick */owner:string|null;side:Side}
export interface ShootoutResult {first:Side;order:[string[],string[]];kicks:ShootoutKick[];score:[number,number];winner:Side;
 /** the whistle of the match, the last kick's end, and the end of the celebration */from:number;decided:number;to:number;frames:ShootoutFrame[];events:ShootoutEvent[]}

/** Kicks each side has before sudden death. */
export const SHOOTOUT_KICKS=5;
/** The shootout's own random stream. */
const STREAM=0x70656e73;

// ---------- the rules ----------
export interface Tally {taken:[number,number];score:[number,number]}
/** Who has won, or null: a lead the other side can't make up with the kicks it has left; past five each, a lead after a full pair. */
export function shootoutWinner({taken,score}:Tally):Side|null{
 if(taken[0]>=SHOOTOUT_KICKS&&taken[1]>=SHOOTOUT_KICKS)return taken[0]!==taken[1]||score[0]===score[1]?null:score[0]>score[1]?0:1;
 for(const s of [0,1] as const){const o=(1-s) as Side;if(score[s]>score[o]+Math.max(0,SHOOTOUT_KICKS-taken[o]))return s;}
 return null;
}
const after=(t:Tally,side:Side,goal:boolean):Tally=>({taken:[t.taken[0]+(side===0?1:0),t.taken[1]+(side===1?1:0)],score:[t.score[0]+(goal&&side===0?1:0),t.score[1]+(goal&&side===1?1:0)]});
/** What this kick can settle. */
export function shootoutStake(t:Tally,side:Side):Stake|undefined{
 const a=shootoutWinner(after(t,side,true)),b=shootoutWinner(after(t,side,false));
 return a===null&&b===null?undefined:{...(a!==null?{in:a}:{}),...(b!==null?{out:b}:{})};
}
/** Whose kick it is: they take turns. */
export const shootoutTurn=(t:Tally,first:Side):Side=>t.taken[0]===t.taken[1]?first:t.taken[0]<t.taken[1]?0:1;

export function validateShootout(value:unknown,fixture:Fixture):ShootoutInput{
 const v=value as ShootoutInput;
 if(!v||typeof v!=='object'||Array.isArray(v)||v.v!==1)throw Error('shootout must be {v: 1}.');
 if(v.order===undefined)return {v:1};
 if(!Array.isArray(v.order)||v.order.length!==2)throw Error('shootout.order must name both sides.');
 v.order.forEach((ids,side)=>{if(ids===null)return;
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||!ids.every(id=>fixture.teams[side].squad.some(p=>p.id===id)))throw Error('shootout.order must name men of the squad, each once.');});
 return {v:1,order:structuredClone(v.order)};
}

// ---------- the men ----------
/** A man as the match leaves him: what a kick reads, and where he stands. */
export interface ShootoutMan {id:string;name:string;side:Side;role:Role;skills:Skills;traits:Traits;energy:number;basePace:number;acceleration:number;form?:Form;x:number;y:number;angle:number;/** his index in the roster */index:number;/** he takes no kick: playing on hurt, or his blue isn't served */out?:true}

/** The men there for it: those on the pitch at the whistle, and a man off for a blue whose time was already up (the whistle is
 * the stoppage he was waiting for). A man off with time left stays off. `out` takes no kick:
 *  - a hurt man still there (an injury he never went off for): playing on, hurt in the last attack, or waiting for the stoppage
 *    when the whistle went. He is as `injured` leaves him, once, whether or not that state had begun; a hurt keeper keeps goal;
 *  - the man who would have gone off for a blue that came too late to be served: the man booked, or for a keeper the outfielder
 *    practice.ts applyBlues would have sent (the forward-most, then the higher number, by his place in the roster). */
export function shootoutMen(r:Pick<PracticeResult,'players'|'frames'|'states'|'blues'|'injuries'>):ShootoutMan[]{
 const last=r.frames.at(-1);if(!last)throw Error('A shootout needs the recorded match.');
 const on=last.lineup??last.players.map((_,i)=>i),men:ShootoutMan[]=[],hurt=new Set((r.injuries??[]).filter(i=>i.off===undefined).map(i=>i.player)),serving=new Set<string>();
 for(const b of r.blues??[]){
  if(b.left!==undefined)continue;
  const p=r.players.find(p=>p.id===b.player);if(p?.role!=='GK'){serving.add(b.player);continue;}
  const s=on.map(i=>r.players[i]).filter(q=>q.side===b.side&&q.role!=='GK'&&!serving.has(q.id)).sort((x,y)=>forwardRank(y.role)-forwardRank(x.role)||y.number-x.number)[0];if(s)serving.add(s.id);
 }
 const add=(index:number,pose:{x:number;y:number;angle:number;energy:number})=>{
  const p=r.players[index],still=(r.states??[]).filter(s=>s.player===p.id&&s.until===undefined),states=still.map(s=>s.id);
  if(hurt.has(p.id)&&!states.includes('injured'))states.push('injured');
  const man:ShootoutMan={id:p.id,name:p.name,side:p.side,role:p.role,skills:{...p.skills},traits:{...p.traits},energy:pose.energy,basePace:p.basePace,acceleration:p.acceleration,x:pose.x,y:pose.y,angle:pose.angle,index};
  if(states.includes('injured')||serving.has(p.id))man.out=true;
  // (earned traits) those still holding at the whistle: their points and, for a keeper, his hands
  const earned=earnedAmong(still);if(earned.length){const up=underEarned(man.skills,p.role,(p as {roles?:Role[]}).roles?.[0]??p.role,earned);man.skills=up.skills;man.form=up.form({top:1,acceleration:1,strike:1,reach:1},{top:1,acceleration:1},{top:1,acceleration:1});}
  for(const id of states){const e=STATE_EFFECTS[id],f=man.form??{top:1,acceleration:1,strike:1,reach:1};
   for(const [k,m] of Object.entries(e.skills) as [keyof Skills,number][])man.skills[k]*=m;
   for(const [k,m] of Object.entries(e.habits) as [keyof Traits,number][]){const v=man.traits[k];if(typeof v==='number')(man.traits as unknown as Record<string,number>)[k]=Math.min(1,v*m);}
   man.form={...f,top:f.top*e.form.top,acceleration:f.acceleration*e.form.acceleration,strike:f.strike*e.form.strike,reach:f.reach*e.form.reach};}
  men.push(man);
 };
 on.forEach((index,i)=>add(index,last.players[i]));
 for(const b of r.blues??[]){
  if(b.left===undefined||b.back!==undefined||b.up===undefined)continue;
  const index=r.players.findIndex(p=>p.id===(b.serves??b.player));if(index<0||on.includes(index))continue;
  let energy=r.players[index].energy;
  for(let i=r.frames.length-1;i>=0;i--){const f=r.frames[i],k=(f.lineup??[]).length?f.lineup!.indexOf(index):index;if(k>=0&&f.players[k]){energy=f.players[k].energy;break;}}
  add(index,{x:L/2+(b.side===0?1:-1)*3,y:-W/2-.6,angle:Math.PI/2,energy});
 }
 return men.sort((a,b)=>a.side-b.side);
}

/** Both sides' takers, first taker first: as many on each side, so the one with more men able to kick leaves out its last. A side
 * with nobody able to kick sends the men it has. */
export function shootoutTakers(men:readonly ShootoutMan[],of:(side:Side)=>{nominated?:string;order?:readonly string[]|null}):[ShootoutMan[],ShootoutMan[]]{
 const all=([0,1] as const).map(s=>{const mine=men.filter(m=>m.side===s),fit=mine.filter(m=>!m.out);return shootoutOrder(fit.length?fit:mine,s,of(s));}),n=Math.min(all[0].length,all[1].length);
 return [all[0].slice(0,n),all[1].slice(0,n)];
}

/** First taker first: the plan's penalty taker, then by the technique that picks a match's taker (choosePenaltyTaker), the
 * keeper last. An `order` goes before all that. */
export function shootoutOrder(men:readonly ShootoutMan[],side:Side,o:{nominated?:string;order?:readonly string[]|null}={}):ShootoutMan[]{
 const left=men.filter(m=>m.side===side),out:ShootoutMan[]=[];
 const take=(m:ShootoutMan)=>{out.push(m);left.splice(left.indexOf(m),1);};
 for(const id of o.order??[]){const m=left.find(m=>m.id===`${side}:${id}`);if(m)take(m);}
 while(left.some(m=>m.role!=='GK')){const p=choosePenaltyTaker(left as unknown as PracticePlayer[],side,o.nominated);take(left.find(m=>m.id===p.id)!);}
 while(left.length)take(left[0]);
 return out;
}

// ---------- one kick ----------
/** A man as the engine's own readers and movers take him. Every kick is played as side 0's, at the goal at x = L. */
type Body=PracticePlayer;
function body(m:ShootoutMan,side:Side):Body{
 const keeper=m.role==='GK',fit=legs(m.energy);
 return {id:m.id,name:m.name,number:0,side,role:m.role,skills:m.skills,traits:m.traits,energy:m.energy,archetype:'',temperament:'',lane:0,basePace:m.basePace,duty:'restart',job:'',
  x:m.x,y:m.y,vx:0,vy:0,angle:m.angle,pace:m.basePace*energyTop(m.energy,keeper)*(m.form?.top??1),acceleration:m.acceleration*fit.acceleration*(m.form?.acceleration??1),...(m.form?{form:m.form}:{})} as unknown as Body;
}
const angleDiff=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
/** The frame: a miss that passes within this of a post or the bar hits it (m). It only says how near a miss was: what goes in
 * is the match's own line, the ball's middle inside the posts and under the bar. */
const FRAME=.12;
/** Where the keeper waits for the kick (as at a match's penalty), and how long after the strike the picture still runs. */
const LEAD_TICKS=Math.floor(PENALTY_LEAD/STEP+1e-6),KEEPER_X=L-.3,AFTER=2.8,FLIGHT_MAX=3;

export interface KickTick {t:number;ball:MovingBall;keeper:Vec&{angle:number}}
export interface KickPlayed {result:KickResult;dive:PenaltyDive;/** seconds from the strike to when it is over */over:number;/** he held it */held:boolean}
/** One penalty, from the keeper's decision (PENALTY_LEAD before the strike, t = 0) until it has played out. `keeper` is moved. */
export function takeKick(taker:ShootoutMan,keeper:Body,random:()=>number,each?:(k:KickTick)=>void):KickPlayed{
 const p=body(taker,0),k=keeper,spot={x:L-SPOT,y:0},rest=k.acceleration;
 p.x=spot.x-.65;p.y=0;p.angle=0;
 let ball:MovingBall={...spot,vx:0,vy:0,z:0,vz:0,owner:p.id,mode:'control'};
 const plan=planPenalty(p,random),ticks=LEAD_TICKS;
 const dive=readPenalty(k,p,plan,random);
 const thrown=dive?{aim:{x:k.x,y:dive*(GH+1)},until:PENALTY_DIVE_FOR,land:PENALTY_LAND}:null;
 let leap:{aim:Vec;until:number;recover:number}|null=thrown?{aim:thrown.aim,until:thrown.until,recover:thrown.until+.7}:null;
 let edge:KeeperEdge={reactionCut:0,reachAdd:0},result:KickResult|null=null,over=0,held=false;
 const feet=captureControl(k,ball);
 const reaction=WORLD.reaction.keeper.base.v+(10-k.skills.reading)*WORLD.reaction.keeper.per.v;
 for(let i=-ticks;;i++){
  const t=i*STEP,was={x:k.x,y:k.y},facing=k.angle;
  // the keeper: thrown to the side he picked; once he has read the flight, after the ball itself; then down, and up again
  let aim:Vec={x:k.x,y:k.y},limit=0,diving=false;
  if(i>0&&!ball.owner&&!result){const read=readKeeperFlight(k,ball,t,edge);
   if(read&&t>reaction-edge.reactionCut){aim=read.aim;limit=k.pace;
    if(leap&&t<leap.until)leap.aim=read.aim;
    if(read.dive&&(!leap||t>=leap.recover))leap={aim:read.aim,until:t+.6,recover:t+1.3};}}
  // (he decides on this tick, as in the match: he moves from the next one)
  if(leap&&i>-ticks&&t<leap.recover){aim=leap.aim;diving=t<leap.until;limit=diving?k.pace:0;}
  const landed=!!thrown&&t>=thrown.land&&t<thrown.until;if(landed)limit=0;
  k.acceleration=rest*(diving?landed?PENALTY_LAND_GRIP:2.2:1);
  steer(k,aim,STEP,Math.min(limit,k.pace));k.acceleration=rest;
  k.x=clamp(k.x,-.3,L+.3);
  const turn=(3.4+k.skills.keeping*.12)*STEP;k.angle=facing+clamp(angleDiff(Math.atan2(ball.y-k.y,ball.x-k.x),facing),-turn,turn);
  if(i===0){
   const shot=Object.assign(assessShot(p,[p,k]),{aim:{...plan.aim},deviation:plan.deviation});
   ball={...ball,owner:null,mode:'shot',...strikeShot(p,ball,shot,random),z:.12};
   edge=penaltyEdge(k,dive,k.y,ball.y+ball.vy/ball.vx*(L-ball.x));
  }else if(i<0)receivingContact(k,was,ball,ball,feet,t,STEP,false);
  else if(!held){
   const before={...ball};advanceFlight(ball);
   if(!result){
    const exit=pitchExit(before,ball),line=exit?.fraction??Infinity;
    const reach=keeperReach(k,t,edge),area={minX:L-BOX_DEPTH,maxX:L,minY:-BOX_HALF,maxY:BOX_HALF};
    const hands=goalBoundFlight(k,ball)?flightContact(before,ball,was,k,reach,WORLD.body.reach.handReach.height.v,area):null;
    const torso=flightContact(before,ball,was,k,WORLD.body.reach.torsoRadius.v,WORLD.body.reach.torsoHeight.v);
    const foot=receivingContact(k,was,before,ball,feet,t,STEP)?.fraction??null;
    const at=Math.min(hands??Infinity,torso??Infinity,foot??Infinity);
    if(at<=line&&at<Infinity){
     result='saved';over=t;Object.assign(ball,before);advanceFlight(ball,STEP*at);
     const here={x:was.x+(k.x-was.x)*at,y:was.y+(k.y-was.y)*at};
     if(hands===at){
      const h=keeperHandling({...k,...here},ball,{gap:Math.hypot(ball.x-here.x,ball.y-here.y),reach,edge,shotAge:t,diving:!!leap&&t<leap.until,recovering:!!leap&&t>=leap.until&&t<leap.recover},[]);
      if(random()<h.catchChance)held=true;else Object.assign(ball,h.parry);
     }else deflectBodyBall(ball,here,{x:k.vx,y:k.vy});
     ball.mode='loose';
    }else if(exit){
     const y=Math.abs(exit.y),z=exit.z??ball.z;over=t;
     result=!exit.endLine?'wide':y<GH&&z<HEIGHT?'goal':y<GH+FRAME&&z<HEIGHT+FRAME?y<GH?'bar':'post':y<GH?'over':'wide';
     if(result==='post'||result==='bar'){Object.assign(ball,{x:L-.05,y:exit.y,z:Math.min(z,HEIGHT)});ball.vx*=-.32;ball.vy=result==='post'?Math.sign(exit.y)*Math.max(2.5,Math.abs(ball.vy)*.6):ball.vy*.5;ball.vz=result==='bar'?1.5:ball.vz*.4;}
    }else if(t>FLIGHT_MAX){result='wide';over=t;}
   }else rest0(ball,result);
  }
  if(held){ball.x=k.x+Math.cos(k.angle)*.5;ball.y=k.y+Math.sin(k.angle)*.5;ball.z=Math.max(0,ball.z-STEP*1.2);}
  each?.({t,ball,keeper:k});
  if(result&&t>=over+AFTER)return {result,dive,over,held};
 }
}
/** After the kick is over the ball only comes to rest: in the net, or a little way behind the line or beside the pitch. */
function rest0(ball:MovingBall,result:KickResult){
 if(result==='goal'){const back=L+pitch.goalDepth-.25;if(ball.x>back){ball.x=back;ball.vx=0;ball.vy*=.3;}ball.y=clamp(ball.y,-GH+.15,GH-.15);ball.z=Math.min(ball.z,HEIGHT-.1);ball.vx*=.93;ball.vy*=.93;return;}
 if(ball.x>L+2){ball.x=L+2;ball.vx=0;}if(Math.abs(ball.y)>W/2+1){ball.y=Math.sign(ball.y)*(W/2+1);ball.vy=0;}
 if(ball.x>L){ball.vx*=.95;ball.vy*=.95;}
}

// ---------- the whole of it ----------
/** Where the men wait: each side in a line along halfway, its best taker nearest the middle, far enough apart that every number
 * can be read on a phone. */
const waitAt=(side:Side,i:number):Vec=>({x:L/2,y:(side===0?-1:1)*(2.1+i*3.4)});
/** Where the keeper who isn't in goal waits: by his corner of the area, on the goal line. */
const asideAt=(side:Side):Vec=>({x:L-.8,y:(side===0?-1:1)*(BOX_HALF+1.2)});
/** How the pictures run (s, m/s): to halfway after the whistle; the walk to the ball; the wait before the run-up; the run-up. */
const GATHER=9,WALK=1.9,WAIT:[number,number]=[2.2,3.2],RUN_UP=.85,RUN_FROM:Vec={x:L-SPOT-2.7,y:-1.1},HOME=1.9,CELEBRATE=7;
const NAMES:Record<KickResult,(t:string,k:string)=>string>={
 goal:t=>`${t} marchează.`,saved:(t,k)=>`${k} apără lovitura lui ${t}.`,post:t=>`${t} lovește bara.`,bar:t=>`${t} lovește bara transversală.`,wide:t=>`${t} trimite pe lângă poartă.`,over:t=>`${t} trimite peste poartă.`};

export interface ShootoutSetup {seed:number;/** the match second it starts at (the whistle) */from:number;men:ShootoutMan[];teams:[string,string];ball?:Vec;order:[ShootoutMan[],ShootoutMan[]];/** false: no frames */record?:boolean}
export function playShootout(o:ShootoutSetup):ShootoutResult{
 const random=rng(o.seed^STREAM),first:Side=random()<.5?0:1,record=o.record!==false;
 const men=o.men.map(m=>({m,b:body(m,m.role==='GK'?1:0),aim:{x:m.x,y:m.y} as Vec,speed:0,by:null as null|number})),of=new Map(men.map(x=>[x.m.id,x]));
 const lineup=men.map(x=>x.m.index),keepers=([0,1] as const).map(s=>men.find(x=>x.m.side===s&&x.m.role==='GK')!);
 if(keepers.some(k=>!k)||o.order.some(x=>!x.length))throw Error('A shootout needs a keeper and takers on both sides.');
 const frames:ShootoutFrame[]=[],events:ShootoutEvent[]=[],kicks:ShootoutKick[]=[];
 const ball={x:o.ball?.x??L/2,y:o.ball?.y??0,z:0};
 let time=o.from,ticks=0,kept=-Infinity,owner:string|null=null,side:Side=first;
 const keep=(every:number,cut=false)=>{if(!record||!cut&&time-kept<Math.max(every,STEP)-1e-9)return;kept=time;
  frames.push({time,...(cut?{cut:true as const}:{}),lineup,players:men.map(x=>({x:x.b.x,y:x.b.y,angle:x.b.angle})),ball:{...ball},owner,side});};
 /** One tick: everyone but `busy` goes where he is going, then turns to the goal. */
 const tick=(busy?:Set<string>)=>{ticks++;time=o.from+ticks*STEP;
  for(const x of men){if(busy?.has(x.m.id))continue;const b=x.b,facing=b.angle,left=Math.hypot(x.aim.x-b.x,x.aim.y-b.y);
   steer(b,x.aim,STEP,Math.min(x.speed,b.pace));
   if(left<.6||x.speed===0){const a=x.m.role==='GK'&&b.x>L-1.2&&Math.abs(b.y)<GH?Math.PI:Math.atan2(-b.y,L-b.x+.01);b.angle=facing+clamp(angleDiff(a,facing),-4*STEP,4*STEP);}}};
 const send=(x:(typeof men)[number],aim:Vec,speed:number)=>{x.aim=aim;x.speed=speed;};
 const roll=(from:Vec&{z:number},t0:number,length:number)=>{const u=clamp((time-t0)/length,0,1),e=u*u*(3-2*u);ball.x=from.x+(L-SPOT-from.x)*e;ball.y=from.y*(1-e);ball.z=Math.max(from.z*(1-u),Math.sin(Math.PI*u)*.5*Math.min(1,Math.hypot(from.x-L+SPOT,from.y)/6));};
 // to their places: the takers to halfway (a man who takes none at the end of the line), the keepers to the goal the kicks are at
 const lines=([0,1] as const).map(s=>{const t=o.order[s].filter(m=>m.role!=='GK').map(m=>m.id);return [...t,...o.men.filter(m=>m.side===s&&m.role!=='GK'&&!t.includes(m.id)).map(m=>m.id)];});
 const place=(x:(typeof men)[number]):Vec=>waitAt(x.m.side,lines[x.m.side].indexOf(x.m.id));
 events.push({time,kind:'start',text:'Egal la fluierul final. Se merge la lovituri de departajare.'});
 keep(0,true);
 const goalOf=(s:Side)=>keepers[1-s];// who keeps goal for a kick by side s
 for(const x of men){const aim=x===goalOf(first)?{x:KEEPER_X,y:0}:x.m.role==='GK'?asideAt(x.m.side):place(x);send(x,aim,clamp(Math.hypot(aim.x-x.b.x,aim.y-x.b.y)/(GATHER-2.6),1.6,4.6));}
 {const from={...ball},t0=time;while(time<t0+GATHER){tick();roll(from,t0+.8,4.5);keep(.2);}}
 const tally:Tally={taken:[0,0],score:[0,0]};let winner:Side|null=null,home:{x:(typeof men)[number];at:number}|null=null;
 while(winner===null){
  side=shootoutTurn(tally,first);
  const taker=of.get(o.order[side][tally.taken[side]%o.order[side].length].id)!,k=goalOf(side),spare=keepers[side],stake=shootoutStake(tally,side),from=time;
  const loose={...ball},rolled=time;
  owner=taker.m.id;
  send(taker,RUN_FROM,WALK);send(k,{x:KEEPER_X,y:0},2.6);if(spare!==taker)send(spare,asideAt(side),2.6);
  // the walk, the last taker on his way back, the ball put on the spot; the kick waits until both men are where they should be
  const ready=()=>Math.hypot(taker.b.x-RUN_FROM.x,taker.b.y-RUN_FROM.y)<.25&&Math.hypot(k.b.x-KEEPER_X,k.b.y)<.3&&Math.hypot(k.b.vx,k.b.vy)<.05;
  while(!ready()&&time<from+16||time<from+3){tick();if(home&&time>=home.at){send(home.x,place(home.x),HOME);home=null;}if(tally.taken[0]+tally.taken[1]>0)roll(loose,rolled+.4,2);else{ball.x=L-SPOT;ball.y=0;ball.z=0;}keep(.2);}
  const wait=WAIT[0]+(WAIT[1]-WAIT[0])*random();
  for(const until=time+wait;time<until;){tick();keep(.2);}
  // the run-up: the keeper makes up his mind just before the strike (takeKick starts there)
  const run=time,busy=new Set([taker.m.id,k.m.id]),start={x:taker.b.x,y:taker.b.y},foot={x:L-SPOT-.45,y:-.12},runTicks=Math.round(RUN_UP/STEP),lead=LEAD_TICKS;
  const stride=(n:number)=>{const u=clamp(n/runTicks,0,1),e=u*u;taker.b.x=start.x+(foot.x-start.x)*e;taker.b.y=start.y+(foot.y-start.y)*e;taker.b.angle=Math.atan2(foot.y-start.y,foot.x-start.x)*(1-u);};
  let n=0;for(;n<runTicks-lead-1;n++){tick(busy);stride(n+1);keep(.1);}
  const at=run+runTicks*STEP;let follow={vx:2.2,vy:.2},struck=false;
  const played=takeKick(taker.m,k.b,random,q=>{
   tick(busy);n++;Object.assign(ball,{x:q.ball.x,y:q.ball.y,z:q.ball.z});
   if(q.t<0)stride(n);
   else{// he carries on a step or two past the spot and stops
    if(!struck){struck=true;owner=null;stride(runTicks);}
    follow={vx:follow.vx*.93,vy:follow.vy*.93};taker.b.x+=follow.vx*STEP;taker.b.y+=follow.vy*STEP;taker.b.angle*=.96;}
   keep(q.t>-.25&&q.t<1.1?1/15:.2,false);
   if(Math.abs(q.t)<STEP/2)keep(0);
  });
  const goal=played.result==='goal',next=after(tally,side,goal);Object.assign(tally,next);
  Object.assign(taker.b,{vx:0,vy:0});Object.assign(k.b,{vx:0,vy:0});
  winner=shootoutWinner(tally);
  kicks.push({n:kicks.length+1,round:tally.taken[side],side,taker:taker.m.id,keeper:k.m.id,from,run,at,end:at+played.over,dive:played.dive,result:played.result,score:[...tally.score],...(stake?{stake}:{})});
  events.push({time:at+played.over,kind:'kick',text:NAMES[played.result](taker.m.name,k.m.name),side,actor:taker.m.id,keeper:k.m.id});
  if(taker.m.role!=='GK')home={x:taker,at:time};
 }
 const won=winner,last=kicks.at(-1)!,decided=last.end;
 events.push({time:decided,kind:'end',text:`${o.teams[won]} câștigă la loviturile de departajare, ${tally.score[won]}-${tally.score[1-won]}.`,side:won});
 // over: the winners run together to the man who won it (the last scorer, or their keeper); the others stay where they are
 const hero=of.get(last.side===won?last.taker:last.keeper)!,mates=men.filter(x=>x.m.side===won&&x!==hero),t0=time;
 for(const x of men)if(x.m.side!==won)send(x,{x:x.b.x,y:x.b.y},0);
 const meet={x:clamp(hero.b.x-7,L/2+6,L-6),y:clamp(hero.b.y*.5,-6,6)};
 send(hero,meet,3.6);
 while(time<t0+CELEBRATE){mates.forEach((x,i)=>{const a=Math.PI/2+(i+.5)/mates.length*Math.PI;send(x,{x:hero.b.x+Math.cos(a)*1.35,y:hero.b.y+Math.sin(a)*1.35},Math.max(4.2,x.b.pace*.8));});tick();keep(.2);}
 keep(0);
 return {first,order:[o.order[0].map(m=>m.id),o.order[1].map(m=>m.id)],kicks,score:tally.score,winner:won,from:o.from,decided,to:time,frames,events};
}

/** After the match: a shootout when it is level, else nothing. Reads the finished result only. */
export function shootoutAfter(input:ShootoutInput,fixture:Fixture,r:PracticeResult):ShootoutResult|undefined{
 if(r.score[0]!==r.score[1])return undefined;
 const men=shootoutMen(r),last=r.frames.at(-1)!;
 const order=shootoutTakers(men,s=>({nominated:fixture.teams[s].tactics.taker,order:input.order?.[s]}));
 return playShootout({seed:fixture.seed,from:last.time,men,teams:[fixture.teams[0].name,fixture.teams[1].name],ball:{x:last.ball.x,y:last.ball.y},order});
}
