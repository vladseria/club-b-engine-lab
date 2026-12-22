import {L} from './pitch.js';
import type {Side} from './model.js';
import type {Vec} from './movement.js';
import {forwardRank} from './practice-headcount.js';

/**
 * The pitch split along halfway (a card spike, 22 Dec 2026: The Scissors, "an earthquake at about 10:00 splits the pitch
 * along halfway, and from then to full time no man crosses halfway"; evidence/2026-12-22-scissors-spike/FINDINGS.md).
 * Opt-in, per match: with no split raised (SPLIT null, every match without the card, and every match with it until the
 * quake) none of this runs and nothing reads a number here, so a match is byte-identical to one played before it.
 *
 * What it does, once raised: every man has a ZONE, one half of the pitch (engine x from 0 to L/2, or from L/2 to L). The
 * ball crosses freely; a man never does.
 *  - **He knows it.** The one arrival read every decision shares (practice-arrival.ts arrivalTime) prices a point past
 *    his line as out of reach (FAR seconds more), and the flight meeting (practice-flight.ts findMeeting) never offers
 *    him a meeting there. So nobody plans a run, a reception, an interception or a press across halfway: passes go to the
 *    man who can get there, and a defender does not count himself on a lane he cannot reach.
 *  - **His body keeps it.** Wherever his job sends him (practice.ts, the movement step), his aim is held inside his half
 *    (AIM_IN m short of the line) and, after he steps, his position is too (on the line at most). A carrier's routes stop
 *    short of it (practice-carry.ts).
 *  - **Walking to his half.** A man the rule puts in the other half from where he stands (the roles rule, a rebalance
 *    after a Survival leave) walks there: until he is in, he may only move towards it, and once in he is held.
 * Set and cleared inside one whole match (practice.ts: raised at the quake, lowered by simulatePractice's finally): a
 * match runs in one synchronous call, so nothing else can see it set. Raising twice throws.
 */
export type SplitRule='stand'|'roles';
export const SPLIT_RULES:readonly SplitRule[]=['stand','roles'];
export interface Zone {lo:number;hi:number}
/** `longShots` (the spike's third arm): a man held in his home half may try a shot from up to his line (practice.ts
 * practiceOptions, LONG_SHOT_DEPTH), priced like any shot. */
export interface Split {zones:Map<string,Zone>;rule:SplitRule;longShots?:boolean}
/** (longShots) how far from his own goal line, at least, a man held in his home half considers a shot (m; the line is at
 * 24, so within 4 m of it: 24 to 28 m from the goal he shoots at). */
export const LONG_SHOT_DEPTH=20;
/** The split of the match being played, or null. */
export let SPLIT:Split|null=null;
export function raiseSplit(split:Split):void{
 if(SPLIT!==null)throw Error('The pitch is already split: one match at a time.');
 SPLIT=split;
}
export function lowerSplit():void{SPLIT=null;}

/** Seconds added to a man's arrival at a point past his line: out of reach for every read, still ordered by distance. */
export const FAR=60;
/** How far past his line a point still counts as his (a foot over it, as at a contact). */
export const REACH_OVER=.4;
/** How far short of the line his aim is held, so a body steering at it stops on his side. */
export const AIM_IN=.5;
export const HOME:Zone=Object.freeze({lo:0,hi:L/2}),AWAY:Zone=Object.freeze({lo:L/2,hi:L});
/** The half a side defends (engine x: side 0 defends x = 0, as practice.ts world()). */
export const homeOf=(side:Side):Zone=>side===0?HOME:AWAY;
export const farOf=(side:Side):Zone=>side===0?AWAY:HOME;
export const halfAt=(x:number):Zone=>x<L/2?HOME:AWAY;

/** Is the point his to reach (his half, a foot over the line)? True for a man with no zone. */
export function reachable(split:Split,id:string,x:number):boolean{
 const z=split.zones.get(id);
 return !z||x>=z.lo-REACH_OVER&&x<=z.hi+REACH_OVER;
}
/** His aim held inside his half, AIM_IN m short of the line (the line only: a point inside is left alone). */
export function aimInside(split:Split,id:string,aim:Vec,margin=AIM_IN):Vec{
 const z=split.zones.get(id);if(!z)return aim;
 const lo=z.lo>0?z.lo+margin:z.lo,hi=z.hi<L?z.hi-margin:z.hi;
 return aim.x<lo?{x:lo,y:aim.y}:aim.x>hi?{x:hi,y:aim.y}:aim;
}
/** After a step from `was`: his x held in his half, or, while he is still walking to it, no further from it than he
 * was. Returns whether it held him (his speed out of his half is then taken off). */
