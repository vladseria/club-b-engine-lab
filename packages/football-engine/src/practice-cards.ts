import type {Side} from './model.js';
import type {StateId} from './practice-states.js';
import type {SwitchTrigger} from './practice-switch.js';
import {SPLIT_RULES} from './practice-split.js';
import type {SplitRule} from './practice-split.js';

/**
 * Cards (an engine spike, 15 Dec 2026: evidence/2026-12-15-cards-reach/REACH.md; the owner's direction in
 * deliverables/ballers-friendlies/DECISIONS.md "Powers"). Opt-in, matches only: with no `cards` key (or an empty list)
 * none of this code runs and the match is byte-identical to one played before it existed.
 *
 * A card is set before the lock together with when it fires, in the change of plan's words (practice-switch.ts: a score
 * state, a margin, half-time or `always`, plus a not-before second on the clock the match shows). Like the change of plan
 * it is checked at stoppages only (never at the opening kickoff, never after full time), fires at the first one where
 * it holds, and fires at most once. It then opens a WINDOW of POWERS[power].seconds of match time: every man of the side
 * it hits who is on the pitch in the window is in the power's player match-state (practice-states.ts), a man who comes
 * on during it included, until the window closes (or he goes off, or full time comes first).
 * What the result carries: a `card` event when it fires and one when its window closes before full time (a screen
 * flips the card at the first), the `state` events of every man it puts in its state (the watch's existing mark), and
 * `result.cards`.
 * A power with a printed moment (`at`, 22 Dec) fires at that second instead, in live play too (fireAt).
 * No dice: no power needs them yet. One that does gets its own stream (rng(seed ^ salt ^ CARD_SALT), as
 * practice-injuries.ts does), never one of the match's own streams.
 */
export type PowerId='probe'|'the-scissors';
export interface Power {
 /** The player match-state the window puts its men in (none: the power does something else, `effect`). */ state?:StateId;
 /** Whose men: the side that played it, the other side, or both. */ hits:'own'|'their'|'both';
 /** The window's length, match seconds. */ seconds:number;
 /** (a printed moment, 22 Dec: the card's own "when", no condition) the second on the clock the match shows at which it
  * fires, in live play or at a stoppage, whatever the score. A card without one waits for a stoppage where its trigger
  * holds. */ at?:number;
 /** What it does beyond a state: `split`, the pitch split along halfway for the window (practice-split.ts). */ effect?:'split';
}
/** The catalogue. `probe` is the spike's plumbing probe, not a proposed card: the side that plays it is quick (the
 * `quick` state's legs) for a minute. `the-scissors` (the 22 Dec spike, evidence/2026-12-22-scissors-spike): an
 * earthquake at 10:00 splits the pitch along halfway, and to full time nobody crosses it; both sides. */
export const POWERS:Record<PowerId,Power>={probe:{state:'quick',hits:'own',seconds:60},'the-scissors':{hits:'both',seconds:5400,at:600,effect:'split'}};
export const MAX_CARDS=1;// per side
export interface CardInput {id:string;side:Side;power:PowerId;
 /** When it fires (the change of plan's words). Needed for a power with no printed moment; for one with a moment
  * (`at`) it is ignored. */ trigger?:SwitchTrigger;
 /** Optional earliest second, on the clock the match shows (the change of plan's notBefore); for a power with a printed
  * moment, an override of that second (tests and demos). */ notBefore?:number;
 /** (the-scissors, the spike's lab and demo) who keeps which half: `stand` (where he stands at the quake) or `roles`
  * (the keeper and the most defensive keep home, the most attacking go up). Absent: `roles`. */ split?:SplitRule;
 /** (the-scissors, the spike's lab) a man held in his home half may shoot from up to his line. */ longShots?:boolean}
/** One card as it went: `from` when it fired, `until` when its window closes (it may be past full time: the match
 * ended first). Neither when it never fired. `split` (the-scissors): the rule, and per side how many outfielders kept
 * each half at the quake ([home, far]), every man's half then (`zones`: 0 the half his side defends, 1 the far half) and
 * every later change (`moves`: a Survival kick-off re-forming the side); `held` how often a restart was let go with a
 * man not yet set (the spike's stall guard); `walked` how many men changed half at a Survival kick-off. */
export interface CardRecord {id:string;side:Side;power:PowerId;status:'waiting'|'fired';from?:number;until?:number;split?:{rule:SplitRule;counts:[[number,number],[number,number]];zones:Record<string,0|1>;moves:{id:string;at:number;to:0|1}[];held:number;heldKinds:string[];walked:number;longShots?:boolean}}
/** What a `card` event carries: which card, and whether its window opens (with its close) or closes. */
export interface CardMark {id:string;power:PowerId;on:boolean;until?:number}
/** (22 Dec, the cards contract) One visible thing a card does, its own event: `quake`, the pitch splits (the-scissors). */
export type CardMomentKind='quake';
export interface CardMoment {id:string;power:PowerId;kind:CardMomentKind;player?:string}

