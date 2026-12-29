import {clamp} from './model.js';
import type {Fixture,Side} from './model.js';
import type {Vec} from './movement.js';
import {L,BOX_DEPTH} from './pitch.js';
import type {PracticePlayer} from './practice.js';
import {forwardRank} from './practice-headcount.js';

/**
 * Star traits (29 Dec 2026). A trait is only a number here (t1 to t11): this file reaches every browser, so what a trait is
 * called and whose it is stay out of it, comments included.
 *
 * A star has one thing no ordinary man can reach, whatever his skills. The magic is in him: nobody else's skills, habits,
 * legs or judgement are ever touched. The others see him where he really is and answer with their own reads.
 *
 * Opt-in: the match input's `stars` key, matches only, `{side, player, trait}` with the squad id (a man on the bench may be
 * named: his trait works from the moment he comes on). Absent or empty, none of this runs and the match is byte-identical.
 * No trait here draws a random number.
 */
export type TraitId='t8'|'t11';
export const TRAITS:readonly TraitId[]=['t8','t11'];
export interface StarInput {side:Side;player:string;trait:TraitId}
/** What the result carries. `clients` (t8): the men he has had, and from which second. */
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

// ---- t8: one man of theirs is his ---------------------------------------------------------------------------------------------------
/** What he does (the lab moves these: setTraitLab). `top`/`acceleration`: how much quicker than his man he is, only
 * while he is on him; `onBall`: also when his man has the ball. `gap`: how far off him he stands (m); `lead`: how far ahead he
 * has already read him (s). `far`/`near`: which side of his man, the share of the turn from the ball's side (0: in the pass) to
 * the goal's (1), far from our goal and close to it. `cut`: a pass being prepared for his man, he is on its line this far short
 * of him (m; 0: he doesn't). `client`: whom he takes: their most dangerous man, their most forward one, or whoever is his in
 * the ordinary marking. `always`: he stays by him while his own side has the ball too (possession changes about ninety times a
 * match, and without it he spent most of the first seconds of each on his way), goal-side, `slack` m further off him for every
 * metre the man is past SLACK_FROM m from our goal. `cost`: while he is on him, running costs him at most this share of his own top
 * pace. `restarts`: he goes to him at a throw and a goal kick too; `deep`: he follows him even where nobody would mark him (well
 * behind the ball, far from our goal). */
export const T8={top:1.04,acceleration:1.12,onBall:true,gap:.9,lead:.15,far:.8,near:1,cut:1.1,client:'danger' as 'danger'|'front'|'own',always:true,slack:.3,cost:.45,restarts:true,deep:false};
export const T8_TURN={from:9,to:20},SLACK_FROM=26;
/** t11: his energy never drops. `reserve`: his short sprint reserve doesn't either (the lab). */
export const T11={reserve:false};
/** (measurement only, never in a match the app plays) other values for one match; returns what puts them back. */
export function setTraitLab(o:{t8?:Partial<typeof T8>;t11?:Partial<typeof T11>}):()=>void{
 const was=[{...T8},{...T11}] as const;Object.assign(T8,o.t8);Object.assign(T11,o.t11);
 return ()=>{Object.assign(T8,was[0]);Object.assign(T11,was[1]);};
}

