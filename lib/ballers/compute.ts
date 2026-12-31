// Browser-safe match computation: the frozen-input shape, the engine call and
// the compact replay v2. No Node APIs here, so the official compute route
// (through lib/ballers/simulation.ts) and the browser practice worker
// (lib/ballers/engine.worker.ts) run exactly the same code path.
import {runMatch,ENGINE_BUILD,BLUE_SECONDS,STAR_TRAITS,type StarInput,EARNED,type EarnedInput,type EarnedMan,type EarnedStrength,validatePlans,playbookProgress,type PlaybookConfig,type PlaybookPlan} from '../../packages/football-engine/src/index';
import type {Player as EnginePlayer,Team,Tactics} from '../../packages/football-engine/src/model';
import {engineApproach,engineStyle,playedApproach,type StoredApproach} from './approach';
import {styleMoments,styleTallies} from './style-moments';
import {validateSubstitutionOrders,type SubstitutionNote,type SubstitutionOrder,type SubstitutionTrigger} from '../../packages/football-engine/src/practice-substitutions';
import {validateTacticsSwitches,type TacticsSwitch,type SwitchTrigger,type SwitchNote} from '../../packages/football-engine/src/practice-switch';
import {BREAK_SECONDS,CHUNK_SECONDS,FRAME_STEP,REPLAY_VERSION,cm,mrad,ms,withStarts,type CompactMatch,type ReplayChunk,type ReplayEvent,type ReplayFrame,type ReplayHeader,type ReplayIdea,type ReplayPlayer,type TeamStats} from './replay';
import {ALWAYS} from '../../packages/football-engine/src/practice-earned';
import {resolveIdea} from './ideas';
import {classifyIdeaRun,routineUnkicked,type IdeaRun} from './idea-run';
import type {LessonSpec} from '../../packages/football-engine/src/practice-lesson';
import {engineOrder,type PrepOrder} from './subs';
import {KEEPER_SWEEP,normalizeSettings,settingsSquad,settingsTactics,type MatchSettings} from './match-settings';
import {normalizeVoice,type Voice} from './voice';
import {hurtDoing} from './injury-doing';
import {injurySeed,pickMatchTypes,tiredLevelAt,typingMatches,type InjuryMoment} from './injury-types';
import {stampReadings} from './energy-readings';
import {frozenCards,type FrozenCard} from './friendlies/cards';

export interface FrozenPlayer {id:string;name:string;short:string;number:number;roles:EnginePlayer['roles'];skills:EnginePlayer['skills'];traits:EnginePlayer['traits'];energy:number;archetype:string;temperament:string;note:string;portrait:string;
 /** (star traits, 29 Dec; an opaque id, never its name) his trait: the
  *  engine's trait id. Absent on every ordinary man, whose match therefore computes exactly as before. */ star?:string;
 /** (earned traits, 31 Dec; deliverables/ballers-transfers/build/EARNED-ENGINE.md) his earned traits: the engine's id ('e1' to 'e10') and the
  *  strength, 1 to 3. `skills` above stay his own: the engine adds the points. Absent when he has none. */ earned?:FrozenEarned[]}
export interface FrozenEarned {t:string;s:number}
/** `lineup`: the five the idea was drawn for (slot n = lineup[n-1]); `assign`:
 * slot -> who takes over a part whose player isn't in this five (P5, prep). */
export interface FrozenPlan {idea:string;key:string;name:string;plan:Record<string,unknown>;lineup:string[];accent:number;assign?:Record<string,string>}
/** `substitutions` (P5): the prep's triggered substitution orders, squad ids, no side.
 * `settings`: the prep's match settings (lib/ballers/match-settings.ts), present only when not default.
 * `voice`: the club's commentary lines (lib/ballers/voice.ts), frozen at the lock, present only when it has any.
 * `approach.onLoss` ("On losing it", lib/ballers/approach.ts): frozen with the prep once
 * the club has one; absent in every input frozen before it, which means 'balanced'. */
import type {FrozenSwitch} from './switch-input';
export type {FrozenSwitch};
/** `mark` (star traits; deliverables/ballers-transfers/build/MARK.md): the frozen player id of the opponent this side's man with t8 is told to
 * follow; absent, he picks for himself. */
/** `scorer` (earned traits, e10 only): the frozen player ids of this club's best scorers, best first (two are enough: a man with e10 waits for the
 * first who isn't himself), in `players` or not (hurt, suspended, at Bebe's, sold); one id alone is a list of one. Absent, it has none, and e10 never begins. */
export interface FrozenSide {mark?:string;scorer?:string|readonly string[];club:{id:string;name:string;code:string;color:string};formation:'1-2-1'|'2-2'|'2-1-1';style:string;approach:StoredApproach;captain:string;lineup:string[];bench:string[];players:FrozenPlayer[];plans:FrozenPlan[];substitutions?:PrepOrder[];settings?:MatchSettings;voice?:Voice;switch?:FrozenSwitch}
/** The engine's opt-in injury key (private.ballers_showcase_injury_key; deliverables/ballers-showcase/contracts/ENGINE.md
 * §1: on, its own salt, ages per side by squad id). Bebe's showcase always; a league match only when fitness is on for
 * both clubs (deliverables/ballers-fitness/DESIGN.md §3.1), with `scale` (both causes' risk) and `strength` (a tackle's
 * risk by the man's strength). Absent from every other league input, which therefore reaches the engine byte-identical. */
export interface FrozenInjuries {on:boolean;salt:number;age?:[Record<string,number>,Record<string,number>];scale?:number;strength?:number}
/** Ballers fitness: the marker the freezer puts on an input frozen with the `fitness` switch on. It asks compute to
 * report each man's energy spent and the submit door to record his load; the engine never sees it. */
export interface FrozenFitness {v:1}
/** private.ballers_build_input() output, version 1. */
/** (friendly modes, 19 Dec; football-engine practice-modes.ts) Inside the Jar or Survival: the engine's one optional
 * `mode` key, passed through as given. `draft` (Picking teams) is the app's own: its draft happens before the freeze, and
 * the engine plays it as a plain match (never handed a mode, no `mode` in the header). Absent from every league and
 * showcase input, which therefore compute exactly as before. */
export type FrozenMode='jar'|'survival'|'draft';
import {engineMode} from './modes';
export {engineMode};
/** (Inside the Jar, 20 Dec; DEVELOPMENT ONLY, the dev demo's `&glass=`) a livelier or deader glass: the engine's
 * optional `glass` key (football-engine practice-walls.ts GlassInput), with mode 'jar' only. Never in a stored input. */
export interface FrozenGlass {keep:number;slide:number}
/** (Inside the Jar, 20 Dec; DEVELOPMENT ONLY, the dev demo's `&see=`) the vision curve for glass angles: the engine's
 * optional `sight` key (football-engine practice-walls.ts SightInput), with mode 'jar' only. Never in a stored input. */
export interface FrozenSight {from:number;to:number}
export interface FrozenInput {v:1;match:string;seed:number;kickoff:0|1;duration:number;sides:[FrozenSide,FrozenSide];injuries?:FrozenInjuries;fitness?:FrozenFitness;mode?:FrozenMode;glass?:FrozenGlass;sight?:FrozenSight;
 /** (cards in friendlies, 22 Dec; deliverables/ballers-friendlies/CARDS-APP.md) each side's card as picked, at most one a side:
  *  the engine's `cards` key, passed through as frozen (private.ballers_friendly_freeze, only with the space's `cards` switch
  *  on). When each comes into play, how long and whose side it hits are the engine's (its POWERS catalogue). Absent from every
  *  other input, which therefore computes exactly as before. */ cards?:FrozenCard[];
 /** (the referee's cards, 22 Dec; deliverables/ballers-referee-cards/CONTRACT.md) the engine's `bookings` key, passed through:
  *  yellow cards, and two minutes off for the second. Plain matches only (played cards may be in the same match). Nothing freezes it yet; absent from every input,
  *  which therefore computes exactly as before. */ bookings?:{v:1};
 /** (the penalty shootout, 23 Dec; deliverables/ballers-penalty-shootout/CONTRACT.md) the engine's `shootout` key: a match level
  *  at full time goes to penalties. Plain matches only. `order`: each side's takers by squad id, first first (null: the usual).
  *  Nothing freezes it yet; absent from every input, which therefore computes exactly as before. */ shootout?:{v:1;order?:[string[]|null,string[]|null]}}
