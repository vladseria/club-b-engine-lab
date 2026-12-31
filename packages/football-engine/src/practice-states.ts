import type {Role,Side,Skills,Traits} from './model.js';
import {WORLD} from './world.js';
import {T10} from './practice-star.js';
import {earnedBody,withPoints} from './practice-earned.js';
import type {EarnedId,EarnedTrait,Gift,Strength} from './practice-earned.js';

/**
 * Player match-states (1 Nov 2026; deliverables/ballers-showcase/contracts/ENGINE.md §10 and
 * evidence/2026-11-01-player-states/DESIGN.md).
 *
 * A state is something that happens to one man during a match and changes how he plays while it holds: an id, a start
 * (`from`, match seconds), an end (`until`; none = full time) and its effect (STATE_EFFECTS). One state exists:
 * **injured** ("injured, playing on"): a man hurt with no change left (practice.ts applyInjuries, `playedOn`), from the
 * moment he gets up after his treatment until full time. Inspired, power-ups and the like are future rows of
 * STATE_EFFECTS plus whatever begins them; the engine applies every state the same way.
 *
 * Where a state plugs in. Three channels, and nothing else:
 *  - LEGS (`form.top`, `form.acceleration`): practice.ts sets every man's top speed and acceleration once a tick from
 *    his energy and sprint reserve; a state multiplies them there. Every run, press, recovery, keeper's dive and every
 *    race read (arrivalTime: who gets there first, for both sides) moves at them, so team-mates and opponents read his
 *    legs as they are.
 *  - BODY (`form.strike`, `form.reach`): `p.form` is read as one factor where the body sets a physical output: the power
 *    of every foot strike (the pass he can hit, a lofted pass, a shot, a clearance, a direct free kick, and every read
 *    of how fast his shot travels) and a keeper's reach. Absent (every man without a state) the factor is 1.
 *  - SKILLS and HABITS: while a state holds, the man's `skills` and `traits` are scaled copies (his own are kept here
 *    and put back when it ends). Every duel, jump, touch and strike already reads p.skills, and every decision's
 *    appetite (taking a man on, running in behind, stepping in to press or tackle, a risky pass, a shot from range, a
 *    keeper leaving his line) reads p.traits, so neither needs a call-site change: he decides with what he has now.
 * Deterministic (no dice) and opt-in: the book exists only with the injury key or the cards key on (practice-cards.ts:
 * a card's window puts its men in a state), so a match without either never reaches any of this, and no other man's
 * skills, habits or legs are touched.
 *
 * (cards, 22 Dec 2026: deliverables/ballers-friendlies/CARDS-ENGINE.md) Three more kinds of effect, beside the
 * multipliers, each optional on a row:
 *  - SET TO (`set`): a skill or habit is set to exactly a value while the state holds. It never lowers one that is
 *    already higher (`lower` would let it: no row uses that today). It applies after every multiplier, so a man
 *    injured and set to 10 is at 10.
 *  - LEGS OF (`legsOf`): his top speed and push off the mark as an outfielder of that pace skill would have them
 *    (practicePlayers' formulas), never slower than his own: a pace-10 man's legs for a man of pace 6 are x1.20 / x1.16.
 *  - DOESN'T TIRE (`tireless`): while it holds he spends no energy and his sprint reserve stays full (practice.ts reads
 *    `form.tireless` where it spends them), so he can sprint flat out for as long as it lasts.
 * A row with none of the effects is a MARK only (the card's men "under a card": the watch's mark and nothing else).
 */
export type StateId='injured'|'perfect'|'prime'|'hard'|'shaken'|'spot-kick'|'flying'|'camped'|'all-in'|'t10'|EarnedId;
/** How his body works while the state holds: multipliers (1 = as he is). `tireless`: he doesn't tire (above). */
export interface Form {top:number;acceleration:number;strike:number;reach:number;tireless?:true;
 /** (earned traits) how much of `top` and `acceleration` is an earned trait's quickening: a star's own burst counts only past it. */ boost?:{top:number;acceleration:number};
 /** (earned traits) a keeper's quicker hands while it holds. */ gift?:Gift}
