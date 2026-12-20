// Friendly modes, "are the men still smart?" (19 Dec 2026, measurement only): what the men do, read from one raw engine
// result (runMatch with record: frames, events, choices). Plays nothing, changes nothing.
//
// measure(r) returns sums keyed by the situation of the side on the ball, `${A}v${D}` (men on the pitch, keepers
// counted: A for the side with the ball, D for the side without it), so rows from many matches pool by adding.
// Frames are weighted by the time to the next frame (capped at 0.25 s); only live frames with a man on the ball count.
// jar(r) reads what became of every ball that met the glass (the Jar's result record `mode.at`).
// (20 Dec) `lone` (measure(r).lone, beside the situations): each man who was his side's only outfielder while the other
// side had the ball, by player: his seconds, on the ball's man, on a space job, someone goal-side, goals conceded, and the
// traits his type is read from (loneLean, a copy of the engine's practice-departures.ts loneLean for the read only). The
// glass plays' and ground passes' outcomes: kept (his side's next touch), ground gained to it (m), a shot within 8 s.
const L=48;
const RUNS=new Set(['break','depth','give-and-go','overlap','near-post','far-post','cutback']);
const MARK=new Set(['mark','counter-screen','trap-screen']);
const BALL=new Set(['press','counter-press','trap']);
const SPACE=new Set(['cover','balance','screen','counter-cover','spot','edge','back-post','zone']);
const DROP=new Set(['drop']);
const COLLECT=new Set(['collect','second-ball']);
const sideOf=(id?:string)=>id?Number(id.split(':')[0]):-1;
const dist=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const depth=(side:number,x:number)=>side===0?x:L-x;

type Acc=Record<string,number>;
interface Lone {T:number;ball:number;space:number;goalSide:number;cpress:number;behind:number;behindBall:number;behindSpace:number;conceded:number;lean:number;e:number;fr:number;d:number;st:number;r:number}
/** A copy of practice-departures.ts loneLean (the read only): -1 a calculating man, +1 one who chases. */
export function loneLean(t:any,s:any):number{
 const c=(v:number)=>Math.max(-1,Math.min(1,v));
 return c((c((t.engagement-.5)/.2)+.6*(t.frustration??0)+.5*c((s.stamina-6)/3)-c((t.discipline-.85)/.15)-c((s.reading-7)/3))/2);
}
const loneOf=(p:any):Lone=>({T:0,ball:0,space:0,goalSide:0,cpress:0,behind:0,behindBall:0,behindSpace:0,conceded:0,lean:Math.round(loneLean(p.traits,p.skills)*100)/100,e:p.traits.engagement,fr:p.traits.frustration??0,d:p.traits.discipline,st:p.skills.stamina,r:p.skills.reading});
const add=(o:Acc,k:string,v:number)=>{o[k]=(o[k]??0)+v;};

