// Ballers P4: the incident layer. Engine events + frames -> a short list of
// football INCIDENTS (a goal, a big save, a man beaten...). The commentary
// (lib/ballers/commentary), the goal takeover, Highlights and the post-match
// report all read incidents, never raw events.
//
// Where it runs: at VIEW time, from the stored replay chunks (compact replay
// v2 keeps every engine event plus the per-frame ball, owner and possession),
// so no schema change and no recompute. Pure and deterministic.
//
// Never past the playhead. Every incident is stamped with the time its LAST
// piece of evidence happened (a shot's incident sits on its save/block/goal,
// a key pass sits after the goal it made). Nothing decides an incident at t
// from anything later than t, and `horizon` (the last second of match the
// viewer holds) cuts off everything not yet decidable. So incidents built
// from a half-loaded live feed are exactly the full-time incidents up to that
// horizon (a unit test holds this), and a viewer shows an incident only once
// the playhead reaches its t.
//
// Never invents football: every incident names what the events say. The
// engine's goal actor is the LAST TOUCH; the scorer credit follows football's
// rule (creditGoal): an on-target shot that goes in is the shooter's even off
// a keeper's spill or a defender's deflection, unless a team-mate touched it
// in last (then it is his); a conceding player redirecting anything else in
// (back-pass, clearance, cross, a shot going wide) = autogol.
import {onPitch, type ReplayEvent, type ReplayFrame, type ReplayHeader} from './replay';
import {matchClock, shownClock} from './match-clock';

export type IncidentKind='kickoff'|'goal'|'own_goal'|'save'|'wide'|'blocked'|'chance'|'beat'|'key_pass'|'tackle'|'turnover'|'foul'|'half'|'second_half'|'end'|'quiet'|'idea'|'substitution'|'switch'|'one_touch'|'surge'|'leave'|'stays'|'glass'|'bank'|'booking'|'blue';
export type GoalState='opens'|'equalises'|'leads'|'extends'|'pulls_back';
export interface Incident {
 /** Stable across viewers and horizons: `${kind}@${t}` (+ `#n` on a clash). */ id:string;
 /** ms: when the incident is complete (its last piece of evidence). */ t:number;
 kind:IncidentKind;
 /** The side the incident is FOR (the scorer's team, the saving keeper's team...); null = neutral. */ side:0|1|null;
 /** Player indices (replay header order). [0] = the protagonist; [1] = the other one (keeper beaten, assister, man beaten...). */ actors:number[];
 /** Importance, 0-100. Picks the line when two moments compete; >= MUST_WEIGHT always gets a line. */ weight:number;
 /** Player index whose portrait may show: only goals and the pass that made one. */ portrait?:number;
 /** Score (home, away) once the incident is done. */ score:[number,number];
 /** The moment on the clock the match shows (lib/ballers/match-clock.ts): "7:31", "7:30 +0:03", "15:00 +0:04". */ min?:string;
 /** The engine's own Romanian line for the key event: the commentary's fallback. */ engine:string;
 /** Facts the lines may use (all read from events at or before t). */
 facts:{state?:GoalState;late?:'lead'|'equaliser';dist?:number;big?:boolean;finally?:boolean;shooter?:number;assist?:number;goalAt?:number;
  /** A substitution's trigger (P5): tired | losing | drawing | winning | up | down | half; a plan switch's too, plus `always` (whatever the score). */ sub?:string;
  /** A plan switch (in-match plan switch): the style key it goes to, and the new formation when it changes. */ style?:string;shape?:string;
  /** (half) the real whistle at half-time (the engine's `half` event), not the clock's midpoint of a match without one. */ whistle?:boolean;
  /** (styles as identities, slice 2; lib/ballers/style-moments.ts) a Short side's one-touch move: completed first-time
   * passes in it, and whether it ended in a shot; a Counter side's surge: what came of it; a goal that ended a surge:
   * seconds from the regain. */ passes?:number;shot?:boolean;outcome?:'shot'|'lost';surge?:number;
  /** (Survival, a friendly mode) a scorer who left for good: how many men his side has on the pitch now, keeper included. */ left?:number;
  /** (Survival) a scorer who stays, and why: a keeper never leaves, nor a side's last outfielder. */ why?:'keeper'|'floor';
  /** (Inside the Jar) the shot ended in the glass (a near miss or a wide shot that came back into play). */ glass?:boolean;
  /** (Inside the Jar) a pass off the glass on purpose: to himself past his man (else to a team-mate). */ self?:boolean;
  /** (Inside the Jar, 21 Dec) a pass off the glass whose man (for a self-pass, he himself) had it next. */ found?:boolean;
  /** A foul that gives a penalty (the engine's own line says so), and what came of the kick when it is no goal: both always said. */ penalty?:boolean;
  /** (the referee's cards) a booking that is a second yellow, so a blue. */ blue?:boolean};
}
export const MUST_WEIGHT=90;
/** (Inside the Jar) What decides a glass pass's outcome: the next of these after it (a man has the ball, plays or fouls,
 * or play stops). A ball off the glass (`glass`), a take-on or a substitution decides nothing. */
