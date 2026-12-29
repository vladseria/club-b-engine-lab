import {L} from './pitch.js';
import type {Vec} from './movement.js';
import type {PracticePlayer} from './practice.js';

/**
 * The referee's book (22 Dec 2026; deliverables/ballers-referee-cards/DESIGN.md).
 *
 * Opt-in: the match input's `bookings` key. Absent, none of this runs. With it, each foul by a man on a man (a standing
 * tackle, a reception duel, a contest in the air) is written down with what the referee could see, and whether it earns
 * a yellow and why; the second yellow is a blue, which sends him off (practice-blue.ts). The book only reads and nothing is
 * drawn, so until the first blue (or an order on a booking) the football is the match without the key.
 *
 * The played cards (practice-cards.ts) are something else: here it is always "booking", never "card". The two can be in one
 * match (29 Dec). Where they meet:
 *  - No Whistle: no fouls, so no bookings, while it lasts. The Phantom Penalty's foul never happened: nobody is booked for it.
 *  - a man sent off loses what a card gave him while he is off, and has it again if its window is still open when he is back;
 *  - a keeper up front for a card is still the keeper: another man serves his blue, and he never counts as an outfielder;
 *  - Earthquake: a side a man short, or whole again, re-forms its halves at that stoppage;
 *  - The Tunnel: the man who comes on takes over a blue still waiting; with nobody to come on it never leaves a side under a
 *    keeper and BLUE_FLOOR men;
 *  - Not Over: a blue's clock runs on through the added minutes.
 */
export interface BookingInput {v:1;
 /** The lab's only (evidence/2026-12-22-blue-card): `force` sends these men off at the first stoppage from `at` (s) with no
  * foul, and the fouls' own blues stay on paper; `penalties`: every man who gives a penalty away is sent off for it; `seconds`: another length than BLUE_SECONDS. A match never carries it. */
 lab?:{force?:{side:0|1;player:string;at:number}[];penalties?:boolean;seconds?:number}}
/** What a `booking` event carries: the colour shown (the second yellow is the blue), the reason said next to it, every
 * reason that holds (strongest first) and his fouls so far. */
export interface BookingMark {colour:'yellow'|'blue';reason:BookingReason;reasons:BookingReason[];nth:number}
/** Why he is booked, strongest first: when several hold, the first is the one shown. However many hold, a foul is one yellow.
 *  - `hurt`: the foul injured the man (the owner, 23 Dec). Only a foul: a clean tackle that hurts somebody is no foul;
 *  - `break`: he stopped a man running at goal with at most one outfielder left to beat (never when it is a penalty);
 *  - `hard`: he came in too fast: his own run at the man, the two of them closing;
 *  - `again`: not his first foul of the match, whatever kind. */
export type BookingReason='hurt'|'break'|'hard'|'again';
/** The three places the engine gives a foul on a man. */
export type FoulKind='tackle'|'reception'|'air';

/** `hard` from this run of the fouler's own at the man (m/s), and only when the two close by HARD_CLOSING at least (the
 * owner, 22 Dec): no card for a man run into, nor for one running level with the man he trips. */
export const HARD_SPEED=3,HARD_CLOSING=1;
/** `break`: how fast he runs at their goal at least (m/s), how near it he is at most (m), and how many of their
 * outfielders may be nearer their goal line than he is (the man who fouled him counts if he is). */
export const BREAK={run:2,near:30,cover:1};
/** Yellows that make a blue. */
export const BLUE_AT=2;

/** What the referee sees of one foul. Speeds in m/s, distances in m. */
export interface FoulFacts {
 time:number;kind:FoulKind;fouler:string;victim:string;/** the fouler's side */side:0|1;penalty:boolean;
 /** the engine's own contact speed: a tackle's `closingSpeed` (the two men together), a reception duel's `closing` (his
  * run at the ball); a contest in the air has none, so the two men together, as in a tackle. */speed:number;
 /** the fouler's own part: his run towards the man he fouled (negative: moving away) */own:number;
 /** how fast the two men closed on each other (negative: drawing apart) */together:number;
 /** the fouled man's run at the goal he attacks */run:number;
 /** his distance from it */toGoal:number;
 /** the fouler's outfield team-mates, himself included, nearer their own goal line than he is */cover:number;
 /** the foul injured him (only when the match has injuries) */hurt?:boolean;
}
/** One foul in the book: the facts, what it earned, and the blue it would be. */
export interface BookingRecord extends FoulFacts {
 /** his fouls this match, this one included */nth:number;
 /** every reason that holds, strongest first; empty: not booked */reasons:BookingReason[];
 /** present on the yellow that would be a blue (his slate is clean after it) */blue?:true;
}

