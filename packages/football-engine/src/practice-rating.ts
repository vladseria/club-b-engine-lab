import type {Side} from './model.js';
import type {PracticeEvent,PracticeFrame} from './practice.js';

/**
 * The app's match mark, read by the engine inside a match (cards, 22 Dec 2026: The Tunnel keeps the other side's
 * best-rated man on the first half in the dressing room, so the engine has to know who that is at the whistle).
 *
 * A twin of the app's formula, not a new one: each step below mirrors one app function, on the facts the replay of
 * this match would carry, so a mark here is the mark the app gives a match that ended at `upTo`. The engine may not
 * import the app, so the steps are copied; verificare/cards-tunnel-rating.test.ts holds them equal to the app's on
 * real first halves (every man's mark, to one decimal, and the best-rated outfielder of each side).
 *
 *   the replay  lib/ballers/compute.ts compact(): times in whole ms, the shot's aim in cm, the frames it keeps
 *   the roles   lib/ballers/ratings.ts matchRoles: the slot played; a substitute plays the slot of the man he replaced
 *   the lines   lib/ballers/stats.ts matchDetail (time on the pitch, passes, chances, shots on target, tackles won,
 *               interceptions, men beaten, fouls, clearances, the keeper's shots faced and saved, clean sheet) and
 *               matchPlayerStats (shots; goals, assists and own goals through lib/ballers/incidents.ts creditGoal and
 *               assistFor)
 *   the mark    lib/ballers/ratings.ts matchRatings (mark and raw; the parts and the reason line are not twinned)
 *
 * What it reads is a stretch with no half-time in it: a first half (`upTo` the half-time whistle, `length` the first
 * half's) or a match without a break. Facts are the events strictly before `upTo` on the replay's whole-millisecond
 * clock (what the app's first half holds: the replay files whatever is said at the whistle's own instant, the `half`
 * event aside, with the second half).
 * Without frames (a run with `record:false`) it reads what the app reads of a replay without frames: possession before
 * a tackle is unknown, so every tackle counts as won by the man it leaves with the ball (one who rode a challenge and
 * kept it is credited a tackle won, the tackler nothing). Everything else is read from events alone and is unchanged.
 * The friendly modes read as the app reads them. The Glass House: compact also keeps the frame of every rebound, whose
 * second is its `glass` event's. Survival: the app's lines walk the ten places by substitutions only, so a scorer who
 * left for good (a `headcount` event) is still on the pitch to the whistle in his line, his seconds in everyone's
 * averages, and so he is here (the twin copies the app; it does not correct it).
 * Pure and deterministic: no I/O, no dice, nothing in the match changes.
 */
export type RatingRole='GK'|'CB'|'W'|'ST';
export interface RatingInput {
 events:readonly Pick<PracticeEvent,'time'|'kind'|'actor'|'target'|'side'|'lastTouch'|'shot'>[];
 frames:readonly Pick<PracticeFrame,'time'|'cut'|'side'>[];
 /** The roster so far, in the engine's roster order (result.players): the ten starters first (home then away, each in
  * his formation slot), then each man who came on. Practice ids, `<side>:<squad id>`. */
 players:readonly {id:string;side:Side}[];
 /** Each side's formation at kickoff (the replay header's): a change of plan's new shape never moves a slot's role. */
 formations:readonly [string,string];
 /** The score at `upTo`. */
 score:readonly [number,number];
 /** The length the marks are read against (s): at half-time, the first half's (the match's duration / 2). */
 length:number;
}
export interface RatingMark {mark:number|null;raw:number;role:RatingRole;
 /** Goals and shots (the fallback when no mark can be read). */ g:number;sh:number}

