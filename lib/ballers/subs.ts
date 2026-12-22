// Ballers P5: triggered substitutions as Match prep writes them and the
// report explains them. Pure. The stored order is the engine's
// SubstitutionOrder without `side` (squad ids); the frozen input adds the side
// (lib/ballers/compute.ts). Validation is the ENGINE's own
// validateSubstitutionOrders on a one-team fixture, so prep, SQL
// (private.ballers_check_subs) and the engine agree on what is allowed.
import {validateSubstitutionOrders,type SubstitutionNote,type SubstitutionOrder,type SubstitutionTrigger} from '../../packages/football-engine/src/practice-substitutions';
import type {Fixture} from '../../packages/football-engine/src/model';
import {OPEN_CLOCK, shownClock, type MatchClock} from './match-clock';

export type PrepOrder=Omit<SubstitutionOrder,'side'>;
export type {SubstitutionNote,SubstitutionTrigger};
export const MAX_SUBS=3;

/** How tired, as three named levels. The number an order stores is the
 * level's CODE (97 / 95 / 92, the values prep has always written), never an
 * energy reading: `engineThreshold` turns a code into the energy the engine
 * compares against on the current fatigue curve, at compute time
 * (lib/ballers/compute.ts sideOrders). Saved orders keep their meaning when
 * the fatigue model changes; only this table is recalibrated.
 *
 * Calibrated on build 45a18f07 (the tiredness bite: players tire much more and
 * stamina shows): 32 full matches between real clubs (the four fixtures of
 * packages/football-engine/evidence/2026-10-09-scenarios, stored prep v the
 * stored opponent, 8 seeds each), 256 outfielders who played the whole match,
 * median energy 87.6 at 5:00, 78.1 at 10:00, 70.0 at full time. Median first
 * drop below 88 at 4:50 (every player), below 79 at 9:30 (every player), below
 * 75 at 11:53 (88% ever get there). Stamina moves the clock: below 79 at 6:25
 * for stamina 4, 8:19 for 6, 12:44 for 9, and a stamina-9 player never runs on
 * empty. Evidence: packages/football-engine/evidence/2026-10-11-tiredness-bite-build.
 *
 * Re-checked on build 1fbc1cf8 (same harness and fixtures, 5 seeds each: 20
 * matches, 160 whole-match outfielders): median first drop below 88 at 5:07,
 * below 79 at 9:53, below 75 at 12:00 (89% get there). All within half a
 * minute of `around`, so the times stand. Below 79 by stamina: 6:43 for 4,
 * 8:33 for 6, 9:50 for 7, 10:56 for 8, 12:49 for 9.
 *
 * Re-checked for stamina as lasting (2026-10-12, branch ballers-stamina: the
 * sprint reserve the same at any stamina; same harness and fixtures, 5 seeds
 * each, 160 whole-match outfielders): median first drop below 88 at 4:33,
 * below 79 at 9:23, below 75 at 11:56 (80% get there), against 4:57 / 9:32 /
 * 11:47 (88%) on main in the same run. All within half a minute of `around`,
 * so the times stand. Stamina spreads them wider: below 79 at 4:39 for 4, 7:04
 * for 6, 9:30 for 7, 11:35 for 8, never for 9. Evidence:
 * packages/football-engine/evidence/2026-10-12-stamina (scen-base/scen-fix).
 *
 * History: on build 07ffe814 (acceleration fatigue, cfc3f98c and later) the
 * levels were energy 95 / 90 / 86 at the same times; before that build energy
 * ended near 94, so a stored 95 ("tired") fired late in the match. A code
 * always keeps meaning its level (95 = Tired), never that energy. `around` is
 * the median; the change itself waits for the next stoppage. */
