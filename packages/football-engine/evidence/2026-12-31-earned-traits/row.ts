// One pair of tasks.mjs through the app's own computeMatch: the same match without and with a man's earned traits. 15 minutes, a league match's
// injuries and bookings, everyone at energy 100. When the minutes a trait works in never come (his side is never behind), the match with it is
// the same match, so it isn't played (`same`).
import {computeMatch,type FrozenInput} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {matchPlayerStats} from '../../../../lib/ballers/stats';
import {timeline} from '../../../../lib/ballers/replay';
import {shotChance} from '../../../../lib/ballers/chances';
import {earnedSpans} from '../../../../lib/ballers/earned-moments';
import {E,setEarnedLab} from '../../src/practice-earned';
import DATA from '../2026-12-31-new-side/sides.json';

const r2=(v:number)=>Math.round(v*100)/100;
type Span=[number,number];
/** The man, by what the trait is about: his place, whom he comes on for, or whom his side misses. */
function cast(x:any,id:string,k:number):{slot?:number;sub?:{bench:number;out:number};without?:number}{
 const f=x.five,outfield=[1,2,3,4],pick=(l:number[])=>l[Math.floor(k/13)%l.length],front=(p:any)=>['ST','W','AM'].includes(p.roles[0]);
 if(id==='e1'){const b=x.bench.map((p:any,i:number)=>i).filter((i:number)=>front(x.bench[i])),i=b.length?b[Math.floor(k/13)%b.length]:1,same=outfield.filter(j=>f[j].roles[0]===x.bench[i].roles[0]);return {sub:{bench:i,out:same[0]??4}};}
 if(id==='e2'){const l=outfield.filter(j=>f[j].skills.pace<7);return {slot:pick(l.length?l:[1])};}
 if(id==='e5')return {slot:0};
 if(id==='e8')return {slot:pick([1,2,3,4])};
 if(id==='e10'){const by=outfield.slice().sort((a,b)=>f[b].skills.finishing-f[a].skills.finishing);return {without:by[0],slot:by[1]};}
 return {slot:pick([4,3,2])};
}
function input(t:any,on:boolean){
 const c=cast((DATA as any)[t.us],t.traits[0].t,t.k);let him='';
 const side=(code:string,s:0|1)=>{
  const x=(DATA as any)[code],ours=code===t.us;
  const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:id,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'} as any;};
  let five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=x.bench.map((p:any,i:number)=>man(p,i,true));const extra:any={};
  if(ours){
   if(t.cost){if(on){five[0].earned=[{t:'e5',s:3}];five[1].earned=[{t:'e8',s:3},{t:'e2',s:3}];five[2].earned=[{t:'e6',s:3},{t:'e9',s:3},{t:'e2',s:3}];five[4].earned=[{t:'e10',s:3},{t:'e2',s:3}];extra.scorer='gone';}him=five[4].id;}
   else{
    // his side misses its scorer: a man of the bench plays in his place
    if(c.without!==undefined){const j=Math.max(1,bench.findIndex((p:any)=>['ST','W','AM'].includes(p.roles[0]))),b=bench[j];bench=bench.filter((p:any)=>p!==b);extra.scorer=five[c.without].id;five=five.map((p:any,i:number)=>i===c.without?b:p);}
    const m=c.sub?bench[c.sub.bench]:five[c.slot!];him=m.id;if(on)m.earned=t.traits.map((e:any)=>({...e}));
    if(c.sub)extra.substitutions=[{id:'o1',in:m.id,out:five[c.sub.out].id,trigger:{kind:'half'},notBefore:[455,540,630][t.k%3]}];
    if(!on)delete extra.scorer;
   }
  }
  return {club:{id:code,name:code,code:code.slice(0,3).padEnd(3,'X'),color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[],...extra};
 };
 const sides=t.side===0?[side(t.us,0),side(t.them,1)]:[side(t.them,0),side(t.us,1)];
 return {i:{v:1,match:`earned-${t.us}-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides,injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},fitness:{v:1},bookings:{v:1}} as unknown as FrozenInput,him};
}
/** The minutes a trait works in, read from any match by its rule (with or without the trait), ms. */
function windows(T:any,men:any[],mi:number,us:number,{t:id,s}:any):Span[]{
 const F=T.frames,end=F[F.length-1].t,n=s-1,m=men[mi],out:Span[]=[],first=men.filter(p=>p.slot>=0).map(p=>p.i);
 const goals=T.events.filter((e:any)=>e.k==='goal').map((e:any)=>({t:e.t,ours:e.s===us})),on=(t:number)=>{let l=first;for(const f of F){if(f.t>t)break;if(f.l)l=f.l;}return l.includes(m.i);};
 const half=T.events.find((e:any)=>e.k==='half')?.t,kick=half===undefined?undefined:T.events.find((e:any)=>e.t>=half&&e.rk==='kickoff'&&e.k!=='restart')?.t,clock=(shown:number)=>shown<=450000||kick===undefined?shown:kick+shown-450000;
 if(id==='e1'){const e=T.events.find((e:any)=>e.k==='substitution'&&e.a===m.i);if(e)out.push([e.t,end]);}
 if(id==='e2')out.push([clock(900000-60000*E.e2.minutes[n]),end]);
 if(id==='e6')out.push([0,60000*E.e6.minutes[n]]);
 if(id==='e10')out.push([0,end]);
 if(id==='e5')for(const g of goals)if(!g.ours&&on(g.t)){const to=Math.min(end,g.t+60000*E.e5.minutes[n]),l=out[out.length-1];if(l&&l[1]>=g.t)l[1]=to;else out.push([g.t,to]);}
 if(id==='e8'||id==='e9'){let d=0,open=-1;for(const g of goals){d+=g.ours?1:-1;if(open<0&&d<=(id==='e8'?-1:-2))open=g.t;else if(open>=0&&d>=0){out.push([open,g.t]);open=-1;}}if(open>=0)out.push([open,end]);}
 return out;
}
/** One match: his line and both sides', whole and inside the windows. */
function read(t:any,on:boolean){
 const t0=process.cpuUsage(),{i,him}=input(t,on),back=setEarnedLab(t.lab??{});let r:any,wins:Span[]=[];
 try{
  r=computeMatch(i);if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
  const cpu=process.cpuUsage(t0),T:any=timeline(r.compact.header,r.compact.chunks),men=r.compact.header.players as any[],mi=men.findIndex(m=>m.id===him),us=t.side,me=men[mi];
  // (two traits: the minutes of either)
  const all=t.traits.flatMap((x:any)=>windows(T,men,mi,us,x)).sort((a:Span,b:Span)=>a[0]-b[0]);for(const w of all){const l=wins[wins.length-1];if(l&&l[1]>=w[0])l[1]=Math.max(l[1],w[1]);else wins.push([...w] as Span);}
  const inside=(x:number)=>wins.some(w=>x>w[0]&&x<=w[1]),first=men.filter(m=>m.slot>=0).map(m=>m.i);
  // the frames a window is read from say who stands where from its first one on
  let l=first;const F=T.frames.map((f:any)=>{if(f.l)l=f.l;return {...f,l};});
  const part=(ev:any[],fr:any[],ms:number)=>{
   const line:any=matchPlayerStats(T.header,ev,fr,ms).find(q=>q.id===him)??{},side=[{g:0,x:0,sh:0},{g:0,x:0,sh:0}];let his=0,took=0,passes=0;
   for(const e of ev){const s=e.s??men.find(q=>q.i===e.a)?.side;if(e.k==='goal')side[s===us?0:1].g++;if(e.k==='shot'){const v=shotChance(e)??0;side[s===us?0:1].x+=v;side[s===us?0:1].sh++;if(e.a===me.i)his+=v;}if(e.k==='receive'&&e.a===me.i)took++;if(e.k==='pass'&&e.a===me.i)passes++;}
   let play=0,dist=0,sprint=0,ball=0,prev:any=null;const v:number[]=[];
   for(const f of fr){const a=f.l.indexOf(me.i);if(prev&&a>=0&&prev.l.indexOf(me.i)===a&&!f.c&&!f.r&&f.t>prev.t&&f.t-prev.t<1500){const dt=(f.t-prev.t)/1000,d=Math.hypot(f.p[a][0]-prev.p[a][0],f.p[a][1]-prev.p[a][1])/100;if(d/dt<13){play+=dt;dist+=d;v.push(d/dt);if(d/dt>6)sprint+=dt;if(f.o===me.i)ball+=dt;}}prev=f;}
   v.sort((a,b)=>a-b);
   return {play:r2(play),dist:Math.round(dist),sprint:r2(sprint),top:v.length>30?r2(v[Math.floor(v.length*.98)]):null,ball:r2(ball),took,passes,g:line.g??0,a:line.a??0,sh:line.sh??0,xg:r2(his),kp:line.kp??0,dr:line.dr??0,tk:line.tk??0,it:line.it??0,cl:line.cl??0,fc:line.fc??0,ca:line.ca??0,sf:line.sf??0,ss:line.ss??0,us:side.map(x=>[x.g,r2(x.x),x.sh])};
  };
  const mine:any=(computedPlayerLines(r)??[]).find((q:any)=>q.id===him)??{};
  return {cpu:Math.round((cpu.user+cpu.system)/1000),build:r.engineBuild.slice(0,8),score:[r.compact.score[us],r.compact.score[1-us]],mark:mine.mk??null,wins:wins.map(w=>w.map(Math.round)),spans:earnedSpans(T.events).map(s=>[s.trait,s.strength,s.from,s.until,s.shown?1:0]),
   all:part(T.events,F,T.header.duration),win:wins.length?part(T.events.filter((e:any)=>inside(e.t)),F.filter((f:any)=>inside(f.t)),T.header.duration):null};
 }finally{back();}
}
/** CPU of the same match without and with four such men, back to back, the order turned round. */
function costOf(t:any){
 const one=(on:boolean)=>{const {i}=input(t,on),a=process.cpuUsage();const r=computeMatch(i);if(r.dropped.length)throw Error(r.dropped.join(' '));const u=process.cpuUsage(a);return (u.user+u.system)/1000;};
 one(false);const ms=[0,0];for(const k of t.k%2?[0,1,1,0]:[1,0,0,1])ms[k]+=one(!!k);return {cost:true,us:t.us,k:t.k,ms:ms.map(Math.round)};
}
export function play(t:any){
 if(t.cost)return costOf(t);
 const head={arm:t.arm,k:t.k,us:t.us,them:t.them};if(t.only)return {...head,with:read(t,true)};
 const base=read(t,false);
 if(!base.wins.length)return {...head,same:true,base};
 return {...head,base,with:read(t,true)};
}
