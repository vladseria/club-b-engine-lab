/** (lane-read study, 20 Dec 2026, lab only: evidence/2026-12-20-lane-read/LANE-READ.md) The opt-in `laneRead` key: the
 * ground-pass lane read (practice-passing.ts groundPassRisk) calibrated to what this engine's defenders really achieve.
 * Raised by simulatePractice for exactly one match and lowered in `finally`; absent (every match the app plays) it is null
 * and every read is the engine's as it was, to the last bit.
 *
 * Today's read gives each opponent his reach margin m (metres: how far past the ball's path his legs take him by the time
 * the ball is there, plus the catch margin of 1.1 m, minus his gap to it) and prices him on a ramp, m / 2: none at m = 0
 * (his reach falls 1.1 m short of the path), certain at m = 2 (it goes 0.9 m past), the kick at its worst opponent. Measured on 60,190 league passes (run 2), an opponent was first to the ball in
 * the lane 5% of the time at m -0.5..0, 14-17% at 0..0.5, 31-34% at 0.5..1, about 40% at 1..1.5 and less beyond (the
 * receiver wins the late races): a defender who can get there gets there well under half the time (the defence sends one
 * man; once sent he is first about half the time), and a man near the path is a small chance, not none. The calibrated
 * read keeps the same margin and prices it on that measured curve, each opponent's risk the larger of his reach term and
 * his body term, the kick at the chance that ANY of them gets there (1 - the product of the chances none does).
 *   reach term = cap / (1 + exp(-(m - mid) / width))       (keepers: capGK, midGK, widthGK)
 *   body term  = capBody x clamp((bodyFar - b) / (bodyFar - 1), 0, 1), b = his body gap over its limit (today's body read)
 * `{}` is the study's curve; a lab arm may set any part. `combine: 'max'` keeps today's worst-opponent rule. `shape: 'capped'`
 * keeps today's ramps (reach m / 2, body 1 - b) and only puts the measured ceilings on them (cap, capGK, capBody): the
 * pessimism alone taken out, the low end left as it is. */
export interface LaneReadInput {cap?:number;mid?:number;width?:number;capGK?:number;midGK?:number;widthGK?:number;capBody?:number;bodyFar?:number;combine?:'union'|'max';shape?:'curve'|'capped'}
export interface LaneRead {cap:number;mid:number;width:number;capGK:number;midGK:number;widthGK:number;capBody:number;bodyFar:number;combine:'union'|'max';shape:'curve'|'capped'}
/** The study's curve (fitted on run 2's strike-time margins: evidence/2026-12-20-lane-read/fit.mjs CAL). */
export const LANE_READ_CURVE:LaneRead={cap:.44,mid:.45,width:.33,capGK:.55,midGK:.6,widthGK:.5,capBody:.36,bodyFar:1.6,combine:'union',shape:'curve'};
export let LANE_READ:LaneRead|null=null;
const NUMBERS=['cap','mid','width','capGK','midGK','widthGK','capBody','bodyFar'] as const;
export function validateLaneRead(x:unknown):LaneRead{
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('laneRead must be an object.');
 const o=x as Record<string,unknown>,r:LaneRead={...LANE_READ_CURVE};
 for(const k of Object.keys(o)){
  if(k==='shape'){if(o.shape!=='curve'&&o.shape!=='capped')throw Error('laneRead.shape must be curve or capped.');r.shape=o.shape;continue;}
  if(k==='combine'){if(o.combine!=='union'&&o.combine!=='max')throw Error('laneRead.combine must be union or max.');r.combine=o.combine;continue;}
  if(!(NUMBERS as readonly string[]).includes(k))throw Error(`Unknown laneRead part ${k}.`);
  const v=o[k];if(!(typeof v==='number'&&Number.isFinite(v)&&v>=-5&&v<=5))throw Error(`laneRead.${k} must be a number from -5 to 5.`);
  (r as unknown as Record<string,number>)[k]=v;
 }
 if(r.width<=0||r.widthGK<=0||r.bodyFar<=1||r.cap<0||r.cap>1||r.capGK<0||r.capGK>1||r.capBody<0||r.capBody>1)throw Error('laneRead: widths above 0, bodyFar above 1, caps 0 to 1.');
 return r;
}
export function raiseLaneRead(r:LaneRead){LANE_READ=r;}
export function lowerLaneRead(){LANE_READ=null;}
/** One opponent's calibrated risk from his best reach margin (m) and smallest body gap over its limit (b). */
export function calibratedOpponent(c:LaneRead,margin:number,body:number,keeper:boolean):number{
 if(c.shape==='capped'){const reach=Math.min(keeper?c.capGK:c.cap,Math.max(0,margin/2)),b=Math.min(c.capBody,Math.max(0,1-body));return reach>b?reach:b;}
 const reach=keeper?c.capGK/(1+Math.exp(-(margin-c.midGK)/c.widthGK)):c.cap/(1+Math.exp(-(margin-c.mid)/c.width));
 const b=c.capBody*Math.min(1,Math.max(0,(c.bodyFar-body)/(c.bodyFar-1)));
 return reach>b?reach:b;
}