export function measure(r:any){
 const P=r.players as any[],idOf=new Map<string,number>(P.map((p:any,i:number)=>[p.id,i]));
 const gk=(i:number)=>P[i].role==='GK';
 // each man's coordination job over time (the latest recorded decision: its assignment's purpose, or none)
 const jobs:Array<{t:number[];p:(string|undefined)[]}>=P.map(()=>({t:[],p:[]}));
 for(const c of r.choices){const j=jobs[c.player];if(!j)continue;j.t.push(c.time);j.p.push(c.assignment?.purpose);}
 const cursor=P.map(()=>0);
 const jobAt=(i:number,t:number)=>{const j=jobs[i];let k=cursor[i];while(k+1<j.t.length&&j.t[k+1]<=t+1e-9)k++;cursor[i]=k;return j.t.length&&j.t[k]<=t+1e-9?j.p[k]:undefined;};
 const out:Record<string,Acc>={};
 const acc=(key:string)=>out[key]??=({});
 const lone:Record<string,Lone>={};
 const frames=r.frames as any[];
 const onPitch=(f:any):number[]=>f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
 const keyOf=(f:any,att:number)=>{const on=onPitch(f);const n=[0,0];for(const i of on)n[P[i].side]++;return `${n[att]}v${n[1-att]}`;};
 // the frame index at or before a time (events are attributed to the situation then)
 const fIdx=(t:number)=>{let lo=0,hi=frames.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(frames[m].time<=t+1e-9)lo=m;else hi=m-1;}return lo;};
 for(let k=0;k<frames.length;k++){
  const f=frames[k],dt=Math.min(.25,Math.max(0,(frames[k+1]?.time??f.time)-f.time));
  if(!dt||f.restart||!f.ball.owner)continue;
  const owner=idOf.get(f.ball.owner)!,att=P[owner].side,def=1-att,key=keyOf(f,att),a=acc(key);
  const on=onPitch(f),pos=(slot:number)=>f.players[slot];
  const men=on.map((i,slot)=>({i,slot,side:P[i].side,gk:gk(i),...pos(slot)}));
  const ao=men.filter(m=>m.side===att&&!m.gk),dm=men.filter(m=>m.side===def),dout=dm.filter(m=>!m.gk);
  add(a,'T',dt);
  if(ao.length>=2){add(a,'wW',dt);add(a,'width',dt*(Math.max(...ao.map(m=>m.y))-Math.min(...ao.map(m=>m.y))));add(a,'length',dt*(Math.max(...ao.map(m=>depth(att,m.x)))-Math.min(...ao.map(m=>depth(att,m.x)))));}
  add(a,'height',dt*ao.reduce((s,m)=>s+depth(att,m.x),0)/Math.max(1,ao.length));
  add(a,'top',dt*Math.max(...ao.map(m=>depth(att,m.x))));
  const ballD=depth(att,f.ball.x),lastD=Math.max(...dout.map(m=>depth(att,m.x)));// their last outfielder, on our attacking axis
  const off=ao.filter(m=>m.i!==owner);let anyFree=0;
  for(const m of off){
   const gap=Math.min(...dm.map(d=>dist(m,d)));
   add(a,'manT',dt);add(a,'gap',dt*gap);if(gap>=5){add(a,'free5',dt);anyFree=1;}
   const job=jobAt(m.i,f.time);
   if(job&&RUNS.has(job))add(a,'run',dt);
   if(depth(att,m.x)>ballD+2)add(a,'ahead',dt);
   if(depth(att,m.x)>lastD)add(a,'beyond',dt);
   if(depth(att,m.x)<ballD-4)add(a,'rest',dt);// kept back: 4 m or more behind the ball (rest defence)
  }
  if(off.length){add(a,'offT',dt);add(a,'anyFree',dt*anyFree);}
  // their outfielders left up the pitch (behind our ball, nearer our goal than it): what our rest defence is for
  add(a,'oppUp',dt*dout.filter(m=>depth(att,m.x)<ballD-2).length);
  // the side without the ball
  if(dout.length){
   add(a,'dheight',dt*dout.reduce((s,m)=>s+depth(def,m.x),0)/dout.length);
   add(a,'dline',dt*Math.min(...dout.map(m=>depth(def,m.x))));
   if(dout.length>=2){add(a,'dW',dt);add(a,'dwidth',dt*(Math.max(...dout.map(m=>m.y))-Math.min(...dout.map(m=>m.y))));}
   add(a,'press',dt*Math.min(...dout.map(m=>dist(m,f.ball))));
   const behindBall=dout.filter(m=>depth(def,m.x)<depth(def,f.ball.x)-1).length;add(a,'dbehind',dt*behindBall/dout.length);
   for(const m of dout){
    const job=jobAt(m.i,f.time);add(a,'dmanT',dt);
    add(a,job&&MARK.has(job)?'dmark':job&&BALL.has(job)?'dball':job&&SPACE.has(job)?'dspace':job&&DROP.has(job)?'ddrop':job&&COLLECT.has(job)?'dcollect':'dother',dt);
    // (run 2) the man on the ball's man, how he goes at him: holds him up (jockey) or goes in (press, challenge, block)
    if(job&&BALL.has(job)){const duty=f.players[m.slot].duty;add(a,duty==='jockey'?'dJockey':duty==='press'||duty==='challenge'||duty==='block'?'dIn':'dBallOther',dt);}
   }
   // (run 2) a team-mate goal-side of the ball and within 6 m of the line from the ball to our goal's centre: the goal protected
   const gx=def===0?0:L,toGoal={x:gx-f.ball.x,y:-f.ball.y},len=Math.hypot(toGoal.x,toGoal.y)||1;
   const screens=dout.filter(m=>{const t=((m.x-f.ball.x)*toGoal.x+(m.y-f.ball.y)*toGoal.y)/len;if(t<1||t>len)return false;const off=Math.abs((m.x-f.ball.x)*toGoal.y-(m.y-f.ball.y)*toGoal.x)/len;return off<6;}).length;
   if(screens)add(a,'dGoalSide',dt);
   // (20 Dec) a side down to one outfielder: by the man
   if(dout.length===1){
    const m=dout[0],id=P[m.i].id,job=jobAt(m.i,f.time),o=lone[id]??=loneOf(P[m.i]);
    o.T+=dt;if(job&&BALL.has(job))o.ball+=dt;if(job&&SPACE.has(job))o.space+=dt;if(screens)o.goalSide+=dt;
    // (run 4) where his make decides: the ball past him (further from his goal than the ball, less 1 m); and the counter-press
    // goer's time (a job the team's "On losing it" sends, not his own choice)
    if(job==='counter-press')o.cpress+=dt;
    const g={x:def===0?0:L,y:0};if(dist(m,g)>dist(f.ball,g)-1){o.behind+=dt;if(job&&BALL.has(job))o.behindBall+=dt;if(job&&SPACE.has(job))o.behindSpace+=dt;}
   }
  }
 }
 // events: passes, shots, take-ons, run starts, by the situation at the time
 const ev=r.events as any[];
 for(let e=0;e<ev.length;e++){
  const x=ev[e];
  if(x.kind==='pass'&&x.actor){
   const f=frames[fIdx(x.time)];if(f.restart)continue;// restarts' first passes are set plays
   const att=sideOf(x.actor),key=keyOf(f,att),a=acc(key);
   add(a,'passes',1);
   // (the Jar's glass plays, after MODES-SMARTER) a pass off the glass on purpose: tried, and completed (the next touch
   // is its man's: the team-mate for a bank pass, the passer himself for a self-pass), by the passer's reading
   if(x.bank){
    const kind=x.bank==='self'?'self':'bank',rd=Math.round(P[idOf.get(x.actor)!]?.skills?.reading??0);
    add(a,`${kind}Tries`,1);add(a,`${kind}Tries_r${rd}`,1);
    for(let j=e+1;j<ev.length&&ev[j].time-x.time<6;j++){const y=ev[j];
     if(y.kind==='receive'||y.kind==='turnover'||y.kind==='save'){if(y.actor===x.target){add(a,`${kind}Done`,1);add(a,`${kind}Done_r${rd}`,1);}break;}
     if(['out','goal','foul','half','end'].includes(y.kind))break;}
   }
   // (20 Dec) what it led to: kept (his side's next touch), the ground gained to it, a shot by his side within 8 s
   const what=x.bank==='self'?'self':x.bank?'bank':x.pass&&!x.aerial?'gp':'';
   if(what){
    const rd=Math.round(P[idOf.get(x.actor)!]?.skills?.reading??0),from=depth(att,f.ball.x);
    let kept=false,gain=0,shot=false;
    for(let j=e+1;j<ev.length&&ev[j].time-x.time<8;j++){const y=ev[j];
     if(y.kind==='shot'&&sideOf(y.actor)===att){shot=true;break;}
     if(y.kind==='receive'||y.kind==='turnover'||y.kind==='save'){const mine=sideOf(y.actor)===att;
      if(!kept&&y.kind==='receive'&&mine){kept=true;gain=depth(att,frames[fIdx(y.time)].ball.x)-from;continue;}
      if(!mine||!kept)break;}
     if(['out','goal','foul','half','end'].includes(y.kind))break;}
    add(a,`${what}N`,1);if(kept){add(a,`${what}Kept`,1);add(a,`${what}Gain`,gain);}if(shot)add(a,`${what}Shot`,1);
    if(what==='gp')add(a,`gpN_r${rd}`,1);// (20 Dec) ground passes by the passer's reading too, the share the glass takes of each
    if(what!=='gp'){add(a,`${what}N_r${rd}`,1);if(kept){add(a,`${what}Kept_r${rd}`,1);add(a,`${what}Gain_r${rd}`,gain);}if(shot)add(a,`${what}Shot_r${rd}`,1);}
    // (20 Dec) how hard it was struck, against its way to its man (a glass pass's aim is its point beyond the glass, so its
    // way is both legs): by tens of metres of that way, so a glass pass sits beside ground passes of the same length
    if(x.pass){const way=dist(f.ball,x.pass.aim),bin=Math.min(3,Math.floor(way/10));
     add(a,`${what}Spd`,x.pass.intendedSpeed);add(a,`${what}Arr`,x.pass.arrivalSpeed);add(a,`${what}Way`,way);add(a,`${what}Struck`,1);
     add(a,`${what}Spd_w${bin}`,x.pass.intendedSpeed);add(a,`${what}Arr_w${bin}`,x.pass.arrivalSpeed);add(a,`${what}Struck_w${bin}`,1);}
   }
   const on=onPitch(f),slotOf=new Map(on.map((i,s)=>[i,s]));
   const ri=x.target?idOf.get(x.target):undefined,pi=idOf.get(x.actor)!;
   const aim=x.pass?.aim??x.aerial?.aim;
   if(x.aerial)add(a,'lofts',1);
   if(ri!==undefined&&slotOf.has(ri)&&slotOf.has(pi)){
    const rp=f.players[slotOf.get(ri)!],pp=f.players[slotOf.get(pi)!];
    if(aim&&dist(aim,rp)>=4)add(a,'intoSpace',1);
    if(aim&&depth(att,aim.x)-depth(att,pp.x)>=4)add(a,'forward',1);
    if(gk(ri))add(a,'toKeeper',1);
    // the freest outfield team-mate (gap to the nearest opponent) when the pass left
    const mates=on.filter(i=>P[i].side===att&&!gk(i)&&i!==pi),opp=on.filter(i=>P[i].side!==att);
    if(mates.length>=2&&!gk(ri)){
     const gapOf=(i:number)=>Math.min(...opp.map(o=>dist(f.players[slotOf.get(i)!],f.players[slotOf.get(o)!])));
     const best=mates.reduce((b,i)=>gapOf(i)>gapOf(b)?i:b,mates[0]);
     add(a,'choicePasses',1);add(a,'chance',1/mates.length);if(best===ri)add(a,'toFreest',1);
     add(a,'recvGap',gapOf(ri));add(a,'bestGap',gapOf(best));
    }
    // (run 2) the free man AHEAD: an outfield team-mate 2 m or more nearer their goal than the passer, 5 m or more
    // from every opponent. Did one exist, did the pass go to one, and what share of the passer's outfield mates were one
    if(mates.length>=1){
     const gapOf=(i:number)=>Math.min(...opp.map(o=>dist(f.players[slotOf.get(i)!],f.players[slotOf.get(o)!])));
     const ahead=mates.filter(i=>depth(att,f.players[slotOf.get(i)!].x)>depth(att,pp.x)+2),free=ahead.filter(i=>gapOf(i)>=5);
     add(a,'aheadPasses',1);
     if(free.length){add(a,'freeAheadExists',1);add(a,'freeAheadShare',free.length/mates.length);if(free.includes(ri))add(a,'toFreeAhead',1);}
     if(ahead.includes(ri))add(a,'toAhead',1);
    }
   }
   // completed: the next receive/turnover/out after it is a receive by his side
   for(let j=e+1;j<ev.length&&ev[j].time-x.time<6;j++){const y=ev[j];if(y.kind==='receive'){if(sideOf(y.actor)===att)add(a,'completed',1);break;}if(['turnover','out','goal','save','foul','tackle','block','clearance','shot'].includes(y.kind))break;}
  }else if(x.kind==='shot'&&x.actor){const f=frames[fIdx(x.time)];add(acc(keyOf(f,sideOf(x.actor))),'shots',1);}
  else if(x.kind==='goal'&&x.side!==undefined){const f=frames[fIdx(x.time-0.05)];add(acc(keyOf(f,x.side)),'goals',1);
   const def=onPitch(f).filter(i=>P[i].side!==x.side&&!gk(i));if(def.length===1){const o=lone[P[def[0]].id]??=loneOf(P[def[0]]);o.conceded++;}}
  else if(x.kind==='feint'&&x.actor){const f=frames[fIdx(x.time)];add(acc(keyOf(f,sideOf(x.actor))),'takeons',1);}
 }
 // run starts: a man's new job is a run (and his last one was not)
 for(let i=0;i<P.length;i++){
  const j=jobs[i];
  for(let k=0;k<j.t.length;k++){
   if(!(j.p[k]&&RUNS.has(j.p[k]!))||(k>0&&j.p[k-1]&&RUNS.has(j.p[k-1]!)))continue;
   const f=frames[fIdx(j.t[k])];if(f.restart)continue;
   const owner=f.ball.owner?idOf.get(f.ball.owner):undefined;if(owner===undefined||P[owner].side!==P[i].side)continue;
   add(acc(keyOf(f,P[i].side)),'runStarts',1);
  }
 }
 const r3=(v:number)=>Math.round(v*1000)/1000;
 for(const k of Object.keys(out))for(const q of Object.keys(out[k]))out[k][q]=r3(out[k][q]);
 for(const o of Object.values(lone))for(const k of ['T','ball','space','goalSide','cpress','behind','behindBall','behindSpace'] as const)o[k]=r3(o[k]);
 return Object.keys(lone).length?{...out,lone}:out;
}