export type HabitKey='risk'|'dribble'|'runs'|'engagement'|'audacity'|'keeperSweep';
export interface StateEffect {
 form:Form;
 /** Multipliers on his own skills (only those named). */ skills:Partial<Record<keyof Skills,number>>;
 /** Multipliers on his own habits (only those named, and only those he has). */ habits:Partial<Record<HabitKey,number>>;
 /** (cards) Set to exactly these while it holds, after the multipliers; never lowering a higher value unless `lower`. */
 set?:{skills?:Partial<Record<keyof Skills,number>>;habits?:Partial<Record<HabitKey,number>>;lower?:true};
 /** (cards) His legs as an outfielder of this pace skill has them, never slower than his own. */ legsOf?:number;
 /** (cards) He doesn't tire while it holds. */ tireless?:true;
 /** The engine's event text (Romanian, as every engine event) as it starts, and as it ends before full time. */
 begins:(name:string)=>string;ends:(name:string)=>string;
}

/**
 * Injured, playing on (the owner, 1 Nov: "if he continues playing he should be significantly worse until the game ends
 * in speed etc."). A man playing through a knock to the leg:
 *  - legs: about half his sprint and half his push off the mark. An outfielder of pace 6 (6.9 m/s flat out) tops out
 *    near 3.8 m/s: a jog. A keeper's dive is a move at these legs too, so it is slower and shorter;
 *  - strikes: a quarter less power at most. The firmest pass he can hit drops from about 24 m/s to 18, so the long,
 *    driven pass is gone (he picks the passes he can make: practice-passing reads this limit) and a shot from range
 *    arrives softer;
 *  - a keeper's reach: a quarter less at full stretch (about 2.1 m to 1.6);
 *  - skills: strength 0.6 (shielding, tackling, riding a challenge, staying on his feet), aerial 0.5 (he can barely
 *    leave the ground), defending 0.8 (getting a foot in), control 0.85 (a heavier touch, worse balance), passing 0.9
 *    and finishing / set pieces 0.85 (a striking foot he cannot trust: less accurate), keeping 0.8. Reading and
 *    stamina are untouched: his head is fine; pace goes through the legs above;
 *  - habits: he avoids what hurts. Take-ons (dribble) and runs in behind (runs) to 0.3, stepping in (engagement) and
 *    risk to 0.6 (he plays it simple), audacity to 0.3 (no shots from range), a keeper's sweeping to 0.5 (he stays on
 *    his line).
 * The engine reads skills where they matter, so some reads blur a little with them (how well he judges the lane of
 * his own pass or the chance of his own shot): the engine's perception is built from the skills each read uses.
 */
