// Outnumbered defence (21 Dec 2026, measurement only): from one raw engine result (runMatch with record: frames, events,
// choices), what the side without the ball does about the man on it, by how many men each side has. Plays nothing,
// changes nothing; pure, no imports.
//
// Sums are keyed by two situations, so rows pool by adding:
//  - `L:${A}v${D}`: the men on the pitch, outfielders only (A the side on the ball, D the side without it): the lineups.
//  - `G:${a}v${d}`: the men in the play: a = the man on the ball and his outfield team-mates level with or ahead of the
//    ball (towards the goal they attack), d = the outfielders without the ball who are goal-side of it. A side with more
//    men behind the ball than the attack has in front of it is "up" (d > a) whatever the lineups.
// Frames are weighted by the time to the next frame (capped at 0.25 s); only live frames with an outfielder on the ball.
// Per situation:
//  T        seconds
//  unopp    seconds with no outfielder of theirs within UNOPP m of the man on the ball
//  noBall   seconds with nobody of theirs on a ball job (press, counter-press, trap) and nobody within CLOSE m
//  adv      metres the man on the ball gained towards their goal (same man, frame to frame); advU the same while unopposed
//  dbl      seconds with two or more of their outfielders within DOUBLE m of the same man off the ball; dblU the same
//           while the man on the ball is unopposed
//  dblJob   seconds with two of their outfielders on jobs (mark, press) whose target is the same man off the ball
//  spare    seconds with one of their outfielders on no man and no ball job (a space job or none) while the man on the
//           ball is unopposed: a defender free to step out who does not
//  dball, dmark, dspace, ddrop, dother, dmanT: their outfielders' seconds on each kind of job (as measure.ts groups them)
//  runs     unopposed runs: the same man on the ball with nobody within UNOPP m for RUN_MIN s or more; runAdv their metres;
//           runs5 those gaining 5 m or more; runsDeep those that end within DEEP m of the goal's centre
//  T3, unopp3, advU3, dblU3, noBall3: the same in the attacking third (the man on the ball THIRD m or more up the pitch)
//  shots, goals  counted on the situation at the time
// `ex`: the longest unopposed runs (metres gained), with each man of theirs at the run's start (his job, its target, how
// far from the ball and from his target), to read the mechanism without watching.
const L=48;
export const UNOPP=5,CLOSE=2.5,DOUBLE=3,RUN_MIN=1,DEEP=14,THIRD=32;
const MARK=new Set(['mark','counter-screen','trap-screen']);
const BALL=new Set(['press','counter-press','trap']);
const SPACE=new Set(['cover','balance','screen','counter-cover','spot','edge','back-post','zone']);
const DROP=new Set(['drop']);
const sideOf=(id?:string)=>id?Number(id.split(':')[0]):-1;
const dist=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const depth=(side:number,x:number)=>side===0?x:L-x;
type Acc=Record<string,number>;
const add=(o:Acc,k:string,v:number)=>{o[k]=(o[k]??0)+v;};
const r1=(x:number)=>Math.round(x*10)/10;

