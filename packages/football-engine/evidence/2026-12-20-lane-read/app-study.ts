// The league fix and two app suites (21 Dec 2026, evidence only). Plays matches only on the public lab (app-study.mjs).
//  - `starts` (verificare/ballers-match-settings.test.ts, "Sweeper ... sweeps more"): the test's own nine constructed starts,
//    10 s each, the away side on the ball, for one seed and one keeper setting. Per start: frames on the 'sweep' duty, the
//    sweeps (separate spells of it), the away side's balls in behind (a pass, ground or in the air, aimed past our last outfielder),
//    and on the depth starts the keeper's depth frames (as the test reads them).
//  - `match`: the same two sides (FC Prelungitorul's demo side, our keeper Mircea, against the direct scratch side) for a
//    whole 900 s match: sweep frames and spells, balls in behind, the keeper's mean depth while they have it 12-24 m out.
//  - `fitdiag` (verificare/ballers-fitness-compute.test.ts, "a real league match"): the test's 900 s input; every engine
//    frame at the half-time whistle (time, cut, restart, the first man's energy), the compact's chunk ends and their `en`,
//    and the frame the test reads at each.
// The helpers below are copies of the tests' own (sides, starts, inputs), kept in substance.
import {runTraining,runMatch,createTrainingSetup,type TrainingSetup} from '../../src/index';
import {engineTeam,computeMatch,validateInput,type FrozenInput,type FrozenSide} from '../../../../lib/ballers/compute';
import {demoSide,scratchSide,frozenSide} from '../../../../lib/ballers/lab/team';
import {ENGINE_BUILD} from '../../src/build-info';

// ---- verificare/ballers-match-settings.test.ts (copied)
const asPlayers=(side:ReturnType<typeof demoSide>)=>side.team.squad.map((p,i)=>({id:p.id,club_id:side.team.id,space:'test',name:p.name,short:side.players[i].short,number:i+1,roles:p.roles,archetype:'motor',temperament:'cold',note:p.note||'x',skills:p.skills,traits:p.traits,energy:p.energy,portrait:side.players[i].portrait,founder:false})) as never;
const home=demoSide(),away=scratchSide();
const approach={progression:'mixed',width:'standard',line:'standard',press:'balanced',commit:3,striker:'mixed',transition:'balanced'} as const;
const LINEUP=home.team.lineup;
function sides(settings?:unknown,lineup=LINEUP):[FrozenSide,FrozenSide]{return [
 frozenSide({id:'home',name:'Home',code:'HOM',color:'#FF3D7F'},asPlayers(home),{lineup,formation:'1-2-1',style:'balanced',approach,captain:null,settings} as never),
 frozenSide({id:'opp',name:'Opp',code:'OPP',color:'#C9CCD2'},asPlayers(away),{lineup:away.team.lineup,formation:'2-1-1',style:'direct',approach:{...approach,progression:'direct',width:'wide',press:'aggressive',commit:4,striker:'run'},captain:null} as never)];}
type P=[number,number,number,number,number];
const KEEPER_STARTS:(()=>TrainingSetup)[]=(()=>{
 const setup=(poses:P[],cx:number,cy:number)=>({scene:'middle' as const,poses:poses.map(([side,number,x,y,angle])=>({side:side as 0|1,number,x,y,angle})),ball:{side:1 as const,number:4,x:cx-.62,y:cy}});
 const mirrored=(scene:'middle'|'left'|'right')=>()=>{const s=createTrainingSetup(scene);return {...s,poses:s.poses.map(p=>({...p,side:(1-p.side) as 0|1,x:48-p.x,y:-p.y,angle:p.angle+Math.PI})),ball:{...s.ball,side:1 as const,x:48-s.ball.x,y:-s.ball.y}};};
 const level=(ry:number,cy=0)=>()=>setup([[0,1,2,0,0],[0,2,15,ry>0?ry-2:ry+2,0],[0,3,24,-7,0],[0,4,24,7,0],[0,5,30,0,0],[1,1,46,0,Math.PI],[1,2,34,0,Math.PI],[1,3,28,-6,Math.PI],[1,4,24,cy,Math.PI],[1,5,16,ry,Math.PI]],24,cy);
 const past=(rx:number,ry:number,cx:number,cy:number)=>()=>setup([[0,1,2,0,0],[0,2,15,ry/2,Math.PI],[0,3,26,-7,0],[0,4,26,7,0],[0,5,32,0,0],[1,1,46,0,Math.PI],[1,2,36,0,Math.PI],[1,3,30,-6,Math.PI],[1,4,cx,cy,Math.PI],[1,5,rx,ry,Math.PI]],cx,cy);
 return [mirrored('middle'),mirrored('left'),mirrored('right'),level(.5),level(-5,-2),level(5,2),past(12,0,21,0),past(11,-4,20,2),past(12,5,22,-1)];
})();