const BANK_DECIDES=new Set(['receive','turnover','save','tackle','block','clearance','shot','pass','foul','goal','out','offside','stoppage','injury','half','end']);
const W:Record<IncidentKind,number>={kickoff:95,goal:100,own_goal:100,end:95,key_pass:62,save:48,chance:56,idea:55,substitution:92,switch:92,half:50,second_half:94,blocked:42,wide:34,beat:36,turnover:28,foul:32,tackle:26,quiet:12,one_touch:46,surge:52,leave:92,stays:91,glass:20,bank:44,booking:93,blue:91};
export const weightOf=(k:IncidentKind)=>W[k];

/** When a late goal counts as late (s from the end). */
export const LATE_S=150;
/** No incident for this long = a quiet spell (one line, then at least this long again). */
export const QUIET_MS=45000;
/** A key pass is told after the takeover has had the scorer to itself. */
export const KEY_PASS_DELAY=4000;
const SHOT_WINDOW=3000;

// Pitch (cm): side 0 attacks x = 4800, side 1 attacks x = 0.
const LENGTH=4800;
const depth=(side:0|1,x:number)=>side===0?x:LENGTH-x;
const goalDistance=(side:0|1,o:[number,number])=>Math.hypot(LENGTH-depth(side,o[0]),o[1])/100;

/** Half the goal's width (cm): an aim inside it is a shot on target. */
export const GOAL_HALF_WIDTH=250;
/** Events that end a shot's flight: after one of these the ball is in a new
 * phase of play and the shot no longer owns the goal. A save or a block does
 * not end it (a parry or deflection that still goes in is the shooter's). */
const NEW_PHASE=new Set(['pass','receive','clearance','turnover','tackle','restart','out','shot','foul','offside','goal','feint','beat']);
/** Player credited with a goal (DECISIONS Q4.5, football's rule):
 * - a shot ON TARGET by the scoring side whose flight ends in the net is the
 *   shooter's, even when the keeper spills it in or a defender deflects it,
 *   but a team-mate who turns it in last scores it himself (the shooter stays
 *   in `shooter`);
 * - otherwise a last touch by the conceding side (a back-pass, a clearance,
 *   a cross turned in, a deflected shot that was going wide) is an autogol;
 * - otherwise the scoring side's last touch scores.
 * `before` = the events up to (not including) the goal. */
export function creditGoal(goal:ReplayEvent,before:ReplayEvent[],header:Pick<ReplayHeader,'players'>):{player:number;own:boolean;shooter?:number}|null{
 const side=(goal.s??0) as 0|1,last=goal.lt??goal.a;
 for(let i=before.length-1;i>=0;i--){const e=before[i];
  if(goal.t-e.t>5000)break;
  if(e.k==='shot'){
   if(e.s===side&&e.a!==undefined&&(!e.sh||Math.abs(e.sh.a[1])<=GOAL_HALF_WIDTH)){
    if(last!==undefined&&last!==e.a&&header.players[last]?.side===side)return {player:last,own:false,shooter:e.a};
    return {player:e.a,own:false,shooter:e.a};
   }
   break; // off target, or the other side's: the shot doesn't own this goal
  }
  if(NEW_PHASE.has(e.k))break;
 }
 if(last!==undefined&&header.players[last]&&header.players[last].side!==side)return {player:last,own:true};
 return last===undefined?null:{player:last,own:false};
}

export interface IdeaInput {seq:number;side:0|1;t:number;ended_at:number|null;progress:string;end_reason:string|null;free?:boolean;
 /** Whether it played out as drawn (lib/ballers/idea-run.ts; the public marker's `run`). Absent: the older rule below. */ run?:'ran'|'partly'|'broke'|null}