export type {FrozenCard};

export function engineTeam(side:FrozenSide):Team{
 // Match settings are re-read against this five (a stale taker is dropped);
 // none set = the exact tactics and squad an untouched club always had.
 const settings=side.settings?normalizeSettings(side.settings,side.lineup):undefined;
 // "On losing it" reaches the engine through engineApproach
 // (lib/ballers/approach.ts), the one place every Tactics build goes through
 // (here, and the Lab's tacticsOf/demoSide and trial side). A frozen input
 // without `onLoss` plays as 'balanced', exactly as an explicit 'balanced'.
 // In 2-1-1 Width plays Standard whatever is stored (approach.ts playedApproach).
 // (styles as identities, slice 1) the side names its style only when its approach plays that style's base
 // (approach.ts engineStyle): Short's one-touch comes with it; any other pair plays as stored, with no trait.
 const style=engineStyle(side.style,side.approach);
 const tactics:Tactics=settingsTactics({...engineApproach(playedApproach(side.formation,side.approach)),...(style?{style}:{}),formation:side.formation,setPiece:'mixed',fullbacks:'balanced',marking:'balanced'} as unknown as Tactics,settings);
 const squad=settingsSquad(side.players.map(p=>({id:p.id,name:p.name,roles:[...p.roles],skills:{...p.skills},traits:{...p.traits},energy:p.energy,note:p.note,archetype:p.archetype,temperament:p.temperament}) as EnginePlayer),settings);
 return {id:side.club.id,name:side.club.name,short:side.club.code,color:side.club.color,description:'Ballers',squad,lineup:[...side.lineup],tactics,orders:[]};
}

/** The side's enabled ideas as the engine takes them: each re-pointed at this
 * match's five exactly as prep showed it (lib/ballers/ideas.ts resolveIdea,
 * with the frozen `assign`), the prep accent (0-100) as the plan emphasis
 * (0-1). An idea that can't be placed or that the engine refuses is left out
 * (reported), never repaired. */
export function sidePlans(side:FrozenSide):{plans:PlaybookPlan[];dropped:string[]}{
 const plans:PlaybookPlan[]=[],dropped:string[]=[];
 for(const p of side.plans){
  try{
   const r=resolveIdea(p,side.lineup,p.assign??{});
   if(!r.plan||r.issues.length)throw Error('unplaceable');
   plans.push(validatePlans([{...r.plan,emphasis:Math.max(0,Math.min(100,p.accent))/100}])[0]);
  }
  catch{dropped.push(p.key);}
 }
 return {plans,dropped};
}

/** Both sides' substitution orders as the engine takes them (with `side`).
 * Each side is validated on its own, so one side's bad orders never cost the
 * other side its own (or the match): they are left out and reported. */
export function sideOrders(input:FrozenInput,teams:[Team,Team]):{orders:SubstitutionOrder[];dropped:string[]}{
 const orders:SubstitutionOrder[]=[],dropped:string[]=[];
 input.sides.forEach((s,side)=>{
  // A tired trigger stores a level code; the engine gets that level's energy (lib/ballers/subs.ts).
  const mine=(s.substitutions??[]).map(o=>engineOrder({...o,side:side as 0|1}));if(!mine.length)return;
  try{orders.push(...validateSubstitutionOrders(mine,{seed:0,kickoff:0,teams} as never));}
  catch{dropped.push(`subs:${side}`);}
 });
 return {orders,dropped};
}

/** Both sides' tactics switches as the engine takes them. The target tactics are built exactly as engineTeam builds a
 * side's (same formation, the target's approach and free-kick call, this side's own taker); the keepers' habit is
 * the target's keeper call, or each keeper's own trait when the target has none, given only where it differs from
 * what the side started with. Each side is validated on its own: a bad switch is left out and reported. */
export function sideSwitches(input:FrozenInput,teams:[Team,Team]):{switches:TacticsSwitch[];dropped:string[]}{
 const switches:TacticsSwitch[]=[],dropped:string[]=[];
 input.sides.forEach((s,side)=>{
  const sw=s.switch;if(!sw)return;
  try{
   const now=s.settings?normalizeSettings(s.settings,s.lineup):{};
   const {taker:_t,...calls}=(sw.to.settings??{}) as MatchSettings;void _t;
   const next=normalizeSettings({...calls,...(now.taker?{taker:now.taker}:{})},s.lineup);
   // Another formation: the target's shape with the frozen slot map (the engine refuses it beside a playbook,
   // which Ballers' game-plan clubs never carry; such a switch is left out and reported, never the match).
   const formation=sw.to.formation&&sw.to.formation!==s.formation?sw.to.formation:s.formation;
   // the slot map applies in every switch (owner, 21 Oct); one that moves anyone can't run beside slot-addressed moves
   const moves=formation!==s.formation||!!sw.to.slots?.some((n,i)=>n!==i);
   if(moves&&input.sides.some(x=>x.plans.length))throw Error('a switch that moves men beside plans');
   const style=engineStyle(sw.to.style,sw.to.approach);
   const tactics:Tactics=settingsTactics({...engineApproach(playedApproach(formation,sw.to.approach)),...(style?{style}:{}),formation,setPiece:'mixed',fullbacks:'balanced',marking:'balanced'} as unknown as Tactics,next);
   const keepers:Record<string,number|null>={};
   for(const p of s.players){
    if(!p.roles.includes('GK'))continue;
    const was=now.keeper?KEEPER_SWEEP[now.keeper]:p.traits.keeperSweep,will=next.keeper?KEEPER_SWEEP[next.keeper]:p.traits.keeperSweep;
    if(was!==will)keepers[p.id]=will??null;
   }
   switches.push(...validateTacticsSwitches([{id:sw.id,side,trigger:sw.trigger,...(sw.notBefore!==undefined?{notBefore:sw.notBefore}:{}),tactics,...(sw.to.slots?{slots:sw.to.slots}:{}),...(Object.keys(keepers).length?{keepers}:{})}],{seed:0,kickoff:0,teams} as never));
  }
  catch{dropped.push(`switch:${side}`);}
 });
 return {switches:distinctIds(switches),dropped};
}
/** The engine takes both sides' switches as one list whose ids must be distinct, and every frozen switch is 'sw' (SQL
 * ballers_set_switch). So when both sides' switches reach the engine with one id, the away side's becomes '<id>:1'
 * (the engine's id rule, practice-switch.ts ID). Its id only labels its own note; the app reads a switch by side.
 * Zero or one switch, or ids already distinct: the list is returned as it is (the engine input byte-identical). */
function distinctIds(switches:TacticsSwitch[]):TacticsSwitch[]{
 if(switches.length!==2||switches[0].id!==switches[1].id)return switches;
 const base=switches[1].id.slice(0,62);
 let id=`${base}:1`;if(id===switches[0].id)id=`${base}:2`;
 return [switches[0],{...switches[1],id}];
}

