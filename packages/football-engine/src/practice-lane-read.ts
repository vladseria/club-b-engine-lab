/** (lane-read study, 20 Dec 2026, lab only: evidence/2026-12-20-lane-read/LANE-READ.md) The opt-in `laneRead` key: a
 * lane read calibrated to how defenders really go for a pass. Raised by simulatePractice for exactly one match and
 * lowered in `finally`; absent (every match the app plays) it is null and every read is the engine's as it was, to the
 * last bit. Lab arms may set its parts one by one; `{}` is the study's calibrated read. */
export interface LaneReadInput {
 /** How long after the strike a defender starts for the ball in the read (s). */
 react?:number;
 /** Only a man free to go (not marking someone other than the man the pass is for) is read as going for it; a busy man
  * still counts by his body in the ball's path. */
 free?:boolean;
}
export interface LaneRead {react:number;free:boolean}
/** The study's calibrated read (filled in from the measurement; LANE-READ.md section 3). */
export const LANE_READ_DEFAULT:LaneRead={react:.22,free:false};
export let LANE_READ:LaneRead|null=null;
export function validateLaneRead(x:unknown):LaneRead{
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('laneRead must be an object.');
 const o=x as Record<string,unknown>;
 for(const k of Object.keys(o))if(!['react','free'].includes(k))throw Error(`Unknown laneRead part ${k}.`);
 if(o.react!==undefined&&!(typeof o.react==='number'&&Number.isFinite(o.react)&&o.react>=0&&o.react<=1.5))throw Error('laneRead.react must be 0 to 1.5 s.');
 if(o.free!==undefined&&typeof o.free!=='boolean')throw Error('laneRead.free must be true or false.');
 return {react:(o.react as number|undefined)??LANE_READ_DEFAULT.react,free:(o.free as boolean|undefined)??LANE_READ_DEFAULT.free};
}
export function raiseLaneRead(r:LaneRead){LANE_READ=r;}
export function lowerLaneRead(){LANE_READ=null;}
