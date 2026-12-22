import type {Side} from './model.js';

/**
 * The blue card (22 Dec 2026; deliverables/ballers-referee-cards/DESIGN.md §2, CONTRACT.md). A second yellow
 * (practice-bookings.ts) sends the man off for BLUE_SECONDS. It exists only with the input's `bookings` key.
 *
 * Part departure (practice-departures.ts: asked by something that happened in play, the side's orders and its change of
 * plan go on), part headcount window (practice-headcount.ts: he comes back). Every change is made at a stoppage, inside
 * startRestart, as a substitution is: a cut frame with the lineup, so a replay never interpolates across a count.
 *  - He leaves at the stoppage of the foul (a foul in the first half's last attack: at the second half's kick-off; in the
 *    match's last attack: never, the match is over). A keeper stays: his side's forward-most outfielder serves for him.
 *  - His time runs on the match clock (`clock` everywhere here): it stops at the half-time whistle and goes on at the
 *    second half's kick. He is back at the first stoppage once it is up.
 *  - His side concedes while it has fewer men on than the scorers: the man with the least time left is back at that
 *    kick-off. With as many men on each side a goal brings nobody back.
 *  - One goal never ends a blue: the one scored from the penalty its own foul gave away (the owner, 22 Dec), whoever serves
 *    it. A team-mate already off for an earlier blue comes back for it as for any goal. It is the penalty's goal while the
 *    ball is still the strike's: off a post or their keeper too. Once anybody else has played it, or their keeper has held
 *    it (a rebound, a follow-up), it is a later goal.
 *  - A side keeps its keeper and BLUE_FLOOR outfielders: a further blue waits, its man playing on, until one is back. If
 *    he is substituted while he waits, the man who came on for him serves it.
 *  - Nobody replaces him early. An order naming him waits, and is carried out at the stoppage he comes back at: then the
 *    substitute comes on in his place (`in`).
 * No dice: nothing here is drawn.
 */
export const BLUE_SECONDS=120,BLUE_FLOOR=2;
/** "Bodies forward" of a side with `mine` men on against `theirs`: each spare man is one more, up to the setting's highest,
 * as in Survival (practice.ts survivalCommit); with no man to spare it is the manager's own. */
export const spareCommit=(base:number,mine:number,theirs:number,highest:number):number=>mine>theirs?Math.max(base,Math.min(highest,base+mine-theirs)):base;

/** One blue as it went; times are match seconds. `left` absent: he never went off (full time came first). `back` absent:
 * full time came first, and what was left of it was dropped. */
export interface BlueRecord {
 id:string;side:Side;/** the man booked */player:string;/** the foul's second */given:number;
 /** who went off for it, when it is not the man booked (a keeper's blue; a waiting blue whose man was substituted) */serves?:string;
 left?:number;/** the second his time was up on the match clock (absent when a goal ended it first) */up?:number;
 back?:number;how?:'time'|'goal';/** who came on in his place, when an order or an injury replaced him */in?:string;
}
/** What a `blue` event carries. Its actor is the man who goes off or comes on (`up`: the man who is off).
 *  - `waits`: his side is at its fewest men; he plays on until a team-mate is back (said once);
 *  - `left`: he is off, for `seconds` of the match clock;
 *  - `up`: his time is up, he comes on at the next stoppage (never said when a goal brought him back first);
 *  - `back`: he is on again (`how`); the event's target is the man who was off when a substitute came on for him.
 * `for`: the man booked, when another man serves it. */
export interface BlueMark {id:string;is:'waits'|'left'|'up'|'back';seconds?:number;how?:'time'|'goal';for?:string}