export function validateInput(value:unknown):FrozenInput{
 const v=value as FrozenInput;
 if(!v||v.v!==1||!Number.isInteger(v.seed)||v.seed<0||v.seed>0xffffffff||![0,1].includes(v.kickoff)||!Array.isArray(v.sides)||v.sides.length!==2)throw Error('invalid_input');
 if(!Number.isFinite(v.duration)||v.duration<60||v.duration>900)throw Error('invalid_input');
 for(const s of v.sides){if(!Array.isArray(s.lineup)||s.lineup.length!==5||!s.lineup.every(id=>s.players.some(p=>p.id===id)))throw Error('invalid_input');}
 if(v.injuries!==undefined){const j=v.injuries;if(!j||typeof j.on!=='boolean'||!Number.isInteger(j.salt)||j.salt<0||j.salt>0xffffffff)throw Error('invalid_input');
  if(j.age!==undefined&&(!Array.isArray(j.age)||j.age.length!==2||!j.age.every(a=>a&&typeof a==='object'&&Object.values(a).every(n=>Number.isFinite(n)&&n>=14&&n<=60))))throw Error('invalid_input');
  // fitness: the engine's own bounds (practice-injuries.ts validateInjuries)
  if(j.scale!==undefined&&(typeof j.scale!=='number'||!Number.isFinite(j.scale)||j.scale<0||j.scale>10))throw Error('invalid_input');
  if(j.strength!==undefined&&(typeof j.strength!=='number'||!Number.isFinite(j.strength)||j.strength<0||j.strength>1))throw Error('invalid_input');}
 if(v.fitness!==undefined&&(!v.fitness||typeof v.fitness!=='object'||v.fitness.v!==1))throw Error('invalid_input');
 if(v.mode!==undefined&&v.mode!=='jar'&&v.mode!=='survival'&&v.mode!=='draft')throw Error('invalid_input');
 if(v.sight!==undefined&&(v.mode!=='jar'||!v.sight||typeof v.sight!=='object'||![v.sight.from,v.sight.to].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=12)||v.sight.from>=v.sight.to))throw Error('invalid_input');
 if(v.glass!==undefined&&(v.mode!=='jar'||!v.glass||typeof v.glass!=='object'||![v.glass.keep,v.glass.slide].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=.3&&n<=1)))throw Error('invalid_input');
 if(v.bookings!==undefined&&(!v.bookings||typeof v.bookings!=='object'||v.bookings.v!==1||Object.keys(v.bookings).length!==1||v.mode!==undefined))throw Error('invalid_input');
 // (the penalty shootout) the engine checks the order itself
 if(v.shootout!==undefined&&(!v.shootout||typeof v.shootout!=='object'||v.shootout.v!==1||Object.keys(v.shootout).some(k=>k!=='v'&&k!=='order')||v.mode!==undefined||!!v.cards?.length))throw Error('invalid_input');
 // (cards) at most one a side, each a card this build knows, ids distinct; `age` (The Man He'll Be's side's squad, squad id ->
 // years) only on a card that reads it, at most 30 men (lib/ballers/friendlies/cards.ts frozenCards). (Review I-1) An age for a
 // man no longer in his side (a same-night league injury's carry took him out after the freeze) is dropped, never refused.
 if(v.cards!==undefined){const cards=frozenCards(v.cards,[v.sides[0].players.map(p=>p.id),v.sides[1].players.map(p=>p.id)]);if(cards!==v.cards)return {...v,cards};}
 return v;
}

/** An injury as the showcase stores it (ballers_showcase_submit `injuries`), from the engine's InjuryRecord
 * (contracts/ENGINE.md §3) as given, severity included: `id` the frozen player id, `t` the match second, `by` the
 * tackler's name and `by_id` his frozen id, `off` when he went off, `played_on` nobody was left to come on. `type`: the
 * injury type picked for it (lib/ballers/injury-types.ts, the replay's `ij.t`), a league match's only, absent for T0;
 * the league writer stores it (public.ballers_injuries.type). */
export interface ComputedInjury {id:string;side:0|1;t:number;cause:'tackle'|'fatigue';by?:string;by_id?:string;hard:boolean;energy?:number;matches:number;off?:number;played_on?:true;type?:string}
/** What the caller knows about the match that the frozen input does not say. `league`: a league match (the compute
 * route's kind): only then are its injuries typed (`ij.t`), a tiredness injury for the length the league stores (capped
 * at LEAGUE_FATIGUE_MAX). Absent or false (Bebe's showcase, practice, a tool): no injury is typed, so the compact is
 * exactly what it was before injury types. Bebe's nights stay untyped for now (the owner's choice, 25 Nov). */
export interface ComputeOptions {league?:boolean}
/** One man's energy drain in the match (Ballers fitness): `id` the frozen squad id, `spent` 2 decimals. */
export interface EnergySpent {id:string;side:0|1;spent:number}
export interface Computed {compact:CompactMatch;dropped:string[];engineBuild:string;
 /** Present when the input carried `injuries` and the engine reported any. */ injuries?:ComputedInjury[];
 /** Ballers fitness: present only when the input carries the `fitness` marker. */ energy?:EnergySpent[]}

/** The men with a star trait, as the engine's `stars` key takes them. A trait this build doesn't know is left out and
 * reported, never a refused match; so is a man to follow who isn't in the other squad any more, or keeps their goal. */
export function sideStars(input:FrozenInput):{stars:StarInput[];dropped:string[]}{
 const stars:StarInput[]=[],dropped:string[]=[];
 input.sides.forEach((s,side)=>{for(const p of s.players){
  if(p.star===undefined||p.star===null)continue;
  const trait=STAR_TRAITS.find(t=>t===p.star);
  if(!trait){dropped.push(`star:${p.star}`);continue;}
  const him:StarInput={side:side as 0|1,player:p.id,trait};stars.push(him);
  if(trait!=='t8'||s.mark===undefined||s.mark===null)continue;
  const theirs=input.sides[1-side],man=theirs.players.find(q=>q.id===s.mark);
  if(!man)dropped.push('mark: not in their squad');else if(man.roles[0]==='GK'||theirs.lineup[0]===man.id)dropped.push('mark: their keeper');else him.mark=man.id;
 }});
 return {stars,dropped};
}

/** The men with earned traits, as the engine's `earned` key takes them. A trait or a strength this build doesn't know is left out and
 * reported, never a refused match; one twice on a man counts once, at its stronger. `scorer` only when somebody has a use for it. */
export function sideEarned(input:FrozenInput):{earned:EarnedInput|undefined;dropped:string[]}{
 const men:EarnedMan[]=[],dropped:string[]=[];
 input.sides.forEach((s,side)=>{for(const p of s.players){
  if(!Array.isArray(p.earned))continue;
  const his=new Map<EarnedMan['traits'][number]['id'],EarnedStrength>();
  for(const e of p.earned){
   const id=EARNED.find(t=>t===e?.t);
   if(!id||e.s!==1&&e.s!==2&&e.s!==3){dropped.push(`earned:${e?.t}/${e?.s}`);continue;}
   his.set(id,Math.max(his.get(id)??1,e.s) as EarnedStrength);
  }
  if(his.size)men.push({side:side as 0|1,player:p.id,traits:[...his].map(([id,strength])=>({id,strength}))});
 }});
 if(!men.length)return {earned:undefined,dropped};
 const best=(s:FrozenSide):string[]=>(Array.isArray(s.scorer)?s.scorer:[s.scorer]).filter((x):x is string=>typeof x==='string'&&!!x);
 const scorer=input.sides.map((s,side)=>best(s).length&&men.some(m=>m.side===side&&m.traits.some(t=>t.id==='e10'))?best(s):null) as [string[]|null,string[]|null];
 return {earned:{men,...(scorer.some(x=>x!==null)?{scorer}:{})},dropped};
}

