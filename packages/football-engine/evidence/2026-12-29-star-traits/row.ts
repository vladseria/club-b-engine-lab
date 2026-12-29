// One match of tasks.mjs through the app's own computeMatch: a real side with one man (or an invented star in his place),
// with or without a trait. 15 minutes, a league match's injuries and bookings, everyone at energy 100, no change orders.
import {computeMatch,type FrozenInput} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {timeline} from '../../../../lib/ballers/replay';
import {shotChance} from '../../../../lib/ballers/chances';
import {shadowMan,setTraitLab} from '../../src/practice-star';
import DATA from '../2026-12-29-man-swaps/sides.json';
import PROFILES from './profiles.json';

const JOBS:Record<string,string[]>={'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W']};
const r3=(v:number)=>Math.round(v*1000)/1000;
export function input(t:any):FrozenInput{
 const side=(code:string,s:0|1)=>{
  const x=(DATA as any).sides[code],ours=code===t.club;
  const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:p.name,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'} as any;};
  const five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=x.bench.map((p:any,i:number)=>man(p,i,true));
  if(ours){const m=five[t.slot];if(t.who!=='own'){const p=t.who==='avg'?(DATA as any).average[JOBS[x.formation][t.slot]]:(PROFILES as any)[t.who];m.name=t.who;m.skills={...p.skills};m.traits={...p.traits};if(p.roles)m.roles=p.roles;}if(t.trait)m.star=t.trait;}
  return {club:{id:code,name:x.name,code,color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[],...(x.settings?{settings:x.settings}:{})};
 };
 const sides=[side(t.side===0?t.club:t.opp,0),side(t.side===0?t.opp:t.club,1)];
 return {v:1,match:`star-${t.club}-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides,injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},bookings:{v:1}} as unknown as FrozenInput;
}
export function compute(t:any){const i=input(t),back=setTraitLab(t.lab??{});let r;try{r=computeMatch(i);}finally{back();}if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));return {i,r};}
function hisShots(ev:any[],men:any[],mi:number,us:number){return ev.filter(e=>e.k==='shot'&&e.a===men[mi].i&&e.sh?.o&&e.rk!=='penalty').map(e=>{
 const later=ev.filter(x=>x.t>=e.t&&x!==e&&x.t<e.t+4000),stop=later.findIndex(x=>x.k==='shot'),run=stop<0?later:later.slice(0,stop),next=run.find(x=>x.k==='goal')??run.find(x=>x.k==='save'),o=e.sh.o,far=Math.hypot(us===0?48-o[0]/100:o[0]/100,o[1]/100);
 return [Math.round(far*10)/10,next?.k==='goal'||next?.k==='save'?1:0,next?.k==='goal'&&next.s===us?1:0,Math.round(e.t/1000)];});}
function stateTime(ev:any[],i:number,end:number){let on:number|null=null,sum=0;for(const e of ev)if(e.k==='state'&&e.a===i&&e.st?.i==='t10'){if(!e.st.e)on=e.t;else if(on!==null){sum+=e.t-on;on=null;}}return Math.round((sum+(on!==null?end*1000-on:0))/1000);}
/** What a trait costs to compute: the same match without it and with it, back to back, twice, the order turned round (only
 * neighbours compare: a worker slows as it goes). One worker a shard. Milliseconds of CPU: [without, with]. */
export function cost(t:any){
 const one=(x:any)=>{const a=process.cpuUsage();compute(x);const u=process.cpuUsage(a);return (u.user+u.system)/1000;};
 const plain={...t};delete plain.trait;delete plain.lab;one(plain);const ms=[0,0];for(const k of t.k%2?[0,1,1,0]:[1,0,0,1])ms[k]+=one(k?t:plain);
 return {cost:true,club:t.club,slot:t.slot,trait:t.trait,k:t.k,ms:ms.map(Math.round)};
}
export function play(t:any){
 if(t.cost)return cost(t);
 const t0=process.cpuUsage(),{i,r}=compute(t),cpu=process.cpuUsage(t0),us=t.side as 0|1,c=r.compact;
 const lines=computedPlayerLines(r);if(!lines)throw Error('no lines');
 const T=timeline(c.header,c.chunks),men=c.header.players,ev=T.events as any[],me=`${t.club}${t.slot}`,mi=men.findIndex(m=>m.id===me);
 // the man a t8 takes in this match, whether or not he has the trait
 const all=i.sides.flatMap((s:any,k)=>s.lineup.map((id:string,j:number)=>{const p=s.players.find((q:any)=>q.id===id);return {id:`${k}:${id}`,side:k,role:j===0?'GK':'X',skills:p.skills,traits:p.traits};}));
 const cid=shadowMan(all as any,us)!.id.slice(2),ci=men.findIndex(m=>m.id===cid);
 // frames: speed of him over the match by minute, how far he is from the client when they have the ball, who has it
 const speed:number[][]=Array.from({length:15},()=>[]),near=[0,0,0],spd=[0,0];const by=new Map<number,number>();let hold=0,theirs=0,prev:any=null,gap=0;
 let line=men.filter(m=>m.slot>=0).map(m=>m.i);
 for(const f of T.frames){
  if(f.l)line=f.l;
  const a=line.indexOf(men[mi].i),b=line.indexOf(men[ci].i);
  if(prev&&!f.c&&!f.r&&f.t>prev.t&&a>=0&&prev.a===a&&prev.f.p.length===f.p.length){
   const dt=(f.t-prev.t)/1000,p=f.p[a],q=prev.f.p[a],v=Math.hypot(p[0]-q[0],p[1]-q[1])/100/dt;
   if(v<12)speed[Math.min(14,Math.floor(f.t/60000))].push(v);
   if(f.ps!==us&&b>=0){theirs+=dt;line.forEach((i,j)=>{if(men[i].side!==us&&Math.hypot(p[0]-f.p[j][0],p[1]-f.p[j][1])<150)by.set(i,(by.get(i)??0)+dt);});const d=Math.hypot(p[0]-f.p[b][0],p[1]-f.p[b][1])/100;gap+=d*dt;if(d<1.5)near[0]+=dt;else if(d<3)near[1]+=dt;else near[2]+=dt;spd[0]+=v*dt;}
   if(f.o===men[ci].i)hold+=dt;
  }
  prev={t:f.t,f,a};
 }
 // long sprints (over 6 m/s for a second or more) by thirds of the match: his, and the mean of the other outfielders on the pitch
 const sprints=men.map(()=>[0,0,0]),run=men.map(()=>0);let at2=men.filter(m=>m.slot>=0).map(m=>m.i),pf:any=null;
 for(const f of T.frames){if(f.l)at2=f.l;if(pf&&!f.c&&!f.l&&f.t>pf.t&&pf.p.length===f.p.length){const dt=(f.t-pf.t)/1000;at2.forEach((i,j)=>{const v=Math.hypot(f.p[j][0]-pf.p[j][0],f.p[j][1]-pf.p[j][1])/100/dt,k=men.findIndex(m=>m.i===i);if(v>6&&v<12&&!f.r){const w=run[k];run[k]+=dt;if(w<1&&run[k]>=1)sprints[k][Math.min(2,Math.floor(f.t/300000))]++;}else run[k]=0;});}else run.fill(0);pf=f;}
 const rest=men.map((m,k)=>({m,k})).filter(x=>x.m.slot>0&&x.k!==mi);
 const top=(a:number[])=>{const s=a.slice().sort((x,y)=>x-y);return s.length>20?s[Math.floor(s.length*.98)]:null;},pool=(x:number,y:number)=>top(speed.slice(x,y).flat());
 const fast=(x:number,y:number)=>{const s=speed.slice(x,y).flat();return s.length?s.filter(v=>v>5.5).length/s.length:null;};
 const xg=[0,0];let cx=0;for(const e of ev)if(e.k==='shot'){const p=men.find(q=>q.i===e.a),s=e.s??p?.side,v=shotChance(e)??0;xg[s===us?0:1]+=v;if(e.a===men[ci].i)cx+=v;}
 const front=c.header.players.filter(m=>m.side!==us&&m.slot>0).sort((a,b)=>b.slot-a.slot)[0].id;
 const each=men.filter(m=>m.side!==us&&m.slot!==0).map(m=>{const l:any=lines.find(x=>x.id===m.id);if(!l)return null;let x=0;for(const e of ev)if(e.k==='shot'&&e.a===m.i)x+=shotChance(e)??0;
  return [m.id,ev.filter(e=>e.k==='pass'&&e.g===m.i&&e.a!==m.i).length,ev.filter(e=>e.k==='receive'&&e.a===m.i).length,l.sh??0,r3(x),r3(by.get(m.i)??0),l.g??0];}).filter(Boolean);
 const L=(id:string)=>{const l:any=lines.find(x=>x.id===id)??{};return [l.m,l.g,l.a,l.sh,l.kp,l.ps,l.pc,l.dr,l.tk,l.it,l.fc,l.ds].map(v=>Math.round(v??0));};
 const st=(s:number)=>{const x=c.stats[s];return [x.passes,x.completed,x.shots,x.turnovers,x.fouls,Math.round(x.possession)];};
 return {club:t.club,slot:t.slot,who:t.who,trait:t.trait?t.trait+(t.v?'/'+t.v:''):null,k:t.k,opp:t.opp,seed:t.seed,build:r.engineBuild.slice(0,8),cpu:Math.round((cpu.user+cpu.system)/1000),
  gf:c.score[us],ga:c.score[1-us],xf:r3(xg[0]),xa:r3(xg[1]),me:L(me),client:cid,cl:L(cid),
  /** passes played to the client, passes he took, seconds he had the ball, his chances */
  toClient:ev.filter(e=>e.k==='pass'&&e.g===men[ci].i&&e.a!==men[ci].i).length,took:ev.filter(e=>e.k==='receive'&&e.a===men[ci].i).length,theirPasses:ev.filter(e=>e.k==='pass'&&men.find(q=>q.i===e.a)?.side!==us).length,hold:r3(hold),cx:r3(cx),
  gap:r3(gap/Math.max(1,theirs)),near:near.map(x=>r3(x/Math.max(1,theirs))),his:r3(spd[0]/Math.max(1,theirs)),
  /** what he did: his shots [metres out, on target, goal, second]; take-ons tried and won; tackles that put a man down; passes he cut out; shots his side faced and conceded; seconds behind */
  hisShots:hisShots(ev,men,mi,us),feints:ev.filter(e=>e.k==='feint'&&e.a===men[mi].i).length,beat:ev.filter(e=>e.k==='beat'&&e.a===men[mi].i).length,
  saves:ev.filter(e=>e.k==='save'&&e.a===men[mi].i).length,faced:ev.filter(e=>e.k==='shot'&&(e.s??men.find(q=>q.i===e.a)?.side)!==us).length,state:stateTime(ev,men[mi].i,T.header.duration),
  yellows:ev.filter(e=>e.k==='booking'&&e.a===men[mi].i).length,
  sprints:sprints[mi],others:[0,1,2].map(j=>r3(rest.reduce((s,x)=>s+sprints[x.k][j],0)/rest.length)),
  /** each of their outfielders: passes to him, passes he took, shots, chances, seconds our man was within 1.5 m of him, goals */ each,front,theirs:r3(theirs),
  /** his top speed (98th percentile) and share of time over 5.5 m/s: minutes 1-5, 6-10, 11-15 */
  top:[pool(0,5),pool(5,10),pool(10,15)].map(v=>v&&r3(v)),fast:[fast(0,5),fast(5,10),fast(10,15)].map(v=>v===null?null:r3(v)),us:st(us),them:st(1-us)};
}