export function validateBookings(value:unknown):BookingInput{
 if(!value||typeof value!=='object'||Array.isArray(value)||(value as {v?:unknown}).v!==1)throw Error('bookings must be {v: 1}.');
 const lab=(value as {lab?:unknown}).lab;if(lab===undefined)return {v:1};
 const l=lab as NonNullable<BookingInput['lab']>;
 if(!l||typeof l!=='object'||l.seconds!==undefined&&!(Number.isFinite(l.seconds)&&l.seconds>=5&&l.seconds<=900)
  ||l.penalties!==undefined&&typeof l.penalties!=='boolean'
  ||l.force!==undefined&&(!Array.isArray(l.force)||!l.force.every(x=>x&&(x.side===0||x.side===1)&&typeof x.player==='string'&&Number.isFinite(x.at)&&x.at>=0)))throw Error('Invalid bookings.lab.');
 return {v:1,lab:structuredClone(l)};
}

const towards=(from:Vec,to:Vec,v:{vx:number;vy:number})=>{const x=to.x-from.x,y=to.y-from.y,d=Math.hypot(x,y)||1;return (v.vx*x+v.vy*y)/d;};
type Man=Pick<PracticePlayer,'id'|'side'|'role'|'x'|'y'|'vx'|'vy'>;

/** The facts of a foul as it is given, before the restart moves anyone. `speed`: the engine's contact speed, if it has one. */
export function foulFacts(at:{time:number;kind:FoulKind;penalty:boolean;speed?:number},fouler:Man,victim:Man,players:readonly Man[]):FoulFacts{
 const goal={x:fouler.side===0?0:L,y:0},line=(p:Vec)=>Math.abs(p.x-goal.x);
 const own=towards(fouler,victim,fouler),together=own+towards(victim,fouler,victim);
 return {time:at.time,kind:at.kind,fouler:fouler.id,victim:victim.id,side:fouler.side,penalty:at.penalty,
  speed:at.speed??Math.max(0,together),own,together,run:towards(victim,goal,victim),toGoal:Math.hypot(victim.x-goal.x,victim.y-goal.y),
  cover:players.filter(p=>p.side===fouler.side&&p.role!=='GK'&&line(p)<line(victim)).length};
}

/** Which reasons hold for a foul, from the foul alone. `nth`: his fouls this match, this one included. */
export function bookingReasons(f:FoulFacts,nth:number,hardSpeed=HARD_SPEED):BookingReason[]{
 const out:BookingReason[]=[];
 if(f.hurt)out.push('hurt');
 if(!f.penalty&&f.run>=BREAK.run&&f.toGoal<=BREAK.near&&f.cover<=BREAK.cover)out.push('break');
 if(f.own>=hardSpeed&&f.together>=HARD_CLOSING)out.push('hard');
 if(nth>1)out.push('again');
 return out;
}

/** Why, in the engine's words. */
export const REASON_TEXT:Record<BookingReason,string>={hurt:'și-a accidentat adversarul',break:'a oprit un atac promițător',hard:'a intrat prea tare',again:'a faultat din nou'};
/** A booked foul's event: its mark and its words. */
export function bookingSaid(r:BookingRecord,name:string):{mark:BookingMark;text:string}{
 const reason=r.reasons[0],why=REASON_TEXT[reason];
 return {mark:{colour:r.blue?'blue':'yellow',reason,reasons:[...r.reasons],nth:r.nth},
  text:r.blue?`Al doilea galben pentru ${name}: ${why}. Cartonaș albastru!`:`Cartonaș galben pentru ${name}: ${why}.`};
}

/** The book of one match. */
export class Bookings {
 readonly records:BookingRecord[]=[];
 private fouls=new Map<string,number>();
 private yellows=new Map<string,number>();
 private carded=new Set<string>();
 constructor(private hardSpeed=HARD_SPEED){}
 /** He has been booked in this match (it stays true after a blue). */
 booked(id:string):boolean{return this.carded.has(id);}
 foul(f:FoulFacts):BookingRecord{
  const nth=(this.fouls.get(f.fouler)??0)+1,reasons=bookingReasons(f,nth,this.hardSpeed);this.fouls.set(f.fouler,nth);
  const yellows=(this.yellows.get(f.fouler)??0)+(reasons.length?1:0),blue=yellows>=BLUE_AT;
  this.yellows.set(f.fouler,blue?0:yellows);
  if(reasons.length)this.carded.add(f.fouler);
  const record:BookingRecord={...f,nth,reasons,...(blue?{blue:true as const}:{})};this.records.push(record);return record;
 }
}
