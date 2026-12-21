import {L,W,GH,HEIGHT} from './pitch.js';
import type {Vec} from './movement.js';

/**
 * Walls round the pitch (the friendly modes, 19 Dec: Inside the Jar; reusable for any arena with boards or glass).
 * Opt-in, per match: with no walls up (WALLS null, every match without a mode) none of this runs and nothing reads a
 * number here, so a plain match is byte-identical to one played before it existed.
 *
 * What a wall does:
 *  - **the ball comes back off it.** One place, the free ball's step (practice-flight.ts advanceFlight), which every
 *    forecast shares with the live ball: the men read a rebound exactly as it will happen, with no new read anywhere.
 *    A ball the play itself puts over a line (a carry, a touch running on, a deflection) is sent back the same way where
 *    the match decides an exit (practice.ts resolveExit), so no restart is ever given for a line with a wall on it.
 *  - **the goal mouths stay open.** A ball crossing an end line between the posts and under the bar is a goal as
 *    today; above the bar or outside the posts it meets the glass. The glass is taller than any ball flies.
 *  - **it keeps part of the ball's pace:** `keep` of the speed square to the glass, `slide` of the speed along it (a
 *    calm, dead-ish board, not a trampoline: a 20 m/s ball comes back at about 12).
 * The men never pass off the glass on purpose (that would add candidates to the searches they run most; the 19 Dec
 * critique, "drop passing off the glass on purpose"). Clearing into touch is re-priced where it is chosen
 * (practice-possession.ts), nothing is added.
 * Set and cleared around one whole match (practice.ts simulatePractice, try/finally): a match runs in one synchronous
 * call, so nothing else can see it set. Entering twice throws (a nested or overlapping match would be a bug).
 */
export interface Walls {
 /** Glass along both touchlines. */ touch:boolean;
 /** Glass along both end lines, the goal mouths open. */ ends:boolean;
 /** Share of the speed square to the glass that comes back. */ keep:number;
 /** Share of the speed along the glass that survives the knock. */ slide:number;
 /** (the Jar's settings, 20 Dec) how the men see glass angles: never at reading `from` or less, evenly up to every look at
  * `to` (practice-glass.ts glassSight). Absent: the Jar's own, from 3 to 8. */ sight?:Readonly<SightInput>;
}
/** (the owner, 20 Dec: "what if we moved how often they see it more? Reading 6 sees 50%") The vision curve for the Jar,
 * tried on the lab and in the dev demo: the reading at which a man never sees a glass angle, and the one at which he sees
 * it every look (each 0..12, from below to). */
export interface SightInput {from:number;to:number}
export const SIGHT_RANGE:readonly [number,number]=[0,12];
export function validateSight(value:unknown):SightInput{
 const s=value as SightInput,ok=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=SIGHT_RANGE[0]&&n<=SIGHT_RANGE[1];
 if(!s||typeof s!=='object'||!ok(s.from)||!ok(s.to)||s.from>=s.to||Object.keys(s).some(k=>k!=='from'&&k!=='to'))throw Error('Invalid sight.');
 return {from:s.from,to:s.to};
}
/** (Inside the Jar) What a missed shot costs in its loss price, against an ordinary miss: off the glass the ball came
 * back to the shooting side 347 times in 452 on the lab (MODES-SMARTER.md), and not every miss meets the glass. */
export const JAR_SHOT_MISS=.6;
/** Inside the Jar: glass on all four lines. */
export const JAR_WALLS:Readonly<Walls>=Object.freeze({touch:true,ends:true,keep:.6,slide:.85});
/** (the owner, 20 Dec: "does a faster ball bounce off the glass more?") A livelier or deader glass for the Jar, tried on
 * the lab and in the dev demo: how much of the speed square to the glass comes back (keep) and how much along it survives
 * (slide), each within GLASS_RANGE. Without it the Jar is JAR_WALLS. A faster ball comes back faster, always by the same
 * share. */
export interface GlassInput {keep:number;slide:number}
export const GLASS_RANGE:readonly [number,number]=[.3,1];
export function validateGlass(value:unknown):GlassInput{
 const g=value as GlassInput,ok=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=GLASS_RANGE[0]&&n<=GLASS_RANGE[1];
 if(!g||typeof g!=='object'||!ok(g.keep)||!ok(g.slide)||Object.keys(g).some(k=>k!=='keep'&&k!=='slide'))throw Error('Invalid glass.');
 return {keep:g.keep,slide:g.slide};
}
/** The Jar's walls with this glass and this vision curve (JAR_WALLS when neither is given). */
export const jarWalls=(glass?:GlassInput,sight?:SightInput):Readonly<Walls>=>glass||sight?Object.freeze({...JAR_WALLS,...(glass?{keep:glass.keep,slide:glass.slide}:{}),...(sight?{sight:Object.freeze({from:sight.from,to:sight.to})}:{})}):JAR_WALLS;