export interface IncidentInput {header:Pick<ReplayHeader,'players'|'duration'|'fullTime'|'interval'>;events:ReplayEvent[];frames:ReplayFrame[];
 /** Idea markers (seconds, as ballers_match_ideas stores them). Optional. */ ideas?:IdeaInput[];
 /** ms; nothing after it is known yet. Omit = the whole match is held. */ horizon?:number}

function frameIndex(frames:ReplayFrame[],t:number){let lo=0,hi=frames.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(frames[m].t<=t){best=m;lo=m+1;}else hi=m-1;}return best;}

export function buildIncidents(input:IncidentInput):Incident[]{
 const {header,frames}=input,dur=header.duration*1000;
 const horizon=Math.min(input.horizon??Infinity,dur);
 const events=input.events.filter(e=>e.t<=horizon);
 const side=(i:number|undefined)=>i===undefined?undefined:header.players[i]?.side;
 const out:Incident[]=[];
 const score:[number,number]=[0,0];
 const add=(i:Omit<Incident,'id'|'weight'|'score'>&{weight?:number;score?:[number,number]})=>{
  out.push({id:'',weight:i.weight??W[i.kind],score:i.score??[score[0],score[1]],...i} as Incident);
 };
 const possessionBefore=(t:number)=>{const f=frames[Math.max(0,frameIndex(frames,t-1))];return f?.ps;};
 const ballAt=(t:number)=>{const f=frames[Math.max(0,frameIndex(frames,t))];return f?.b;};
 const resolved=new Set<number>(); // shot event indices already told

 for(let i=0;i<events.length;i++){
  const e=events[i];
  // (styles as identities, slice 2) the style moments that end at this event (compute.ts styleMoments): a Short
  // side's one-touch move (a longer one, or one that made a shot, weighs more), a Counter side's surge that ended in a
  // shot or was lost (a surge goal is told by the goal's own line; a stopped or settled surge is not news)
  for(const m of e.mo??[]){
   if(m.k==='onetouch')add({t:e.t,kind:'one_touch',side:m.s,actors:e.a!==undefined?[e.a]:[],engine:e.x,facts:{passes:m.n,shot:!!m.shot},
    weight:m.shot?W.one_touch+12:(m.n??0)>=5?W.one_touch+6:W.one_touch});
   else if(m.o==='shot'||m.o==='lost')add({t:e.t,kind:'surge',side:m.s,actors:e.a!==undefined&&m.o==='shot'?[e.a]:[],engine:e.x,facts:{outcome:m.o},weight:m.o==='shot'?W.surge:W.surge-14});
  }
  switch(e.k){
   case 'start':add({t:e.t,kind:'kickoff',side:null,actors:[],engine:e.x,facts:{}});break;
   case 'end':add({t:e.t,kind:'end',side:null,actors:[],engine:e.x,facts:{}});break;
   // Half-time (from the half-time build): the whistle; the second half's kickoff is told below
   case 'half':add({t:e.t,kind:'half',side:null,actors:[],engine:e.x,weight:MUST_WEIGHT+3,facts:{whistle:true}});break;
   case 'goal':{
    const s=(e.s??0) as 0|1,credit=creditGoal(e,events.slice(0,i),header);
    score[s]++;
    const own=score[s],against=score[1-s];
    const state:GoalState=own+against===1?'opens':own===against?'equalises':own===against+1?'leads':own>against?'extends':'pulls_back';
    const late=dur-e.t<=LATE_S*1000&&(state==='equalises'||state==='leads')?(state==='equalises'?'equaliser':'lead'):undefined;
    // The shot this goal resolves is not told separately.
    for(let j=i-1;j>=0&&e.t-events[j].t<=5000;j--)if(events[j].k==='shot'&&events[j].s===s){resolved.add(j);break;}
    if(credit?.own){add({t:e.t,kind:'own_goal',side:s,actors:[credit.player],portrait:credit.player,engine:e.x,facts:{state,late}});break;}
    const scorer=credit?.player;
    const assist=scorer===undefined?undefined:assistFor(events,i,scorer,s);
    // (styles) a goal that ends a surge says so (the surge's own seconds, from the regain)
    const surge=e.mo?.find(m=>m.k==='surge'&&m.o==='goal'&&m.s===s)?.d;
    add({t:e.t,kind:'goal',side:s,actors:scorer===undefined?[]:assist===undefined?[scorer]:[scorer,assist],portrait:scorer,engine:e.x,facts:{state,late,shooter:credit?.shooter,assist,...(surge!==undefined?{surge}:{})}});
    if(assist!==undefined&&scorer!==undefined&&e.t+KEY_PASS_DELAY<=horizon)
     add({t:e.t+KEY_PASS_DELAY,kind:'key_pass',side:s,actors:[assist,scorer],portrait:assist,engine:e.x,facts:{goalAt:e.t},
      // In a rout the fifth assist is not news; a pass that changed the game is.
      weight:state==='extends'?38:W.key_pass});
    break;
   }
   case 'shot':break; // told when its outcome arrives (below)
   // (Inside the Jar) a pass played off the glass on purpose (the engine marks only one that met the glass): the man who
   // saw it, and whom it was for. (21 Dec, GLASS-PASS.md) Told on the touch that decides it, its last piece of evidence:
   // `found` when its man (for a self-pass, he himself) is the next to have it, so only then may a line say it reached
   // him; anyone else first, or play stopping, and only the lines that claim nothing past the glass. Not yet decided at
   // the horizon: not told yet.
   case 'pass':if(e.bk&&e.a!==undefined){
    const mine=e.bk==='s'?e.a:e.g,next=events.slice(i+1).find(n=>BANK_DECIDES.has(n.k));
    // (21 Dec, review M-12) a glass pass that runs straight in is told by its goal: no bank line there, never one sorting
    // after the goal with the score from before it
    if(next&&next.k!=='goal')add({t:next.t,kind:'bank',side:(e.s??side(e.a)??0) as 0|1,actors:e.bk==='p'&&e.g!==undefined?[e.a,e.g]:[e.a],engine:e.x,
     facts:{...(e.bk==='s'?{self:true}:{}),...(next.k==='receive'&&mine!==undefined&&next.a===mine?{found:true}:{})},weight:e.bk==='s'?W.bank+4:W.bank});
   }break;
   // (Inside the Jar) a ball off the glass ends a shot as a ball out of play would; otherwise it is a quiet line
   case 'save':case 'block':case 'out':case 'glass':{
    // The outcome of the latest untold shot within SHOT_WINDOW, if any.
    let j=i-1;for(;j>=0&&e.t-events[j].t<=SHOT_WINDOW;j--){if(events[j].k==='shot'||events[j].k==='goal'||events[j].k==='save'||events[j].k==='block')break;}
    if(j<0||events[j].k!=='shot'||e.t-events[j].t>SHOT_WINDOW||resolved.has(j)){if(e.k==='glass')add({t:e.t,kind:'glass',side:null,actors:[],engine:e.x,facts:{}});break;}
    if(e.k==='out'&&!e.x.includes('linia porții')&&!e.x.includes('Corner'))break; // a throw-in is not how a shot ends
    const shot=events[j],s=(shot.s??0) as 0|1,pen=shot.rk==='penalty'?{penalty:true}:{};resolved.add(j);
    const dist=shot.sh?Math.round(goalDistance(s,shot.sh.o)*10)/10:undefined;
    if(e.k==='save'){const big=dist!==undefined&&dist<=9;
     add({t:e.t,kind:'save',side:(1-s) as 0|1,actors:e.a!==undefined&&shot.a!==undefined?[e.a,shot.a]:e.a!==undefined?[e.a]:[],weight:big?W.save+16:W.save,engine:e.x,facts:{dist,big,shooter:shot.a,...pen}});}
    else if(e.k==='block')add({t:e.t,kind:'blocked',side:(1-s) as 0|1,actors:e.a!==undefined&&shot.a!==undefined?[e.a,shot.a]:[],engine:e.x,facts:{dist,shooter:shot.a,...pen}});
    else{const close=dist!==undefined&&dist<=7;
     add({t:e.t,kind:close?'chance':'wide',side:s,actors:shot.a!==undefined?[shot.a]:[],engine:shot.x,facts:{dist,shooter:shot.a,...(e.k==='glass'?{glass:true}:{}),...pen}});}
    break;
   }
   case 'substitution':{
    // a = coming on, g = going off; sb = the trigger that fired (always a line).
    if(e.a===undefined)break;
    const k=e.sb?.k,sub=k==='score'?e.sb?.st:k==='margin'?e.sb?.d:k;
    add({t:e.t,kind:'substitution',side:(e.s??side(e.a)??0) as 0|1,actors:e.g!==undefined?[e.a,e.g]:[e.a],engine:e.x,facts:{sub}});
    break;
   }
   case 'headcount':{
    // (Survival, a friendly mode) a scorer leaves the pitch for good (hc.g): who, and how many his side keeps; or, the rule
    // having asked, he stays (hc.on with st: a keeper, or the side's last outfielder). A leave that is not for good (a
    // headcount window) says nothing here yet. No other replay holds a `headcount` event.
    if(e.a===undefined||!e.hc?.g||e.s===undefined)break;
    if(e.hc.on){if(e.hc.st)add({t:e.t,kind:'stays',side:e.s,actors:[e.a],engine:e.x,facts:{why:e.hc.st==='k'?'keeper':'floor'}});break;}
    const after=frames[Math.max(0,frameIndex(frames,e.t))],left=after?onPitch(after.l).filter(k=>header.players[k]?.side===e.s).length:undefined;
    add({t:e.t,kind:'leave',side:e.s,actors:[e.a],engine:e.x,facts:{left}});
    break;
   }
   case 'switch':{
    // the plan switch (DESIGN deliverables/ballers-plan-switch): s = the side, sw = the trigger, the style and any new shape
    if(e.s===undefined)break;
    const k=e.sw?.k,sub=k==='score'?e.sw?.st:k==='margin'?e.sw?.d:k;
    add({t:e.t,kind:'switch',side:e.s,actors:[],engine:e.x,facts:{sub,style:e.sw?.y,shape:e.sw?.f}});
    break;
   }
   case 'beat':if(e.a!==undefined&&e.g!==undefined)add({t:e.t,kind:'beat',side:(e.s??side(e.a)??0) as 0|1,actors:[e.a,e.g],engine:e.x,facts:{}});break;
   // (the referee's cards) a foul that books its man is told by the booking: one line, the engine's own words (a penalty's
   // first: "... în careu. Penalty!", then who was booked for it)
   case 'booking':{
    if(e.a===undefined||!e.bo)break;
    const f=events.slice(Math.max(0,i-6),i).find(x=>x.k==='foul'&&x.t===e.t&&x.a===e.a),pen=!!f?.x.endsWith('Penalty!');
    add({t:e.t,kind:'booking',side:(e.s??side(e.a)??0) as 0|1,actors:e.g!==undefined?[e.a,e.g]:[e.a],engine:pen?`${f!.x} ${e.x}`:e.x,facts:{blue:e.bo.c==='b',...(pen?{penalty:true}:{})}});
    break;
   }
   case 'blue':{
    // off, his two minutes up, back on (his going off for a penalty may be left out: the kick is what comes next); a substitute coming on in his place is told by his own change
    if(e.a===undefined||!e.bl||(e.bl.m==='back'&&events.some(x=>x.k==='substitution'&&x.t===e.t&&x.a===e.a)))break;
    add({t:e.t,kind:'blue',side:(e.s??side(e.a)??0) as 0|1,actors:[e.a],engine:e.x,facts:{},weight:e.bl.m==='up'||events.some(x=>x.k==='foul'&&x.t===e.t&&x.x.endsWith('Penalty!'))?60:W.blue});
    break;
   }
   case 'foul':if(e.a!==undefined&&!events.slice(i+1,i+7).some(x=>x.k==='booking'&&x.t===e.t&&x.a===e.a))add({t:e.t,kind:'foul',side:(e.s??side(e.a)??0) as 0|1,actors:e.g!==undefined?[e.a,e.g]:[e.a],engine:e.x,facts:e.x.endsWith('Penalty!')?{penalty:true}:{}});break;
   case 'tackle':{
    // a = the player left with the ball, s = his side. Won = the ball changed hands.
    if(e.a===undefined||e.s===undefined||possessionBefore(e.t)===e.s)break;
    const b=ballAt(e.t);if(!b||depth(e.s,b[0])>1600)break; // last-ditch: in his own third
    add({t:e.t,kind:'tackle',side:e.s,actors:e.g!==undefined?[e.a,e.g]:[e.a],engine:e.x,facts:{}});break;
   }
   case 'turnover':{
    if(e.a===undefined||e.s===undefined)break;
    const b=ballAt(e.t);if(!b||depth(e.s,b[0])<3200)break; // won high: the other side lost it near its own goal
    add({t:e.t,kind:'turnover',side:e.s,actors:[e.a],engine:e.x,facts:{}});break;
   }
  }
 }

 // Halfway on the clock, for a match without a half-time (a quick match, every replay from before the half-time
 // build): the clock's fact, not an invented interval. A match with one (header.interval) has the real whistle above
 // and its second half's kickoff here.
 if(!header.interval){const half=Math.round((header.fullTime??header.duration)*1000/2); // half the match length, not of a last attack's extra seconds
  if(dur>=300000&&half<=horizon){const f=frames[Math.max(0,frameIndex(frames,half))];add({t:half,kind:'half',side:null,actors:[],engine:'',score:f?[f.s[0],f.s[1]]:[0,0],facts:{}});}}
 else{const h=events.find(e=>e.k==='half'),kick=h?events.find(e=>e.t>=h.t&&e.rk==='kickoff'&&e.k!=='restart'):undefined;
  // its score is the score AT that kickoff (the half-time score), never the running one: left to the default it took
  // the score where the reading stopped, so a replay (and a broadcast holding the whole match) printed the final score
  // in "Repriza a doua, la {score}" while the second half was still to be played
  if(kick){const ks=(kick.s??side(kick.a)) as 0|1|undefined;add({t:kick.t,kind:'second_half',side:ks??null,actors:kick.a===undefined?[]:[kick.a],engine:kick.x,score:scoreAt(out,kick.t),facts:{}});}}

 // Ideas that came off (P5 names them for their owner; here: that one did).
 if(input.ideas?.length)ideaIncidents(input.ideas,events,horizon).forEach(x=>add({...x,score:scoreAt(out,x.t)}));

 out.sort(order);
 const withQuiet=quietSpells(out,horizon,dur);
 // Ids: kind@t, unique.
 const seen=new Map<string,number>();
 for(const x of withQuiet){const base=`${x.kind}@${x.t}`,n=seen.get(base)??0;seen.set(base,n+1);x.id=n?`${base}#${n}`:base;}
 // the moment as the match's clock shows it (7:30 +0:03, the second half from 7:30, 15:00 +0:04)
 const clk=matchClock(header,events);
 for(const x of withQuiet)x.min=shownClock(x.t/1000,clk);
 return withQuiet;
}
const order=(a:Incident,b:Incident)=>a.t-b.t||b.weight-a.weight||a.kind.localeCompare(b.kind)||(a.actors[0]??-1)-(b.actors[0]??-1);
function scoreAt(list:Incident[],t:number):[number,number]{let s:[number,number]=[0,0];for(const x of list)if((x.kind==='goal'||x.kind==='own_goal')&&x.t<=t)s=x.score;return [s[0],s[1]];}