export const INJURED_FORM:Form={top:.55,acceleration:.5,strike:.75,reach:.75};
export const INJURED_SKILLS:StateEffect['skills']={strength:.6,aerial:.5,defending:.8,control:.85,passing:.9,finishing:.85,setPieces:.85,keeping:.8};
export const INJURED_HABITS:StateEffect['habits']={dribble:.3,runs:.3,engagement:.6,risk:.6,audacity:.3,keeperSweep:.5};
const SAME:Form={top:1,acceleration:1,strike:1,reach:1};
/** Every skill at 10 (the cards' "perfect 10"; a keeper's keeping too, which an outfielder never uses). */
export const ALL_TEN:Partial<Record<keyof Skills,number>>={passing:10,control:10,finishing:10,defending:10,pace:10,strength:10,stamina:10,reading:10,aerial:10,setPieces:10,keeping:10};
/** (No Whistle) shaken, not hurt: heavy legs for a few seconds (the card's 10 s) after a knock that would have hurt him. */
export const SHAKEN_FORM:Form={top:.7,acceleration:.6,strike:1,reach:1};
const mark=(on:string,off:string):StateEffect=>({form:SAME,skills:{},habits:{},begins:name=>`${name} ${on}`,ends:name=>`${name} ${off}`});
export const STATE_EFFECTS:Record<StateId,StateEffect>={
 injured:{form:INJURED_FORM,skills:INJURED_SKILLS,habits:INJURED_HABITS,
  begins:name=>`${name} se ridică și continuă, accidentat.`,ends:name=>`${name} și-a revenit.`},
 /** (Ten Out of Ten) every skill at 10, a pace-10 man's legs, and he doesn't tire. His habits are his own. */
 perfect:{form:SAME,skills:{},habits:{},set:{skills:ALL_TEN},legsOf:10,tireless:true,
  begins:name=>`${name} primește nota 10 la toate.`,ends:name=>`${name} revine la notele lui.`},
 /** (The Man He'll Be) the same: the man he could become, every skill at 10 and a sprinter's legs, tireless. */
 prime:{form:SAME,skills:{},habits:{},set:{skills:ALL_TEN},legsOf:10,tireless:true,
  begins:name=>`${name} joacă precum omul care va deveni.`,ends:name=>`${name} e din nou de vârsta lui.`},
 /** (No Whistle) every man steps in as hard as he can: his engagement (stepping in to press and tackle) at the top. */
 hard:{form:SAME,skills:{},habits:{},set:{habits:{engagement:1}},begins:name=>`${name} intră tare în fiecare duel.`,ends:name=>`${name} se potolește.`},
 shaken:{form:SHAKEN_FORM,skills:{},habits:{},begins:name=>`${name} se ridică amețit.`,ends:name=>`${name} și-a revenit.`},
 /** (Phantom Penalty, the tuning round) the taker of the penalty nobody saw, for that kick only: his finishing and his
  * control (the steadiness of the strike) at 10. The league's penalties are untouched. */
 'spot-kick':{form:SAME,skills:{},habits:{},set:{skills:{finishing:10,control:10}},begins:name=>`${name} pune mingea pe punct, sigur pe el.`,ends:name=>`${name} a executat.`},
 /** Marks only: a man under a card whose effect is not in his body (the keeper up front, the camp, the last push). */
 flying:mark('pleacă din poartă și joacă în câmp.','se întoarce în poartă.'),
 camped:mark('se baricadează în fața porții.','iese din baricadă.'),
 'all-in':mark('aruncă totul în atac.','se oprește.'),
 /** (star traits: t10, practice-star.ts) his side is behind: everything about him rises. */
 get t10():StateEffect{const s=T10.skill;return {form:{top:T10.top,acceleration:T10.acceleration,strike:T10.strike,reach:1},tireless:true,
  skills:{passing:s,control:s,finishing:s,defending:s,pace:1,strength:s,stamina:s,reading:s,aerial:s,setPieces:s},habits:{dribble:T10.dare,audacity:T10.dare,runs:T10.dare},
  begins:name=>`${name} se aprinde: ai lui sunt conduși.`,ends:name=>`${name} se liniștește.`};},
 /** (earned traits, practice-earned.ts) What they do depends on their strength and on the man, so it is worked out in `apply` below
  * (`underEarned`), not by these rows. e3, e4 and e7 are never states: their points are in his skills from the start. */
 e1:mark('intră odihnit și pus pe fapte.','revine la ritmul lui.'),
 e2:mark('mai are ceva în picioare pentru final.','revine la ritmul lui.'),
 e3:mark('joacă mai bine.','revine la notele lui.'),
 e4:mark('joacă mai bine.','revine la notele lui.'),
 e5:mark('e mai atent ca oricând după golul primit.','revine la ritmul lui.'),
 e6:mark('pornește tare.','revine la ritmul lui.'),
 e7:mark('joacă mai bine.','revine la notele lui.'),
 e8:mark('se ambiționează: ai lui sunt conduși.','se liniștește.'),
 e9:mark('trage echipa după el: ai lui sunt conduși la două goluri.','se liniștește.'),
 e10:mark('ia totul pe umerii lui.','revine la rolul lui.'),
};
/** No skill above this (the engine's validated range), no habit above 1. */
const SKILL_MAX=12;
const LEGS=WORLD.motion.legs;
/** An outfielder's top speed and acceleration at a pace skill (practicePlayers' formulas). */
const topAt=(pace:number)=>LEGS.paceBase.v+pace*LEGS.pacePer.v,accelerationAt=(pace:number)=>LEGS.accelBase.v+pace*LEGS.accelPer.v;

/** One state as it happened: who, which, from when (match seconds), and until when when it ended before full time. */
export interface StateRecord {player:string;side:Side;id:StateId;from:number;until?:number;/** (earned traits) how strong it is in him */strength?:Strength}
/** What a `state` event carries: which state, and whether it begins (true) or ends. */
export interface StateMark {id:StateId;on:boolean;/** (earned traits) */strength?:Strength}