/** Their most dangerous outfielder on the pitch: the man he takes. */
export function shadowMan(players:readonly PracticePlayer[],side:Side):PracticePlayer|undefined{
 const worth=(p:PracticePlayer)=>.4*p.skills.pace+.2*p.skills.control+.15*p.skills.finishing+.05*p.skills.strength+1.5*(p.traits.dribble??0);
 const front=(p:PracticePlayer)=>T8.client==='front'?forwardRank(p.role):0;
 return players.filter(p=>p.side!==side&&p.role!=='GK').sort((a,b)=>front(b)-front(a)||worth(b)-worth(a)||a.id.localeCompare(b.id))[0];
}
/** Where he stands: on his man, between him and the ball first, turning goal-side as the man nears our goal. */
export function shadowSpot(q:Vec,man:Vec&{vx:number;vy:number},ball:Vec,goal:Vec):Vec{
 const m={x:man.x+man.vx*T8.lead,y:man.y+man.vy*T8.lead};
 const toBall=Math.atan2(ball.y-m.y,ball.x-m.x),toGoal=Math.atan2(goal.y-m.y,goal.x-m.x);
 let turn=Math.atan2(Math.sin(toGoal-toBall),Math.cos(toGoal-toBall));
 // the ball on one side of his man and the goal on the other: he goes round the side he is already on
 if(Math.abs(turn)>2.6){const now=Math.atan2(q.y-m.y,q.x-m.x),mine=Math.atan2(Math.sin(now-toBall),Math.cos(now-toBall));if(mine*turn<0)turn+=turn<0?2*Math.PI:-2*Math.PI;}
 const d=Math.hypot(goal.x-m.x,goal.y-m.y),k=T8.near+(T8.far-T8.near)*clamp((d-T8_TURN.from)/(T8_TURN.to-T8_TURN.from),0,1);
 const a=toBall+turn*k;
 return {x:m.x+Math.cos(a)*T8.gap,y:m.y+Math.sin(a)*T8.gap};
}
/** His own side has the ball: by his man, on the way from him to our goal. */
export function shadowRest(man:Vec&{vx:number;vy:number},goal:Vec):Vec{
 const m={x:man.x+man.vx*T8.lead,y:man.y+man.vy*T8.lead},d=Math.hypot(goal.x-m.x,goal.y-m.y)||1,gap=Math.min(d*.5,1.5+T8.slack*Math.max(0,d-SLACK_FROM));
 return {x:m.x+(goal.x-m.x)/d*gap,y:m.y+(goal.y-m.y)/d*gap};
}
/** A throw or a goal kick is being set up: by his man, outside the distance the Laws ask for. */
export function shadowSetUp(r:{kind:string;side:Side;spot:Vec},side:Side,man:Vec&{vx:number;vy:number},goal:Vec):Vec{
 const a=shadowRest(man,goal),mine=r.side===side;
 if(r.kind==='throw'&&!mine){const d=Math.hypot(a.x-r.spot.x,a.y-r.spot.y)||1;if(d<2.6)return {x:r.spot.x+(a.x-r.spot.x)/d*2.6,y:r.spot.y+(a.y-r.spot.y)/d*2.6};}
 if(r.kind==='goalKick'&&!mine)return {x:r.side===0?Math.max(a.x,BOX_DEPTH+.6):Math.min(a.x,L-BOX_DEPTH-.6),y:a.y};
 return a;
}
/** A pass is being prepared for his man, to be met at `meet`: he is already on its line, just short of it. */
export function shadowCut(meet:Vec,ball:Vec):Vec{
 const d=Math.hypot(ball.x-meet.x,ball.y-meet.y)||1,k=Math.min(T8.cut,d*.5)/d;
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
 /** Who shadows whom now (he -> his man). He keeps his man while the man is on the pitch, then takes the next. */
 shadows(players:readonly PracticePlayer[],time:number):ReadonlyMap<string,string>|undefined{
  let out:Map<string,string>|undefined;
  for(const p of players){
   if(p.role==='GK'||!this.is(p.id,'t8'))continue;
   if(T8.client==='own'){(out??=new Map()).set(p.id,'*');continue;}
   const had=this.client.get(p.id);let man=had?players.find(q=>q.id===had):undefined;
   if(!man){
    man=shadowMan(players,p.side);if(!man)continue;
    this.client.set(p.id,man.id);
    const r=this.records.find(r=>`${r.side}:${r.player}`===p.id)!;(r.clients??=[]).push({player:man.id,from:time});
   }
   (out??=new Map()).set(p.id,man.id);
  }
  return out;
 }
 private readonly on=new Set<string>();
 /** He is on his man this tick, at his man's legs. */
 carry(id:string,on:boolean):void{if(on)this.on.add(id);else this.on.delete(id);}
 carried(id:string):boolean{return this.on.has(id);}
 /** His man, if he has one. */
 clientOf(id:string):string|undefined{return this.client.get(id);}
}
