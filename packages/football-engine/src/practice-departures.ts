import type {Side} from './model.js';

/**
 * A man leaves the pitch for good (the friendly modes, 19 Dec: Survival, "whoever scores leaves the pitch"; reusable for
 * any later rule that sends a man off and does not replace him). Opt-in, per match: with no book (every match without
 * a mode that uses it) none of this runs.
 *
 * Built on the headcount trial's machinery (practice-headcount.ts, evidence/2026-12-16-headcount): the side's list of
 * men on the pitch simply gets shorter, at a stoppage, inside startRestart, as a substitution or a headcount leave does,
 * so the frame is a cut that carries the lineup and a replay never interpolates across a different count. The same
 * cover rule applies (left without a centre-back, the side's forward-most outfielder takes the leaver's role and lane),
 * and the same `headcount` event marks it (a leave, `forGood`).
 * Unlike a headcount window nothing waits on it: the side's substitution orders, planned changes and change of plan go
 * on (an order naming him lapses: he has gone off, so he is in `gone`, and nobody can bring him back as a substitute
 * either). A change of plan that moves men to new slots needs all five and is skipped as it is today.
 *
 * The rule a leave is asked under is the caller's (`ask`); whether he can go is decided at the stoppage (`settle`):
 *  - never a keeper;
 *  - never the last `floor` outfielders on his side (Survival keeps one);
 *  - never a man already off (hurt and changed at the same stoppage).
 * No dice: nothing here is drawn.
 */
export type DepartureReason='scored';
/** One leave as it went. `goal`: the match second of the goal that asked it; `at`: the stoppage he went off at;
 * `status`: waiting for the stoppage, gone, or kept on (`why`: a keeper, the side's last outfielder, already off). */
export interface DepartureRecord {player:string;side:Side;reason:DepartureReason;goal:number;status:'waiting'|'gone'|'kept';at?:number;why?:'keeper'|'floor'|'off'}
/** What the `headcount` event of a leave for good carries (practice-headcount.ts HeadcountMark, plus `forGood`). */
export interface DepartureMark {id:string;change:'leave';on:false;forGood:true;reason:DepartureReason}

/** After a change of plan moved a side that is a man or more short: if its new shape has a centre-back slot that
 * nobody took and nobody on the side is a centre-back, its forward-most outfielder takes that slot (role, lane and
 * slot), the headcount cover rule applied to the new shape. Returns him, or null when nothing needed covering.
 * `forward`: the headcount's forward rank (practice-headcount.ts forwardRank). */
export function coverEmptyBack<P extends {role:string;lane:number;number:number}>(men:P[],shape:readonly (readonly [string,number])[],forward:(role:string)=>number):P|null{
 if(men.some(p=>p.role==='CB'))return null;
 const slot=shape.findIndex(([role],i)=>role==='CB'&&!men.some(p=>p.number===i+1));
 if(slot<0)return null;
 const man=men.filter(p=>p.role!=='GK').sort((a,b)=>forward(b.role)-forward(a.role)||b.number-a.number)[0];
 if(!man)return null;
 const [role,lane]=shape[slot];man.role=role;man.lane=lane;man.number=slot+1;
 return man;
}

/** Survival: whoever scores leaves; keepers never; each side keeps at least this many outfielders. */
export const SURVIVAL_FLOOR=1;

export class Departures {
 readonly records:DepartureRecord[]=[];
 constructor(readonly floor:number){}
 /** A rule asks for this man to leave (at the next stoppage that makes changes). */
 ask(player:string,side:Side,reason:DepartureReason,time:number):void{this.records.push({player,side,reason,goal:time,status:'waiting'});}
 /** At a stoppage: every waiting leave, in the order asked, decided against the men on the pitch now. `leave` takes him
  * off (the caller's own removal); it is called only for those who go. */
 settle<P extends {id:string;side:Side;role:string}>(time:number,onPitch:()=>readonly P[],leave:(p:P,r:DepartureRecord)=>void):DepartureRecord[]{
  const due=this.records.filter(r=>r.status==='waiting');
  for(const r of due){
   const men=onPitch(),p=men.find(q=>q.id===r.player);
   if(!p){Object.assign(r,{status:'kept',why:'off'});continue;}
   if(p.role==='GK'){Object.assign(r,{status:'kept',why:'keeper'});continue;}
   if(men.filter(q=>q.side===r.side&&q.role!=='GK').length<=this.floor){Object.assign(r,{status:'kept',why:'floor'});continue;}
   Object.assign(r,{status:'gone',at:time});leave(p,r);
  }
  return due;
 }
}
