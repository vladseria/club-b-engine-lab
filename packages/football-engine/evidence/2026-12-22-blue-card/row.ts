// The blue card (22 Dec 2026, evidence only): one match of tasks.mjs on one engine revision, played as
// lib/ballers/compute.ts computeMatch plays a league match (its team, orders and injuries input), with the engine's
// `bookings` key as the task gives it (none: the match as it is today).
// `full`: sha256 over the whole engine result, key by key: equal = the same match, everything included.
// `football`: the same without what the bookings write (the `booking` and `blue` events, the two records, and each frame's
// `event`, which is only the index of the newest event): equal = the same football.
// `kept`: a match with a blue comes back in the stored replay's shape too (header, chunks, score, stats, players, subNotes).
import {createHash} from 'node:crypto';
import {runMatch,ENGINE_BUILD} from '../../src/index';
import {compact,engineTeam,sideOrders} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';

const hash=(r:any)=>{
 const h=createHash('sha256');
 for(const k of Object.keys(r)){h.update(k+'\0');const v=r[k];
  if(Array.isArray(v)){h.update('['+v.length+']');for(const e of v)h.update(JSON.stringify(e)??'u');}else h.update(JSON.stringify(v)??'u');}
 return h.digest('hex').slice(0,24);
};
const football=(r:any)=>{const {bookings,blues,...x}=r;return hash({...x,frames:r.frames.map(({event,...f}:any)=>f),events:r.events.filter((e:any)=>e.kind!=='booking'&&e.kind!=='blue')});};
const r1=(n:number)=>Math.round(n*10)/10,r2=(n:number)=>Math.round(n*100)/100;

export function play(t:any,bookings:any,keep:boolean){
 const c0=process.cpuUsage(),sides=t.sides,teams=sides.map(engineTeam),input:any={v:1,match:t.id,seed:t.seed,kickoff:t.kickoff,duration:900,sides,...(bookings?{bookings:{v:1}}:{})};
 const subs=sideOrders(input,teams as any);
 const r:any=runMatch({fixture:{teams,seed:t.seed,kickoff:t.kickoff},durationSeconds:900,policy:'coordinated',substitutions:'none',record:true,
  ...(subs.orders.length?{substitutionOrders:subs.orders}:{}),injuries:t.injuries,...(bookings?{bookings}:{})} as any).result;
 const cpu=process.cpuUsage(c0),of=(k:string)=>r.events.filter((e:any)=>e.kind===k);
 // every 5 s of play: the ball's mean x, the share of live play side 0 had the ball, and the live seconds
 const bins:number[][]=[];let dead=0,odd=0;const n0=r.players.filter((p:any,i:number)=>i<10).length;
 r.frames.forEach((f:any,i:number)=>{const n=r.frames[i+1];if(!n)return;const dt=n.time-f.time;if(f.restart){dead+=dt;return;}
  const b=bins[Math.floor(f.time/5)]??=[0,0,0];b[0]+=f.ball.x*dt;b[1]+=(f.side===0?1:0)*dt;b[2]+=dt;
  if(f.players.some((p:any)=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<-6||p.x>54||Math.abs(p.y)>21))odd++;});
 const out:any={full:hash(r),football:football(r),score:r.score,cpuMs:Math.round((cpu.user+cpu.system)/1000),played:r1(r.played??900),half:r1(of('half')[0]?.time??0),men:n0,odd,
  goals:of('goal').map((e:any)=>[r1(e.time),e.side]),shots:of('shot').map((e:any)=>[r1(e.time),e.side,r2(e.shot?.assessment?.quality??-1)]),fouls:of('foul').length,
  restarts:of('restart').length,dead:r1(dead),made:r.substitutionNotes?.filter((n:any)=>n.status==='made').length??0,
  bins:Array.from({length:Math.ceil((r.played??900)/5)},(_,i)=>{const b=bins[i];return b&&b[2]>.05?[r1(b[0]/b[2]),r2(b[1]/b[2]),r1(b[2])]:0;})};
 if(!bookings)return {out};
 out.bookings=r.bookings.map((b:any)=>[r1(b.time),b.fouler,b.reasons.join('+'),b.blue?1:0]);
 out.blues=r.blues.map((b:any)=>({...b,role:r.players.find((p:any)=>p.id===(b.serves??b.player))?.role}));
 // each penalty: [its second, the side that shot, what came next up to the next goal or restart]
 out.pens=r.events.flatMap((e:any,i:number)=>{if(e.kind!=='shot'||e.restartKind!=='penalty')return [];const next:string[]=[];
  for(const n of r.events.slice(i+1)){if(n.kind==='blue'||n.kind==='booking')continue;if(n.kind==='restart')break;next.push(n.kind);if(n.kind==='goal')break;}return [[e.time,e.side,next.join(' ')]];});
 out.notes=(r.substitutionNotes??[]).map((n:any)=>({o:n.order,s:n.status,t:n.time,d:n.detail}));
 // how many are on, side by side, while the blues last: [side 0, side 1] -> seconds
 const on:Record<string,number>={};let line:number[]=[0,1,2,3,4,5,6,7,8,9];
 r.frames.forEach((f:any,i:number)=>{const n=r.frames[i+1];if(f.lineup)line=f.lineup;if(!n)return;const c=[0,0];for(const j of line)c[r.players[j].side]++;const k=c.join('v');on[k]=r1((on[k]??0)+n.time-f.time);
  if(line.length!==f.players.length)out.badLineup=(out.badLineup??0)+1;});
 out.on=on;
 let kept:any=null;
 if(keep&&r.blues.some((b:any)=>b.left!==undefined)){const cm=compact(input,r,{league:true}),header={...cm.header,engineBuild:ENGINE_BUILD};
  kept={task:t.id,seed:t.seed,header,chunks:cm.chunks,score:cm.score,stats:cm.stats,players:computedPlayerLines({compact:{header,chunks:cm.chunks,score:cm.score}} as any,{marks:true}),subNotes:cm.substitutionNotes??[]};}
 return {out,kept};
}
