import {clamp} from './model.js';
import type {Fixture,Side} from './model.js';
import type {Vec} from './movement.js';
import {L,BOX_DEPTH} from './pitch.js';
import type {PracticePlayer} from './practice.js';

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
export type TraitId='t1'|'t2'|'t3'|'t4'|'t5'|'t6'|'t7'|'t8'|'t9'|'t10'|'t11';
export const TRAITS:readonly TraitId[]=['t1','t2','t3','t4','t5','t6','t7','t8','t9','t10','t11'];
/** `mark` (t8 only): the squad id of the man of theirs he is told to follow; absent, he picks for himself. */
export interface StarInput {side:Side;player:string;trait:TraitId;mark?:string}
/** What the result carries. `clients` (t8): the men he has had, and from which second. */
export interface StarRecord {side:Side;player:string;trait:TraitId;mark?:string;clients?:{player:string;from:number}[]}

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
  if(o.mark===undefined)return {side:o.side,player:o.player,trait:o.trait};
  if(o.trait!=='t8')throw Error('Only a t8 is told whom to follow.');
  if(typeof o.mark!=='string'||!fixture.teams[o.side===0?1:0].squad.some(p=>p.id===o.mark))throw Error('The man he is told to follow must be in their squad.');
  return {side:o.side,player:o.player,trait:o.trait,mark:o.mark};
 });
}

// ---- t1: from far out ---------------------------------------------------------------------------------------------
/** He shoots from up to `far` m, beyond where anyone looks at goal. From FROM m out (fully FADE m further) his strike is `pace` times as
 * hard and strays `error` of what it would, and he reads a clear sight of goal there as worth at least `worth` (less what the keeper covers).
 * The keeper is late to it by `late` s and `short` m: it is on him before he has seen it. He still dives.
 * It takes it out of him: not again for `rest` s, and until then he leaves the long ones alone (`ready`). */
export const T1={far:26,pace:2,error:.2,worth:.5,late:.05,short:.15,rest:150};
export const T1_FROM=10,T1_FADE=2;
export const t1At=(p:{star?:TraitId;ready?:boolean},distance:number):number=>p.star==='t1'&&p.ready&&distance<=T1.far+1?clamp((distance-T1_FROM)/T1_FADE,0,1):0;
/** The sight of goal he goes by, and his team-mates for him (`open`: anybody's from there). Only what they choose on: the chance stored with a
 * shot stays an ordinary man's from that place. */
export function shotSight(p:{star?:TraitId;ready?:boolean;free?:boolean},distance:number,open:number,covered:number):number{
 if(p.free)return open*T2.worth;
 if(p.star==='t7')return open*(1+t7At(p,distance)*(T7.worth-1));
 return p.star==='t1'?Math.max(open,t1At(p,distance)*T1.worth*(1-covered*.75)):open;
}
/** How much harder than his foot he strikes a shot from this far (1 for everybody else). */
export const shotPower=(p:{star?:TraitId;ready?:boolean},distance:number):number=>{if(p.star!=='t1'&&p.star!=='t7')return 1;const a=t1At(p,distance),b=t7At(p,distance);return 1+a*(T1.pace-1)+b*(T7.pace-1);};
// ---- t2: the first man --------------------------------------------------------------------------------------------
/** Each time he gets the ball he is `ready` for one man: that man buys his fake `fool` of the time, and a tackle by him has `tackle` of its
 * odds. The man is off balance for `out` s and he is gone: for `run` s, while he has the ball, `away` times his own pace and nobody near slows
 * him. In those seconds (`free`) his next ball goes where he means it: a pass or a shot strays `stray` of what it would, a shot may be meant for
 * `post` m from the post, and he trusts it (a sight of goal reads `worth` times as good, a long pass is no risk of his own making). A man in the
 * way still blocks it, a keeper still saves it. After that he is an ordinary good dribbler until he gets the ball again. */
export const T2={fool:.92,tackle:.2,out:1.3,run:2.5,away:1.1,stray:.05,post:.2,worth:1.8};
// ---- t3: a keeper -------------------------------------------------------------------------------------------------
/** He reacts `react` s sooner, his hands reach `reach` m further, and he throws himself at a shot `dive` times as hard. The
 * shooter sees him for what he is (keeperReach is the shooter's read of him too), so he is shot at with better chances only. */
export const T3={react:.1,reach:.5,dive:1.5};
const NO_GIFT={react:0,reach:0,dive:1};
/** A keeper's quicker hands: a t3's, or an earned trait's while it holds (practice-earned.ts e5, on his form); of the two the stronger. */
export const keeperGift=(p:{star?:TraitId;form?:{gift?:typeof NO_GIFT}}):typeof NO_GIFT=>p.star==='t3'?T3:p.form?.gift??NO_GIFT;
/** A trait's quickening of his legs (`by`), when an earned trait already quickens them (`form.boost`): of the two the stronger counts. */
export const overBoost=(by:number,boost:number|undefined):number=>boost===undefined?by:Math.max(1,by/boost);
// ---- t4: his first metres -----------------------------------------------------------------------------------------
/** Setting off from a jog or slower, for his first `metres` he is `top` as fast and gets there `acceleration` as quickly. It costs
 * him what `cost` of his own top pace would, and no breath: it is there again the next time. */
