// The referee's bookings, the counting run (22 Dec 2026, evidence only): one match of tasks.mjs on one engine revision,
// played as lib/ballers/compute.ts computeMatch plays a league match (its team, orders and injuries input), with the
// engine's `bookings` key when the task asks for it.
// `full`: sha256 over the whole engine result, key by key, WITHOUT the `bookings` record: equal = the same football.
import {createHash} from 'node:crypto';
import {runMatch} from '../../src/index';
import {engineTeam,sideOrders} from '../../../../lib/ballers/compute';

const hash=(r:any)=>{
 const h=createHash('sha256');
 for(const k of Object.keys(r)){if(k==='bookings')continue;h.update(k+'\0');const v=r[k];
  if(Array.isArray(v)){h.update('['+v.length+']');for(const e of v)h.update(JSON.stringify(e)??'u');}else h.update(JSON.stringify(v)??'u');}
 return h.digest('hex').slice(0,24);
};
const r2=(n:number)=>Math.round(n*100)/100;

export function play(t:any,key:boolean){
 const c0=process.cpuUsage(),sides=t.sides,teams=sides.map(engineTeam),input={v:1,match:t.id,seed:t.seed,kickoff:t.kickoff,duration:900,sides};
 const subs=sideOrders(input as any,teams as any);
 const r:any=runMatch({fixture:{teams,seed:t.seed,kickoff:t.kickoff},durationSeconds:900,policy:'coordinated',substitutions:'none',record:true,
  ...(subs.orders.length?{substitutionOrders:subs.orders}:{}),injuries:t.injuries,...(key?{bookings:{v:1}}:{})} as any).result;
 const cpu=process.cpuUsage(c0),fouls=r.events.filter((e:any)=>e.kind==='foul'&&e.target);
 const out:any={full:hash(r),score:r.score,cpuMs:Math.round((cpu.user+cpu.system)/1000),fouls:fouls.length,statFouls:r.stats[0].fouls+r.stats[1].fouls,
  tackles:[r.stats[0].tackles,r.stats[1].tackles],possession:[r2(r.stats[0].possession),r2(r.stats[1].possession)]};
 if(!key)return out;
 // seconds on the pitch, from the frames' lineups
 const secs=new Map<number,number>();
 r.frames.forEach((f:any,i:number)=>{const n=r.frames[i+1];if(!n)return;const dt=n.time-f.time,line=f.lineup??f.players.map((_:any,j:number)=>j);for(const j of line)secs.set(j,(secs.get(j)??0)+dt);});
 const of=new Map<string,any>(sides.flatMap((s:any,side:number)=>s.players.map((p:any)=>[`${side}:${p.id}`,p])));
 out.men=r.players.map((p:any,j:number)=>({id:p.id,role:p.role,temper:of.get(p.id)?.temperament,secs:Math.round(secs.get(j)??0)})).filter((m:any)=>m.secs>0);
 out.bookings=r.bookings.map((b:any)=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,typeof v==='number'?r2(v):v])));
 // the check against the engine's own events: every foul on a man is in the book, in order
 out.matched=r.bookings.length===fouls.length&&r.bookings.every((b:any,i:number)=>b.time===fouls[i].time&&b.fouler===fouls[i].actor&&b.victim===fouls[i].target);
 // the 3.5 s up to each foul and 0.6 s after it, for the stills (results/traces*.jsonl, not committed)
 out.traces=r.bookings.map((b:any,i:number)=>({id:t.id,i,book:out.bookings[i],text:fouls[i].text,men:r.players.map((p:any)=>({id:p.id,side:p.side,role:p.role,n:p.number})),
  frames:r.frames.filter((f:any)=>f.time>=b.time-3.5&&f.time<=b.time+.6).map((f:any)=>({t:r2(f.time-b.time),line:f.lineup??f.players.map((_:any,j:number)=>j),
   p:f.players.map((p:any)=>[r2(p.x),r2(p.y),r2(p.vx),r2(p.vy)]),b:[r2(f.ball.x),r2(f.ball.y),r2(f.ball.z)],o:f.ball.owner??null}))}));
 return out;
}
