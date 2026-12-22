// Cards, first set (22 Dec 2026, evidence only): the pure read of one raw engine result for the lab screen. No imports;
// nothing here changes a match. What each row keeps (screen.ts reads the rows; it plays nothing):
//  - the card as it went (result.cards), its moments by kind, its window [from, to] (to: its close, or the whistle);
//  - every goal and shot as [second, side] (the window's goals and shots for and against are read by screen.ts, beside
//    the same task's match without the card: before the fire the two are the same match);
//  - breakage: the longest restart (a stuck dead ball), the longest live stretch the ball moved under 1 m in 10 s with
//    nobody on it, and the longest live stretch an outfielder on his feet moved under 0.5 m (a frozen man);
//  - what this card's piece of football did: per power, below.
const L=48;
const r1=(x:number)=>Math.round(x*10)/10;
type Ev={time:number;kind:string;side?:0|1;actor?:string;target?:string;cardMoment?:{kind:string;player?:string};card?:{on:boolean};state?:{id:string;on:boolean};restartKind?:string;injury?:unknown};
export function readCards(r:any,t:{power?:string;side?:0|1}){
 const events:Ev[]=r.events,frames:any[]=r.frames,roster:any[]=r.players;
 const end=r.played??r.duration;
 const goals=events.filter(e=>e.kind==='goal').map(e=>[r1(e.time),e.side]);
 const shots=events.filter(e=>e.kind==='shot').map(e=>[r1(e.time),roster.find((p:any)=>p.id===e.actor)?.side]);
 // tackles (the tackler's side) and men going to the floor (an outfielder's duty turning 'down', his side): what a window
 // looks like on the discs
 const tk=events.filter(e=>e.kind==='tackle').map(e=>[r1(e.time),roster.find((p:any)=>p.id===e.actor)?.side]);
 const floor:any[]=[],lying=new Set<string>();
 // breakage, from the frames (10 a second)
 let gather=0,gatherFrom=-1,still=0,frozen=0;
 const ID=[0,1,2,3,4,5,6,7,8,9];
 const win:any[]=[];const moved=new Map<string,{x:number;y:number;t:number}>();
 for(const f of frames){
  if(f.restart){if(gatherFrom<0)gatherFrom=f.time;gather=Math.max(gather,f.time-gatherFrom);win.length=0;moved.clear();continue;}
  gatherFrom=-1;
  // the ball: nobody on it, and under 1 m in the last 10 s
  win.push({t:f.time,x:f.ball.x,y:f.ball.y,o:f.ball.owner});while(win.length&&win[0].t<f.time-10)win.shift();
  if(win.length&&f.time-win[0].t>=9.9&&win.every(w=>!w.o)){const d=Math.max(...win.map(w=>Math.hypot(w.x-f.ball.x,w.y-f.ball.y)));if(d<1)still=Math.max(still,f.time-win[0].t);}
  // a man on his feet who has not moved half a metre since
  (f.lineup??ID).forEach((ri:number,k:number)=>{
   const p=roster[ri],q=f.players[k];if(!p||!q||p.role==='GK')return;
   if(q.duty==='down'){if(!lying.has(p.id)){lying.add(p.id);floor.push([r1(f.time),p.side]);}return;}lying.delete(p.id);
   const m=moved.get(p.id);if(!m||Math.hypot(q.x-m.x,q.y-m.y)>.5){moved.set(p.id,{x:q.x,y:q.y,t:f.time});return;}
   frozen=Math.max(frozen,f.time-m.t);
  });
 }
 const card=r.cards?.[0],out:any={goals,shots,tk,floor,end:r1(end),duration:r.duration,score:r.score,gather:r1(gather),still:r1(still),frozen:r1(frozen)};
 if(!card)return out;
 const from=card.from,to=card.until===undefined?end:Math.min(card.until,end),side=card.side;
 const moments:Record<string,number>={};for(const e of events)if(e.kind==='cardMoment')moments[e.cardMoment!.kind]=(moments[e.cardMoment!.kind]??0)+1;
 Object.assign(out,{card:{status:card.status,from:from===undefined?undefined:r1(from),to:from===undefined?undefined:r1(to),times:card.times?.map(r1)},moments});
 if(from===undefined)return out;
 const inWin=(e:{time:number})=>e.time>=from-1e-6&&e.time<=to+1e-6;
 const sideOf=(id?:string)=>roster.find((p:any)=>p.id===id)?.side;
 const x:any={};
 const stateMen=[...new Set(events.filter(e=>e.kind==='state'&&e.state!.on&&inWin(e)&&e.side===side).map(e=>e.actor!))];
 const topSpeed=(ids:string[],a:number,b:number)=>{let m=0;for(const f of frames){if(f.time<a||f.time>b)continue;(f.lineup??ID).forEach((ri:number,k:number)=>{if(ids.includes(roster[ri]?.id)){const q=f.players[k];m=Math.max(m,Math.hypot(q.vx,q.vy));}});}return r1(m);};
 switch(t.power){
  case 'ten-out-of-ten':case 'the-man-he-will-be':{
   x.men=stateMen;x.shots=events.filter(e=>e.kind==='shot'&&inWin(e)&&stateMen.includes(e.actor!)).length;
   x.goals=events.filter(e=>e.kind==='goal'&&inWin(e)&&stateMen.includes((e as any).lastTouch)).length;x.top=topSpeed(stateMen,from,to);
   // his energy at the fire and at the close (tireless: the same)
   const energy=(id:string,at:number)=>{const f=frames.find(f=>f.time>=at);if(!f)return null;const k=(f.lineup??ID).findIndex((ri:number)=>roster[ri]?.id===id);return k<0?null:r1(f.players[k].energy);};
   x.energy=stateMen.map(id=>[energy(id,from+.2),energy(id,to-.2)]);break;}
  case 'phantom-penalty':{
   const ph=events.find(e=>e.kind==='cardMoment'&&e.cardMoment!.kind==='phantom');
   if(ph){const g=events.find(e=>e.kind==='goal'&&e.time>ph.time&&e.time<ph.time+20);x.penaltyGoal=!!g&&g.side===side;x.at=r1(ph.time);
    // what happened next (the penalty's own events): kind, and the restart it was
    x.after=events.filter(e=>e.time>ph.time&&e.time<ph.time+20&&e.kind!=='state').slice(0,8).map(e=>e.kind+(e.restartKind?':'+e.restartKind:''));
    // the kick itself: where he aimed, how hard, where their keeper stood, and what came of it (the tuning round's Glass House question)
    const kick:any=events.find(e=>e.time>ph.time&&e.kind==='shot'&&(e as any).restartKind==='penalty');
    if(kick){const k=roster.findIndex((p:any)=>p.side!==side&&p.role==='GK'),fr=frames.find(f=>f.time>=kick.time-1e-6),at=fr?(fr.lineup??ID).indexOf(k):-1,next=events.find(e=>e.time>kick.time&&['goal','save','block','out','glass'].includes(e.kind));
     // and the flight: the ball and their keeper 0.1, 0.2, 0.3 s after the strike (the Glass House question)
     const path=[.1,.2,.3].map(d=>{const g=frames.find(f=>f.time>=kick.time+d-1e-6);if(!g)return null;const ki=(g.lineup??ID).indexOf(k);return [r1(g.ball.x),r1(g.ball.y),r1(g.ball.z),ki>=0?r1(g.players[ki].x):null,ki>=0?r1(g.players[ki].y):null];});
     x.kick={aimY:r1(kick.shot?.aim?.y??NaN),speed:r1(Math.hypot(kick.shot?.velocity?.vx??0,kick.shot?.velocity?.vy??0)),keeper:at>=0?[r1(fr.players[at].x),r1(fr.players[at].y)]:null,next:next?.kind,path};}}
   break;}
  case 'no-whistle':{
   x.fouls=events.filter(e=>e.kind==='foul'&&inWin(e)).length;x.playOn=moments['play-on']??0;x.shaken=moments.shaken??0;
   x.injuries=events.filter(e=>e.kind==='injury'&&inWin(e)).length;x.tackles=events.filter(e=>e.kind==='tackle'&&inWin(e)).length;break;}
  case 'ghost-tackle':x.ghosts=moments.ghost??0;break;
  case 'the-line':x.offsides=events.filter(e=>e.kind==='offside'&&inWin(e)).length;break;
  case 'fly-keeper':case 'trojan-corner':{
   const keepers=[...new Set(events.filter(e=>e.kind==='cardMoment'&&e.cardMoment!.kind==='keeper-up').map(e=>e.actor!))];
   let deep=0;for(const f of frames){if(f.time<from)continue;(f.lineup??ID).forEach((ri:number,k:number)=>{const p=roster[ri];if(p&&keepers.includes(p.id)){const q=f.players[k];deep=Math.max(deep,p.side===0?q.x:L-q.x);}});}
   x.keeperDepth=r1(deep);x.ups=moments['keeper-up']??0;
   // goals into the keeper's goal while he was up, or in the 20 s after he came back (the empty goal)
   const ups=events.filter(e=>e.kind==='cardMoment'&&(e.cardMoment!.kind==='keeper-up'||e.cardMoment!.kind==='keeper-back')).map(e=>({t:e.time,up:e.cardMoment!.kind==='keeper-up',s:sideOf(e.actor)}));
   const spans:[number,number,number][]=[];let open:any=null;for(const u of ups){if(u.up)open=u;else if(open){spans.push([open.t,u.t+20,open.s]);open=null;}}if(open)spans.push([open.t,end,open.s]);
   x.emptyNetGoals=events.filter(e=>e.kind==='goal'&&spans.some(([a,b,s])=>e.time>=a&&e.time<=b&&e.side!==s)).length;
   x.keeperSideGoals=events.filter(e=>e.kind==='goal'&&spans.some(([a,b,s])=>e.time>=a&&e.time<=b&&e.side===s)).length;
   if(t.power==='trojan-corner')x.corners=card.times?.length??(card.status==='fired'?1:0);
   break;}
  case 'shut-the-shop':{
   x.clearances=events.filter(e=>e.kind==='clearance'&&inWin(e)&&sideOf(e.actor)===side).length;
   const theirs=events.filter(e=>e.kind==='shot'&&inWin(e)&&sideOf(e.actor)!==side);x.theirShots=theirs.length;
   // (tuning round) how far out they shot from (m from the goal's centre), how many our men blocked, and the goals' shots
   const far=(e:any)=>{const o=e.shot?.origin;return o?Math.hypot((side===0?0:L)-o.x,o.y):NaN;};
   x.shots10=theirs.filter(e=>far(e)<10).length;x.shots16=theirs.filter(e=>far(e)>=10&&far(e)<16).length;x.shotsFar=theirs.filter(e=>far(e)>=16).length;
   x.blocks=events.filter(e=>e.kind==='block'&&inWin(e)&&sideOf(e.actor)===side).length;
   x.goalFrom=events.filter(e=>e.kind==='goal'&&inWin(e)&&e.side!==side).map(g=>{const sh=theirs.filter(e=>e.time<=g.time).at(-1);return sh?r1(far(sh)):null;});
   break;}
  case 'the-tunnel':{
   const tu=events.find(e=>e.kind==='cardMoment'&&e.cardMoment!.kind==='tunnel');if(tu){x.man=tu.actor;x.replaced=!!tu.target;}break;}
  case 'not-over':{
   const at=from;x.scoreAt=[events.filter(e=>e.kind==='goal'&&e.time<at&&e.side===0).length,events.filter(e=>e.kind==='goal'&&e.time<at&&e.side===1).length];
   x.extraGoals=events.filter(e=>e.kind==='goal'&&e.time>=at).map(e=>e.side);x.end=r1(end);break;}
 }
 out.x=x;return out;
}