/** Runs the whole match once. Deterministic for (input, ENGINE_BUILD, o.league). */
export function computeMatch(input:FrozenInput,progress?:(t:number)=>void,o:ComputeOptions={}):Computed{
 const teams=input.sides.map(engineTeam) as [Team,Team];
 const plans=input.sides.map(sidePlans),mode=engineMode(input.mode);
 // (friendly modes) a match in a mode plays no drawn plans (the engine refuses them together: a mode changes the pitch or
 // who is on it, which the plans were drawn without); they are dropped, named, as an unplayable plan is
 const playbooks=mode?[]:plans.flatMap((p,side)=>p.plans.length?[{side:side as 0|1,plans:p.plans,adaptive:true}]:[]) as PlaybookConfig[];
 const modeDropped=mode?plans.flatMap(p=>p.plans.length?[`plans: not played in a ${mode==='jar'?'Glass House':'Survival'} match`]:[]):[];
 // No orders = the key is omitted: the engine input is byte-identical to P2's.
 const subs=sideOrders(input,teams);
 // No switch = the key is omitted: the engine input is byte-identical to before the plan switch.
 const sw=sideSwitches(input,teams);
 // No star = the key is omitted: the engine input is byte-identical.
 const st=sideStars(input);
 // Nobody with an earned trait = the key is omitted: the engine input is byte-identical.
 const er=sideEarned(input);
 // Showcase only: the opt-in injury key; absent (every league input) = the engine input is byte-identical.
 const run=runMatch({fixture:{teams,seed:input.seed,kickoff:input.kickoff},durationSeconds:input.duration,policy:'coordinated',substitutions:'none',record:true,...(playbooks.length?{playbooks}:{}),...(subs.orders.length?{substitutionOrders:subs.orders}:{}),...(sw.switches.length?{tacticsSwitches:sw.switches}:{}),...(input.injuries?{injuries:input.injuries}:{}),...(input.bookings?{bookings:{v:1}}:{}),...(st.stars.length?{stars:st.stars}:{}),...(er.earned?{earned:er.earned}:{}),...(input.shootout?{shootout:input.shootout}:{}),...(mode?{mode}:{}),...(mode==='jar'&&input.glass?{glass:{keep:input.glass.keep,slide:input.glass.slide}}:{}),...(mode==='jar'&&input.sight?{sight:{from:input.sight.from,to:input.sight.to}}:{}),
  // (cards in friendlies) the engine's `cards` key as frozen: [{id, side, power, age?}] (`age`: The Man He'll Be's side's squad,
  // squad id -> years); no cards = the key is omitted, the engine input byte-identical. The engine reads each power's printed
  // rule from its POWERS catalogue (football-engine practice-cards.ts)
  ...(input.cards?.length?{cards:input.cards.map(c=>({id:c.id,side:c.side,power:c.power,...(c.age?{age:{...c.age}}:{})}))}:{})} as Parameters<typeof runMatch>[0],progress);
 const injuries=input.injuries?engineInjuries(input,(run.result as {injuries?:unknown}).injuries):[];
 // Ballers fitness: each man's drain, read from the recorded frames (the engine output itself is unchanged); only with
 // the marker, so an input without it computes exactly what it always did.
 const energy=input.fitness?energySpent(input,run.result as unknown as EngineResult):undefined;
 const cm=compact(input,run.result as unknown as EngineResult,o);
 // each injury's type as compact picked it for the replay (the same id in the payload, so the row names what the match did)
 const typed=injuries.length?withTypes(injuries,cm):injuries;
 return {compact:cm,dropped:[...plans.flatMap(p=>p.dropped),...modeDropped,...subs.dropped,...sw.dropped,...st.dropped,...er.dropped],engineBuild:run.engineBuild,...(typed.length?{injuries:typed}:{}),...(energy?{energy}:{})};
}

/** The computed injuries with the type compact put on each one's replay event (`ij.t`, by his side and squad id: a man
 * is hurt at most once a match); an injury typed T0 (no `ij.t`) is left as it was. */
export function withTypes(injuries:readonly ComputedInjury[],cm:CompactMatch):ComputedInjury[]{
 const ids=new Map<string,string>();
 for(const ch of cm.chunks)for(const e of ch.e){
  if(e.k!=='injury'||!e.ij?.t||e.a===undefined||e.s===undefined)continue;
  const p=cm.header.players.find(q=>q.i===e.a);if(p)ids.set(`${e.s}:${p.id}`,e.ij.t);
 }
 return injuries.map(i=>{const t=ids.get(`${i.side}:${i.id}`);return t?{...i,type:t}:i;});
}

/** (injury types, 25 Nov) Each `injury` event's type, picked once from the compact frames and events
 * (lib/ballers/injury-types.ts): what he was doing (lib/ballers/injury-doing.ts hurtDoing, the same reading as the "while
 * …" words on every screen), the cause, a hard tackle, whether he keeps goal, the length as stored (a league tiredness
 * injury capped), whether he was exhausted (his `ij.e`), and a seed from the match seed and the injury. In event order,
 * so a match never gets two fun ones. Written as `ij.t`, only when not T0, so a match with no injury, and a T0 one, is
 * byte-identical to before. A league match only (ComputeOptions.league): Bebe's nights stay untyped for now, the owner's
 * choice (25 Nov), so a showcase replay carries no `ij.t` and every Bebe screen keeps its words. */
function typeInjuries(input:FrozenInput,frames:readonly ReplayFrame[],events:ReplayEvent[],players:readonly ReplayPlayer[],o:ComputeOptions){
 if(o.league!==true)return;
 const hurt=events.filter(e=>e.k==='injury'&&e.ij&&e.a!==undefined&&e.s!==undefined);
 if(!hurt.length)return;
 const list=hurt.map(e=>{
  const p=players.find(q=>q.i===e.a),ij=e.ij!;
  const moment:InjuryMoment={cause:ij.c,hard:ij.h===1,keeper:!!p&&(p.role==='GK'||p.slot===0),
   doing:hurtDoing(frames,events,{t:e.t,player:e.a!,side:e.s!}),matches:typingMatches(ij.c,ij.n,true),exhausted:tiredLevelAt(ij.e)==='empty'};
  return {moment,seed:injurySeed(input.seed,e.t,p?.id??String(e.a))};
 });
 pickMatchTypes(list).forEach((t,k)=>{if(t!=='T0')hurt[k].ij={...hurt[k].ij!,t};});
}

/** Ballers fitness (deliverables/ballers-fitness/DESIGN.md §3.2): each man's energy spent in the match, from the
 * recorded frames. Every frame carries each on-pitch man's energy; `frame.lineup` (once a change has been made) maps
 * pitch positions to the roster, `result.players`, whose ids are `${side}:${squadId}`. His drain is the sum, over
 * consecutive frames he appears in, of every drop; a rise (the half-time rest, +6) is skipped, so it helps only within
 * the match. The drain between his last frame and his exit (at most 5 ticks) is left out. Only men of the frozen
 * sides, only a drain that rounds above zero; `spent` to 2 decimals, in roster order. */
export function energySpent(input:FrozenInput,r:Pick<EngineResult,'players'|'frames'>):EnergySpent[]{
 const last=new Map<number,number>(),sum=new Map<number,number>();
 for(const f of r.frames){
  f.players.forEach((p,i)=>{
   const k=f.lineup?f.lineup[i]:i,e=p.energy;
   if(k===undefined||typeof e!=='number'||!Number.isFinite(e))return;
   const prev=last.get(k);
   if(prev!==undefined&&e<prev)sum.set(k,(sum.get(k)??0)+(prev-e));
   last.set(k,e);
  });
 }
 const out:EnergySpent[]=[];
 [...sum.keys()].sort((a,b)=>a-b).forEach(k=>{
  const raw=r.players[k]?.id;if(typeof raw!=='string')return;
  const at=raw.indexOf(':'),side=Number(raw.slice(0,at)),id=raw.slice(at+1);
  if(at<0||(side!==0&&side!==1)||!input.sides[side].players.some(p=>p.id===id))return;
  const spent=Math.round(sum.get(k)!*100)/100;
  if(spent>0)out.push({id,side:side as 0|1,spent:Math.min(150,spent)});
 });
 return out;
}