type Off<P>={record:BlueRecord;man:P;due:number;freed:boolean};
/** The blues of one match: those waiting, the men off, and every blue as it went (`records`). */
export class Blues<P extends {id:string;side:Side}> {
 readonly records:BlueRecord[]=[];
 private waiting:{record:BlueRecord;who:string;said:boolean}[]=[];
 private off:Off<P>[]=[];
 /** Back at the stoppage being made; `now` the man on the pitch for him (a substitute, once an order has run). */
 private returning:{off:Off<P>;now:string}[]=[];
 /** The penalty given for the foul of `record`: `taker` once it is struck, `keeper` once their keeper has touched it. */
 private spot:{record:BlueRecord;taker?:string;keeper?:boolean}|null=null;
 constructor(readonly seconds=BLUE_SECONDS){}
 /** `penalty`: the foul gave one away. */
 ask(player:string,side:Side,time:number,penalty=false):void{
  const record:BlueRecord={id:`blue-${this.records.length}`,side,player,given:time};
  this.records.push(record);this.waiting.push({record,who:player,said:false});if(penalty)this.spot={record};
 }
 /** A restart begins: only the foul's own penalty keeps the exemption. */
 restart(kind:string):void{if(kind!=='penalty'||this.spot?.taker)this.spot=null;}
 /** A kick, by anyone: the foul's penalty itself, or another man's play, which ends it. */
 kicked(id:string,penalty:boolean):void{if(this.spot)this.spot=penalty&&!this.spot.taker?{record:this.spot.record,taker:id}:null;}
 /** The ball met a man after the strike. */
 touched(id:string,side:Side,keeper:boolean):void{const s=this.spot;if(!s?.taker)return;if(keeper&&side===s.record.side)s.keeper=true;else if(id!==s.taker||s.keeper)this.spot=null;}
 /** A man has the ball. */
 held():void{if(this.spot?.taker)this.spot=null;}
 away(id:string):boolean{return this.off.some(o=>o.man.id===id);}
 awayMen(side?:Side):P[]{return this.off.filter(o=>side===undefined||o.man.side===side).map(o=>o.man);}
 /** `out` was replaced by `next`: a waiting blue and a return pass to him. */
 heir(out:string,next:string):void{for(const w of this.waiting)if(w.who===out)w.who=next;for(const r of this.returning)if(r.now===out)r.now=next;}
 /** `side` conceded with fewer men on the pitch than the scorers. */
 conceded(side:Side):void{const own=this.spot?.taker?this.spot.record:null,o=this.off.filter(o=>o.man.side===side&&!o.freed&&o.record!==own).sort((a,b)=>a.due-b.due)[0];if(o)o.freed=true;}
 /** The men whose time has just run out (each once). */
 timeUp(clock:number,time:number):{record:BlueRecord;man:P}[]{
  const out=this.off.filter(o=>!o.freed&&o.record.up===undefined&&clock>=o.due-1e-9);for(const o of out)o.record.up=time;return out;
 }
 /** At a stoppage: the men who come back now. */
 returns(clock:number,time:number):P[]{
  const due=this.off.filter(o=>o.freed||clock>=o.due-1e-9);if(!due.length)return [];
  this.off=this.off.filter(o=>!due.includes(o));this.returning=due.map(off=>({off,now:off.man.id}));
  for(const o of due){const served=clock>=o.due-1e-9;if(served)o.record.up??=time;Object.assign(o.record,{back:time,how:served?'time':'goal'});}
  return due.map(o=>o.man);
 }
 /** The returns of this stoppage, once its changes are made: who is on for each. */
 returned():{record:BlueRecord;man:P;now:string}[]{
  const out=this.returning.map(({off,now})=>({record:off.record,man:off.man,now}));this.returning=[];
  for(const r of out)if(r.now!==r.man.id)r.record.in=r.now;return out;
 }
 /** At a stoppage: every waiting blue in the order given. `pick`: who serves it (the man himself, or for a keeper another),
  * or null when he is not on the pitch; `room`: his side can spare a man; `leave` takes him off; `waits` says, once, that he
  * plays on for now. */
 leaves(clock:number,time:number,pick:(id:string)=>P|null,room:(side:Side)=>boolean,leave:(p:P,r:BlueRecord)=>void,waits:(p:P,r:BlueRecord)=>void):void{
  for(const w of [...this.waiting]){
   const p=pick(w.who);if(!p)continue;
   if(!room(p.side)){if(!w.said){w.said=true;waits(p,w.record);}continue;}
   this.waiting=this.waiting.filter(x=>x!==w);w.record.left=time;if(p.id!==w.record.player)w.record.serves=p.id;
   this.off.push({record:w.record,man:p,due:clock+this.seconds,freed:false});leave(p,w.record);
  }
 }
}
