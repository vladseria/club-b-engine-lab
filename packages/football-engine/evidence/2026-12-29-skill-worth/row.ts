// What a point of each skill is worth (29 Dec 2026, evidence only): one match of tasks.mjs, computed by the app's own
// computeMatch with the keys a league match carries (15 minutes, the league's injuries, the referee's bookings).
// Invented men only. Habits are held at the averages of each job (the 19 Oct squad study's TRAITS), everyone starts at
// energy 100. The four on the bench are average men who come on only for an injury, a blue card or, in `subs`, an order.
import {computeMatch,type FrozenInput} from '../../../../lib/ballers/compute';
import {PRESETS} from '../../../../lib/ballers/league';
import {shotChance} from '../../../../lib/ballers/chances';

const SKILLS=['pace','stamina','control','reading','passing','finishing','defending','strength','aerial','setPieces','keeping'];
const JOBS_OF:Record<string,string[]>={'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W']};
const TRAITS:Record<string,Record<string,number>>={
 GK:{risk:.28,runs:.34,dribble:.07,comesShort:.34,discipline:.76,engagement:.54,keeperSweep:.31},
 CB:{risk:.40,runs:.44,dribble:.32,comesShort:.41,discipline:.80,engagement:.56,audacity:.50},
 W: {risk:.68,runs:.49,dribble:.46,comesShort:.55,discipline:.79,engagement:.56,audacity:.65},
 ST:{risk:.58,runs:.63,dribble:.38,comesShort:.36,discipline:.76,engagement:.54,audacity:.74},
};
/** The bench: the league's mean man for each job (15 Oct snapshot, as in the squad study). Order as SKILLS. */
const BENCH:[string,number[]][]=[
 ['GK',[5.3,6.8,6,8.5,5.3,2.5,3.9,6.1,6,4,8.3]],
 ['CB',[5,6.8,5,6.8,6.2,4,6.8,6.8,6.4,4.7,1]],
 ['W', [6.1,7.2,7.1,6.1,6.9,4.7,4.2,4.6,5.1,6.3,1]],
 ['ST',[5.4,6.3,5.6,6.1,5.1,8.2,2.8,6.7,6.3,6.4,1]],
];
const man=(id:string,number:number,job:string,v:number[])=>({id,name:id,short:id,number,roles:[job],skills:Object.fromEntries(SKILLS.map((k,i)=>[k,v[i]])),traits:{...TRAITS[job]},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'});

function side(t:any,s:0|1){
 const x=t.sides[s],code=s?'BBB':'AAA',jobs=JOBS_OF[x.formation];
 const five=x.skills.map((v:number[],i:number)=>man(`${code}${i}`,i+1,jobs[i],v));
 const bench=BENCH.map(([job,v],i)=>man(`${code}b${i}`,i+6,job,v));
 // two men ordered off when "tired" (code 95): the bench man of his job comes on, else the next outfielder not yet used
 const free=new Set([1,2,3]);
 const orders=(x.off??[]).map((slot:number,i:number)=>{
  const same=BENCH.findIndex(b=>b[0]===jobs[slot]),pick=free.has(same)?same:[...free][0];free.delete(pick);
  return {id:`${code}-o${i}`,in:`${code}b${pick}`,trigger:{kind:'tired',player:`${code}${slot}`,threshold:95}};});
 return {club:{id:code,name:code,code,color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...(PRESETS as any)[x.style]},captain:`${code}1`,
  lineup:five.map((p:any)=>p.id),bench:bench.map(p=>p.id),players:[...five,...bench],plans:[],...(orders.length?{substitutions:orders}:{})};
}
export const inputOf=(t:any)=>({v:1,match:`skill-worth-${t.n}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides:[side(t,0),side(t,1)],
 injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},fitness:{v:1},bookings:{v:1}}) as unknown as FrozenInput;

const r2=(v:number)=>Math.round(v*100)/100;
export function play(t:any){
 const c0=process.cpuUsage(),r=computeMatch(inputOf(t)),cpu=process.cpuUsage(c0),c=r.compact;
 if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
 const ev:any[]=c.chunks.flatMap(x=>x.e),frames:any[]=c.chunks.flatMap(x=>x.f),men=c.header.players;
 // good chances: every shot's own chance on the engine's read (who strikes it and who is in goal are not in it)
 const xg=[0,0];let unread=0;
 for(const e of ev){if(e.k!=='shot')continue;const s=e.s??men.find(p=>p.i===e.a)?.side,v=shotChance(e);if(v===null||s===undefined)unread++;else xg[s]+=v;}
 // each starter's minutes, from the frames' lineups
 const secs=new Map<number,number>();
 for(let i=1;i<frames.length;i++){const f=frames[i-1],dt=(frames[i].t-f.t)/1000;if(!(dt>0&&dt<5))continue;const line:number[]=f.l??f.p.map((_:any,j:number)=>j);for(const j of line)secs.set(j,(secs.get(j)??0)+dt);}
 const idx=(s:number,slot:number)=>men.find(p=>p.side===s&&p.id===`${s?'BBB':'AAA'}${slot}`)?.i;
 return {n:t.n,block:t.block,kind:t.kind,seed:t.seed,kick:t.kickoff,build:r.engineBuild.slice(0,8),f:t.sides.map((s:any)=>s.formation),st:t.sides.map((s:any)=>s.style),sk:t.sides.map((s:any)=>s.skills),
  ...(t.sides[0].off?{off:t.sides.map((s:any)=>s.off)}:{}),
  g:c.score,xg:xg.map(r2),unread,shots:c.stats.map(s=>s.shots),saves:c.stats.map(s=>s.saves),poss:c.stats.map(s=>r2(s.possession)),
  min:[0,1].map(s=>[0,1,2,3,4].map(k=>{const i=idx(s,k);return i===undefined?0:Math.round((secs.get(i)??0)/6)/10;})),
  spent:[0,1].map(s=>[0,1,2,3,4].map(k=>r2(r.energy?.find(e=>e.side===s&&e.id===`${s?'BBB':'AAA'}${k}`)?.spent??0))),
  hurt:r.injuries?.length??0,subs:(c.substitutionNotes??[]).flatMap(x=>x.notes as any[]).filter(x=>x.status==='made').length,cpu:Math.round((cpu.user+cpu.system)/1000)};
}