/** The engine's `result.injuries` (InjuryRecord, contracts/ENGINE.md §3) as the showcase stores them: engine ids
 * `${side}:${id}` back to frozen ids, the tackler's name beside his id; severity exactly as the engine drew it. */
export function engineInjuries(input:FrozenInput,raw:unknown):ComputedInjury[]{
 if(!Array.isArray(raw))return [];
 const split=(id:string)=>{const at=id.indexOf(':');return at<0?{side:-1,id}:{side:Number(id.slice(0,at)),id:id.slice(at+1)};};
 const out:ComputedInjury[]=[];
 for(const r of raw as Record<string,unknown>[]){
  const who=split(String(r.player??'')),side=(who.side>=0?who.side:Number(r.side)) as 0|1,t=Number(r.time);
  const matches=Number(r.matches);
  if(!who.id||![0,1].includes(side)||!Number.isFinite(t)||!Number.isInteger(matches)||matches<1||matches>6)continue;
  const tackler=typeof r.by==='string'?split(r.by):null;
  const by=tackler?input.sides.flatMap((s,i)=>tackler.side<0||tackler.side===i?s.players:[]).find(p=>p.id===tackler.id)?.name:undefined;
  const energy=Number(r.energy),off=Number(r.off);
  out.push({id:who.id,side,t,cause:r.cause==='fatigue'?'fatigue':'tackle',...(by?{by}:{}),...(tackler?{by_id:tackler.id}:{}),hard:r.hard===true,
   ...(Number.isFinite(energy)?{energy}:{}),matches,...(Number.isFinite(off)?{off}:{}),...(r.playedOn===true?{played_on:true as const}:{})});
 }
 return out;
}

// The slice of PracticeResult this module reads (kept structural so the
// compaction can be unit-tested with a synthetic result).
interface EngineFrame {time:number;cut?:boolean;lineup?:number[];players:{x:number;y:number;angle:number;duty?:string;energy?:number}[];ball:{x:number;y:number;z:number;owner:string|null};score:[number,number];restart:boolean;restartInfo?:{taker:string};side:0|1;control?:{owner:string}}
interface EngineEvent {time:number;kind:string;text:string;actor?:string;target?:string;side?:0|1;lastTouch?:string;restartKind?:string;firstTime?:boolean;shot?:{aim:{x:number;y:number};origin:{x:number;y:number};assessment?:{quality:number}};technique?:string;freeKick?:unknown;
 substitution?:{order:string;trigger:SubstitutionTrigger;energy:number;score:[number,number]};
 /** With the injuries key (contracts/ENGINE.md §3; Bebe's showcase, a league match with fitness on): on the `injury`
  * event (energy too) and on its `treatment` and forced `substitution`. */
 injury?:{cause:'tackle'|'fatigue';hard?:boolean;matches:number;energy?:number};
 /** A player match-state begins or ends (football-engine practice-states.ts; contracts/ENGINE.md §10): 'injured', or (cards)
  * a state a card puts a man in. */
 state?:{id:string;on:boolean;/** (earned traits) */strength?:1|2|3};
 /** (cards in friendlies; CARDS-BUILD-BRIEF.md "the contract") on a `card` event: a card comes into play (its window opens,
  * `until` its close when known) or its window closes. */
 card?:{id:string;power:string;on:boolean;until?:number};
 /** (cards) on a `cardMoment` event: one visible thing a card does, and to whom (`player`, a roster id, when there is one). */
 cardMoment?:{id:string;power:string;kind:string;player?:string};
 /** (the referee's cards) on a `booking` event (football-engine practice-bookings.ts) and on a `blue` one (practice-blue.ts). */
 booking?:{colour:'yellow'|'blue';reason:'hurt'|'break'|'hard'|'again';nth:number};blue?:{id:string;is:'waits'|'left'|'up'|'back';how?:'time'|'goal';for?:string};
 /** (Inside the Jar) a pass played off the glass on purpose: to a team-mate, or to himself past his man. */
 bank?:'pass'|'self';
 /** (headcount windows; friendly modes) a man comes on or goes off; `forGood`: Survival's scorer leaving for good. */
 headcount?:{id:string;change:'join'|'leave';on:boolean;forGood?:boolean;stays?:'keeper'|'floor'};switch?:{order:string;trigger:SwitchTrigger;score:[number,number];formation?:string;players?:{id:string;role:string;lane:number}[]}}
interface EngineSelection {time:number;planId:string|null;name:string;status:string;endedAt?:number;endReason?:string;endDetail?:string;side?:0|1;trace?:{time:number;stepId:string;phase:string;intent?:string;actor?:string;target?:string;responsibility?:string;evidence?:{spaceId?:string}}[]}
export interface EngineResult {duration:number;played?:number;players:{id:string;side:0|1;role:string}[];frames:EngineFrame[];events:EngineEvent[];stats:[TeamStats,TeamStats];score:[number,number];playbookSelections?:EngineSelection[];substitutionNotes?:SubstitutionNote[];switchNotes?:SwitchNote[];surges?:{side:0|1;regain:number;start:number}[];
 /** (friendly modes) present exactly when the input carried a mode (football-engine practice-modes.ts ModeRecord). */
 mode?:{kind:'jar';rebounds:number;at:number[]}|{kind:'survival';departures:{player:string;side:0|1;status:string;at?:number;why?:string}[]};
 /** (cards in friendlies) present exactly when the input carried cards: each as it went (practice-cards.ts CardRecord, s). */
 cards?:{id:string;side:0|1;power:string;status:'waiting'|'fired';from?:number;until?:number;times?:number[]}[];
 /** (the penalty shootout) present when the input carried the key and the match ended level (practice-shootout.ts ShootoutResult, s). */
 shootout?:EngineShootout;
 /** (the referee's cards) present exactly when the input carried bookings: every blue as it went (practice-blue.ts BlueRecord, s). */
 blues?:{id:string;side:0|1;player:string;given:number;serves?:string;left?:number;up?:number;back?:number;how?:'time'|'goal';in?:string}[];
 /** (star traits) present exactly when the input carried stars (practice-star.ts StarRecord): who has which, and the men one of them marked. */
 stars?:readonly {side:0|1;player:string;trait:string;clients?:readonly {player:string;from:number}[]}[]}
/** The engine's shootout as `compact` reads it (football-engine practice-shootout.ts ShootoutResult). */
export interface EngineShootout {first:0|1;winner:0|1;score:[number,number];decided:number;to:number;
 kicks:{side:0|1;taker:string;keeper:string;from:number;end:number;result:NonNullable<ReplayEvent['pk']>['r'];stake?:{in?:0|1;out?:0|1}}[];
 events:{time:number;kind:string;text:string}[];
 frames:{time:number;cut?:true;lineup:number[];players:{x:number;y:number;angle:number}[];ball:{x:number;y:number;z:number};owner:string|null;side:0|1}[]}