const ID=/^[A-Za-z0-9_.:@+-]{1,64}$/;
/** Throws on an invalid list; returns a normalized deep copy. */
export function validateCards(value:unknown):CardInput[]{
 if(!Array.isArray(value))throw Error('Cards must be a list.');
 const ids=new Set<string>(),perSide=[0,0];
 return value.map((raw):CardInput=>{
  if(!raw||typeof raw!=='object')throw Error('Invalid card.');
  const o=raw as Record<string,unknown>,t=o.trigger as Record<string,unknown>|undefined;
  if(typeof o.id!=='string'||!ID.test(o.id)||ids.has(o.id))throw Error('Each card needs a distinct id.');
  ids.add(o.id);
  if(o.side!==0&&o.side!==1)throw Error('A card needs side 0 or 1.');
  if(++perSide[o.side]>MAX_CARDS)throw Error(`At most ${MAX_CARDS} card per team.`);
  if(typeof o.power!=='string'||!Object.hasOwn(POWERS,o.power))throw Error('Unknown card power.');
  if(o.split!==undefined&&(o.power!=='the-scissors'||!SPLIT_RULES.includes(o.split as SplitRule)))throw Error('Invalid split rule.');
  if(o.longShots!==undefined&&(o.power!=='the-scissors'||typeof o.longShots!=='boolean'))throw Error('Invalid longShots.');
  const extra={...(o.split!==undefined?{split:o.split as SplitRule}:{}),...(o.longShots?{longShots:true}:{})};
  if(POWERS[o.power as PowerId].at!==undefined){
   // a printed moment: no trigger is read
   if(o.notBefore!==undefined&&(typeof o.notBefore!=='number'||!Number.isFinite(o.notBefore)||o.notBefore<0||o.notBefore>5400))throw Error('notBefore is a match second between 0 and 5400.');
   return {id:o.id,side:o.side,power:o.power as PowerId,...(o.notBefore!==undefined?{notBefore:o.notBefore as number}:{}),...extra};
  }
  if(!t||typeof t!=='object')throw Error('A card needs a trigger.');
  let trigger:SwitchTrigger;
  if(t.kind==='score'&&['losing','drawing','winning'].includes(t.state as string))trigger={kind:'score',state:t.state as 'losing'|'drawing'|'winning'};
  else if(t.kind==='margin'&&Number.isInteger(t.atLeast)&&(t.atLeast as number)>=1&&(t.atLeast as number)<=20&&['up','down'].includes(t.direction as string))trigger={kind:'margin',atLeast:t.atLeast as number,direction:t.direction as 'up'|'down'};
  else if(t.kind==='half')trigger={kind:'half'};
  else if(t.kind==='always')trigger={kind:'always'};
  else throw Error('Invalid card trigger.');
  if(o.notBefore!==undefined&&(typeof o.notBefore!=='number'||!Number.isFinite(o.notBefore)||o.notBefore<0||o.notBefore>5400))throw Error('notBefore is a match second between 0 and 5400.');
  return {id:o.id,side:o.side,power:o.power as PowerId,trigger,...(o.notBefore!==undefined?{notBefore:o.notBefore as number}:{})};
 });
}

type Body={id:string;side:Side};
interface Window {card:CardInput;power:Power;until:number;sides:Side[];begun:Set<string>}

/** The cards of one match: those waiting, the windows open, and every card as it went (`records`). */
export class Cards {
 readonly records:CardRecord[];
 private open:Window[]=[];
 constructor(private readonly cards:readonly CardInput[]){this.records=cards.map(c=>({id:c.id,side:c.side,power:c.power,status:'waiting'}));}
 /** At a stoppage (the caller checks it is not the opening kickoff or after full time): every waiting card that `due`
  * says holds fires now and its window opens. Returns them, with their records, in list order. */
 fire(time:number,due:(c:CardInput)=>boolean):{card:CardInput;record:CardRecord}[]{
  return this.open_(time,c=>POWERS[c.power].at===undefined&&due(c));
 }
 /** Once a tick (live play or a stoppage, never after full time): every waiting card with a printed moment whose
  * second (its notBefore override, else the power's `at`) has come on the clock the match shows fires now. */
 fireAt(time:number,shown:number):{card:CardInput;record:CardRecord}[]{
  return this.open_(time,c=>{const at=POWERS[c.power].at;return at!==undefined&&shown>=(c.notBefore??at)-1e-9;});
 }
 /** Is a card with a printed moment still waiting? (So the caller asks only while one is.) */
 get printedWaiting():boolean{return this.cards.some((c,i)=>POWERS[c.power].at!==undefined&&this.records[i].status==='waiting');}
 private open_(time:number,due:(c:CardInput)=>boolean):{card:CardInput;record:CardRecord}[]{
  const out:{card:CardInput;record:CardRecord}[]=[];
  this.cards.forEach((card,i)=>{
   const record=this.records[i];
   if(record.status!=='waiting'||!due(card))return;
   const power=POWERS[card.power],other:Side=card.side===0?1:0;
   Object.assign(record,{status:'fired',from:time,until:time+power.seconds});
   this.open.push({card,power,until:time+power.seconds,sides:power.hits==='own'?[card.side]:power.hits==='their'?[other]:[0,1],begun:new Set()});
   out.push({card,record});
  });
  return out;
 }
 /** Once a tick, before the states book's own tick: the windows due close (returned, for their `card` events), then
  * every man of a side an open window hits who is on the pitch and not yet in its state (the starters at the first
  * tick, a man who came on later at his first) is handed to `begin` with the window's close. */
 tick<P extends Body>(time:number,players:readonly P[],begin:(p:P,id:StateId,until:number)=>void):CardInput[]{
  const closed=this.open.filter(w=>time>=w.until-1e-9);
  if(closed.length)this.open=this.open.filter(w=>!closed.includes(w));
  for(const w of this.open)if(w.power.state)for(const p of players)if(w.sides.includes(p.side)&&!w.begun.has(p.id)){w.begun.add(p.id);begin(p,w.power.state,w.until);}
  return closed.map(w=>w.card);
 }
}
