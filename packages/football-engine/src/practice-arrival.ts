import {clamp} from './model.js';
import type {PracticePlayer} from './practice.js';
import type {Vec} from './movement.js';
import {WORLD} from './world.js';
import {SPLIT,FAR,reachable} from './practice-split.js';
/** Hot-path aliases (engine as data W9b): world reads used inside this file's functions, read once at load. */
const MOTION_ARRIVAL_REACH=WORLD.motion.arrival.reach.v;
const MOTION_ARRIVAL_RUN_SHARE=WORLD.motion.arrival.runShare.v;

// arrivalTime on its own, so a small pure module (practice-shape, and through it
// the plan board) can read it without loading the defending decisions.
const distance=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
const unit=(x:number,y:number)=>{const d=Math.hypot(x,y)||1;return {x:x/d,y:y/d};};
/** Travel with the player's existing momentum, acceleration and tired pace. */
/** `reach`: how near counts as there (the league fix's caught read asks for a challenge's reach; every other caller leaves
 * it at MOTION_ARRIVAL_REACH). */
export function arrivalTime(p:PracticePlayer,point:Vec,reach=MOTION_ARRIVAL_REACH):number{
 const gap=Math.max(0,distance(p,point)-reach),u=unit(point.x-p.x,point.y-p.y);
 const speed=p.pace*MOTION_ARRIVAL_RUN_SHARE,v=clamp(p.vx*u.x+p.vy*u.y,-speed,speed),a=p.acceleration;
 const accelerate=(speed-v)/a,covered=v*accelerate+.5*a*accelerate*accelerate;
 const t=gap<=covered?(-v+Math.sqrt(v*v+2*a*gap))/a:accelerate+(gap-covered)/speed;
 // (the pitch split, practice-split.ts; a card) a point past his line is out of his reach, for every read
 return SPLIT!==null&&!reachable(SPLIT,p.id,point.x)?t+FAR:t;
}
