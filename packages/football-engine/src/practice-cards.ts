import type {Side} from './model.js';
import type {StateId} from './practice-states.js';
import type {SwitchTrigger} from './practice-switch.js';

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
 * No dice: no power needs them yet. One that does gets its own stream (rng(seed ^ salt ^ CARD_SALT), as
 * practice-injuries.ts does), never one of the match's own streams.
 *
 * (22 Dec, the Rewind spike: evidence/2026-12-22-rewind-spike/FINDINGS.md) A power may instead PLAY the match itself
 * (`plays`) and print its own moment (`when`): `rewind` fires the first time the side that played it concedes, and the
 * match goes back POWERS.rewind.seconds and is played again from there (practice-rewind.ts). It opens no state window,
 * the stoppage check never fires it, and it takes no trigger.
 */
export type PowerId='probe'|'rewind';
export interface Power {
 /** The player match-state the window puts its men in (a window power). */ state?:StateId;
 /** Whose men: the side that played it, the other side, or both. */ hits:'own'|'their'|'both';
 /** The window's length, match seconds (for `rewind`: how far the tape goes back). */ seconds:number;
 /** When it fires, printed on the card: 'concede', the first goal against the side that played it. Absent: the trigger
  * the input carries (the 15 Dec spike's change-of-plan words). */ when?:'concede';
 /** It plays the match itself rather than opening a state window: 'rewind' (practice-rewind.ts). */ plays?:'rewind';
}
/** The catalogue. `probe` is the spike's plumbing probe, not a proposed card: the side that plays it is quick (the
 * `quick` state's legs) for a minute. `rewind` (the owner, 22 Dec: "Rewind just 5 seconds ... I'd only let it happen
 * once during a game"): once a match, the first time you concede, the tape goes back 5 s and the move is played again. */
export const POWERS:Record<PowerId,Power>={probe:{state:'quick',hits:'own',seconds:60},rewind:{plays:'rewind',when:'concede',hits:'both',seconds:5}};
export const MAX_CARDS=1;// per side
export interface CardInput {id:string;side:Side;power:PowerId;
 /** When a window power fires (the change of plan's words). Absent, and refused, for a power that prints its own `when`. */ trigger?:SwitchTrigger;
 /** Optional earliest second, on the clock the match shows (the change of plan's notBefore). For `rewind`: a goal
  * conceded before it does not fire the card, which keeps waiting. */ notBefore?:number}
/** A window power's card (its trigger is required for those). */
export type WindowCard=CardInput&{trigger:SwitchTrigger};
/** One card as it went: `from` when it fired (a stoppage), `until` when its window closes (it may be past full time:
 * the match ended first). Neither when it never fired. */
export interface CardRecord {id:string;side:Side;power:PowerId;status:'waiting'|'fired';from?:number;until?:number}
/** What a `card` event carries: which card, and whether its window opens (with its close) or closes. (Rewind: it opens
 * at the rewind point, `until` the cancelled goal's second, and closes there: the stretch played twice.) */
export interface CardMark {id:string;power:PowerId;on:boolean;until?:number}
/** What a `cardMoment` event carries: one visible thing a card does. `rewind`: the tape goes back to here (the event's
 * time, the rewind point); `player` scored the goal that did not count. */
export interface CardMoment {id:string;power:PowerId;kind:'rewind';player?:string}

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
  const printed=POWERS[o.power as PowerId].when!==undefined;
  if(printed&&t!==undefined)throw Error('This card prints when it fires: it takes no trigger.');
  if(o.notBefore!==undefined&&(typeof o.notBefore!=='number'||!Number.isFinite(o.notBefore)||o.notBefore<0||o.notBefore>5400))throw Error('notBefore is a match second between 0 and 5400.');
  if(printed)return {id:o.id,side:o.side,power:o.power as PowerId,...(o.notBefore!==undefined?{notBefore:o.notBefore as number}:{})};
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
 fire(time:number,due:(c:WindowCard)=>boolean):{card:WindowCard;record:CardRecord}[]{
  const out:{card:WindowCard;record:CardRecord}[]=[];
  this.cards.forEach((card,i)=>{
   const record=this.records[i],power=POWERS[card.power];
   // (Rewind) a power that plays the match itself is never fired by a stoppage (practice-rewind.ts fires it)
   if(record.status!=='waiting'||power.plays||!card.trigger||!due(card as WindowCard))return;
   const other:Side=card.side===0?1:0;
   Object.assign(record,{status:'fired',from:time,until:time+power.seconds});
   this.open.push({card,power,until:time+power.seconds,sides:power.hits==='own'?[card.side]:power.hits==='their'?[other]:[0,1],begun:new Set()});
   out.push({card:card as WindowCard,record});
  });
  return out;
 }
 /** (Rewind, practice-rewind.ts) The card fired: the stretch from `from` (the rewind point) to `until` (the goal that
  * did not count) was played twice. */
 rewound(id:string,from:number,until:number):CardRecord{
  const record=this.records.find(r=>r.id===id)!;
  return Object.assign(record,{status:'fired' as const,from,until});
 }
 /** (Rewind) The rewind cards still waiting: their side has not conceded since they could fire. */
 rewindsWaiting():CardInput[]{return this.cards.filter((c,i)=>POWERS[c.power].plays==='rewind'&&this.records[i].status==='waiting');}
 /** Once a tick, before the states book's own tick: the windows due close (returned, for their `card` events), then
  * every man of a side an open window hits who is on the pitch and not yet in its state (the starters at the first
  * tick, a man who came on later at his first) is handed to `begin` with the window's close. */
 tick<P extends Body>(time:number,players:readonly P[],begin:(p:P,id:StateId,until:number)=>void):CardInput[]{
  const closed=this.open.filter(w=>time>=w.until-1e-9);
  if(closed.length)this.open=this.open.filter(w=>!closed.includes(w));
  for(const w of this.open)for(const p of players)if(w.sides.includes(p.side)&&!w.begun.has(p.id)){w.begun.add(p.id);begin(p,w.power.state!,w.until);}
  return closed.map(w=>w.card);
 }
}