type R={players:{id:string;side:number;role:string}[];frames:{time:number;cut?:boolean;lineup?:number[];players:{x:number;duty?:string;energy?:number}[];ball:{x:number};restart?:boolean;control?:{owner:string}}[];events:{kind:string;time:number;actor?:string;pass?:{aim:{x:number;y:number}};aerial?:{aim:{x:number;y:number}}}[]};
const r2=(x:number)=>Math.round(x*100)/100;
/** What the keeper of side 0 did: sweep frames and spells, balls in behind from side 1, depth frames (12-24 m, not sweeping). */
function keeperFacts(r:R){
 const gk=r.players.findIndex(p=>p.side===0&&p.role==='GK');
 let frames=0,spells=0,on=false;const at:number[]=[];
 for(const f of r.frames){const k=f.lineup?f.lineup.indexOf(gk):gk,pose=k>=0?f.players[k]:undefined;const sw=pose?.duty==='sweep';if(sw){frames++;if(!on)spells++;}on=sw;
  if(pose&&!f.restart&&f.control&&r.players.find(p=>p.id===f.control!.owner)?.side===1&&f.ball.x>=12&&f.ball.x<=24&&!sw)at.push(pose.x);}
 // a ball in behind: side 1 plays a pass or loft aimed past our last outfielder (lowest x among side 0's outfielders then)
 let behind=0;
 for(const e of r.events){if(e.kind!=='pass')continue;const a=r.players.find(p=>p.id===e.actor);if(!a||a.side!==1)continue;
  const aim=e.pass?.aim??e.aerial?.aim;if(!aim)continue;const fr=r.frames.findLast(f=>f.time<=e.time);if(!fr)continue;
  const outs=r.players.map((p,i)=>({p,i})).filter(x=>x.p.side===0&&x.p.role!=='GK').map(x=>{const k=fr.lineup?fr.lineup.indexOf(x.i):x.i;return k>=0?fr.players[k]?.x:undefined;}).filter((v):v is number=>v!==undefined);
  if(outs.length&&aim.x<Math.min(...outs))behind++;}
 return {frames,spells,behind,depth:at.length?r2(at.reduce((a,b)=>a+b,0)/at.length):null,depthFrames:at.length};
}

// ---- verificare/ballers-fitness-compute.test.ts (copied)
const skills=(gk:boolean,n:number)=>({passing:5+n%3,control:5+n%4,finishing:gk?2:4+n%5,defending:5,pace:4+n%4,strength:5,stamina:3+n%5,reading:6,aerial:5,setPieces:5,keeping:gk?8:1});
function fside(tag:string,formation:FrozenSide['formation'],start:number[]=[]):FrozenSide{
 const players=Array.from({length:9},(_,n)=>({id:`${tag}000000-0000-4000-8000-00000000000${n}`,name:`${tag.toUpperCase()} Player ${n}`,short:`${tag}${n}`,number:n+1,
  roles:(n===0||n===8?['GK']:['CM','ST']) as FrozenSide['players'][number]['roles'],skills:skills(n===0||n===8,n),
  traits:{risk:.5,dribble:.45,runs:.5,comesShort:.4,engagement:.5,discipline:.8},energy:start[n]??100,archetype:n===0?'wall':'motor',temperament:'cold',note:'x',portrait:`p00${10+n}`}));
 const lineup=players.slice(0,5).map(p=>p.id);
 return {club:{id:`${tag}-club`,name:`Club ${tag}`,code:tag.toUpperCase().padEnd(3,'X'),color:'#FF3D7F'},formation,style:'balanced',
  approach:{progression:'mixed',width:'standard',line:'standard',press:'balanced',commit:3,striker:'mixed',transition:'balanced'},
  captain:lineup[2],lineup,bench:players.slice(5).map(p=>p.id),players,plans:[]} as never;
}
const finput=(duration:number,seed:number,extra:Partial<FrozenInput>={}):FrozenInput=>({v:1,match:'m',seed,kickoff:(seed%2) as 0|1,duration,
 sides:[fside('aa','1-2-1',[100,87.3,92.5,100,81.2]),fside('bb','2-1-1')],...extra} as never);
const engineRun=(inp:FrozenInput,orders:unknown[]=[])=>runMatch({fixture:{teams:inp.sides.map(engineTeam) as never,seed:inp.seed,kickoff:inp.kickoff},
 durationSeconds:inp.duration,policy:'coordinated',substitutions:'none',record:true,...(orders.length?{substitutionOrders:orders}:{})} as never).result as unknown as R;

