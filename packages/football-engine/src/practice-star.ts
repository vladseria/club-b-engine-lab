import {clamp} from './model.js';
import type {Fixture,Side} from './model.js';
import type {Vec} from './movement.js';
import type {PracticePlayer} from './practice.js';
import {forwardRank} from './practice-headcount.js';

/**
 * Star traits (29 Dec 2026; deliverables/ballers-transfers/STARS.md, evidence/2026-12-29-star-traits/FINDINGS.md).
 *
 * A star has one thing no ordinary man can reach, whatever his skills. The magic is in him: nobody else's skills, habits,
 * legs or judgement are ever touched. The others see him where he really is and answer with their own reads.
 *
 * Opt-in: the match input's `stars` key, matches only, `{side, player, trait}` with the squad id (a man on the bench may be
 * named: his trait works from the moment he comes on). Absent or empty, none of this runs and the match is byte-identical.
 * No trait here draws a random number.
 */
export type TraitId='second-lungs'|'audited';
export const TRAITS:readonly TraitId[]=['second-lungs','audited'];
export interface StarInput {side:Side;player:string;trait:TraitId}
/** What the result carries. `client` (audited): the men he has had, and from which second. */
export interface StarRecord {side:Side;player:string;trait:TraitId;clients?:{player:string;from:number}[]}

const ID=/^[A-Za-z0-9_.:@+-]{1,64}$/;
/** Throws on an invalid list; returns a normalized deep copy. */
export function validateStars(value:unknown,fixture:Pick<Fixture,'teams'>):StarInput[]{
 if(!Array.isArray(value)||value.length>10)throw Error('Stars must be a list of at most 10.');
 const seen=new Set<string>();
 return value.map((raw):StarInput=>{
  const o=raw as StarInput;
  if(!o||typeof o!=='object'||o.side!==0&&o.side!==1||typeof o.player!=='string'||!ID.test(o.player))throw Error('A star needs a side and a player.');
  if(!TRAITS.includes(o.trait))throw Error('Unknown star trait.');
  if(!fixture.teams[o.side].squad.some(p=>p.id===o.player))throw Error('A star must be in his squad.');
  const key=`${o.side}:${o.player}`;if(seen.has(key))throw Error('One trait a man.');seen.add(key);
  return {side:o.side,player:o.player,trait:o.trait};
 });
}

// ---- Audited ---------------------------------------------------------------------------------------------------
/** What an auditor does (the lab moves these: setTraitLab). `top`/`acceleration`: how much quicker than his man he is, only
 * while he is on him; `onBall`: also when his man has the ball. `gap`: how far off him he stands (m); `lead`: how far ahead he
 * has already read him (s). `far`/`near`: which side of his man, the share of the turn from the ball's side (0: in the pass) to
 * the goal's (1), far from our goal and close to it. `cut`: a pass being prepared for his man, he is on its line this far short
 * of him (m; 0: he doesn't). `client`: whom he takes: their most dangerous man, their most forward one, or whoever is his in
 * the ordinary marking. */
export const AUDIT={top:1.04,acceleration:1.12,onBall:true,gap:.9,lead:.15,far:.2,near:.5,cut:1.1,client:'danger' as 'danger'|'front'|'own'};
export const AUDIT_TURN={from:9,to:20};
/** Second Lungs: his energy never drops. `reserve`: his short sprint reserve doesn't either (the lab). */
export const LUNGS={reserve:false};
/** (measurement only, never in a match the app plays) other values for one match; returns what puts them back. */
export function setTraitLab(o:{audit?:Partial<typeof AUDIT>;lungs?:Partial<typeof LUNGS>}):()=>void{
 const was=[{...AUDIT},{...LUNGS}] as const;Object.assign(AUDIT,o.audit);Object.assign(LUNGS,o.lungs);
 return ()=>{Object.assign(AUDIT,was[0]);Object.assign(LUNGS,was[1]);};
}