export const TIRED_LEVELS=[
 {id:'bit',label:'a bit tired',name:'A bit tired',threshold:97,energy:88,around:'5:00',never:'never got a bit tired'},
 {id:'tired',label:'tired',name:'Tired',threshold:95,energy:79,around:'9:30',never:'never got tired'},
 {id:'empty',label:'exhausted',name:'Exhausted',threshold:92,energy:75,around:'12:00',never:'never got exhausted'},
] as const;
export type TiredLevel=typeof TIRED_LEVELS[number];
/** The level a stored threshold belongs to (the nearest code). */
export const tiredLevel=(threshold:number):TiredLevel=>[...TIRED_LEVELS].sort((a,b)=>Math.abs(a.threshold-threshold)-Math.abs(b.threshold-threshold))[0];
/** The energy the engine checks for a stored threshold: a level code becomes
 * its calibrated energy; any other number (tests, evidence harnesses) already
 * is an energy and passes through unchanged. */
export const engineThreshold=(threshold:number):number=>TIRED_LEVELS.find(l=>l.threshold===threshold)?.energy??threshold;
/** An order as the engine takes it: a tired trigger's code read on today's curve. */
export function engineOrder<T extends {trigger:SubstitutionTrigger}>(o:T):T{
 return o.trigger.kind==='tired'?{...o,trigger:{...o.trigger,threshold:engineThreshold(o.trigger.threshold)}}:o;
}

/** The plain-English choices in prep. */
/** `booked` (the referee's bookings, 22 Dec): the engine knows it; a league's prep offers it while the space's
 * `bookings` switch is on (components/ballers/next/ready/words.ts WHEN_BOOKED); WHEN_OPTIONS, the older prep's list, never does. */
export type When='tired'|'losing'|'drawing'|'winning'|'up2'|'down2'|'half'|'booked';
export const WHEN_OPTIONS:{value:When;label:string}[]=[
 {value:'tired',label:'if a player is tired'},
 {value:'losing',label:'if we’re losing'},
 {value:'drawing',label:'if we’re drawing'},
 {value:'winning',label:'if we’re winning'},
 {value:'down2',label:'if we’re 2+ down'},
 {value:'up2',label:'if we’re 2+ up'},
 {value:'half',label:'at half-time (7:30)'},
];
/** "Not before" choices (match seconds). */
export const NOT_BEFORE=[0,120,300,450,600,720] as const;

export function whenOf(t:SubstitutionTrigger):When{
 switch(t.kind){
  case 'tired':return 'tired';
  case 'score':return t.state;
  case 'margin':return t.direction==='up'?'up2':'down2';
  case 'half':return 'half';
  case 'booked':return 'booked';
 }
}
export function triggerOf(when:When,player:string,threshold:number):SubstitutionTrigger{
 switch(when){
  case 'tired':return {kind:'tired',player,threshold};
  case 'losing':case 'drawing':case 'winning':return {kind:'score',state:when};
  case 'up2':return {kind:'margin',atLeast:2,direction:'up'};
  case 'down2':return {kind:'margin',atLeast:2,direction:'down'};
  case 'half':return {kind:'half'};
  case 'booked':return {kind:'booked',player};
 }
}

const clock=(s:number)=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
type Name=(id:string)=>string;
function triggerPhrase(t:SubstitutionTrigger,name:Name):string{
 switch(t.kind){
  case 'tired':return `if ${name(t.player)} is ${tiredLevel(t.threshold).label}`;
  case 'score':return t.state==='losing'?'if we’re losing':t.state==='winning'?'if we’re winning':'if we’re drawing';
  case 'margin':return `if we’re ${t.atLeast}+ ${t.direction}`;
  case 'half':return 'at half-time';
  case 'booked':return `if ${name(t.player)} is booked`;
 }
}
/** "Rex on for Van Pisi if Van Pisi is tired, not before 10:00." */
export function orderPhrase(o:PrepOrder,name:Name):string{
 const out=o.trigger.kind==='tired'||o.trigger.kind==='booked'?o.trigger.player:o.out;
 return `${name(o.in)} on for ${out?name(out):'the most tired player'} ${triggerPhrase(o.trigger,name)}${o.notBefore?`, not before ${clock(o.notBefore)}`:''}.`;
}