export function compact(input:FrozenInput,r:EngineResult,o:ComputeOptions={}):CompactMatch{
 // Engine roster ids are `${side}:${playerId}`. Replay indices: 0-9 the
 // starters (side*5 + slot), then every bench player (home first), so a
 // substitute already has an index when he comes on (the header, public from
 // kickoff, lists the whole bench: it never gives away that a change comes).
 const index=new Map<string,number>(),players:ReplayPlayer[]=[];
 input.sides.forEach((s,side)=>s.lineup.forEach((id,slot)=>index.set(`${side}:${id}`,side*5+slot)));
 input.sides.forEach((s,side)=>s.bench.forEach(id=>{if(s.players.some(p=>p.id===id))index.set(`${side}:${id}`,index.size);}));
 const idx=(id:string|null|undefined)=>id?index.get(id)??-1:-1;
 input.sides.forEach((s,side)=>s.lineup.forEach((id,slot)=>{
  const p=s.players.find(q=>q.id===id)!,engine=r.players.find(q=>q.id===`${side}:${id}`);
  players.push({i:side*5+slot,side:side as 0|1,slot,id,name:p.name,short:p.short,number:p.number,role:engine?.role??p.roles[0],portrait:p.portrait,captain:s.captain===id});
 }));
 input.sides.forEach((s,side)=>s.bench.forEach(id=>{
  const p=s.players.find(q=>q.id===id);if(!p)return;
  players.push({i:index.get(`${side}:${id}`)!,side:side as 0|1,slot:-1,id,name:p.name,short:p.short,number:p.number,role:p.roles[0],portrait:p.portrait,captain:false,bench:true});
 }));
 players.sort((a,b)=>a.i-b.i);
 // (star traits) who has one, by its number; no star = no key: the header is byte-identical
 for(const s of r.stars??[]){const p=players.find(q=>q.i===idx(`${s.side}:${s.player}`));if(p)p.star=s.trait;}
 // (earned traits) those that come and go in a match, and how strong; the ones that are only points on his skills are never said here
 for(const m of sideEarned(input).earned?.men??[]){const p=players.find(q=>q.i===idx(`${m.side}:${m.player}`)),his=m.traits.filter(t=>!ALWAYS.has(t.id));if(p&&his.length)p.earned=his.map(t=>({t:t.id,s:t.strength}));}
 // Full time can come a few seconds past the match length, when the last attack
 // plays out (engine practice-match.ts attackAtFullTime): the header's duration
 // is when the whistle went (the watch screens' timeline); the chunk count stays
 // the match length's (what ballers_submit checks), and the last chunk holds the rest.
 const played=r.played===undefined?r.duration:Math.round(r.played*1000)/1000;
 // Half-time: the second half is a full half from its kick (the clock shows 7:30 there: lib/ballers/match-clock.ts), so
 // the clock's full time is that kick + half the match length.
 const halfEvent=r.events.find(e=>e.kind==='half'),kick2=halfEvent?r.events.find(e=>e.time>=halfEvent.time&&e.restartKind==='kickoff'&&e.kind!=='restart'):undefined;
 const clockFull=kick2?Math.round((kick2.time+r.duration/2)*1000)/1000:r.duration;
 // The header is readable from kickoff, so it holds the match length only: when the whistles really went (a first half
 // played on, a last attack) arrives in the last chunk's `end` (replay.ts), released with the chunk that holds them.
 const header0:ReplayHeader={v:REPLAY_VERSION,engineBuild:'',duration:r.duration,chunkSeconds:CHUNK_SECONDS,chunks:Math.ceil(r.duration/CHUNK_SECONDS),
  teams:input.sides.map(s=>{const voice=normalizeVoice(s.voice);
   // No voice = the key is omitted: the header is byte-identical to before.
   return {club:s.club.id,name:s.club.name,code:s.club.code,color:s.club.color,formation:s.formation,style:s.style,...(voice?{voice}:{})};}) as ReplayHeader['teams'],players};
 // Ballers fitness: each man's energy at kickoff (a substitution's line says it in words: lib/ballers/fitness.ts
 // offWords), only with the marker; without it the header is byte-identical to before.
 const header1=input.fitness?withStarts(header0,p=>input.sides[p.side].players.find(q=>q.id===p.id)?.energy):header0;
 // (friendly modes) the header names the mode (the watch screen draws the glass, counts a shrinking side, and every reader
 // that assumes normal football can tell); no mode = the key is omitted, the header byte-identical.
 const em=engineMode(input.mode),header2:ReplayHeader=em?{...header1,mode:em}:header1;
 // (cards in friendlies) the header names each side's card (public with the line-ups, as the picks are meant to be seen);
 // none = the key is omitted, the header byte-identical
 const header3:ReplayHeader=input.cards?.length?{...header2,cards:input.cards.map(c=>({id:c.id,side:c.side,power:c.power}))}:header2;
 // (the referee's cards) the header says the match has bookings, and how long a blue lasts; none = byte-identical
 const header:ReplayHeader=input.bookings?{...header3,bookings:{s:BLUE_SECONDS}}:header3;
 // (Inside the Jar) every tick a ball came back off the glass is kept as a frame, so the drawn ball turns AT the glass,
 // not a metre or two before it (frames are otherwise 0.2 s apart). Nothing without the Jar.
 const glassAt=r.mode?.kind==='jar'?new Set(r.mode.at):null;

 let last=-Infinity;
 const frames:ReplayFrame[]=[];
 // (the live report, 25 Nov) a league match frozen with the fitness marker: each kept frame's engine frame, so each chunk's
 // last frame can take every on-pitch man's energy (lib/ballers/energy-readings.ts). Anything else keeps none: its compact
 // is byte-identical, and Bebe's guests' energy never reaches a browser.
 const source=o.league===true&&input.fitness?new Map<ReplayFrame,EngineFrame>():null;
 r.frames.forEach((f,n)=>{
  // the whistle at half-time (the frame a same-instant cut follows) is always kept: the first half ends on it, and the
  // live edge must reach it for the half-time line to show at the whistle (only the half-time has such a pair)
  const whistle=!!r.frames[n+1]?.cut&&r.frames[n+1].time===f.time;
  const keep=n===0||f.cut||whistle||f.time>=last+FRAME_STEP-1e-9||n===r.frames.length-1||!!glassAt?.has(f.time);if(!keep)return;last=f.time;
  const owner=f.control?.owner??(f.restart?f.restartInfo?.taker:undefined)??f.ball.owner;
  const frame:ReplayFrame={t:ms(f.time),p:f.players.map(p=>[cm(p.x),cm(p.y),mrad(p.angle)]),b:[cm(f.ball.x),cm(f.ball.y),cm(f.ball.z)],o:idx(owner),ps:f.side,s:[f.score[0],f.score[1]]};
  if(f.restart)frame.r=1;if(f.cut)frame.c=1;
  // After a substitution: who stands at each position (replay indices).
  if(f.lineup)frame.l=f.lineup.map(k=>idx(r.players[k]?.id));
  // Knocked down in a duel (engine duty 'down', 16 Oct): the positions lying on the floor. Only when someone is.
  const down=f.players.flatMap((p,k)=>p.duty==='down'?[k]:[]);if(down.length)frame.d=down;
  // Two frames at one instant: the later one wins unless it is a camera cut.
  if(frames.length&&frames[frames.length-1].t===frame.t&&!frame.c)frames[frames.length-1]=frame;else frames.push(frame);
  source?.set(frame,f);
 });
 const events:ReplayEvent[]=r.events.map(e=>{
  const out:ReplayEvent={t:ms(e.time),k:e.kind,x:e.text};
  if(e.actor!==undefined&&idx(e.actor)>=0)out.a=idx(e.actor);
  if(e.target!==undefined&&idx(e.target)>=0)out.g=idx(e.target);
  if(e.side!==undefined)out.s=e.side;
  if(e.lastTouch!==undefined&&idx(e.lastTouch)>=0)out.lt=idx(e.lastTouch);
  if(e.restartKind)out.rk=e.restartKind;
  if(e.shot)out.sh={o:[cm(e.shot.origin.x),cm(e.shot.origin.y)],a:[cm(e.shot.aim.x),cm(e.shot.aim.y)]};
  // The engine's own read of the chance at the strike (4 Oct, "good chances",
  // lib/ballers/chances.ts): q = ShotAssessment.quality, 3 decimals; a shot
  // the engine doesn't read (header, volley, direct free kick) says which it is.
  if(e.kind==='shot'){const q=e.shot?.assessment?.quality;
   // A kind this list doesn't know stays unread: the match then shows no good chances rather than a guess.
   if(q!==undefined&&Number.isFinite(q))out.q=Math.round(q*1000)/1000;else if(e.technique==='header')out.sk=1;else if(e.technique==='volley')out.sk=2;else if(e.freeKick)out.sk=3;}
  if(e.substitution){const t=e.substitution.trigger;
   out.sb={k:t.kind,...(t.kind==='score'?{st:t.state}:t.kind==='margin'?{n:t.atLeast,d:t.direction}:{}),e:Math.round(e.substitution.energy)};}
  // An injury, and the engine's forced change for it (no order: sb k 'injury'): Bebe's showcase, and a league match
  // played with the injuries key (fitness on for both clubs). A match without the key carries no `injury`, so its
  // compact is byte-identical. `e`: his energy as he was hurt, rounded like a substitution's `e`; only the
  // `injury` event carries it (the engine's InjuryMark.energy), so the treatment and the forced change are as before.
  if(e.injury){const en=e.injury.energy;
   out.ij={c:e.injury.cause,n:e.injury.matches,...(e.injury.hard?{h:1 as const}:{}),...(typeof en==='number'&&Number.isFinite(en)?{e:Math.round(en)}:{})};
   if(e.kind==='substitution'&&!e.substitution)out.sb={k:'injury'};}
  // A player match-state (today: a hurt man playing on, under the injuries key as above): which, and whether it ends. A
  // match without the key never carries `state`, so its compact is byte-identical.
  if(e.state)out.st={i:e.state.id,...(e.state.strength?{n:e.state.strength}:{}),...(e.state.on?{}:{e:1 as const})};
  // (headcount windows, friendly modes) a man comes on or goes off (the trial's proposed payload, HEADCOUNT.md §2), g: for
  // good (Survival's scorer). Only matches with those keys carry a `headcount` event, so every other compact is as before.
  // (Inside the Jar) a pass off the glass on purpose (p: to a team-mate, s: to himself past his man); only the Jar has them
  if(e.bank)out.bk=e.bank==='self'?'s':'p';
  if(e.headcount)out.hc={c:e.headcount.change==='join'?'j':'l',...(e.headcount.on?{on:1 as const}:{}),...(e.headcount.forGood?{g:1 as const}:{}),...(e.headcount.stays?{st:e.headcount.stays==='keeper'?'k' as const:'f' as const}:{})};
  // (cards in friendlies) a card comes into play or its window closes; one visible thing a card does, to whom (`a`). Only a
  // match frozen with cards has them, so every other compact is as before
  if(e.card)out.cd={c:e.card.id,p:e.card.power,...(e.card.on?{on:1 as const}:{}),...(e.card.on&&typeof e.card.until==='number'&&Number.isFinite(e.card.until)?{u:ms(e.card.until)}:{})};
  if(e.cardMoment){out.cm={c:e.cardMoment.id,p:e.cardMoment.power,m:e.cardMoment.kind};if(out.a===undefined&&e.cardMoment.player!==undefined&&idx(e.cardMoment.player)>=0)out.a=idx(e.cardMoment.player);}
  // (the referee's cards) a card shown, and a man off for a blue or back; only a match with bookings has them
  if(e.booking)out.bo={c:e.booking.colour==='blue'?'b':'y',r:e.booking.reason,n:e.booking.nth};
  if(e.blue)out.bl={i:e.blue.id,m:e.blue.is,...(e.blue.how?{w:e.blue.how}:{}),...(e.blue.for&&idx(e.blue.for)>=0?{f:idx(e.blue.for)}:{})};
  // The plan switch's marker: the trigger and the style now played (never the plan's name).
  if(e.switch&&e.side!==undefined){const t=e.switch.trigger;
   out.sw={k:t.kind,...(t.kind==='score'?{st:t.state}:t.kind==='margin'?{n:t.atLeast,d:t.direction}:{}),y:input.sides[e.side].switch?.to.style??'',
    // men moved to new places: each man's new role and lane (replay indices), and the new formation when it changed
    ...(e.switch.formation?{f:e.switch.formation}:{}),...(e.switch.players?{ro:e.switch.players.map(p=>[idx(p.id),p.role,p.lane] as [number,string,number])}:{})};}
  return out;
 });
 // (injury types, 25 Nov) a league match: each injury's type on its own event's `ij` (none hurt, or not a league match:
 // nothing added, byte-identical)
 typeInjuries(input,frames,events,players,o);
 // (styles as identities, slice 2) the style moments, each marked on the event it ends at; a Short side's or a surge's
 // tallies ride along. No Short side and no surge = nothing added: the compact is byte-identical to before.
 const styles=input.sides.map(sd=>engineStyle(sd.style,sd.approach));
 const moments=styleMoments(r.events,r.surges,styles);
 for(const m of moments)if(m.event>=0)(events[m.event].mo??=[]).push(m.mark);
 const tallies=moments.length||styles.includes('combinations')?styleTallies(r.events,moments):null;
 // (star traits) the man of theirs a star takes, from the moment he does (each its own event, in time order); none without one.
 // Last, once every index into the engine's events has been used.
 for(const s of r.stars??[])for(const c of s.clients??[]){const t=ms(c.from),a=idx(`${s.side}:${s.player}`),g=idx(c.player);if(a<0||g<0)continue;
  const n=events.findIndex(e=>e.t>t);events.splice(n<0?events.length:n,0,{t,k:'client',x:'',a,g,s:s.side});}
 // Half-time (deliverables/ballers-half-time/DESIGN.md 2.2): the chunk that holds the whistle ends at it and the
 // next one starts at it, so no chunk mixes the halves and the live clock can release the second half's chunks after
 // the break (simulation.ts sends their t0 on the live clock). The count stays the match length's. The whistle's own
 // frame and the `half` event belong to the first half; the cut frame and whatever else happens at that instant (a
 // change made at the interval, the kickoff) to the second.
 const halfMs=events.find(e=>e.k==='half')?.t??null,cutAt=halfMs===null?-1:frames.findIndex(f=>f.t===halfMs&&f.c===1);
 if(halfMs!==null)header.interval=BREAK_SECONDS;
 const bounds=Array.from({length:header.chunks},(_,i)=>{
  const final=i===header.chunks-1;let t0=i*CHUNK_SECONDS*1000,t1=(final?played:Math.min((i+1)*CHUNK_SECONDS,r.duration))*1000;
  if(halfMs!==null&&t0<halfMs&&halfMs<t1&&!final){t1=halfMs;}else if(halfMs!==null&&i>0&&(i-1)*CHUNK_SECONDS*1000<halfMs&&halfMs<i*CHUNK_SECONDS*1000)t0=halfMs;
  return {t0,t1,final};
 });
 const lookup=(t:number)=>{const i=bounds.findIndex(b=>t>=b.t0&&(t<b.t1||b.final));return i<0?bounds.length-1:i;};
 const chunkOf=(t:number,first:boolean)=>first&&halfMs!==null&&t>=halfMs?lookup(halfMs-1):lookup(t);
 // (cards in friendlies) each card as it went rides the last chunk (released with it: nothing tells early whether a card
 // will come into play); none without cards
 const records=r.cards?.length?r.cards.map(c=>({id:c.id,side:c.side,power:c.power,status:c.status,...(typeof c.from==='number'?{from:ms(c.from)}:{}),
  ...(typeof c.until==='number'?{until:ms(c.until)}:{}),...(c.times?.length?{times:c.times.map(ms)}:{})})):null;
 // (the referee's cards) every blue as it went, on the last chunk
 const blues=r.blues?.map(b=>({i:b.id,s:b.side,p:idx(b.player),...(b.serves?{q:idx(b.serves)}:{}),at:ms(b.given),...(b.left!==undefined?{off:ms(b.left)}:{}),
  ...(b.up!==undefined?{up:ms(b.up)}:{}),...(b.back!==undefined?{back:ms(b.back)}:{}),...(b.how?{w:b.how}:{}),...(b.in?{r:idx(b.in)}:{})}));
 const chunks:ReplayChunk[]=bounds.map((b,i)=>({v:REPLAY_VERSION,i,t0:b.t0,t1:b.t1,f:[],e:[],...(i===bounds.length-1&&(played!==r.duration||clockFull!==r.duration)?{end:{played,fullTime:clockFull}}:{}),
  ...(records&&i===bounds.length-1?{cards:records}:{}),...(blues&&i===bounds.length-1?{blues}:{})}));
 frames.forEach((f,n)=>chunks[chunkOf(f.t,halfMs===null||(cutAt<0?f.t<halfMs:n<cutAt))].f.push(f));
 events.forEach(e=>chunks[chunkOf(e.t,halfMs===null||e.t<halfMs||e.t===halfMs&&e.k==='half')].e.push(e));
 // (the penalty shootout) its own chunks after the match's: none without one
 const pens=r.shootout?shootoutChunks(r.shootout,r.score,header.chunks,played,idx,i=>idx(r.players[i]?.id)):null;
 if(pens)chunks[chunks.length-1].more=1;
 // (the live report) one energy reading per man on the pitch at the end of each match minute: the last frame of each chunk
 if(source)stampReadings(chunks,f=>source.get(f)?.players);
 // A set-piece routine chosen at a stoppage that was never kicked (full time
 // came first) did not run: it is left out, not counted as broke.
 const ideas:ReplayIdea[]=(r.playbookSelections??[]).flatMap((sel,seq)=>sel.planId!==null&&routineUnkicked(sel as never,lessonOf(input,sel))?[]:[{seq,side:(sel.side??0) as 0|1,t:ms(sel.time),endedAt:sel.endedAt===undefined?null:ms(sel.endedAt),
  status:sel.status,endReason:sel.endReason??null,progress:playbookProgress(sel as never),planId:sel.planId,name:sel.name,
  detail:ideaDetail(sel,idx,sel.planId===null?null:classifyIdeaRun(sel as never,lessonOf(input,sel))??'broke')}]);
 // The switch's note (owner-facing, like the substitution notes): present only when a side carried one.
 return {header,chunks:pens?[...chunks,...pens]:chunks,...(pens?{shootout:{winner:r.shootout!.winner,score:[r.shootout!.score[0],r.shootout!.score[1]] as [number,number]}}:{}),score:[r.score[0],r.score[1]],stats:r.stats,ideas,substitutionNotes:subNotes(input,r.substitutionNotes),...(r.switchNotes?{switchNotes:r.switchNotes}:{}),...(tallies?{styles:tallies}:{})};
}