/** The last pass by the scoring side to the scorer before his shot, in the
 * same move (no possession change, restart or save in between). */
function assistFor(events:ReplayEvent[],goalIdx:number,scorer:number,side:0|1){
 for(let j=goalIdx-1;j>=0;j--){const e=events[j];
  if(events[goalIdx].t-e.t>10000)return undefined;
  if(e.k==='restart'||e.k==='save'||e.k==='out'||e.k==='goal')return undefined;
  if((e.k==='turnover'||e.k==='tackle')&&e.s!==side)return undefined;
  if(e.k==='pass'&&e.s===side){return e.g===scorer&&e.a!==undefined&&e.a!==scorer?e.a:undefined;}
 }
 return undefined;
}

/** One quiet line after QUIET_MS without anything worth a line; never inside
 * the last 30 s, never before the horizon knows the spell really was quiet. */
function quietSpells(list:Incident[],horizon:number,dur:number):Incident[]{
 const out:Incident[]=[];let busy=0;
 const fill=(until:number)=>{while(until-busy>=QUIET_MS){const t=busy+QUIET_MS;if(t>horizon||t>dur-30000)return;
  out.push({id:'',t,kind:'quiet',side:null,actors:[],weight:W.quiet,score:scoreAt(list,t),engine:'',facts:{}});busy=t+QUIET_MS;}};
 for(const x of list){if(x.weight>=30||x.kind==='kickoff'){fill(x.t);out.push(x);busy=Math.max(busy,x.t);}else out.push(x);}
 fill(Math.min(horizon,dur)+1);
 return out.sort(order);
}