export const T4={metres:10,top:1.13,acceleration:1.4,cost:.6};
export const T4_FADE=3,T4_SLOW=2.5;
// ---- t5: their pass -----------------------------------------------------------------------------------------------
/** A pass being prepared, by anyone, to anyone: `early` s before it is struck he is already on his way to the first place on its line he can
 * be at in time, if that is within `range` m, on legs that much quicker than his own (`top`, `acceleration`) for that step only. The
 * passer sees him come, as he sees anyone, and may change his mind. */
export const T5={early:.3,range:7,top:1.5,acceleration:2};
/** His step into a pass: the first point of its line he reaches before the ball (null: none). `lead`: the time until it is struck. */
export function stepIn(p:Vec&{vx:number;vy:number;pace:number;acceleration:number},from:Vec,to:Vec,speed:number,lead:number):Vec|null{
 const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy);if(len<3)return null;const ux=dx/len,uy=dy/len,v=p.pace*T5.top,a=p.acceleration*T5.acceleration;
 for(let s=1.5;s<=len+.5;s+=.5){
  const at={x:from.x+ux*s,y:from.y+uy*s},d=Math.max(0,Math.hypot(at.x-p.x,at.y-p.y)-.6);if(d>T5.range)continue;
  const run=v*v/(2*a),t=d<=run?Math.sqrt(2*d/a):v/a+(d-run)/v;
  if(t<=lead+s/Math.max(4,speed))return at;
 }
 return null;
}
// ---- t6: with the ball ---------------------------------------------------------------------------------------------
/** Taking a man on he is simply better than anyone: the fake works `fool` more often (never past `most`), a tackle on him has `tackle` of its
 * odds, and he does it at speed: `fake` of his pace through the fake, `burst` through the exit, and with the ball at his feet he runs as
 * in the open whoever is near (`carry`, a share of his pace). A man he sells is off balance for `out` s. How many he beats is up to the match. */
export const T6={fool:.25,most:.9,tackle:.55,fake:.6,burst:1.08,carry:.97,out:1.1};
// ---- t7: near goal ------------------------------------------------------------------------------------------------
/** Within `near` m of the goal (fading out over the next FADE m) his shot goes where he means it (`error` of his striking error), nearer the
 * post than anyone aims (`post`, m from it), `pace` times as hard, and a man on him spoils `hurry` of what he would. Team-mates know
 * it: a chance of his there reads `worth` times as good. */
export const T7={near:6.5,error:.05,post:.22,pace:1.5,hurry:0,worth:1.4};
export const T7_FADE=1.5;
export const t7At=(p:{star?:TraitId},distance:number):number=>p.star==='t7'?clamp((T7.near+T7_FADE-distance)/T7_FADE,0,1):0;
// ---- t9: his tackle ------------------------------------------------------------------------------------------------
/** He goes in from `reach` times as far as anyone, sooner (`nerve`, off what he waits for), and closes the man on the ball `legs` as quickly.
 * When he goes in and reaches the ball he wins it `win` more often, the ball comes to his feet, he is up and away with it (no lunge to
 * recover from), and the man is on the floor for `down` s. Whether it was a foul is the referee's, as for anyone. */
export const T9={reach:1.4,nerve:.1,legs:1.12,win:.2,down:2};
// ---- t10: his side is losing --------------------------------------------------------------------------------------
/** While his side is behind he is in a state (practice-states.ts `t10`): every skill x `skill`, his legs, his strike, what he dares, and
 * he doesn't tire. It ends when they are level. */
export const T10={skill:1.25,top:1.07,acceleration:1.15,strike:1.08,dare:1.2};
// ---- t8: one man of theirs is his ---------------------------------------------------------------------------------------------------
/** One man of theirs is his, all match: where that man goes he goes, whoever has the ball, and even where nobody would mark him
 * (possession changes about ninety times a match: a marker who only comes to his man when it is lost spends the first seconds
 * of each on his way). What it costs his side is theirs to live with: he is no outlet, and he leaves his place.
 *  - `top`/`acceleration`: on his man he is this much quicker than him, whatever his own legs; `cost`: and that running costs
 *    him at most this share of his own top pace;
 *  - `gap`: how far off him he stands (m); `lead`: how far ahead he has already read him (s); `far`/`near`: which side of him,
 *    the share of the turn from the ball's side (0: in the pass) to the goal's (1), far from our goal and close to it;
 *  - `cut`: a pass being prepared for his man, he is on its line, this far short of him (m);
 *  - `slack`: his own side on the ball, he stays goal-side of him, this much further off (m) for every metre the man is past
 *    SLACK_FROM m from our goal. */