function fitdiag(seed:number){
 const base=finput(900,seed,{fitness:{v:1}} as never);
 const order={id:'s1',in:(base.sides[0] as any).bench[0],out:(base.sides[0] as any).lineup[3],trigger:{kind:'half' as const}};
 const inp:FrozenInput={...base,sides:[{...base.sides[0],substitutions:[order]},base.sides[1]]} as never;
 const cm=computeMatch(validateInput(inp),undefined,{league:true} as never).compact as any;
 const r=engineRun(inp,[{...order,side:0}]);
 const half=cm.chunks.flatMap((c:any)=>c.e).find((e:any)=>e.k==='half');
 const at=half?r.frames.map((f,n)=>({n,f})).filter(x=>Math.round(x.f.time*1000)===half.t):[];
 return {half:half?.t??null,
  frames:at.map(x=>[x.n,x.f.cut?1:0,x.f.restart?1:0,Math.round(x.f.players[0]?.energy??-1),Math.round(x.f.players[1]?.energy??-1)]),
  ends:cm.chunks.map((c:any)=>{const last=c.f.at(-1);const ef=[...r.frames].reverse().find(f=>Math.round(f.time*1000)===last.t&&!f.cut);
   return [last.t,last.c??0,(last.en??[]).slice(0,3),ef?ef.players.slice(0,3).map(p=>Math.round(p.energy!)):null];})};
}

export function play(task:{kind:string;seed:number;setting?:string}){
 const t0=Date.now();let out:any;
 const settings=task.setting?{keeper:task.setting}:undefined;
 if(task.kind==='starts'){
  out=KEEPER_STARTS.map((start,i)=>{const teams=sides(settings).map(engineTeam) as never;
   const r=runTraining({fixture:{teams,seed:task.seed,kickoff:0},setup:start(),durationSeconds:10,policy:'coordinated',substitutions:'none'} as never).result as unknown as R;
   return {start:i,...keeperFacts(r)};});
 }else if(task.kind==='match'){
  const teams=sides(settings).map(engineTeam) as never;
  const r=runMatch({fixture:{teams,seed:task.seed,kickoff:task.seed%2},durationSeconds:900,policy:'coordinated',substitutions:'none',record:true} as never).result as unknown as R&{score:number[]};
  out={...keeperFacts(r),score:r.score};
 }else if(task.kind==='trace8'||task.kind==='trace7'){
  // (the Sweeper finding) one start traced: the away carrier's choices (time, action, reason), every pass (time, ground or
  // in the air, target, aim, struck speed), the runner and our keeper where they are at each pass, the keeper's first sweep
  // frame, and what became of the ball (the next owner, and when)
  const start=KEEPER_STARTS[task.kind==='trace8'?8:7],teams=sides(settings).map(engineTeam) as never;
  const r=runTraining({fixture:{teams,seed:task.seed,kickoff:0},setup:start(),durationSeconds:10,policy:'coordinated',substitutions:'none'} as never).result as any;
  const P=r.players,gk=P.findIndex((p:any)=>p.side===0&&p.role==='GK'),carrier=P.findIndex((p:any)=>p.side===1&&p.number===4),runner=P.findIndex((p:any)=>p.side===1&&p.number===5);
  const at=(t:number)=>r.frames.findLast((f:any)=>f.time<=t+1e-9);
  const pos=(f:any,i:number)=>f?[r2(f.players[i].x),r2(f.players[i].y)]:null;
  const passes=r.events.filter((e:any)=>e.kind==='pass'&&P.find((p:any)=>p.id===e.actor)?.side===1).map((e:any)=>{const f=at(e.time),next=r.frames.find((g:any)=>g.time>e.time+.05&&g.ball.owner);
   return {t:r2(e.time),by:P.find((p:any)=>p.id===e.actor)?.number,air:!!e.aerial,target:P.find((p:any)=>p.id===e.target)?.number??null,aim:e.pass?.aim?[r2(e.pass.aim.x),r2(e.pass.aim.y)]:e.aerial?[r2(e.aerial.aim.x),r2(e.aerial.aim.y)]:null,
    speed:r2(e.pass?.actualSpeed??e.aerial?.actualSpeed??NaN),runner:pos(f,runner),keeper:pos(f,gk),next:next?[r2(next.time),P.find((p:any)=>p.id===next.ball.owner)?.side,P.find((p:any)=>p.id===next.ball.owner)?.number]:null};});
  const sweepAt=r.frames.find((f:any)=>f.players[gk]?.duty==='sweep');
  out={choices:r.choices.filter((c:any)=>c.player===carrier).map((c:any)=>[r2(c.time),c.action??c.kind,c.reason]).slice(0,30),passes,sweep:sweepAt?r2(sweepAt.time):null,
   shots:r.events.filter((e:any)=>e.kind==='shot').map((e:any)=>[r2(e.time),P.find((p:any)=>p.id===e.actor)?.number]),
   events:r.events.filter((e:any)=>['pass','receive','feint','beat','tackle','turnover','shot','save','out','goal','clearance'].includes(e.kind)).map((e:any)=>[r2(e.time),e.kind,P.find((p:any)=>p.id===e.actor)?.side,P.find((p:any)=>p.id===e.actor)?.number]).slice(0,30)};
 }else if(task.kind==='fitdiag')out=fitdiag(task.seed);
 else throw Error('unknown kind '+task.kind);
 return {kind:task.kind,seed:task.seed,setting:task.setting??null,out,build:ENGINE_BUILD.slice(0,8),ms:Date.now()-t0};
}
