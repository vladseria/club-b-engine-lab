import type {Fixture,Lane,Player,Role,Side,Tactics} from './model.js';
import type {SwitchTrigger} from './practice-switch.js';

/**
 * Headcount windows (the 16 Dec trial, evidence/2026-12-16-headcount/HEADCOUNT.md; the owner's "3 more players join in
 * for 1 minute"). Opt-in, matches only: with no `headcount` key (or an empty list) none of this code runs and the match is
 * byte-identical to one played before it existed.
 *
 * The capability: a side fields a different number of men for a window.
 *  - `join`: `count` bench outfielders come on as EXTRA men in extra slots (a role and a lane each, `slots` or the base
 *    formation's EXTRA_SLOTS), numbered 6, 7, 8 after the five. They come on at a stoppage and go off at the first
 *    stoppage from the window's close; then they are on the bench again (their energy as they left it), so a later
 *    substitution may still bring one on.
 *  - `leave`: `count` outfielders on the pitch go off (`men` first, else the side's forward-most) and come back at the
 *    first stoppage from the close, to the same slot. Never the keeper. Left without a centre-back, the side's
 *    forward-most outfielder covers the leaver's role and lane for the window and goes back to his own at the return.
 * When, in the change of plan's words (practice-switch.ts switchDue: a score state, a margin, half-time or `always`, plus
 * a not-before second on the clock the match shows): checked at stoppages only, never at the opening kickoff, fired at
 * the first stoppage where it holds, at most once. A side holds one window at a time (a second waits).
 * While a side's window is open its substitution orders, planned changes and change of plan wait (they are checked again
 * at later stoppages); an injury's forced change still happens, and an extra man who is hurt simply goes off.
 * Every change happens at a stoppage, inside startRestart, as a substitution does: the frame is a cut and carries the
 * lineup, so a replay never interpolates across a different count.
 * No dice: nothing here is drawn. A future rule that needs them gets its own stream (rng(seed ^ salt ^ HEADCOUNT_SALT), as
 * practice-injuries.ts does), never one of the match's own streams.
 */
export interface HeadcountInput {id:string;side:Side;change:'join'|'leave';
 /** How many men come on (join: 1-3) or go off (leave: 1-3). */ count:number;
 /** join: bench men by preference (squad ids, not starters); leave: men by preference (squad ids). Optional. */ men?:string[];
 /** join: each extra man's role and lane, in order (default EXTRA_SLOTS of the side's formation at the fire). */ slots?:[Role,Lane][];
 trigger:SwitchTrigger;
 /** Optional earliest second, on the clock the match shows. */ notBefore?:number;
 /** The window's length, match seconds; it closes at the first stoppage from then (or at full time). */ seconds:number}
/** One window as it went: `from` when it opened (a stoppage), `due` when it was due to close, `until` when it closed (the
 * first stoppage from `due`; absent when full time came first), `men` the practice ids who came on or went off. */
export interface HeadcountRecord {id:string;side:Side;change:'join'|'leave';status:'waiting'|'open'|'closed';from?:number;due?:number;until?:number;men?:string[]}
/** What a `headcount` event carries: which window, which way, and whether its man is now on the pitch (`on`: a joiner
 * coming on or a leaver coming back) or off it. */
export interface HeadcountMark {id:string;change:'join'|'leave';on:boolean}

export const HEADCOUNT_MAX=3;
/** Where extra men play, by the side's formation: the k-th extra takes the k-th slot. Roles the five-a-side shapes leave
 * empty, so nobody stands on a team-mate's spot: in 1-2-1 a central midfielder and two inside forwards; in 2-2 a striker
 * and two inside midfielders. */
export const EXTRA_SLOTS:Partial<Record<Tactics['formation'],[Role,Lane][]>>={
 '1-2-1':[['CM',0],['AM',-1],['AM',1]],
 '2-2':[['ST',0],['CM',-1],['CM',1]],
 '2-1-1':[['AM',-1],['AM',1],['DM',0]],
};
const FALLBACK:[Role,Lane][]=[['CM',0],['AM',-1],['AM',1]];
const ROLES:Role[]=['CB','FB','DM','CM','AM','W','ST'];
/** Who goes off first when nobody is named: the forward-most role (a side down a man gives up its striker first). */
const FORWARD:Record<string,number>={ST:7,AM:6,W:5,CM:4,DM:3,FB:2,CB:1,GK:0};
export const forwardRank=(role:string)=>FORWARD[role]??0;

