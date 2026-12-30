// When they meet: one match of meet-tasks.mjs with any number of men with a trait on either side, a played card, a friendly mode or a
// blue card forced on one of them. League matches as in row.ts (injuries, bookings); a mode is a friendly's (neither).
import {computeMatch,compact,engineTeam,type FrozenInput} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {timeline} from '../../../../lib/ballers/replay';
import {shotChance} from '../../../../lib/ballers/chances';
import {runMatch} from '../../src/index';
import DATA from '../2026-12-29-man-swaps/sides.json';
import AGES from '../2026-12-29-league-cards/ages.json';
import PROFILES from './profiles.json';

const JOBS:Record<string,string[]>={'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W']};
const r3=(v:number)=>Math.round(v*1000)/1000;
type Man={who:string;slot:number;trait?:string;age?:number;them?:boolean};
export function input(t:any):FrozenInput{
 const side=(code:string,s:0|1,them:boolean)=>{
  const x=(DATA as any).sides[code],a=(AGES as any)[code],men=(t.men as Man[]).filter(m=>!!m.them===them);
  const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:id,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'} as any;};
  const five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=x.bench.map((p:any,i:number)=>man(p,i,true));
  const age:Record<string,number>=Object.fromEntries([...a.five.map((v:number,i:number)=>[`${code}${i}`,v]),...a.bench.map((v:number,i:number)=>[`${code}b${i}`,v])]);
  for(const m of men){const p=m.who==='avg'?(DATA as any).average[JOBS[x.formation][m.slot]]:(PROFILES as any)[m.who],q=five[m.slot];q.skills={...p.skills};q.traits={...p.traits};if(p.roles)q.roles=p.roles;if(m.trait)q.star=m.trait;if(m.age)age[q.id]=m.age;}
  return {side:{club:{id:code,name:code,code,color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[],...(x.settings?{settings:x.settings}:{}),...(!them&&t.mark!==undefined?{mark:`${t.opp}${t.mark}`}:{})},age};
 };
 const us=t.side as 0|1,s=[side(us===0?t.club:t.opp,0,us===1),side(us===0?t.opp:t.club,1,us===0)];
 return {v:1,match:`meet-${t.club}-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides:s.map(x=>x.side),
  ...(t.mode?{mode:t.mode}:{injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15,age:s.map(x=>x.age)},bookings:{v:1}}),
  ...(t.power?{cards:[{id:'c',side:us,power:t.power,...(t.power==='the-man-he-will-be'?{age:s[us].age}:{})}]}:{})} as unknown as FrozenInput;
}
/** The match, as the app computes it; with a forced blue (only the engine takes one) the same engine input by hand. */
export function compute(t:any){
 const i=input(t);
 if(!t.force){const r=computeMatch(i,undefined,{league:!t.mode});if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));return {i,compact:r.compact,build:r.engineBuild};}
 const teams=(i.sides as any[]).map(engineTeam) as any,stars=(i.sides as any[]).flatMap((s,side)=>s.players.filter((p:any)=>p.star).map((p:any)=>({side,player:p.id,trait:p.star})));
 const run:any=runMatch({fixture:{teams,seed:i.seed,kickoff:i.kickoff},durationSeconds:900,policy:'coordinated',substitutions:'none',record:true,injuries:i.injuries,stars,
  bookings:{v:1,lab:{force:t.force.map(([them,slot,at]:[boolean,number,number])=>{const s=them?1-t.side:t.side;return {side:s,player:teams[s].lineup[slot],at};})}}} as any);
 return {i,compact:compact(i,run.result,{league:true}),build:run.engineBuild,blues:run.result.blues};
}
/** CPU of a plain match and of the same match with all of it, back to back, the order turned round. */
function cost(t:any){
 const one=(x:any)=>{const a=process.cpuUsage();compute(x);const u=process.cpuUsage(a);return (u.user+u.system)/1000;};
 const plain={...t,men:t.men.map((m:Man)=>({...m,trait:undefined}))};delete plain.power;one(plain);const ms=[0,0];for(const k of t.k%2?[0,1,1,0]:[1,0,0,1])ms[k]+=one(k?t:plain);
 return {set:t.set,arm:t.arm,k:t.k,cost:true,ms:ms.map(Math.round)};
}
export function play(t:any){
 if(t.cost)return cost(t);
 const {compact:c,build,blues}=compute(t),us=t.side as 0|1,T=timeline(c.header,c.chunks),men=c.header.players,ev=T.events as any[],lines=computedPlayerLines({compact:c} as any)??[];
 const xg=[0,0];for(const e of ev)if(e.k==='shot')xg[(e.s??men.find(q=>q.i===e.a)?.side)===us?0:1]+=shotChance(e)??0;
 // faults: who is on, where, how fast, whether it ever stands still
 const wrong=new Set<string>();let line=men.filter(m=>m.slot>=0).map(m=>m.i),least=[5,5],noKeeper=0,fastest=[0,-1],since:number|null=null,longest=0,prev:any=null,ballOut=0;
 // live play: the share of it the ball is in our half, the longest it stays in theirs, the share of outfield man-time spent standing (under .3 m/s)
 let stood=0,live=0,inOurs=0,spell=0,pinned=0,manTime=0,still=0;const standing=new Map<number,number>();
 for(const f of T.frames){
  if(f.l)line=f.l;
  if(new Set(line).size!==line.length)wrong.add('a man twice');if(f.p.length!==line.length)wrong.add('men and places differ');
  if(!f.p.every((p:number[])=>Number.isFinite(p[0])&&Number.isFinite(p[1]))||!f.b.every((v:any)=>v===undefined||Number.isFinite(v)))wrong.add('not a number');
  if(f.p.some((p:number[])=>p[0]<-300||p[0]>5100||Math.abs(p[1])>1800))wrong.add('a man off the pitch');
  if(Math.abs(f.b[1])>2500||f.b[0]<-1000||f.b[0]>5800)ballOut++;
  const on=line.map(i=>men[i]);for(const s of [0,1]){const n=on.filter(p=>p.side===s);least[s]=Math.min(least[s],n.length);if(n.length>5)wrong.add('six men');if(!n.some(p=>p.slot===0||/b\d+$/.test(p.id)))noKeeper++;}
  if(f.r){since??=f.t;longest=Math.max(longest,f.t-since!);}else since=null;
  if(prev&&!f.c&&!f.r&&!prev.r&&f.t>prev.t&&prev.line===line&&prev.p.length===f.p.length)f.p.forEach((p:number[],j:number)=>{const v=Math.hypot(p[0]-prev.p[j][0],p[1]-prev.p[j][1])/100/((f.t-prev.t)/1000);if(v>fastest[0])fastest=[v,line[j]];});
  if(prev&&!f.c&&!f.r&&!prev.r&&f.t>prev.t&&f.t-prev.t<600){const dt=(f.t-prev.t)/1000,theirs=(us===0)===(f.b[0]>2400);live+=dt;if(!theirs){inOurs+=dt;spell=0;}else{spell+=dt;pinned=Math.max(pinned,spell);}
   if(prev.line===line&&prev.p.length===f.p.length)f.p.forEach((p:number[],j:number)=>{if(men[line[j]].slot===0)return;manTime+=dt;const v=Math.hypot(p[0]-prev.p[j][0],p[1]-prev.p[j][1])/100/dt;if(v<.3){still+=dt;standing.set(line[j],(standing.get(line[j])??0)+dt);}else standing.set(line[j],0);stood=Math.max(stood,standing.get(line[j])!);});}
  else if(f.r)spell=0;
  prev={t:f.t,p:f.p,r:f.r,line};
 }
 const end=T.frames.at(-1)!.t/1000;if(end<899)wrong.add(`ended at ${end}`);if(longest>40000)wrong.add(`a restart of ${Math.round(longest/1000)} s`);
 if(noKeeper&&!t.mode)wrong.add(`no keeper in ${noKeeper} frames`);if(!t.mode&&Math.min(...least)<3)wrong.add(`down to ${least}`);if(ballOut)wrong.add(`the ball far out ${ballOut}`);
 const st=(s:number)=>{const x=c.stats[s];return [x.passes,x.completed,x.shots,x.turnovers,x.fouls,Math.round(x.possession)];};
 const his=(t.men as Man[]).filter(m=>m.trait).map(m=>{const id=`${m.them?t.opp:t.club}${m.slot}`,l:any=lines.find((x:any)=>x.id===id)??{},i=men.find(p=>p.id===id)!.i;
  return {who:m.who,trait:m.trait,min:l.m,g:l.g??0,a:l.a??0,sh:l.sh??0,ps:l.ps??0,dr:l.dr??0,tk:l.tk??0,it:l.it??0,states:ev.filter(e=>e.k==='state'&&e.a===i).map(e=>[e.st.i,Math.round(e.t/1000),e.st.e?0:1])};});
 const card=(c.chunks.at(-1) as any).cards?.[0]??null;
 return {set:t.set,arm:t.arm,k:t.k,club:t.club,opp:t.opp,side:us,seed:t.seed,build:build.slice(0,8),mode:t.mode??null,power:t.power??null,fired:card?card.status:null,gf:c.score[us],ga:c.score[1-us],xf:r3(xg[0]),xa:r3(xg[1]),us:st(us),them:st(1-us),his,
  /** share of live play in our half; longest spell in theirs (s); share of outfield man-time standing; the longest one man stood in live play (s) */
  /** (set `mark`) each of their starters: passes to him, passes he took, shots, chances, goals; and whom he followed, from when */
  each:t.set==='mark'?[1,2,3,4].map(j=>{const id=`${t.opp}${j}`,i=men.find(q=>q.id===id)!.i,l:any=lines.find((x:any)=>x.id===id)??{};let x=0;for(const e of ev)if(e.k==='shot'&&e.a===i)x+=shotChance(e)??0;
   return [j,ev.filter(e=>e.k==='pass'&&e.g===i&&e.a!==i).length,ev.filter(e=>e.k==='receive'&&e.a===i).length,l.sh??0,r3(x),l.g??0];}):undefined,
  clients:t.set==='mark'?ev.filter(e=>e.k==='client').map(e=>[men.find(q=>q.i===e.g)!.id,Math.round(e.t/1000)]):undefined,
  where:[r3(inOurs/Math.max(1,live)),Math.round(pinned),r3(still/Math.max(1,manTime)),r3(stood)],
  fastest:[r3(fastest[0]),fastest[1]<0?null:men[fastest[1]].id],least,longest:Math.round(longest/1000),end,
  blues:blues?.map((b:any)=>[b.player,Math.round(b.left??-1),b.back===undefined?null:Math.round(b.back)])??null,states:ev.filter(e=>e.k==='state'&&!e.st.e).map(e=>[men.find(m=>m.i===e.a)?.id,e.st.i]),wrong:[...wrong]};
}