interface SquadPlayer {id:string;roles:string[]}
/** Null when the orders are valid for this five; else the engine's reason. */
export function subsProblem(orders:PrepOrder[],squad:SquadPlayer[],lineup:string[]):string|null{
 if(orders.length>MAX_SUBS)return `At most ${MAX_SUBS} substitutions.`;
 try{validateSubstitutionOrders(orders.map(o=>({...o,side:0})),oneTeam(squad,lineup));return null;}
 catch(e){return e instanceof Error?e.message:'Invalid substitution.';}
}
/** Only what validateSubstitutionOrders reads: squad ids and roles, the lineup. */
function oneTeam(squad:SquadPlayer[],lineup:string[]):Fixture{
 const team={squad:squad.map(p=>({id:p.id,roles:[...p.roles]})),lineup:[...lineup]};
 return {seed:0,kickoff:0,teams:[team,{squad:[],lineup:[]}]} as unknown as Fixture;
}
/** Orders that still fit the five (a lineup change can invalidate some): the
 * first valid prefix-free subset, keeping each order that validates alone
 * with those before it. */
export function keepValid(orders:PrepOrder[],squad:SquadPlayer[],lineup:string[]):PrepOrder[]{
 const kept:PrepOrder[]=[];
 for(const o of orders)if(!subsProblem([...kept,o],squad,lineup))kept.push(o);
 return kept;
}
let n=0;
export const newOrderId=()=>`s${Date.now().toString(36)}${(n++).toString(36)}`;

// ---------- after the match ----------
/** A stored note: the engine's SubstitutionNote plus the order it came from. */
export interface StoredNote extends SubstitutionNote {trigger?:SubstitutionTrigger;notBefore?:number}
/** English, owner-facing: what happened to an order. */
/** `matchClock`: the match's shown clock (lib/ballers/match-clock.ts) for the moment a change was made. `off`: what the
 * line adds about the man going off (Ballers fitness, lib/ballers/fitness.ts offWords), a sentence after it; absent, the
 * line is today's. */
export function noteLine(n:StoredNote,name:Name,matchClock:MatchClock=OPEN_CLOCK,off?:string|null):{made:boolean;text:string}{
 const t=n.trigger;
 if(n.status==='made'){
  const why=t?` (${triggerPhrase(t,name).replace(/^if /,'').replace(/^at /,'')})`:'';
  return {made:true,text:`${n.time!==undefined?shownClock(n.time,matchClock)+' ':''}${name(n.in)} on for ${n.out?name(n.out):'a team-mate'}${why}.${off?` ${off}.`:''}`};
 }
 const who=`${name(n.in)} for ${n.out?name(n.out):'the most tired player'}`;
 if(n.status==='impossible'){
  const d=n.detail;
  const reason=d.includes('deja toate')?'we had already made every change'
   :d.includes('a intrat deja')?`${name(n.in)} was already on`
   :d.includes('a ieșit deja')?`${n.out?name(n.out):'that player'} had already gone off`
   :d.includes('Portarii')||d.includes('același tip')?'keepers only replace keepers'
   :'it couldn’t be made';
  return {made:false,text:`${who} didn’t happen: ${reason}.`};
 }
 let reason:string;
 if(n.detail.includes('cartonașul albastru'))reason=`${n.out?name(n.out):'that player'} was still off after his blue card`;
 else if(n.detail.includes('nu este pe teren'))reason=`${n.out?name(n.out):'that player'} was never on the pitch`;
 else if(!t)reason='the moment never came';
 else switch(t.kind){
  case 'tired':reason=`${name(t.player)} ${tiredLevel(t.threshold).never}`;break;
  case 'score':reason=t.state==='losing'?'we were never losing':t.state==='winning'?'we were never winning':'we were never level';break;
  case 'margin':reason=`we were never ${t.atLeast}+ ${t.direction}`;break;
  case 'half':reason='play never stopped after half-time';break;
  case 'booked':reason=`${name(t.player)} was never booked`;break;
 }
 if(n.notBefore&&t&&t.kind!=='half')reason+=` after ${clock(n.notBefore)}`;
 return {made:false,text:`${who} didn’t happen: ${reason}.`};
}