export function holdBody(split:Split,p:{id:string;x:number;vx:number},wasX:number):boolean{
 const z=split.zones.get(p.id);if(!z)return false;
 const lo=Math.min(z.lo,wasX),hi=Math.max(z.hi,wasX);
 if(p.x<lo){p.x=lo;if(p.vx<0)p.vx=0;return true;}
 if(p.x>hi){p.x=hi;if(p.vx>0)p.vx=0;return true;}
 return false;
}
export const inside=(split:Split,p:{id:string;x:number})=>{const z=split.zones.get(p.id);return !z||p.x>=z.lo-1e-9&&p.x<=z.hi+1e-9;};

interface Man {id:string;side:Side;role:string;x:number}
/** How attacking a man is, for the roles rule: his role first (practice-headcount.ts forwardRank), then how far up the
 * pitch he stands. */
const attacking=(p:Man)=>forwardRank(p.role)*1000+(p.side===0?p.x:L-p.x);
/** How many of a side's outfielders play in the far half under the roles rule: half, rounded up (4: two and two; 3: two
 * up; 2: one each; 1: he goes up and the keeper keeps the home half alone). */
export const farCount=(n:number)=>Math.ceil(n/2);
/**
 * Every man's half, at the quake.
 *  - `stand` (A): the half he is standing in (a keeper always his own half; a man on the line, the half the side
 *    defends).
 *  - `roles` (B): the keeper and the most defensive outfielders keep the home half, the farCount most attacking go up.
 */
export function assignZones(men:readonly Man[],rule:SplitRule):Map<string,Zone>{
 const zones=new Map<string,Zone>();
 for(const side of [0,1] as const){
  const own=men.filter(p=>p.side===side),out=own.filter(p=>p.role!=='GK');
  for(const k of own.filter(p=>p.role==='GK'))zones.set(k.id,homeOf(side));
  if(rule==='stand'){for(const p of out)zones.set(p.id,p.x===L/2?homeOf(side):halfAt(p.x));continue;}
  const order=out.slice().sort((a,b)=>attacking(b)-attacking(a)||a.id.localeCompare(b.id)),up=farCount(out.length);
  order.forEach((p,i)=>zones.set(p.id,i<up?farOf(side):homeOf(side)));
 }
 return zones;
}
/**
 * (the roles rule, after a Survival leave) A side whose split no longer matches farCount re-forms at the kick-off: the
 * most attacking home man goes up, or the most defensive man up comes home, one at a time, so as few as possible walk.
 * Returns the men who changed half.
 */
export function rebalance(split:Split,men:readonly Man[]):string[]{
 const moved:string[]=[];
 for(const side of [0,1] as const){
  const out=men.filter(p=>p.side===side&&p.role!=='GK'),far=farOf(side),want=farCount(out.length);
  const up=()=>out.filter(p=>split.zones.get(p.id)===far);
  while(up().length<want){const p=out.filter(p=>split.zones.get(p.id)!==far).sort((a,b)=>attacking(b)-attacking(a)||a.id.localeCompare(b.id))[0];if(!p)break;split.zones.set(p.id,far);moved.push(p.id);}
  while(up().length>want){const p=up().sort((a,b)=>attacking(a)-attacking(b)||a.id.localeCompare(b.id))[0];split.zones.set(p.id,homeOf(side));moved.push(p.id);}
 }
 return moved;
}
/** What the split looked like: per side, how many outfielders in each half (home, far). */
export function splitCounts(split:Split,men:readonly Man[]):[[number,number],[number,number]]{
 const c:[[number,number],[number,number]]=[[0,0],[0,0]];
 for(const p of men)if(p.role!=='GK'){const z=split.zones.get(p.id);if(z)c[p.side][z===homeOf(p.side)?0:1]++;}
 return c;
}