const KEEPER_LEGS={top:(pace:number)=>LEGS.keeperPaceBase.v+pace*LEGS.keeperPacePer.v,acceleration:(pace:number)=>LEGS.keeperAccelBase.v+pace*LEGS.keeperAccelPer.v};
/** (earned traits) The earned traits among a man's states. */
export const earnedAmong=(states:readonly {id:StateId;strength?:Strength}[]):EarnedTrait[]=>states.flatMap(r=>r.strength?[{id:r.id as EarnedId,strength:r.strength}]:[]);
/** (earned traits) What the ones holding make of a man: his skills with their points (every other state then works on those), and
 * his form, given what his other states (`others`) made of it.
 *  - Points for pace give him that pace's legs.
 *  - Two things that quicken him don't add up: of an earned quickening and another state's (a star's t10, a card's legs) the stronger counts.
 *    What slows him (hurt, shaken) slows him all the same. */
export function underEarned(own:Skills,role:Role,position:Role,traits:readonly EarnedTrait[]):{skills:Skills;form:(others:Form,quick:{top:number;acceleration:number},legs:{top:number;acceleration:number})=>Form}{
 const skills=withPoints(own,position,traits),body=earnedBody(traits),keeper=role==='GK',top=keeper?KEEPER_LEGS.top:topAt,acceleration=keeper?KEEPER_LEGS.acceleration:accelerationAt;
 const pace={top:top(skills.pace)/top(own.pace),acceleration:acceleration(skills.pace)/acceleration(own.pace)};
 // `others` already holds quick x legs: taken out, then the stronger of each put back
 const one=(all:number,quick:number,legs:number,mine:number,his:number)=>all/(quick*legs)*Math.max(quick*legs,his*Math.max(quick,mine));
 return {skills,form:(o,quick,legs)=>{
  const f:Form={...o,top:one(o.top,quick.top,legs.top,body.top,pace.top),acceleration:one(o.acceleration,quick.acceleration,legs.acceleration,body.acceleration,pace.acceleration)};
  if(body.tireless)f.tireless=true;
  if(body.top>1||body.acceleration>1)f.boost={top:body.top,acceleration:body.acceleration};
  if(body.gift)f.gift=body.gift;
  return f;
 }};
}

type Body={id:string;name:string;side:Side;role:Role;roles?:Role[];skills:Skills;traits:Traits;form?:Form};
interface Active {p:Body;states:StateRecord[];own:{skills:Skills;traits:Traits};shown:{skills:Skills;traits:Traits}}