const ID=/^[A-Za-z0-9_.:@+-]{1,64}$/;
/** Throws on an invalid list; returns a normalized deep copy. */
export function validateHeadcount(value:unknown,fixture:Fixture):HeadcountInput[]{
 if(!Array.isArray(value))throw Error('Headcount windows must be a list.');
 const ids=new Set<string>();
 return value.map((raw):HeadcountInput=>{
  if(!raw||typeof raw!=='object')throw Error('Invalid headcount window.');
  const o=raw as Record<string,unknown>,t=o.trigger as Record<string,unknown>|undefined;
  if(typeof o.id!=='string'||!ID.test(o.id)||ids.has(o.id))throw Error('Each headcount window needs a distinct id.');
  ids.add(o.id);
  if(o.side!==0&&o.side!==1)throw Error('A headcount window needs side 0 or 1.');
  if(o.change!=='join'&&o.change!=='leave')throw Error('A headcount window is a join or a leave.');
  if(!Number.isInteger(o.count)||(o.count as number)<1||(o.count as number)>HEADCOUNT_MAX)throw Error(`A headcount window moves 1 to ${HEADCOUNT_MAX} men.`);
  const team=fixture.teams[o.side];
  let men:string[]|undefined;
  if(o.men!==undefined){
   if(!Array.isArray(o.men)||o.men.length>13||new Set(o.men).size!==o.men.length||!o.men.every(id=>typeof id==='string'&&team.squad.some(p=>p.id===id)))throw Error('Headcount men must be distinct squad ids.');
   if(o.change==='join'&&o.men.some(id=>team.lineup.includes(id as string)))throw Error('A starter cannot join as an extra man.');
   men=[...o.men as string[]];
  }
  let slots:[Role,Lane][]|undefined;
  if(o.slots!==undefined){
   if(o.change!=='join'||!Array.isArray(o.slots)||o.slots.length<(o.count as number)||o.slots.length>HEADCOUNT_MAX||!o.slots.every(s=>Array.isArray(s)&&ROLES.includes(s[0])&&[-1,0,1].includes(s[1])))throw Error('Extra slots are [role, lane] pairs, one per man, never a keeper.');
   slots=o.slots.map(s=>[s[0],s[1]] as [Role,Lane]);
  }
  if(!t||typeof t!=='object')throw Error('A headcount window needs a trigger.');
  let trigger:SwitchTrigger;
  if(t.kind==='score'&&['losing','drawing','winning'].includes(t.state as string))trigger={kind:'score',state:t.state as 'losing'|'drawing'|'winning'};
  else if(t.kind==='margin'&&Number.isInteger(t.atLeast)&&(t.atLeast as number)>=1&&(t.atLeast as number)<=20&&['up','down'].includes(t.direction as string))trigger={kind:'margin',atLeast:t.atLeast as number,direction:t.direction as 'up'|'down'};
  else if(t.kind==='half')trigger={kind:'half'};
  else if(t.kind==='always')trigger={kind:'always'};
  else throw Error('Invalid headcount trigger.');
  if(o.notBefore!==undefined&&(typeof o.notBefore!=='number'||!Number.isFinite(o.notBefore)||o.notBefore<0||o.notBefore>5400))throw Error('notBefore is a match second between 0 and 5400.');
  if(typeof o.seconds!=='number'||!Number.isFinite(o.seconds)||o.seconds<5||o.seconds>5400)throw Error('A headcount window lasts 5 to 5400 match seconds.');
  return {id:o.id,side:o.side,change:o.change,count:o.count as number,...(men?{men}:{}),...(slots?{slots}:{}),trigger,...(o.notBefore!==undefined?{notBefore:o.notBefore as number}:{}),seconds:o.seconds};
 });
}

/** The men a join brings on: bench outfielders (never a keeper) who are not on the pitch, have not gone off for good and
 * are not off in a window; the named ones first, then the rest in squad order. Fewer when the bench is short. */