/** The shootout's chunks (lib/ballers/replay.ts ReplayPenalty): CHUNK_SECONDS each from the whistle, indexed on from the
 * match's. The score of every frame is the match's own: a shootout's kicks are no goals. */
export function shootoutChunks(s:EngineShootout,score:[number,number],first:number,played:number,idx:(id:string|undefined)=>number,who:(roster:number)=>number):ReplayChunk[]{
 const t0=ms(played),to=ms(s.to),size=CHUNK_SECONDS*1000,n=Math.max(1,Math.ceil((to-t0)/size));
 const chunks:ReplayChunk[]=Array.from({length:n},(_,j)=>({v:REPLAY_VERSION,i:first+j,t0:t0+j*size,t1:Math.min(to,t0+(j+1)*size),f:[],e:[],...(j<n-1?{more:1 as const}:{})}));
 const at=(t:number)=>chunks[Math.max(0,Math.min(n-1,Math.floor((t-t0)/size)))];
 for(const f of s.frames)at(ms(f.time)).f.push({t:ms(f.time),p:f.players.map(p=>[cm(p.x),cm(p.y),mrad(p.angle)]),b:[cm(f.ball.x),cm(f.ball.y),cm(f.ball.z)],
  o:f.owner?idx(f.owner):-1,ps:f.side,s:[score[0],score[1]],...(f.cut?{c:1 as const}:{}),l:f.lineup.map(who)});
 const said=(kind:string,n=0)=>s.events.filter(e=>e.kind===kind)[n]?.text??'';
 const events:ReplayEvent[]=[{t:t0,k:'shootout',x:said('start'),s:s.first},
  ...s.kicks.flatMap((k,i):ReplayEvent[]=>[{t:ms(k.from),k:'penaltyUp',x:'',a:idx(k.taker),g:idx(k.keeper),s:k.side,...(k.stake?{pk:{...(k.stake.in!==undefined?{w:k.stake.in}:{}),...(k.stake.out!==undefined?{l:k.stake.out}:{})}}:{})},
   {t:ms(k.end),k:'penaltyKick',x:said('kick',i),a:idx(k.taker),g:idx(k.keeper),s:k.side,pk:{r:k.result}}]),
  {t:ms(s.decided),k:'shootoutEnd',x:said('end'),s:s.winner}];
 for(const e of events)at(e.t).e.push(e);
 return chunks;
}

