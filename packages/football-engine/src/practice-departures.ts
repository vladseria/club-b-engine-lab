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
/** What the `headcount` event of a leave for good carries (practice-headcount.ts HeadcountMark, plus `forGood`). `on`
 * false: he went off. `on` true with `stays`: the rule asked, and he stays on (a keeper, or his side's last outfielder),
 * said at the same stoppage so a screen can tell why a scorer is still there. */
export interface DepartureMark {id:string;change:'leave';on:boolean;forGood:true;reason:DepartureReason;stays?:'keeper'|'floor'}

/** The events that start a new phase of play: after one, a shot no longer owns a goal (lib/ballers/incidents.ts
 * NEW_PHASE, the same list). A save or a block does not end a shot: a parry or a deflection that still goes in is the
 * shooter's. */
export const NEW_PHASE:ReadonlySet<string>=new Set(['pass','receive','clearance','turnover','tackle','restart','out','shot','foul','offside','goal','feint','beat']);
interface GoalEvent {time:number;kind:string;side?:Side;actor?:string;shot?:{aim:{y:number}}}
/** Who scored the goal at `events[goalAt]`, by the rule every screen names him by (lib/ballers/incidents.ts creditGoal;
 * football's rule, DECISIONS Q4.5), read from the engine's own events exactly as the app reads the replay's: walking back
 * from the goal, no further than 5 s and never past a new phase, the scoring side's last shot ON TARGET (its aim within
 * the goal's half-width, in whole centimetres as the replay keeps it) owns the goal: its shooter, or a team-mate of his
 * who turned it in last. With no such shot, a last touch by the conceding side is an own goal (null: nobody on the
 * scoring side scored it), otherwise the last touch scored. `side` the scoring side, `last` the last touch's id. */
export function creditedScorer(events:readonly GoalEvent[],goalAt:number,side:Side,last:string|undefined,sideOf:(id:string)=>Side|undefined):string|null{
 const ms=(t:number)=>Math.round(t*1000),goal=ms(events[goalAt].time);
 for(let i=goalAt-1;i>=0;i--){
  const e=events[i];
  if(goal-ms(e.time)>5000)break;
  if(e.kind==='shot'){
   if(e.side===side&&e.actor!==undefined&&(!e.shot||Math.abs(Math.round(e.shot.aim.y*100))<=250)){
    if(last!==undefined&&last!==e.actor&&sideOf(last)===side)return last;
    return e.actor;
   }
   break;
  }
  if(NEW_PHASE.has(e.kind))break;
 }
 if(last===undefined)return null;
 return sideOf(last)===side?last:null;
}

/** Survival's small sides (MODES-SMARTER A, 19 Dec: the owner's "make them smarter"): a side down to one or two outfielders
 * plays without a centre-back, its keeper the back line. One man is a free man (AM, in the middle); two are a holder and
 * a forward (CM behind, ST ahead: the man whose role is the deeper holds, the higher slot first). Three or four keep their
 * places: no cover rule (defending barely reads roles; a centre-back's brakes on attacking cost a short side its
 * attack). The slots (`number`) stay, so a later change of plan still moves each man by his own. `forward`: the
 * headcount's forward rank (practice-headcount.ts forwardRank). Returns whether a role changed. */
export function smallSideRoles<P extends {role:string;lane:number;number:number}>(men:readonly P[],forward:(role:string)=>number):boolean{
 const out=men.filter(p=>p.role!=='GK');
 const set=(p:P,role:string)=>{if(p.role===role&&p.lane===0)return false;p.role=role;p.lane=0;return true;};
 if(out.length===1)return set(out[0],'AM');
 if(out.length!==2)return false;
 const [back,front]=[...out].sort((a,b)=>forward(a.role)-forward(b.role)||a.number-b.number);
 const a=set(back,'CM'),b=set(front,'ST');return a||b;
}

/** Survival: whoever scores leaves; keepers never; each side keeps at least this many outfielders. */
export const SURVIVAL_FLOOR=1;

/** (Survival, the owner 20 Dec: "it would depend on the defender") A side's only outfielder, without the ball, chases the
 * man on it or holds between the ball and the goal by his own make: -1 a calculating man, +1 one who chases. Engagement
 * (centred on 0.5), a short fuse (frustration) and the legs for it (stamina, centred on 6) push him to chase; discipline
 * (centred on 0.85) and reading (centred on 7) keep him goal-side. Each read on its own -1..1 scale, the fuse at 0.6 and
 * stamina at half weight, the sum halved. A typical man reads about 0. */
export function loneLean(p:{skills:{stamina:number;reading:number};traits:{engagement:number;discipline:number;frustration?:number}}):number{
 const c=(v:number)=>Math.max(-1,Math.min(1,v));
 return c((c((p.traits.engagement-.5)/.2)+.6*(p.traits.frustration??0)+.5*c((p.skills.stamina-6)/3)-c((p.traits.discipline-.85)/.15)-c((p.skills.reading-7)/3))/2);
}
/** How far his make moves his choice, once the ball is past him (he is further from his goal than the man on it, less
 * LONE_BEHIND m): chase it from behind, or get back between it and the goal. Leaving the man on the ball costs
 * exp(LONE_PULL x lean) of what it would, leaving the cover (goal-side of the man on the ball) exp(-LONE_PULL x lean);
 * goal-side of the ball already, he engages as any defender does. Re-weighting only.
 * (The solver probe, lab run 50565354162: 98% of his choices were the team's free best, never his commitment; the ball's
 * man was worth about 23 to the cover's 1, its weight 3 times its 8 s unowned, and the earlier versions scaled weights,
 * which made a job dearer to take whenever taking it cost more than leaving it, so they moved nothing or the wrong way.) */
export const LONE_PULL=2.5,LONE_BEHIND=1;

export class Departures {
 readonly records:DepartureRecord[]=[];
 constructor(readonly floor:number){}
 /** A rule asks for this man to leave (at the next stoppage that makes changes). */
 ask(player:string,side:Side,reason:DepartureReason,time:number):void{this.records.push({player,side,reason,goal:time,status:'waiting'});}
 /** At a stoppage: every waiting leave, in the order asked, decided against the men on the pitch now. `leave` takes him
  * off (the caller's own removal); it is called only for those who go. */
 settle<P extends {id:string;side:Side;role:string}>(time:number,onPitch:()=>readonly P[],leave:(p:P,r:DepartureRecord)=>void,stays?:(p:P,r:DepartureRecord)=>void):DepartureRecord[]{
  const due=this.records.filter(r=>r.status==='waiting');
  for(const r of due){
   const men=onPitch(),p=men.find(q=>q.id===r.player);
   if(!p){Object.assign(r,{status:'kept',why:'off'});continue;}
   if(p.role==='GK'){Object.assign(r,{status:'kept',why:'keeper'});stays?.(p,r);continue;}
   if(men.filter(q=>q.side===r.side&&q.role!=='GK').length<=this.floor){Object.assign(r,{status:'kept',why:'floor'});stays?.(p,r);continue;}
   Object.assign(r,{status:'gone',at:time});leave(p,r);
  }
  return due;
 }
}