/** An idea that came off: attempted, and the move completed (at its end) or
 * produced a shot/goal by that side within 3 s of its end (at that shot).
 * `finally` = an earlier idea of that side had failed. At most 3 per side. */
function ideaIncidents(ideas:IdeaInput[],events:ReplayEvent[],horizon:number){
 const res:{t:number;kind:'idea';side:0|1;actors:number[];engine:string;facts:Incident['facts']}[]=[];
 // Each idea resolves at one instant (its shot, its completion, or its
 // failure); walking those instants in time order keeps `finally` causal.
 const beats:{at:number;ok:boolean;side:0|1;actor?:number;seq:number}[]=[];
 for(const m of ideas){
  if(m.free)continue;
  const start=m.t*1000,end=(m.ended_at??m.t+8)*1000;
  const shot=events.find(e=>(e.k==='shot'||e.k==='goal')&&e.s===m.side&&e.t>=start&&e.t<=end+3000);
  // Classified firings: it came off only if it ran as drawn; broke = failed; partly = neither.
  if(m.run){if(m.run==='ran')beats.push({at:shot?shot.t:end,ok:true,side:m.side,actor:shot?.a,seq:m.seq});else if(m.run==='broke')beats.push({at:end,ok:false,side:m.side,seq:m.seq});continue;}
  if(m.progress!=='attempted')continue;
  const at=shot?shot.t:m.end_reason==='complete'&&m.ended_at!==null?end:null;
  if(at!==null)beats.push({at,ok:true,side:m.side,actor:shot?.a,seq:m.seq});
  else if(['loss','aborted','conflict'].includes(m.end_reason??''))beats.push({at:end,ok:false,side:m.side,seq:m.seq});
 }
 beats.sort((a,b)=>a.at-b.at||a.seq-b.seq);
 const failed=[false,false],count=[0,0];
 for(const b of beats){
  if(b.at>horizon)break;
  if(!b.ok){failed[b.side]=true;continue;}
  if(count[b.side]<3){res.push({t:b.at,kind:'idea',side:b.side,actors:b.actor!==undefined?[b.actor]:[],engine:'',facts:{finally:failed[b.side]}});count[b.side]++;}
  failed[b.side]=false;
 }
 return res;
}

