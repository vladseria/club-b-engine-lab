// Human moments (life on the pitch, deliverables/ballers-pitch-life/DESIGN.md §7): one man drawn off his engine place
// during a dead ball, towards someone or somewhere, and back on it in time. The goal celebrations, the scorer running to
// the man who set it up and a fuse squaring up after a foul are all made of these.
//
// A move draws its man at lerp(engine place, anchor, f * w(t)): w rises over `run` ms from `a`, holds until `R`, and
// falls to nothing by `span` (the dead ball's end less the players' margin), so he is exactly the engine's again before
// the kick. `f` is how far of the way he goes: a run that does not fit the dead ball is shortened (a smaller f, an
// earlier R), never given more time. Nobody is drawn faster than a sprint while he runs in, nor than a hard jog after,
// unless the engine itself has him faster (fitMove checks it against the engine's own pace, every 25 ms).
import {sample, type ReplayFrame} from './replay';

type V2={x:number;y:number};
/** Where a man is drawn towards: a fixed spot; where the engine has someone (plus an offset, and optionally a loop round
 * it: a man running wild); where someone is DRAWN, a move earlier in the list (plus an offset); or half way between two
 * men as the engine has them (plus an offset: two meeting in the middle). Engine metres. */
export type Anchor={k:'at';x:number;y:number}
 |{k:'eng';who:number;dx:number;dy:number;loop?:{r:number;ms:number;ph:number;from:number}}
 |{k:'drawn';who:number;dx:number;dy:number}
 |{k:'mid';a:number;b:number;dx:number;dy:number};
export interface Move {pos:number;a:number;run:number;R:number;span:number;f:number;to:Anchor;
 /** From `at`, over `ms`, the anchor slides to a second one (a man pulled away from a row). */ then?:{at:number;ms:number;to:Anchor};
 /** The top speed while running in (m/s; a sprint to celebrate by default). */ cap?:number}

/** A sprint to celebrate, and the hard jog everyone else is held to (pitch-life.ts LIFE_VMAX). */
export const MOVE_SPRINT=8.2,MOVE_JOG=7.5;
const smooth=(k:number)=>{const c=Math.max(0,Math.min(1,k));return c*c*(3-2*c);};
const lerp=(a:number,b:number,k:number)=>a+(b-a)*k;

export function moveWeight(m:Move,t:number):number{
 const w=t<m.a?0:t<m.a+m.run?smooth((t-m.a)/m.run):t<m.R?1:t<m.span?1-smooth((t-m.R)/(m.span-m.R)):0;
 return w*m.f;
}
function anchorAt(x:Anchor,t:number,eng:readonly V2[],drawn:ReadonlyMap<number,V2>):V2{
 if(x.k==='at')return {x:x.x,y:x.y};
 if(x.k==='mid'){const a=eng[x.a],b=eng[x.b];return {x:(a.x+b.x)/2+x.dx,y:(a.y+b.y)/2+x.dy};}
 const base=x.k==='eng'?eng[x.who]:drawn.get(x.who)??eng[x.who];
 let dx=x.dx,dy=x.dy;
 if(x.k==='eng'&&x.loop){const l=x.loop,k=Math.max(0,t-l.from)/l.ms,th=l.ph+k*Math.PI*2,fade=1-smooth((k-.75)/.5);dx+=Math.cos(th)*l.r*fade;dy+=Math.sin(th)*l.r*fade;}
 return {x:base.x+dx,y:base.y+dy};
}
/** The drawn places of the moved men at t (in list order: a 'drawn' anchor reads the moves before it). */
export function applyMoves(moves:readonly Move[],t:number,eng:readonly V2[]):Map<number,V2>{
 const out=new Map<number,V2>();
 for(const m of moves){
  const w=moveWeight(m,t),e=eng[m.pos];if(!e)continue;
  if(w<=0){out.set(m.pos,{x:e.x,y:e.y});continue;}
  let A=anchorAt(m.to,t,eng,out);
  if(m.then&&t>m.then.at){const B=anchorAt(m.then.to,t,eng,out),k=smooth((t-m.then.at)/m.then.ms);A={x:lerp(A.x,B.x,k),y:lerp(A.y,B.y,k)};}
  out.set(m.pos,{x:lerp(e.x,A.x,w),y:lerp(e.y,A.y,w)});
 }
 return out;
}
/** Every move keeps to its speeds (checked against the engine's own pace) from `from` to the last move's end. */
export function movesFit(frames:readonly ReplayFrame[],moves:readonly Move[],from:number):boolean{
 if(!moves.length)return true;
 const to=Math.max(...moves.map(m=>m.span));
 let prev:Map<number,V2>|null=null,prevE:V2[]|null=null;
 for(let t=from;t<=to;t+=25){
  const eng=sample(frames as ReplayFrame[],t).players,now=applyMoves(moves,t,eng);
  if(prev&&prevE)for(const m of moves){const a=prev.get(m.pos),b=now.get(m.pos);if(!a||!b)continue;
   const v=Math.hypot(b.x-a.x,b.y-a.y)/.025,ve=Math.hypot(eng[m.pos].x-prevE[m.pos].x,eng[m.pos].y-prevE[m.pos].y)/.025;
   if(v>Math.max(t<m.a+m.run?m.cap??MOVE_SPRINT:MOVE_JOG,ve+.3))return false;}
  prev=now;prevE=eng;
 }
 return true;
}
/** Fit one more move after `fixed`: the farthest way (f from 1 down) whose hold reaches `holdTo` at least, holding as
 * long as it can; null when even the shortest does not fit. */
export function fitMove(frames:readonly ReplayFrame[],fixed:readonly Move[],m:Move,from:number,holdTo:number,fs:readonly number[]=[1,.8,.62,.45,.3]):Move|null{
 for(const f of fs){
  const lo=Math.max(m.a+m.run,holdTo);
  for(let R=m.span-650;R>=lo;R-=150){const c={...m,f,R};if(movesFit(frames,[...fixed,c],from))return c;}
 }
 return null;
}
