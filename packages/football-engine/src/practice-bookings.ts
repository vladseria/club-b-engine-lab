import {L} from './pitch.js';
import type {Vec} from './movement.js';
import type {PracticePlayer} from './practice.js';

/**
 * The referee's book, step 1: ON PAPER ONLY (22 Dec 2026; deliverables/ballers-referee-cards/DESIGN.md).
 *
 * Opt-in: the match input's `bookings` key. Absent, none of this runs. With it, each foul by a man on a man (a standing
 * tackle, a reception duel, a contest in the air) is written down with what the referee could see, and whether it earns
 * a yellow and why; the second yellow is marked as the blue it would be. The book only reads: nobody leaves, nobody
 * plays differently and nothing is drawn, so the football is the match without the key.
 *
 * Friendlies' cards (practice-cards.ts) are something else: here it is always "booking", never "card".
 */
export interface BookingInput {v:1}
/** Why he is booked, strongest first: when several hold, the first is the one shown.
 *  - `break`: he stopped a man running at goal with at most one outfielder left to beat (never when it is a penalty);
 *  - `hard`: he came in too fast;
 *  - `again`: not his first foul of the match, whatever kind. */
export type BookingReason='break'|'hard'|'again';
/** The three places the engine gives a foul on a man. */
export type FoulKind='tackle'|'reception'|'air';

/** `hard` from this closing speed at the contact (m/s): the engine's own line for a rushed challenge
 * (practice-challenge.ts `rushed`). */
export const HARD_SPEED=3;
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
}
/** One foul in the book: the facts, what it earned, and the blue it would be. */
export interface BookingRecord extends FoulFacts {
 /** his fouls this match, this one included */nth:number;
 /** every reason that holds, strongest first; empty: not booked */reasons:BookingReason[];
 /** present on the yellow that would be a blue (his slate is clean after it) */blue?:true;
}

export function validateBookings(value:unknown):BookingInput{
 if(!value||typeof value!=='object'||Array.isArray(value)||(value as {v?:unknown}).v!==1)throw Error('bookings must be {v: 1}.');
 return {v:1};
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
 if(!f.penalty&&f.run>=BREAK.run&&f.toGoal<=BREAK.near&&f.cover<=BREAK.cover)out.push('break');
 if(f.speed>hardSpeed)out.push('hard');
 if(nth>1)out.push('again');
 return out;
}

/** The book of one match. It writes; it never answers the football. */
export class Bookings {
 readonly records:BookingRecord[]=[];
 private fouls=new Map<string,number>();
 private yellows=new Map<string,number>();
 constructor(private hardSpeed=HARD_SPEED){}
 foul(f:FoulFacts):void{
  const nth=(this.fouls.get(f.fouler)??0)+1,reasons=bookingReasons(f,nth,this.hardSpeed);this.fouls.set(f.fouler,nth);
  const yellows=(this.yellows.get(f.fouler)??0)+(reasons.length?1:0),blue=yellows>=BLUE_AT;
  this.yellows.set(f.fouler,blue?0:yellows);
  this.records.push({...f,nth,reasons,...(blue?{blue:true as const}:{})});
 }
}
