import {rng} from './model.js';
import type {Side} from './model.js';
import type {PracticeEvent,PracticeFrame,PracticeResult} from './practice.js';

/**
 * Rewind (a card, the 22 Dec spike: evidence/2026-12-22-rewind-spike/FINDINGS.md; the owner's words in
 * deliverables/ballers-friendlies/cards-catalogue/HIS-PICKS-22DEC.md "Take Two"). Once a match, the first time the side
 * that played it concedes, the tape goes back POWERS.rewind.seconds (5 s) and the move is played again: it may end in the
 * same goal, or not. Opt-in through the `cards` key; a match without a rewind card never reaches this file.
 *
 * How (method (b) of FINDINGS.md): the engine is deterministic within one runtime, so a rewind is a REPLAY FROM KICK-OFF.
 *  - Pass 1 plays the match as usual. When an armed side concedes, it plays REWIND_TAIL s more (the ball in the net), then
 *    stops (RewindSignal) and hands back the rewind point and the first take.
 *  - Pass 2 plays the same input again, so every tick up to the rewind point is the same tick, bit for bit (every man,
 *    the ball, every stream, fitness, events, stats). At the tick after the point every random stream of the match is
 *    re-salted once (Tape.diverge): from there the second take draws fresh dice and may turn out differently.
 *  - A second rewind card (the other side's) can cut pass 2 the same way; pass 3 then diverges at both points.
 * So nothing is saved or restored, and no state can be forgotten: the cost is replaying the match up to the goal.
 *
 * The point: POWERS.rewind.seconds before the goal, on a frame tick, but never back past an earlier goal, the half-time
 * interval or an earlier rewind's point (the tape never un-scores another goal or crosses the interval). A rewind that
 * would go back less than REWIND_MIN s keeps the card waiting.
 *
 * What the result carries: the MAIN timeline (frames, events, score, stats, cards, departures) is the second take, a
 * normal match in which the cancelled goal never happened. `result.rewinds` keeps each cancelled goal and its first take.
 */
/** Seconds of the first take kept after its goal (the ball in the net, the first beat of the celebration). */
export const REWIND_TAIL=2;
/** The shortest rewind (s): a goal this soon after the floor (an earlier goal, the interval) does not fire the card. */
export const REWIND_MIN=1;
export const REWIND_SALT=0x5eed7a9e;
/** "The goal came again": the scoring side scores again in the second take's move (before its first stoppage) and at most
 * this many seconds after the cancelled goal's second (in the Glass House a move can run for minutes without a stoppage). */
export const REWIND_AGAIN=5;

/** A rewind decided by an earlier pass. `tick`: the frame tick the tape goes back to (the state at its end is the last
 * both takes share); `goalTick`: the cancelled goal's. */
export interface RewindPoint {id:string;side:Side;tick:number;goalTick:number;scorer?:string}
/** The first take: what was played after the rewind point, up to `until` (the goal plus REWIND_TAIL s, or full time). */
export interface RewindTake {
 /** The last second of the take. */ until:number;
 /** The take's frames, every one after the point (the frame AT the point is the main timeline's, shared by both takes).
  * A frame's `event` indexes `events` here; -1: no event of the take yet (the main timeline's last before the point). */
 frames:PracticeFrame[];
 /** The take's events after the point, the cancelled goal among them. */ events:PracticeEvent[];
}
/** One rewind, as it went. */
export interface RewindRecord {
 /** The card. */ id:string;
 /** The side that played it (the side that conceded). */ side:Side;
 /** The rewind point, engine seconds: the main timeline is the second take from here. */ at:number;
 /** The cancelled goal's second. */ goalAt:number;
 /** How far the tape went back (s): POWERS.rewind.seconds, less when a floor stopped it. */ back:number;
 /** The goal that did not count, as the first take scored it (kind 'goal', side = the scoring side). */ goal:PracticeEvent;
 /** Who scored it (the credited scorer, practice-departures.ts creditedScorer), when anyone of theirs did. */ scorer?:string;
 /** The first take. */ take:RewindTake;
 /** The goal came again: the second take's move ended in their goal (its first stoppage after the point), at most
  * REWIND_AGAIN s after the cancelled goal's second. */
 again?:{time:number;event:number};
}
/** Thrown by a pass that was cut at a rewind (practice.ts), caught by playWithRewinds. */
export class RewindSignal {constructor(readonly point:RewindPoint,readonly record:Omit<RewindRecord,'again'>){}}

/** One pass's random streams. Every stream the match draws from is handed out through `stream`, and at each rewind
 * point every stream is re-salted once, in the order they were made (a pass with no point due draws exactly the plain
 * streams' numbers). */
export class Tape {
 private readonly streams:{cur:()=>number}[]=[];
 constructor(readonly points:readonly RewindPoint[]){}
 stream=(r:()=>number):(()=>number)=>{const s={cur:r};this.streams.push(s);return ()=>s.cur();};
 /** At the start of tick `tick`: the points whose frame tick is the one before it, in order; each re-salts every stream
  * from that stream's own next number, so the salt is a function of the match alone. */
 diverge(tick:number):RewindPoint[]{
  const due=this.points.filter(p=>p.tick===tick-1);
  for(const p of due){
   const k=this.points.indexOf(p);
   for(const s of this.streams){const seed=(Math.floor(s.cur()*4294967296)^REWIND_SALT^Math.imul(k+1,0x9e3779b9))>>>0;s.cur=rng(seed);}
  }
  return due;
 }
}

/** The move after the point: the first event that ends a phase of play (practice-departures.ts NEW_PHASE's stoppages). */
const ENDS=new Set(['goal','out','foul','offside','stoppage','half','end']);
/** Did the second take's move end in their goal again, as soon (REWIND_AGAIN)? */
function againOf(r:PracticeResult,rec:Omit<RewindRecord,'again'>):RewindRecord['again']{
 for(let i=0;i<r.events.length;i++){
  const e=r.events[i];if(e.time<=rec.at+1e-9||!ENDS.has(e.kind))continue;
  return e.kind==='goal'&&e.side===rec.goal.side&&e.time<=rec.goalAt+REWIND_AGAIN+1e-9?{time:e.time,event:i}:undefined;
 }
 return undefined;
}

/** Plays a match that holds a rewind card: pass after pass, each `play(points)` a whole match from kick-off with the
 * points decided so far, until one plays to full time. At most one pass per rewind card plus one. */
export function playWithRewinds(play:(points:readonly RewindPoint[])=>PracticeResult,cards:number):PracticeResult{
 const points:RewindPoint[]=[],records:Omit<RewindRecord,'again'>[]=[];
 for(;;){
  try{
   const r=play(points);
   if(records.length)r.rewinds=records.map(rec=>{const again=againOf(r,rec);return {...rec,...(again?{again}:{})};});
   return r;
  }catch(e){
   if(!(e instanceof RewindSignal))throw e;
   if(points.length>=cards)throw Error('A rewind card fired twice.');
   points.push(e.point);records.push(e.record);
  }
 }
}