// The app's numbers, each beside its home (the check compares every one with the app's export of it).
export const RATING_TWIN={
 FRAME_STEP:0.2,// replay.ts
 GOAL_HALF_WIDTH:250,// incidents.ts
 CLEAN_SHEET_SHARE:2/3,// stats.ts
 // ratings.ts
 SLOT_ROLES:{'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W'],'2-1-1':['GK','CB','CB','W','ST']} as Record<string,readonly RatingRole[]>,
 BASE:6,MARK_MIN:3,MARK_MAX:10,MIN_SHARE:1/9,
 ROLE_FACTS:{GK:[],CB:[['won',1.0,false],['cl',0.3,true],['kp',0.3,true]],W:[['kp',0.8,false],['so',0.3,false],['dr',0.3,true],['won',0.3,true]],
  ST:[['so',0.6,false],['kp',0.3,true],['dr',0.3,true],['won',0.2,true]]} as Record<RatingRole,readonly (readonly [Volume,number,boolean])[]>,
 PASSING:{GK:0.3,CB:0.3,W:0.2,ST:0.2} as Record<RatingRole,number>,PASSING_CAP:0.6,PASSING_MIN:5,
 KEEPER_BREAK_EVEN:0.75,KEEPER_PER_SAVE_ABOVE:0.5,KEEPER_CAP:2.5,CLEAN_SHEET:{GK:0.5,CB:0.6},
 CB_CONCEDED:-0.3,FOUL:-0.2,OWN_GOAL:-1,GOAL_STEPS:[1.0,0.8],GOAL_REST:0.5,ASSIST_STEPS:[0.6,0.6],ASSIST_REST:0.3,
};
type Volume='won'|'cl'|'kp'|'dr'|'so';
const T=RATING_TWIN;
// stats.ts OFF_BALL, SHOT_OVER, SHOT_MS; incidents.ts NEW_PHASE (creditGoal's window is 5 s, the feeder's 10 s)
// (review M-1, 22 Dec) 'card' and 'cardMoment' too, as the app's: Trojan Corner fires in the first half, and its window's
// close (a `card` event, `keeper-back`) can fall between a pass and its reception
const OFF_BALL=new Set(['substitution','half','start','injury','stoppage','treatment','state','card','cardMoment']);
const SHOT_OVER=new Set(['pass','receive','clearance','turnover','tackle','restart','out','shot','foul','offside','feint','beat','end']);
const NEW_PHASE=new Set(['pass','receive','clearance','turnover','tackle','restart','out','shot','foul','offside','goal','feint','beat']);
const SHOT_MS=5000;
/** ratings.ts closeness */
const closeness=(margin:number)=>margin<=1?1:margin===2?0.85:margin===3?0.7:0.5;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const r2=(v:number)=>Math.round(v*100)/100;
const ms=(s:number)=>Math.round(s*1000);

/** One event as the replay holds it (compact: `a`/`g`/`lt` only for a man of the roster, the aim's y in cm). */
interface Ev {t:number;k:string;a?:string;g?:string;s?:Side;lt?:string;aimY?:number}
interface Line {m:number;ps:number;pc:number;kp:number;so:number;tk:number;it:number;dr:number;fc:number;cl:number;
 gt?:number;ca?:number;sf?:number;ss?:number;cs?:number;g:number;a:number;og:number;sh:number}

/** Every man who has played (a starter, or on for one): his mark on the facts before `upTo` (engine seconds), as the
 * app would mark a match that ended there. `mark` null: under a ninth of `length` on the pitch. */