export const T8={top:1.04,acceleration:1.12,cost:.45,gap:.9,lead:.15,far:.5,near:.9,cut:1.1,slack:.3};
export const T8_TURN={from:9,to:20},SLACK_FROM=26;
// ---- t11: he doesn't tire -------------------------------------------------------------------------------------
/** His energy never drops, and a sprint takes `breath` of what it takes anyone (his short reserve, practice-match reserveBalance),
 * which comes back as much faster: he goes again while the others are still getting theirs. */
export const T11={breath:.25};
export function breathe(was:number,now:number):number{return now<was?was+(now-was)*T11.breath:Math.min(1,was+(now-was)/Math.max(.05,T11.breath));}
/** (measurement only, never in a match the app plays) other values for one match; returns what puts them back. */
export function setTraitLab(o:Partial<Record<TraitId,Record<string,number>>>):()=>void{
 const all:Record<string,Record<string,number>>={t1:T1,t2:T2,t3:T3,t4:T4,t5:T5,t6:T6,t9:T9,t7:T7,t8:T8,t10:T10,t11:T11},was=Object.entries(all).map(([k,v])=>[k,{...v}] as const);
 for(const [k,v] of Object.entries(o)){for(const f of Object.keys(v))if(!(f in all[k]))throw Error(`${k}.${f}`);Object.assign(all[k],v);}
 return ()=>{for(const [k,v] of was)Object.assign(all[k],v);};
}

/** Their most dangerous outfielder on the pitch: the man he takes. */
export function shadowMan(players:readonly PracticePlayer[],side:Side):PracticePlayer|undefined{
 const worth=(p:PracticePlayer)=>.4*p.skills.pace+.2*p.skills.control+.15*p.skills.finishing+.05*p.skills.strength+1.5*(p.traits.dribble??0);
 return players.filter(p=>p.side!==side&&p.role!=='GK').sort((a,b)=>worth(b)-worth(a)||a.id.localeCompare(b.id))[0];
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
 /** The man each was told to follow, by the engine's ids. */
 private readonly told=new Map<string,string>();
 constructor(list:readonly StarInput[]){
  this.records=list.map(s=>({...s}));
  for(const s of list){this.by.set(`${s.side}:${s.player}`,s.trait);if(s.mark!==undefined)this.told.set(`${s.side}:${s.player}`,`${s.side===0?1:0}:${s.mark}`);}
 }
 is(id:string,trait:TraitId):boolean{return this.by.get(id)===trait;}
 of(id:string):TraitId|undefined{return this.by.get(id);}
 /** Who shadows whom now (he -> his man). He keeps his man while the man is on the pitch, then takes the next. The man he
  * was told to follow comes first whenever he is on the pitch and not in goal: until he comes on, while he sits out and once he is off, he picks for
  * himself as ever. */
 shadows(players:readonly PracticePlayer[],time:number):ReadonlyMap<string,string>|undefined{
  let out:Map<string,string>|undefined;
  for(const p of players){
   if(p.role==='GK'||!this.is(p.id,'t8'))continue;
   const had=this.client.get(p.id),told=this.told.get(p.id);let man=told!==undefined?players.find(q=>q.id===told&&q.role!=='GK'):undefined;
   man??=had?players.find(q=>q.id===had):undefined;
   if(!man||man.id!==had){
    man??=shadowMan(players,p.side);if(!man)continue;
    this.client.set(p.id,man.id);
    const r=this.records.find(r=>`${r.side}:${r.player}`===p.id)!;(r.clients??=[]).push({player:man.id,from:time});
   }
   (out??=new Map()).set(p.id,man.id);
  }
  return out;
 }
 /** (t5) the pass he is stepping into: where, and until when. */
 readonly step=new Map<string,{at:Vec;until:number}>();
 /** (t1) when he last let one go. */
 readonly shot=new Map<string,number>();
 /** (t2) until when he is away from the man he beat. */
 readonly free=new Map<string,number>();
 /** (t4) how far each has run since he was last at a jog. */
 private readonly run=new Map<string,number>();
 /** (t4) what is left of his burst, 0 to 1, after a tick at `speed` lasting `step` s. */
 burst(id:string,speed:number,step:number):number{const d=speed<T4_SLOW?0:(this.run.get(id)??0)+speed*step;this.run.set(id,d);return clamp((T4.metres+T4_FADE-d)/T4_FADE,0,1);}
 private readonly on=new Map<string,number>();
 /** This tick his trait carries him (t8 on his man, t4 in his burst): running costs him at most this share of his own top pace (0: no more). */
 carry(id:string,cost:number):void{this.on.set(id,cost);}
 carried(id:string):number{return this.on.get(id)??0;}
 /** His man, if he has one. */
 clientOf(id:string):string|undefined{return this.client.get(id);}
}