/** The states of one match: those waiting to begin, those holding, and every one that began (`records`). */
export class PlayerStates {
 readonly records:StateRecord[]=[];
 private waiting:{p:Body;r:StateRecord}[]=[];
 private active=new Map<string,Active>();
 /** A state for `p` from `from` (match seconds; it begins at the first tick at or after it) until `until` (absent =
  * full time). */
 begin(p:Body,id:StateId,from:number,until?:number,strength?:Strength):void{
  this.waiting.push({p,r:{player:p.id,side:p.side,id,from,...(until!==undefined?{until}:{}),...(strength!==undefined?{strength}:{})}});
 }
 /** Once a tick, before anything else is said: the states due begin, and those due end (a man no longer on the pitch
  * ends his). Returns them, in order, for the caller's `state` events. */
 tick(time:number,onPitch:(id:string)=>boolean):{began:{p:Body;r:StateRecord}[];ended:{p:Body;r:StateRecord}[]}{
  const began:{p:Body;r:StateRecord}[]=[],ended:{p:Body;r:StateRecord}[]=[];
  if(this.waiting.length){
   const due=this.waiting.filter(w=>time>=w.r.from-1e-9);
   if(due.length){
    this.waiting=this.waiting.filter(w=>!due.includes(w));
    for(const w of due){
     if(!onPitch(w.p.id))continue;
     const r={...w.r,from:time};this.records.push(r);began.push({p:w.p,r});
     const a=this.active.get(w.p.id);
     if(a)a.states.push(r);else this.active.set(w.p.id,{p:w.p,states:[r],own:{skills:w.p.skills,traits:w.p.traits},shown:{skills:w.p.skills,traits:w.p.traits}});
     this.apply(this.active.get(w.p.id)!);
    }
   }
  }
  for(const a of this.active.values()){
   this.rebase(a);
   const gone=!onPitch(a.p.id),over=a.states.filter(r=>gone||r.until!==undefined&&time>=r.until-1e-9);
   if(!over.length)continue;
   for(const r of over){r.until=time;ended.push({p:a.p,r});}
   a.states=a.states.filter(r=>!over.includes(r));
   this.apply(a);if(!a.states.length)this.active.delete(a.p.id);
  }
  return {began,ended};
 }
 /** Is he in it, or about to be? */
 holds(player:string,id:StateId):boolean{return this.waiting.some(w=>w.p.id===player&&w.r.id===id)||!!this.active.get(player)?.states.some(r=>r.id===id);}
 /** (cards) His state `id` now ends at `at` (a card's window closed early, or its close is known only now): it ends
  * at the first tick from then (only ever moved earlier, or set where it had none: full time). */
 cut(player:string,id:StateId,at:number):void{
  for(const w of this.waiting)if(w.p.id===player&&w.r.id===id&&(w.r.until===undefined||w.r.until>at))w.r.until=at;
  const a=this.active.get(player);if(a)for(const r of a.states)if(r.id===id&&(r.until===undefined||r.until>at))r.until=at;
 }
 /** Something else replaced his skills or habits while a state held (a plan switch sets a keeper's sweeping habit):
  * what it changed becomes his own, and the state applies on top of it again. */
 private rebase(a:Active){
  const p=a.p;if(p.skills===a.shown.skills&&p.traits===a.shown.traits)return;
  const own=(now:Record<string,unknown>,shown:Record<string,unknown>,base:Record<string,unknown>)=>{
   const out={...base};
   for(const k of new Set([...Object.keys(now),...Object.keys(shown)])){if(!(k in now))delete out[k];else if(now[k]!==shown[k])out[k]=now[k];}
   return out;
  };
  a.own={skills:own(p.skills as never,a.shown.skills as never,a.own.skills as never) as unknown as Skills,traits:own(p.traits as never,a.shown.traits as never,a.own.traits as never) as unknown as Traits};
  this.apply(a);
 }
 /** His skills, habits and form under every state he is in (they multiply); his own back when none is left. */
 private apply(a:Active){
  const p=a.p;
  if(!a.states.length){p.skills=a.own.skills;p.traits=a.own.traits;p.form=undefined;a.shown={skills:p.skills,traits:p.traits};return;}
  // (earned traits) their points first: every other state works on the skills he has with them
  const earned=earnedAmong(a.states),up=earned.length?underEarned(a.own.skills,p.role,p.roles?.[0]??p.role,earned):null;
  const quick={top:1,acceleration:1},faster={top:1,acceleration:1};
  const skills={...(up?up.skills:a.own.skills)},traits={...a.own.traits},form:Form={top:1,acceleration:1,strike:1,reach:1};
  for(const r of a.states){
   const e=STATE_EFFECTS[r.id];
   for(const [k,m] of Object.entries(e.skills) as [keyof Skills,number][])skills[k]=Math.min(SKILL_MAX,skills[k]*m);
   for(const [k,m] of Object.entries(e.habits) as [HabitKey,number][]){const v=traits[k];if(v!==undefined)traits[k]=Math.min(1,v*m);}
   form.top*=e.form.top;form.acceleration*=e.form.acceleration;form.strike*=e.form.strike;form.reach*=e.form.reach;
   if(up){quick.top*=Math.max(1,e.form.top);quick.acceleration*=Math.max(1,e.form.acceleration);}
   // (cards) legs of a faster man: relative to his own listed pace, never slower than his own
   if(e.legsOf!==undefined){const own=a.own.skills.pace;form.top*=Math.max(1,topAt(e.legsOf)/topAt(own));form.acceleration*=Math.max(1,accelerationAt(e.legsOf)/accelerationAt(own));
    if(up){faster.top*=Math.max(1,topAt(e.legsOf)/topAt(own));faster.acceleration*=Math.max(1,accelerationAt(e.legsOf)/accelerationAt(own));}}
   if(e.tireless)form.tireless=true;
  }
  // (cards) set to: after every multiplier, never lowering a higher value (unless the row says so)
  for(const r of a.states){
   const set=STATE_EFFECTS[r.id].set;if(!set)continue;
   for(const [k,v] of Object.entries(set.skills??{}) as [keyof Skills,number][])skills[k]=set.lower?v:Math.max(skills[k],v);
   for(const [k,v] of Object.entries(set.habits??{}) as [HabitKey,number][])traits[k]=set.lower?v:Math.max(traits[k]??0,v);
  }
  p.skills=skills;p.traits=traits;p.form=up?up.form(form,quick,faster):form;a.shown={skills,traits};
 }
}