/** Their most dangerous outfielder on the pitch: the man he takes. */
export function auditClient(players:readonly PracticePlayer[],side:Side):PracticePlayer|undefined{
 const worth=(p:PracticePlayer)=>.4*p.skills.pace+.2*p.skills.control+.15*p.skills.finishing+.05*p.skills.strength+1.5*(p.traits.dribble??0);
 const front=(p:PracticePlayer)=>AUDIT.client==='front'?forwardRank(p.role):0;
 return players.filter(p=>p.side!==side&&p.role!=='GK').sort((a,b)=>front(b)-front(a)||worth(b)-worth(a)||a.id.localeCompare(b.id))[0];
}
/** Where he stands: on his man, between him and the ball first, turning goal-side as the man nears our goal. */
export function auditSpot(q:Vec,man:Vec&{vx:number;vy:number},ball:Vec,goal:Vec):Vec{
 const m={x:man.x+man.vx*AUDIT.lead,y:man.y+man.vy*AUDIT.lead};
 const toBall=Math.atan2(ball.y-m.y,ball.x-m.x),toGoal=Math.atan2(goal.y-m.y,goal.x-m.x);
 let turn=Math.atan2(Math.sin(toGoal-toBall),Math.cos(toGoal-toBall));
 // the ball on one side of his man and the goal on the other: he goes round the side he is already on
 if(Math.abs(turn)>2.6){const now=Math.atan2(q.y-m.y,q.x-m.x),mine=Math.atan2(Math.sin(now-toBall),Math.cos(now-toBall));if(mine*turn<0)turn+=turn<0?2*Math.PI:-2*Math.PI;}
 const d=Math.hypot(goal.x-m.x,goal.y-m.y),k=AUDIT.near+(AUDIT.far-AUDIT.near)*clamp((d-AUDIT_TURN.from)/(AUDIT_TURN.to-AUDIT_TURN.from),0,1);
 const a=toBall+turn*k;
 return {x:m.x+Math.cos(a)*AUDIT.gap,y:m.y+Math.sin(a)*AUDIT.gap};
}
/** A pass is being prepared for his man, to be met at `meet`: he is already on its line, just short of it. */
export function auditCut(meet:Vec,ball:Vec):Vec{
 const d=Math.hypot(ball.x-meet.x,ball.y-meet.y)||1,k=Math.min(AUDIT.cut,d*.5)/d;
 return {x:meet.x+(ball.x-meet.x)*k,y:meet.y+(ball.y-meet.y)*k};
}

/** The stars of one match, by the engine's player id. */
export class Stars {
 readonly records:StarRecord[];
 private readonly by=new Map<string,TraitId>();
 private readonly client=new Map<string,string>();
 constructor(list:readonly StarInput[]){
  this.records=list.map(s=>({...s}));
  for(const s of list)this.by.set(`${s.side}:${s.player}`,s.trait);
 }
 is(id:string,trait:TraitId):boolean{return this.by.get(id)===trait;}
 /** Who audits whom now (auditor -> his man). He keeps his man while the man is on the pitch, then takes the next. */
 audits(players:readonly PracticePlayer[],time:number):ReadonlyMap<string,string>|undefined{
  let out:Map<string,string>|undefined;
  for(const p of players){
   if(p.role==='GK'||!this.is(p.id,'audited'))continue;
   if(AUDIT.client==='own'){(out??=new Map()).set(p.id,'*');continue;}
   const had=this.client.get(p.id);let man=had?players.find(q=>q.id===had):undefined;
   if(!man){
    man=auditClient(players,p.side);if(!man)continue;
    this.client.set(p.id,man.id);
    const r=this.records.find(r=>`${r.side}:${r.player}`===p.id)!;(r.clients??=[]).push({player:man.id,from:time});
   }
   (out??=new Map()).set(p.id,man.id);
  }
  return out;
 }
 /** His man, if he has one. */
 clientOf(id:string):string|undefined{return this.client.get(id);}
}