/** Incidents at or before t (ms): what a viewer at t may know. */
export const incidentsUntil=(list:Incident[],tMs:number)=>list.filter(x=>x.t<=tMs);

// ---------- Highlights ----------
export interface ReelWindow {from:number;to:number;at:number;incidents:Incident[]}
/** The key incidents as a reel of [from, to] windows (ms), ~2-3 minutes for a
 * 15-minute match: every goal, then the best saves / chances / ideas / blocks
 * by weight while the budget lasts. */
export function highlightReel(list:Incident[],duration:number,o:{lead?:number;tail?:number;budget?:number}={}):ReelWindow[]{
 const lead=o.lead??6000,tail=o.tail??3500,budget=o.budget??170000,dur=duration*1000;
 const keys=list.filter(x=>x.kind==='goal'||x.kind==='own_goal');
 const extras=list.filter(x=>['save','chance','idea','blocked','beat'].includes(x.kind)||x.kind==='one_touch'&&x.facts.shot||x.kind==='surge'&&x.facts.outcome==='shot').sort((a,b)=>b.weight-a.weight||a.t-b.t);
 const windows=(xs:Incident[])=>{
  const ws:ReelWindow[]=[];
  for(const x of [...xs].sort((a,b)=>a.t-b.t)){const from=Math.max(0,x.t-lead),to=Math.min(dur,x.t+tail),last=ws.at(-1);
   if(last&&from<=last.to){last.to=Math.max(last.to,to);last.incidents.push(x);if(x.weight>last.incidents[0].weight)last.at=x.t;continue;}
   ws.push({from,to,at:x.t,incidents:[x]});}
  return ws;
 };
 const total=(ws:ReelWindow[])=>ws.reduce((n,w)=>n+w.to-w.from,0);
 let picked=[...keys];
 for(const x of extras){const next=[...picked,x];if(total(windows(next))>budget)continue;picked=next;}
 return windows(picked);
}