export function outnumbered(r:any){
 const P=r.players as any[];
 const gk=(i:number)=>P[i].role==='GK';
 const idOf=new Map<string,number>(P.map((p:any,i:number)=>[p.id,i]));
 // each man's job over time: purpose and target (the latest recorded decision)
 const jobs:Array<{t:number[];p:(string|undefined)[];g:(string|undefined)[]}>=P.map(()=>({t:[],p:[],g:[]}));
 for(const c of r.choices){const j=jobs[c.player];if(!j)continue;j.t.push(c.time);j.p.push(c.assignment?.purpose);j.g.push(c.assignment?.target);}
 const cursor=P.map(()=>0);
 const jobAt=(i:number,t:number)=>{const j=jobs[i];let k=cursor[i];while(k+1<j.t.length&&j.t[k+1]<=t+1e-9)k++;cursor[i]=k;return j.t.length&&j.t[k]<=t+1e-9?{p:j.p[k],g:j.g[k]}:{p:undefined,g:undefined};};
 const frames=r.frames as any[],out:Record<string,Acc>={};
 const acc=(k:string)=>out[k]??=({});
 const onPitch=(f:any):number[]=>f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
 const fIdx=(t:number)=>{let lo=0,hi=frames.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(frames[m].time<=t+1e-9)lo=m;else hi=m-1;}return lo;};
 const keysOf=(f:any)=>{
  const owner=idOf.get(f.ball.owner);if(owner===undefined)return null;
  const att=P[owner].side,def=1-att,on=onPitch(f);
  const men=on.map((i,slot)=>({i,side:P[i].side,gk:gk(i),...f.players[slot]}));
  const ao=men.filter(m=>m.side===att&&!m.gk),dout=men.filter(m=>m.side===def&&!m.gk);
  const bd=depth(att,f.ball.x);
  const a=ao.filter(m=>m.i===owner||depth(att,m.x)>=bd-1).length,d=dout.filter(m=>depth(att,m.x)>bd).length;
  return {owner,att,def,men,ao,dout,keys:[`L:${ao.length}v${dout.length}`,`G:${a}v${d}`]};
 };
 // runs in progress
 let run:{owner:number;start:number;from:number;keys:string[];at:any}|null=null,lastDepth=NaN,lastOwner=-1;
 const ex:any[]=[];
 const close=(f:any|null,endT:number)=>{
  if(!run)return;const dur=endT-run.start;
  if(dur>=RUN_MIN){
   const endFrame=f??frames[fIdx(endT)],owner=run.owner,att=P[owner].side;
   const lineup=onPitch(endFrame),slot=lineup.indexOf(owner),pos=slot>=0?endFrame.players[slot]:null;
   const gained=pos?depth(att,pos.x)-run.from:0,goal={x:att===0?L:0,y:0},deep=!!pos&&dist(pos,goal)<DEEP;
   for(const k of run.keys){const a=acc(k);add(a,'runs',1);add(a,'runAdv',Math.max(0,gained));if(gained>=5)add(a,'runs5',1);if(gained>=5&&deep)add(a,'runsDeep',1);}
   if(gained>=5)ex.push({t:r1(run.start),dur:r1(dur),gained:r1(gained),deep,keys:run.keys,at:run.at});
  }
  run=null;
 };
 for(let k=0;k<frames.length;k++){
  const f=frames[k],dt=Math.min(.25,Math.max(0,(frames[k+1]?.time??f.time)-f.time));
  const kk=!f.restart&&f.ball.owner?keysOf(f):null;
  if(!kk||gk(kk.owner)){close(f,f.time);lastOwner=-1;continue;}
  const {owner,att,men,ao,dout,keys}=kk;
  const c=men.find(m=>m.i===owner)!;
  const nearest=Math.min(Infinity,...dout.map(m=>dist(m,c)));
  const unopp=nearest>UNOPP;
  const dj=dout.map(m=>({m,job:jobAt(m.i,f.time)}));
  const ballJob=dj.some(x=>x.job.p&&BALL.has(x.job.p));
  const offBall=ao.filter(m=>m.i!==owner);
  const dbl=offBall.some(a=>dout.filter(d=>dist(d,a)<DOUBLE).length>=2);
  const tg=new Map<string,number>();for(const x of dj)if(x.job.g&&(MARK.has(x.job.p??'')||BALL.has(x.job.p??'')))tg.set(x.job.g,(tg.get(x.job.g)??0)+1);
  const dblJob=[...tg].some(([id,n])=>n>=2&&id!==P[owner].id);
  const spare=unopp&&dj.some(x=>!(x.job.p&&(MARK.has(x.job.p)||BALL.has(x.job.p)||DROP.has(x.job.p))));
  const d0=depth(att,c.x),adv=lastOwner===owner&&Number.isFinite(lastDepth)?d0-lastDepth:0;
  for(const key of keys){
   const a=acc(key);
   add(a,'T',dt);if(unopp)add(a,'unopp',dt);if(!ballJob&&nearest>CLOSE)add(a,'noBall',dt);
   add(a,'adv',adv);if(unopp)add(a,'advU',adv);
   if(dbl)add(a,'dbl',dt);if(dbl&&unopp)add(a,'dblU',dt);if(dblJob)add(a,'dblJob',dt);if(spare)add(a,'spare',dt);
   // the attacking third (the man on the ball 32 m or more up the pitch): where an unopposed man is a chance
   if(d0>=THIRD){add(a,'T3',dt);if(unopp)add(a,'unopp3',dt);add(a,'advU3',unopp?adv:0);if(dbl&&unopp)add(a,'dblU3',dt);if(!ballJob&&nearest>CLOSE)add(a,'noBall3',dt);}
   for(const x of dj){add(a,'dmanT',dt);const p=x.job.p;add(a,p&&BALL.has(p)?'dball':p&&MARK.has(p)?'dmark':p&&SPACE.has(p)?'dspace':p&&DROP.has(p)?'ddrop':'dother',dt);}
  }
  // unopposed runs
  if(unopp&&run&&run.owner===owner){/* goes on */}
  else{close(f,f.time);if(unopp)run={owner,start:f.time,from:d0,keys,at:{carrier:[r1(c.x),r1(c.y)],men:dj.map(x=>[P[x.m.i].role,r1(dist(x.m,c)),x.job.p??null,x.job.g?(x.job.g===P[owner].id?'ball':(()=>{const ti=idOf.get(x.job.g!);if(ti===undefined)return x.job.g;const tslot=onPitch(f).indexOf(ti);return tslot>=0?r1(dist(x.m,f.players[tslot])):'off';})()):null,x.m.duty??null])}};}
  lastDepth=d0;lastOwner=owner;
 }
 close(null,frames.at(-1)?.time??0);
 for(const e of r.events as any[]){
  if((e.kind!=='shot'&&e.kind!=='goal')||!e.time)continue;
  // the situation at the last frame someone had the ball, within 5 s (a shot in flight has no owner)
  let j=fIdx(e.time);while(j>0&&!frames[j].ball.owner&&frames[j].time>e.time-5)j--;
  const f=frames[j];const kk=f&&f.ball.owner&&!f.restart?keysOf(f):null;if(!kk)continue;
  for(const key of kk.keys)add(acc(key),e.kind==='shot'?'shots':'goals',1);
 }
 const r3=(v:number)=>Math.round(v*1000)/1000;
 for(const k of Object.keys(out))for(const q of Object.keys(out[k]))out[k][q]=r3(out[k][q]);
 ex.sort((a,b)=>b.gained-a.gained);
 return {o:out,ex:ex.slice(0,6)};
}