export function pickJoiners(w:HeadcountInput,team:{squad:readonly Player[];lineup:readonly string[]},taken:(id:string)=>boolean):Player[]{
 const ok=(p:Player)=>p.roles[0]!=='GK'&&!taken(`${w.side}:${p.id}`);
 const named=(w.men??[]).map(id=>team.squad.find(p=>p.id===id)!).filter(ok);
 const rest=team.squad.filter(p=>ok(p)&&!named.includes(p));
 return [...named,...rest].slice(0,w.count);
}
/** The k-th extra man's role and lane. */
export function extraSlot(w:HeadcountInput,formation:Tactics['formation'],k:number):[Role,Lane]{
 return w.slots?.[k]??(EXTRA_SLOTS[formation]??FALLBACK)[k]??FALLBACK[k%FALLBACK.length];
}
interface Man {id:string;side:Side;role:string;number:number}
/** The men a leave takes off: outfielders on the pitch who can go (`free`: not an extra, not lying hurt), the named
 * ones first, then the forward-most (by role, the higher slot number first). Fewer when not enough can. */
export function pickLeavers<P extends Man>(w:HeadcountInput,side:readonly P[],free:(p:P)=>boolean):P[]{
 const can=side.filter(p=>p.role!=='GK'&&free(p));
 const named=(w.men??[]).map(id=>can.find(p=>p.id===`${w.side}:${id}`)).filter((p):p is P=>!!p);
 const rest=can.filter(p=>!named.includes(p)).sort((a,b)=>forwardRank(b.role)-forwardRank(a.role)||b.number-a.number);
 return [...named,...rest].slice(0,w.count);
}
/** Left without a centre-back, the forward-most outfielder left covers the first leaver who was one. */
export function coverFor<P extends Man>(left:readonly P[],gone:readonly P[]):{man:P;as:P}|null{
 const back=gone.find(p=>p.role==='CB');
 if(!back||left.some(p=>p.role==='CB'))return null;
 const man=left.filter(p=>p.role!=='GK').sort((a,b)=>forwardRank(b.role)-forwardRank(a.role)||b.number-a.number)[0];
 return man?{man,as:back}:null;
}

type Open={input:HeadcountInput;record:HeadcountRecord;due:number;
 /** join: the extra men's practice ids; leave: each man off with where he stood in the order, his slot, and a cover. */
 extras:string[];off:{man:unknown;index:number}[];cover:{id:string;number:number;role:string;lane:number}|null};

/** The windows of one match: those waiting, those open, and every window as it went (`records`). */
export class Headcount {
 readonly records:HeadcountRecord[];
 private open:Open[]=[];
 constructor(private readonly inputs:readonly HeadcountInput[]){this.records=inputs.map(w=>({id:w.id,side:w.side,change:w.change,status:'waiting'}));}
 /** A window is open on this side: its substitutions and change of plan wait. */
 busy(side:Side):boolean{return this.open.some(o=>o.input.side===side);}
 /** He is an extra man on the pitch now. */
 extra(id:string):boolean{return this.open.some(o=>o.extras.includes(id));}
 /** He is off the pitch in a window now (he comes back). */
 away(id:string):boolean{return this.open.some(o=>o.off.some(x=>(x.man as {id:string}).id===id));}
 /** The men off in a window on this side now (never a substitute). */
 awayMen<P>(side:Side):P[]{return this.open.filter(o=>o.input.side===side).flatMap(o=>o.off.map(x=>x.man as P));}
 /** At a stoppage: the open windows due to close (time at or past their close), removed from the open list. */
 closing(time:number):Open[]{
  const due=this.open.filter(o=>time>=o.due-1e-9);
  if(due.length)this.open=this.open.filter(o=>!due.includes(o));
  for(const o of due)Object.assign(o.record,{status:'closed',until:time});
  return due;
 }
 /** At a stoppage: every waiting window whose side holds none and whose trigger holds opens now (list order). */
 opening(time:number,holds:(w:HeadcountInput)=>boolean):Open[]{
  const out:Open[]=[];
  this.inputs.forEach((input,i)=>{
   const record=this.records[i];
   if(record.status!=='waiting'||this.busy(input.side)||!holds(input))return;
   Object.assign(record,{status:'open',from:time,due:time+input.seconds});
   const o:Open={input,record,due:time+input.seconds,extras:[],off:[],cover:null};
   this.open.push(o);out.push(o);
  });
  return out;
 }
 /** An extra man who went off early (hurt): his window carries on without him. Returns his window. */
 drop(id:string):Open|undefined{const o=this.open.find(o=>o.extras.includes(id));if(o)o.extras=o.extras.filter(x=>x!==id);return o;}
 /** A window that moved nobody (an empty bench, nobody who can go off) closes as it opens. */
 abort(o:Open,time:number):void{this.open=this.open.filter(x=>x!==o);Object.assign(o.record,{status:'closed',until:time});}
}
export type HeadcountWindow=Open;