/** The Jar: what became of each ball that met the glass. Keyed by what last touched it (pass, clearance, shot, save,
 * block, other) and who next had it: `mine` (the side that last touched it), `theirs`, `target` (a pass: the man it was
 * meant for), or `dead` (a stoppage first). Also the seconds to that next touch. */
/** (20 Dec, the livelier glass's arms) The Jar as pinball: live time and its spells between stoppages (each spell's
 * length, the longest, spells of a minute or more); every ball off the glass, and those no pass sent there (a clearance,
 * shot, save, block or a loose ball); rebounds that run on 20 m or more, or 24 m along the pitch (half its length), before
 * anyone touches them; clearances, those that met the glass before anyone touched them, and those the other side then had
 * at once (straight back). */
export function pinball(r:any){
 if(r.mode?.kind!=='jar')return null;
 const ev=r.events as any[],frames=r.frames as any[],o:Acc={};
 const fIdx=(t:number)=>{let lo=0,hi=frames.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(frames[m].time<=t+1e-9)lo=m;else hi=m-1;}return lo;};
 let spell=0;
 const close=()=>{if(spell>0){add(o,'spells',1);add(o,'spellT',spell);o.spellMax=Math.max(o.spellMax??0,spell);if(spell>=60)add(o,'spells60',1);}spell=0;};
 for(let k=0;k<frames.length;k++){
  const f=frames[k],dt=Math.min(.5,Math.max(0,(frames[k+1]?.time??f.time)-f.time));
  if(f.restart){close();continue;}
  add(o,'live',dt);spell+=dt;
 }
 close();
 const TOUCH=['receive','turnover','save','goal','foul','half','end','stoppage','tackle','block','clearance','shot','pass'];
 for(const t of r.mode.at as number[]){
  add(o,'hits',1);
  const before=[...ev].reverse().find(e=>e.time<=t+1e-9&&e.actor&&['pass','clearance','shot','save','block','tackle','turnover','receive','feint','restart'].includes(e.kind));
  if(before?.kind!=='pass')add(o,'loose',1);
  const next=ev.find(e=>e.time>t+1e-9&&TOUCH.includes(e.kind));
  const a=frames[fIdx(t)].ball,b=frames[fIdx(next?next.time:t)].ball,run=dist(a,b);
  if(run>=20)add(o,'long20',1);if(Math.abs(a.x-b.x)>=24)add(o,'along24',1);
 }
 const at=r.mode.at as number[];
 for(let e=0;e<ev.length;e++){
  const x=ev[e];if(x.kind!=='clearance'||!x.actor)continue;
  add(o,'clears',1);
  const hit=at.find(t=>t>x.time+1e-9),touch=ev.slice(e+1).find(y=>['receive','turnover','save','goal','foul','half','end','stoppage','tackle','block'].includes(y.kind));
  if(hit===undefined||hit>x.time+4||(touch&&touch.time<hit))continue;
  add(o,'clearGlass',1);
  const nextHas=ev.slice(e+1).find(y=>y.time>hit&&['receive','turnover','save'].includes(y.kind)&&y.actor);
  if(nextHas&&nextHas.time-x.time<6&&sideOf(nextHas.actor)!==sideOf(x.actor))add(o,'clearBack',1);
 }
 // (20 Dec, where the Jar's goals come from) shots that meet the glass before anyone touches them: how far the ball then
 // runs along the pitch before the next touch, and whether the shooting side has it next (a second chance) and shoots
 // again within 8 s
 const SHOT_TOUCH=['receive','turnover','save','goal','foul','half','end','stoppage','tackle','block','clearance'];
 for(let e=0;e<ev.length;e++){
  const x=ev[e];if(x.kind!=='shot'||!x.actor)continue;
  add(o,'shots',1);
  const hit=at.find(t=>t>x.time+1e-9),touch=ev.slice(e+1).find(y=>SHOT_TOUCH.includes(y.kind));
  if(hit===undefined||hit>x.time+3||(touch&&touch.time<hit))continue;
  add(o,'shotGlass',1);
  const next=ev.slice(e+1).find(y=>y.time>hit&&['receive','turnover','save'].includes(y.kind)&&y.actor);
  const a=frames[fIdx(hit)].ball,b=frames[fIdx(next?next.time:hit)].ball;add(o,'shotBackRun',Math.abs(a.x-b.x));
  if(next&&sideOf(next.actor)===sideOf(x.actor)){add(o,'shotBackMine',1);
   if(ev.slice(e+1).some(y=>y.kind==='shot'&&y.time>next.time&&y.time-next.time<8&&sideOf(y.actor)===sideOf(x.actor)))add(o,'shotAgain',1);}
 }
 // each goal by where it came from (the last 10 s of its side's play): a shot of theirs that met the glass and came back
 // to them; a glass pass of theirs; another ball off the glass they then had; or no glass at all
 for(const g of ev.filter(e=>e.kind==='goal'&&e.side!==undefined)){
  const s=g.side,back=ev.filter(e=>e.time<g.time&&e.time>=g.time-10);
  const lostAt=Math.max(-Infinity,...back.filter(e=>(e.kind==='receive'||e.kind==='turnover')&&e.actor&&sideOf(e.actor)!==s).map(e=>e.time));
  const ours=back.filter(e=>e.time>lostAt);
  const shotsBefore=ours.filter(e=>e.kind==='shot'&&sideOf(e.actor)===s);
  const shotBack=shotsBefore.slice(0,-1).some(sh=>at.some(t=>t>sh.time&&t<sh.time+3));
  const glassPass=ours.some(e=>e.kind==='pass'&&e.bank&&sideOf(e.actor)===s);
  const anyGlass=at.some(t=>t>lostAt&&t>=g.time-10&&t<g.time);
  add(o,shotBack?'goalShotBack':glassPass?'goalGlassPass':anyGlass?'goalOtherGlass':'goalNoGlass',1);
 }
 // possessions: the side on the ball changes (a frame with an owner of the other side); settled ones last 6 s or more
 let side=-1,since=0;
 for(const f of frames){if(f.restart||!f.ball.owner)continue;const sd=sideOf(f.ball.owner);if(sd!==side){if(side>=0){add(o,'poss',1);if(f.time-since>=6)add(o,'poss6',1);}side=sd;since=f.time;}}
 for(const k of Object.keys(o))o[k]=Math.round(o[k]*1000)/1000;
 return o;
}

export function jar(r:any){
 if(r.mode?.kind!=='jar')return null;
 const ev=r.events as any[],out:Record<string,Acc>={};
 for(const t of r.mode.at as number[]){
  const before=[...ev].reverse().find(e=>e.time<=t+1e-9&&e.actor&&['pass','clearance','shot','save','block','tackle','turnover','receive','feint','restart'].includes(e.kind));
  const last=before?.kind==='pass'||before?.kind==='clearance'||before?.kind==='shot'||before?.kind==='save'||before?.kind==='block'?before.kind:'other';
  const mine=sideOf(before?.actor);
  const next=ev.find(e=>e.time>t+1e-9&&['receive','turnover','save','goal','out','foul','half','end','stoppage'].includes(e.kind));
  let who='dead',dt=0;
  if(next&&['receive','turnover','save'].includes(next.kind)){
   const s=sideOf(next.actor);who=s===mine?'mine':'theirs';dt=next.time-t;
   if(last==='pass'&&next.kind==='receive'&&next.actor===before.target)who='target';
  }
  const o=out[last]??=({});add(o,'n',1);add(o,who,1);add(o,'secs',dt);
 }
 return out;
}