/** The lesson a selection ran (job kinds and drawn spaces are the frozen
 * plan's; resolveIdea only re-points slots). */
function lessonOf(input:FrozenInput,sel:EngineSelection):LessonSpec|null{
 const p=input.sides[sel.side??0]?.plans.find(p=>(p.plan as {id?:string}).id===sel.planId||p.key===sel.planId);
 return (p?.plan as {lesson?:LessonSpec}|undefined)?.lesson??null;
}
/** Owner-only idea evidence: the player links its trace recorded (for the
 * faint pitch line), the engine's words for how it ended, and whether it
 * played out as drawn (lib/ballers/idea-run.ts; as in the Lab, a named start
 * with no trace at all is 'broke'). */
function ideaDetail(sel:EngineSelection,idx:(id:string|undefined)=>number,run:IdeaRun|null){
 const links:[number,number,number][]=[];
 for(const e of sel.trace??[]){
  const a=idx(e.actor);if(a<0)continue;
  const link:[number,number,number]=[ms(e.time),a,idx(e.target)],last=links.at(-1);
  if(last&&last[1]===link[1]&&last[2]===link[2])continue;
  links.push(link);if(links.length>=30)break;
 }
 return {...(links.length?{links}:{}),...(sel.endDetail?{why:sel.endDetail.slice(0,240)}:{}),...(run?{run}:{})};
}

/** The engine's substitutionNotes per side, each with the order it came from. */
function subNotes(input:FrozenInput,notes:SubstitutionNote[]|undefined){
 if(!notes?.length)return [];
 return ([0,1] as const).flatMap(side=>{
  const mine=notes.filter(n=>n.side===side);if(!mine.length)return [];
  return [{side,notes:mine.map(n=>{const o=input.sides[side].substitutions?.find(q=>q.id===n.order);
   return {...n,...(o?{trigger:o.trigger,...(o.notBefore!==undefined?{notBefore:o.notBefore}:{})}:{})};})}];
 });
}

export {ENGINE_BUILD};