/** The walls of the match being played, or null (every match without a mode). Read in the ball's step. */
export let WALLS:Readonly<Walls>|null=null;
export function raiseWalls(walls:Readonly<Walls>):void{
 if(WALLS!==null)throw Error('Walls are already up: one match at a time.');
 WALLS=walls;
}
export function lowerWalls():void{WALLS=null;}

interface Ball extends Vec {z:number;vx:number;vy:number}
/** Did the step from (x0,y0,z0) to the ball's position cross an end line through the open goal mouth? The same test
 * the match uses to give a goal (practice.ts resolveExit: between the posts and under the bar where it crosses). */
function throughMouth(ball:Ball,x0:number,y0:number,z0:number,edge:number):boolean{
 const f=(edge-x0)/(ball.x-x0),y=y0+(ball.y-y0)*f,z=z0+(ball.z-z0)*f;
 return Math.abs(y)<GH&&z<HEIGHT;
}
/**
 * After one step from (x0,y0,z0): a ball that went through glass is mirrored back inside it, its speed square to the
 * glass turned round and cut to `keep`, along it cut to `slide`. Returns whether it touched glass. A ball already
 * beyond an end line before the step (inside a goal, or a forecast running on past one) is left alone.
 */
export function offTheGlass(ball:Ball,x0:number,y0:number,z0:number,walls:Readonly<Walls>):boolean{
 let hit=false;
 if(walls.ends){
  // end lines first, on the step as it came (the mouth test reads where it crossed)
  if(x0>=0&&ball.x<0&&!throughMouth(ball,x0,y0,z0,0)){ball.x=-ball.x;ball.vx=-ball.vx*walls.keep;ball.vy*=walls.slide;hit=true;}
  else if(x0<=L&&ball.x>L&&!throughMouth(ball,x0,y0,z0,L)){ball.x=2*L-ball.x;ball.vx=-ball.vx*walls.keep;ball.vy*=walls.slide;hit=true;}
 }
 if(walls.touch&&(ball.x>=0&&ball.x<=L||!walls.ends)){
  const edge=W/2;
  if(ball.y>edge){ball.y=2*edge-ball.y;ball.vy=-ball.vy*walls.keep;ball.vx*=walls.slide;hit=true;}
  else if(ball.y<-edge){ball.y=-2*edge-ball.y;ball.vy=-ball.vy*walls.keep;ball.vx*=walls.slide;hit=true;}
 }
 return hit;
}
/** Which line a crossing met: a wall (the ball comes back), or none (the crossing stands: a goal, or a line with no wall). */
export function wallAt(walls:Readonly<Walls>,exit:{endLine:boolean;y:number;z?:number},z:number):boolean{
 if(!exit.endLine)return walls.touch;
 if(!walls.ends)return false;
 return !(Math.abs(exit.y)<GH&&(exit.z??z)<HEIGHT);
}
/** A ball the play put over a line with a wall on it (resolveExit), sent back inside: mirrored across the line it
 * crossed, its speed square to it turned round and cut, as off the glass in flight. */
export function backOffWall(ball:Ball,exit:{endLine:boolean;x:number;y:number},walls:Readonly<Walls>):void{
 if(exit.endLine){const edge=exit.x<L/2?0:L;ball.x=2*edge-ball.x;ball.vx=-ball.vx*walls.keep;ball.vy*=walls.slide;}
 else {const edge=exit.y<0?-W/2:W/2;ball.y=2*edge-ball.y;ball.vy=-ball.vy*walls.keep;ball.vx*=walls.slide;}
 // a carry or a touch can put it over two lines at a corner: the second is sent back too
 if(ball.x<0||ball.x>L){const edge=ball.x<0?0:L;ball.x=2*edge-ball.x;ball.vx=-ball.vx*walls.keep;}
 if(Math.abs(ball.y)>W/2){const edge=ball.y<0?-W/2:W/2;ball.y=2*edge-ball.y;ball.vy=-ball.vy*walls.keep;}
}