export function marksAt(r:RatingInput,upTo:number):Map<string,RatingMark>{
 const side=new Map(r.players.map(p=>[p.id,p.side]));
 const known=(id:string|undefined)=>id&&side.has(id)?id:undefined;
 const sideOf=(id:string|undefined)=>id===undefined?undefined:side.get(id);
 const until=ms(upTo);
 // compact(): the events, in whole ms
 const evs:Ev[]=[];
 for(const e of r.events){if(ms(e.time)>=until)continue;
  evs.push({t:ms(e.time),k:e.kind,a:known(e.actor),g:known(e.target),s:e.side,lt:known(e.lastTouch),aimY:e.shot?Math.round(e.shot.aim.y*100):undefined});}
 // compact(): the frames it keeps (the first, a cut, the one a same-instant cut follows, one at least FRAME_STEP after the
 // last kept, the Jar's at a rebound; two at one instant, the later wins unless it is a cut), for stats.ts possessionBefore
 // (compact's `glassAt` is result.mode.at; the engine says each of those seconds as a `glass` event at that very second)
 const glass=new Set(r.events.filter(e=>e.kind==='glass').map(e=>e.time));
 const kept:{t:number;ps:Side}[]=[];let last=-Infinity;
 for(let n=0;n<r.frames.length;n++){const f=r.frames[n];if(ms(f.time)>=until)break;
  const whistle=!!r.frames[n+1]?.cut&&r.frames[n+1].time===f.time;
  if(!(n===0||f.cut||whistle||f.time>=last+T.FRAME_STEP-1e-9||glass.has(f.time)))continue;
  last=f.time;const t=ms(f.time);
  if(kept.length&&kept[kept.length-1].t===t&&!f.cut)kept[kept.length-1]={t,ps:f.side};else kept.push({t,ps:f.side});
 }
 const possessionBefore=(t:number)=>{let lo=0,hi=kept.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(kept[m].t<=t-1){best=m;lo=m+1;}else hi=m-1;}return kept[Math.max(0,best)]?.ps;};

 // ratings.ts matchRoles: the slot each man played
 const starters=[...r.players.filter(p=>p.side===0).slice(0,5),...r.players.filter(p=>p.side===1).slice(0,5)].map(p=>p.id);
 const slot=new Map(starters.map((id,k)=>[id,k%5]));
 {const pos=[...starters];
  for(const e of evs){if(e.k!=='substitution'||e.a===undefined||e.g===undefined)continue;const at=pos.indexOf(e.g);if(at<0)continue;slot.set(e.a,at%5);pos[at]=e.a;}}

 // stats.ts matchDetail
 const end=(Math.round(upTo*1000)/1000)*1000,full=r.length*1000,clip=(t:number)=>Math.min(t,full);
 const lines=new Map<string,Line>();
 const d=(id:string|undefined)=>{if(id===undefined)return undefined;let x=lines.get(id);
  if(!x){x={m:0,ps:0,pc:0,kp:0,so:0,tk:0,it:0,dr:0,fc:0,cl:0,g:0,a:0,og:0,sh:0};lines.set(id,x);}return x;};
 const inGoal=(id:string)=>{const x=d(id)!;x.gt??=0;x.ca??=0;x.sf??=0;x.ss??=0;return x;};
 const pos=[...starters],since=new Map<string,number>(),goalFrom=[0,0];
 for(const id of pos){d(id);since.set(id,0);}
 const leave=(id:string,t:number)=>{const x=d(id),from=since.get(id);if(x&&from!==undefined){x.m+=clip(t)-clip(from);since.delete(id);}};
 const leaveGoal=(s:Side,t:number)=>{inGoal(pos[s*5]).gt!+=clip(t)-clip(goalFrom[s]);goalFrom[s]=t;};
 const keepers:[Side,number,string][]=[[0,0,starters[0]],[1,0,starters[5]]];
 for(const e of evs){
  if(e.k!=='substitution'||e.a===undefined||e.g===undefined)continue;
  const at=pos.indexOf(e.g);if(at<0)continue;
  const t=Math.min(e.t,end);
  if(at%5===0){const s:Side=at<5?0:1;leaveGoal(s,t);keepers.push([s,e.t,e.a]);}
  leave(e.g,t);pos[at]=e.a;d(e.a);since.set(e.a,t);
 }
 for(const id of pos)leave(id,end);
 leaveGoal(0,end);leaveGoal(1,end);
 const keeperAt=(s:Side,t:number)=>{let k=starters[s*5];for(const [ks,from,p] of keepers)if(ks===s&&from<=t)k=p;return k;};
 const touchAfter=(i:number)=>{for(let j=i+1;j<evs.length;j++)if(!OFF_BALL.has(evs[j].k))return evs[j];return undefined;};
 const touchBefore=(i:number)=>{for(let j=i-1;j>=0;j--)if(!OFF_BALL.has(evs[j].k))return evs[j];return undefined;};
 // stats.ts feeder, which is incidents.ts assistFor too (the side's last pass to him in the same move, within 10 s)
 const feeder=(i:number,receiver:string,s:Side)=>{
  for(let j=i-1;j>=0;j--){const e=evs[j];
   if(evs[i].t-e.t>10000)return -1;
   if(e.k==='restart'||e.k==='save'||e.k==='out'||e.k==='goal')return -1;
   if((e.k==='turnover'||e.k==='tackle')&&e.s!==s)return -1;
   if(e.k==='pass'&&e.s===s)return e.g===receiver&&e.a!==undefined&&e.a!==receiver?j:-1;
  }
  return -1;
 };
 // incidents.ts creditGoal: the shot on target that owns the goal, else the last touch (the other side's: an own goal)
 const creditGoal=(gi:number):{player:string;own:boolean}|null=>{
  const goal=evs[gi],s=goal.s??0,last=goal.lt??goal.a;
  for(let i=gi-1;i>=0;i--){const e=evs[i];
   if(goal.t-e.t>5000)break;
   if(e.k==='shot'){
    if(e.s===s&&e.a!==undefined&&(e.aimY===undefined||Math.abs(e.aimY)<=T.GOAL_HALF_WIDTH))
     return last!==undefined&&last!==e.a&&sideOf(last)===s?{player:last,own:false}:{player:e.a,own:false};
    break;
   }
   if(NEW_PHASE.has(e.k))break;
  }
  if(last!==undefined&&sideOf(last)!==s)return {player:last,own:true};
  return last===undefined?null:{player:last,own:false};
 };
 const chances=new Set<number>();
 for(let i=0;i<evs.length;i++){
  const e=evs[i],me=d(e.a);
  switch(e.k){
   case 'pass':{if(!me)break;me.ps++;
    const next=touchAfter(i);if(next?.k==='receive'&&next.a!==undefined&&next.a!==e.a&&sideOf(next.a)===sideOf(e.a))me.pc++;break;}
   case 'clearance':if(me)me.cl++;break;
   case 'beat':if(me)me.dr++;break;
   case 'foul':if(me&&e.g!==undefined)me.fc++;break;
   case 'tackle':{if(!me||e.s===undefined||possessionBefore(e.t)===e.s)break;
    const prev=touchBefore(i);if(prev?.k==='pass'&&prev.a!==undefined&&sideOf(prev.a)!==e.s)me.it++;else me.tk++;break;}
   case 'turnover':{if(!me)break;const prev=touchBefore(i);if(prev?.k==='pass'&&prev.a!==undefined&&sideOf(prev.a)!==sideOf(e.a))me.it++;break;}
   case 'shot':{
    if(e.a===undefined)break;
    me!.sh++;// matchPlayerStats: every shot (a shot with no side counts here, and nowhere below)
    if(e.s===undefined)break;
    const s=e.s,f=feeder(i,e.a,s);if(f>=0)chances.add(f);
    let blocked=false,saver:string|undefined,scored=false;
    for(let j=i+1;j<evs.length&&evs[j].t-e.t<=SHOT_MS;j++){const x=evs[j];
     if(x.k==='goal'){scored=x.s===s;break;}
     if(x.k==='block'){if(saver===undefined)blocked=true;continue;}
     if(x.k==='save'){if(!blocked&&saver===undefined&&x.a!==undefined&&sideOf(x.a)!==s)saver=x.a;continue;}
     if(SHOT_OVER.has(x.k))break;
    }
    if(scored||saver!==undefined)me!.so++;
    if(!scored&&saver!==undefined){const k=inGoal(saver);k.ss!++;k.sf!++;}
    break;
   }
   case 'goal':{
    const s=e.s??0,credit=creditGoal(i);
    const k=inGoal(keeperAt((1-s) as Side,e.t));k.ca!++;
    if(credit&&!credit.own){k.sf!++;const f=feeder(i,credit.player,s);if(f>=0)chances.add(f);}
    // matchPlayerStats (through buildIncidents): the goal, its assist, or an own goal
    if(credit?.own)d(credit.player)!.og++;
    else if(credit){d(credit.player)!.g++;const f=feeder(i,credit.player,s);if(f>=0)d(evs[f].a)!.a++;}
    break;
   }
  }
 }
 for(const j of chances){const x=d(evs[j].a);if(x)x.kp++;}
 for(const x of lines.values()){
  x.m=Math.round(Math.min(x.m,full)/1000);
  if(x.gt===undefined)continue;
  const t=x.gt;x.gt=Math.round(Math.min(t,full)/1000);x.cs=t>=end*T.CLEAN_SHEET_SHARE&&x.ca===0?1:0;
  if(!t){delete x.gt;delete x.ca;delete x.sf;delete x.ss;delete x.cs;}
 }

 // ratings.ts matchRatings, for every man with a role (one without a slot has no mark, nor counts in the averages)
 const roleOf=new Map<string,RatingRole>();
 for(const [id,k] of slot){const s=side.get(id)!,role=(T.SLOT_ROLES[r.formations[s]]??T.SLOT_ROLES['1-2-1'])[k];if(role)roleOf.set(id,role);}
 const volume:Record<Volume,(l:Line)=>number>={won:l=>l.tk+l.it,cl:l=>l.cl,kp:l=>l.kp,dr:l=>l.dr,so:l=>l.so};
 const lineOf=(id:string)=>lines.get(id)!;
 const outfield=[...roleOf].filter(([,role])=>role!=='GK').map(([id])=>lineOf(id));
 const seconds=outfield.reduce((s,l)=>s+l.m,0);
 const perSecond={} as Record<Volume,number>;
 for(const k of Object.keys(volume) as Volume[])perSecond[k]=seconds>0?outfield.reduce((s,l)=>s+volume[k](l),0)/seconds:0;
 const passes=outfield.reduce((s,l)=>s+l.ps,0),found=outfield.reduce((s,l)=>s+l.pc,0),matchPass=passes>0?found/passes:null;
 const len=r.length,close=closeness(Math.abs(r.score[0]-r.score[1]));
 const out=new Map<string,RatingMark>();
 for(const [id,role] of roleOf){
  const l=lineOf(id),m=l.m,share=len>0?m/len:0;
  if(!(len>0)){out.set(id,{mark:null,raw:T.BASE,role,g:l.g,sh:l.sh});continue;}// no length: the app rates nobody
  const job:number[]=[],bonus:number[]=[],penalty:number[]=[];
  for(const [k,w,upside] of T.ROLE_FACTS[role]){const expected=perSecond[k]*m,value=volume[k](l);job.push(r2(w*clamp((value-expected)/Math.max(expected,1),upside?0:-1,2)));}
  if(matchPass!==null&&l.ps>=T.PASSING_MIN)job.push(r2(clamp(T.PASSING[role]*(l.pc/l.ps-matchPass)*10,-T.PASSING_CAP,T.PASSING_CAP)));
  const against=side.get(id)===0?r.score[1]:r.score[0];
  if(role==='GK'){const sf=l.sf??0,ss=l.ss??0;
   if(sf>0)job.push(r2(clamp(T.KEEPER_PER_SAVE_ABOVE*(ss-T.KEEPER_BREAK_EVEN*sf),-T.KEEPER_CAP,T.KEEPER_CAP)));
   if(l.cs)job.push(r2(T.CLEAN_SHEET.GK*close));}
  if(role==='CB'){const on=Math.round(against*share);if(on)job.push(r2(T.CB_CONCEDED*on));else if(share>=2/3)job.push(r2(T.CLEAN_SHEET.CB*close));}
  if(role!=='GK'&&l.fc)job.push(r2(T.FOUL*l.fc));
  if(l.g)bonus.push(r2(stepped(l.g,T.GOAL_STEPS,T.GOAL_REST)*close));
  if(l.a)bonus.push(r2(stepped(l.a,T.ASSIST_STEPS,T.ASSIST_REST)*close));
  if(l.og)penalty.push(r2(T.OWN_GOAL*l.og));
  const sum=(xs:number[])=>r2(xs.reduce((s,c)=>s+c,0));
  const raw=Math.round((T.BASE+sum(job)+sum(bonus)-(-sum(penalty)))*1000)/1000;
  out.set(id,{mark:share<T.MIN_SHARE?null:clamp(Math.round(raw*10)/10,T.MARK_MIN,T.MARK_MAX),raw,role,g:l.g,sh:l.sh});
 }
 return out;
}
const stepped=(n:number,steps:readonly number[],rest:number)=>{let s=0;for(let i=0;i<n;i++)s+=i<steps.length?steps[i]:rest;return s;};

/** The best-rated man of `side` among `eligible` (say, his outfielders on the pitch now): the highest mark, then the
 * unrounded total, then the earlier in the roster. When none of them has a mark: the most goals, then shots, then the
 * roster. Null when nobody is eligible. */
export function bestRated(r:RatingInput,upTo:number,side:Side,eligible:readonly string[]):string|null{
 const marks=marksAt(r,upTo),order=new Map(r.players.map((p,k)=>[p.id,k]));
 const men=eligible.filter(id=>r.players.some(p=>p.id===id&&p.side===side));
 const at=(id:string)=>order.get(id)??r.players.length,of=(id:string)=>marks.get(id);
 const rated=men.filter(id=>typeof of(id)?.mark==='number');
 if(rated.length)return rated.sort((a,b)=>of(b)!.mark!-of(a)!.mark!||of(b)!.raw-of(a)!.raw||at(a)-at(b))[0];
 return men.sort((a,b)=>(of(b)?.g??0)-(of(a)?.g??0)||(of(b)?.sh??0)-(of(a)?.sh??0)||at(a)-at(b))[0]??null;
}
