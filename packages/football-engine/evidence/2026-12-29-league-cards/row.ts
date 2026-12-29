// One match of tasks.mjs. Strength rows go through the app's own computeMatch (a league match: injuries, bookings, everyone at
// energy 100, no change orders, one side's card as printed). Stress rows call the engine directly, because only it takes
// the lab's forced blues.
import {computeMatch,engineTeam,type FrozenInput} from '../../../../lib/ballers/compute';
import {timeline} from '../../../../lib/ballers/replay';
import {shotChance} from '../../../../lib/ballers/chances';
import {runMatch} from '../../src/index';
import {createHash} from 'node:crypto';
import DATA from '../2026-12-29-man-swaps/sides.json';
import AGES from './ages.json';
const r3=(v:number)=>Math.round(v*1000)/1000;
function input(t:any):FrozenInput{
 const side=(code:string,s:0|1)=>{
  const x=(DATA as any).sides[code],a=(AGES as any)[code];
  const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:id,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'};};
  const five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=t.noBench?[]:x.bench.map((p:any,i:number)=>man(p,i,true));
  const age=Object.fromEntries([...a.five.map((v:number,i:number)=>[`${code}${i}`,v]),...(t.noBench?[]:a.bench.map((v:number,i:number)=>[`${code}b${i}`,v]))]);
  return {side:{club:{id:code,name:code,code,color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[],...(x.settings?{settings:x.settings}:{})},age};
 };
 const s=[side(t.home,0),side(t.away,1)];
 return {v:1,match:`card-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides:s.map(x=>x.side),injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15,age:s.map(x=>x.age)},bookings:{v:1},
  ...(t.power?{cards:[{id:`c${t.side}`,side:t.side,power:t.power,...(t.power==='the-man-he-will-be'?{age:s[t.side].age}:{})}]}:{})} as unknown as FrozenInput;
}
/** The whole engine result as a fingerprint: bookings alone, or a played card alone (forced), so two revisions can be compared. */
function print(t:any){
 const i=input(t),teams=(i.sides as any[]).map(engineTeam) as any;
 const r:any=runMatch({fixture:{teams,seed:i.seed,kickoff:i.kickoff},durationSeconds:900,injuries:i.injuries,...(t.only==='bookings'?{bookings:{v:1,...(t.force?{lab:{force:t.force.map(([s,slot,at]:number[])=>({side:s,player:teams[s].lineup[slot],at}))}}:{})}}:{}),
  ...(t.only==='cards'?{cards:[{id:'c',side:t.side,power:t.power,trigger:{kind:'always'}}]}:{}),...(t.mode?{mode:t.mode}:{})} as any).result;
 return {print:createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0,24),score:r.score,blues:r.blues?.length??0,bookings:r.bookings?.filter((b:any)=>b.reasons.length).length??0,fired:r.cards?.[0]?.status??null,frames:r.frames.length};
}
/** CPU: the same league match without the card and with it, back to back, twice, the order turned round; one worker a shard. [without, with] ms. */
function cost(t:any){
 const one=(x:any)=>{const a=process.cpuUsage(),r=computeMatch(input(x),undefined,{league:true}),u=process.cpuUsage(a);return {ms:(u.user+u.system)/1000,end:timeline(r.compact.header,r.compact.chunks).header.duration};};
 const plain={...t};delete plain.power;one(plain);const ms=[0,0],end=[0,0];for(const k of t.k%2?[0,1,1,0]:[1,0,0,1]){const r=one(k?t:plain);ms[k]+=r.ms;end[k]=r.end;}
 return {k:t.k,power:t.power,ms:ms.map(Math.round),end};
}
export function play(t:any){return t.cost?cost(t):t.only?{...t,...print(t)}:t.blues?stress(t):strength(t);}
function strength(t:any){
 const r=computeMatch(input(t),undefined,{league:true});if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
 const c=r.compact,us=t.side as 0|1,T=timeline(c.header,c.chunks),men=c.header.players,ev=T.events as any[],card=(c.chunks.at(-1) as any).cards?.[0]??null,from=card?.from??null;
 const xg=[0,0],xl=[0,0],gl=[0,0];
 for(const e of ev){if(e.k==='shot'){const s=(e.s??men.find(q=>q.i===e.a)?.side)===us?0:1,v=shotChance(e)??0;xg[s]+=v;if(from!==null&&e.t>=from)xl[s]+=v;}if(e.k==='goal'&&from!==null&&e.t>=from)gl[e.s===us?0:1]++;}
 const at450=ev.filter(e=>e.k==='goal'&&e.t<450000).reduce((d,e)=>d+(e.s===us?1:-1),0);
 return {k:t.k,home:t.home,away:t.away,side:us,power:t.power??null,seed:t.seed,build:r.engineBuild.slice(0,8),gf:c.score[us],ga:c.score[1-us],xf:r3(xg[0]),xa:r3(xg[1]),half:at450,
  fired:card?card.status==='fired':null,from,after:{g:gl,x:xl.map(r3)},end:T.header.duration,
  yellow:[us,1-us].map(s=>ev.filter(e=>e.k==='booking'&&e.s===s).length),blue:[us,1-us].map(s=>ev.filter(e=>e.k==='blue'&&e.bl?.m==='left'&&e.s===s).length),hurt:r.injuries?.length??0};
}
function stress(t:any){
 const i=input(t),teams=(i.sides as any[]).map(engineTeam) as any,wrong:string[]=[];
 const cards=[{id:'c0',side:0,power:t.power,trigger:{kind:'always'}}];
 const r:any=runMatch({fixture:{teams,seed:i.seed,kickoff:i.kickoff},durationSeconds:900,injuries:i.injuries as any,cards:cards as any,
  bookings:{v:1,lab:{force:t.blues.map(([s,slot,at]:number[])=>({side:s as 0|1,player:teams[s].lineup[slot],at}))}}} as any).result;
 // the match stays legal: who is on, from every frame
 const base=[0,1,2,3,4,5,6,7,8,9];let least=[5,5],noKeeper=0;const keepers=new Set(r.players.filter((p:any)=>p.role==='GK'||/0$/.test(p.id)&&!/b0$/.test(p.id)).map((p:any)=>p.id));
 for(const f of r.frames){
  const on=(f.lineup??base).map((k:number)=>r.players[k]);if(new Set(on.map((p:any)=>p.id)).size!==on.length)wrong.push(`twice ${f.time}`);
  for(const s of [0,1]){const n=on.filter((p:any)=>p.side===s);least[s]=Math.min(least[s],n.length);if(n.length>5)wrong.push(`six ${f.time}`);if(!n.some((p:any)=>keepers.has(p.id)||p.roles[0]==='GK'))noKeeper++;}
 }
 if(noKeeper)wrong.push(`no keeper in ${noKeeper} frames`);
 if(Math.min(...least)<3)wrong.push(`down to ${least}`);
 const end=r.frames.at(-1).time;if(end<899)wrong.push(`ended ${end}`);
 // a restart never hangs
 let since:number|null=null,longest=0;for(const f of r.frames){if(f.restart){since??=f.time;longest=Math.max(longest,f.time-since!);}else since=null;}
 if(longest>40)wrong.push(`a restart of ${longest.toFixed(0)} s`);
 const blues=r.blues.map((b:any)=>({p:b.player,at:b.given,left:b.left??null,back:b.back??null,how:b.how??null,serves:b.serves??null}));
 for(const b of r.blues){const q=r.players.find((p:any)=>p.id===(b.serves??b.player));if(b.left!==undefined&&q?.roles?.[0]==='GK')wrong.push(`a keeper served ${b.id}`);}
 // the man with the card's own state has it again when he is back in its window
 const c=r.cards[0],states=(r.states??[]).map((s:any)=>[s.player,s.id,Math.round(s.from),s.until===undefined?null:Math.round(s.until)]);
 for(const b of r.blues)if(b.back!==undefined&&t.power==='ten-out-of-ten'){const his=(r.states??[]).filter((s:any)=>s.player===(b.serves??b.player)&&s.id==='perfect');if(his.some((s:any)=>s.from<b.left)&&!his.some((s:any)=>s.from>=b.back-.1))wrong.push('his ten did not come back');}
 const held=c.split?.held?.length??0;
 // the quake: nobody long in the wrong half
 return {stress:true,k:t.k,power:t.power,blues:t.blues,noBench:!!t.noBench,score:r.score,card:{status:c.status,from:c.from??null},went:blues,least,longest:r3(longest),held,states:states.slice(0,8),end:r3(end),wrong};
}
