// One match of tasks.mjs through the app's own computeMatch, with every man's lines and every shot.
// 15 minutes, a league match's injuries and bookings, everyone at energy 100, no change orders.
import {computeMatch,type FrozenInput} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {shotChance} from '../../../../lib/ballers/chances';
import {L} from '../../src/pitch';
import DATA from './sides.json';

const JOBS:Record<string,string[]>={'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W']};
function side(code:string,s:0|1,arm:string){
 const x=(DATA as any).sides[code],[club,slot,change]=arm.split(':');
 const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:p.name,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'};};
 const five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=x.bench.map((p:any,i:number)=>man(p,i,true));
 if(club===code&&change!=='base'){const m=five[Number(slot)];
  if(change==='avg'){const a=(DATA as any).average[JOBS[x.formation][Number(slot)]];m.skills={...a.skills};m.traits={...a.traits};}
  else m.skills.finishing=Number(change.slice(1));}
 return {club:{id:code,name:x.name,code,color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[],...(x.settings?{settings:x.settings}:{})};
}
/** Part C (tasks-shift.mjs): both real sides, every starter with the skills given. A row holds both sides' men, no single shots. */
const SKILLS=['pace','stamina','control','reading','passing','finishing','defending','strength','aerial','setPieces','keeping'];
const LINE=['m','g','a','sh','so','kp','dr','tk','it','cl','fc','ps','pc','sf','ss','ca'];
function playShift(t:any){
 const codes=[t.home,t.away],sides=codes.map((c:string,s)=>{const x=side(c,s as 0|1,'-:-:base');x.players.slice(0,5).forEach((p:any,i:number)=>{p.skills=Object.fromEntries(SKILLS.map((k,j)=>[k,t.skills[s][i][j]]));});return x;});
 const r=computeMatch({v:1,match:`shift-${t.k}-${t.pi}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides,injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},bookings:{v:1}} as unknown as FrozenInput);
 if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
 const c=r.compact,roster=c.header.players,ev:any[]=c.chunks.flatMap(x=>x.e),lines=computedPlayerLines(r);if(!lines)throw Error('no lines');
 const xg=[0,0],own=new Map<string,number>(),onHead=new Map<string,number>(),far=new Map<string,number>();
 for(const e of ev){if(e.k!=='shot')continue;const p=roster.find(q=>q.i===e.a),s=(e.s??p?.side) as 0|1,v=shotChance(e);if(v===null||!p)throw Error('unread shot');xg[s]+=v;own.set(p.id,(own.get(p.id)??0)+v);if(e.sk===1)onHead.set(p.id,(onHead.get(p.id)??0)+1);
  const o=e.sh?.o;if(o)far.set(p.id,(far.get(p.id)??0)+Math.hypot(s===0?L-o[0]/100:o[0]/100,o[1]/100));}
 // his tackles that did not take the ball: the engine says one as a `tackle` whose actor is the man who KEPT it (practice.ts 2466)
 const beaten=new Map<string,number>();for(const e of ev)if(e.k==='tackle'&&/păstrează mingea/.test(e.x)){const d=roster.find(q=>q.i===e.g);if(!d)throw Error('no tackler');beaten.set(d.id,(beaten.get(d.id)??0)+1);}
 // the starters: LINE, then the summed chance of his shots, his headed shots, the summed metres of his shots from goal's middle, his tackles lost.
 // `team`: the engine's own tackles gone into and won, to check the men's against
 return {arm:'shift',k:t.k,pi:t.pi,c:codes,kick:t.kickoff,build:r.engineBuild.slice(0,8),g:c.score,xg:xg.map(r3),sk:t.skills,
  men:codes.map((code:string,s:number)=>[0,1,2,3,4].map(i=>{const id=`${code}${i}`,l:any=lines.find(x=>x.side===s&&x.id===id)??{};return [...LINE.map(k=>Math.round(l[k]??0)),r3(own.get(id)??0),onHead.get(id)??0,r3(far.get(id)??0),beaten.get(id)??0];})),hurt:r.injuries?.length??0,team:c.stats.map(x=>[x.tackles,x.tacklesWon,x.fouls])};
}
const r3=(v:number)=>Math.round(v*1000)/1000;
export function play(t:any){
 if(t.arm==='shift')return playShift(t);
 const ours=t.side as 0|1,sides=[side(ours===0?t.club:t.opp,0,t.arm),side(ours===0?t.opp:t.club,1,t.arm)];
 const r=computeMatch({v:1,match:`swap-${t.club}-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides,injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},bookings:{v:1}} as unknown as FrozenInput);
 if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
 const c=r.compact,men=c.header.players,ev:any[]=c.chunks.flatMap(x=>x.e),lines=computedPlayerLines(r);if(!lines)throw Error('no lines');
 const shots=ev.filter(e=>e.k==='shot'),sideOf=(e:any)=>e.s??men.find(p=>p.i===e.a)?.side,scored=new Set<any>();
 for(const g of ev)if(g.k==='goal')for(let i=shots.length-1;i>=0;i--){const x=shots[i];if(x.t>g.t)continue;if(x.t<g.t-4000)break;if(sideOf(x)===g.s){scored.add(x);break;}}
 // every shot: [ours 1/0, who (his short id), chance, kind (0 a read shot, 1 header, 2 volley, 3 free kick, 4 penalty), metres out, metres across, goal, second]
 const sh=shots.map(e=>{const s=sideOf(e),o=e.sh?.o;return [s===ours?1:0,men.find(p=>p.i===e.a)?.id??null,r3(shotChance(e)??-1),e.rk==='penalty'?4:e.q!==undefined?0:e.sk??-1,o?Math.round(10*(s===0?L-o[0]/100:o[0]/100))/10:null,o?Math.round(o[1]/10)/10:null,scored.has(e)?1:0,Math.round(e.t/1000)];});
 return {club:t.club,arm:t.arm,k:t.k,opp:t.opp,side:ours,kick:t.kickoff,seed:t.seed,build:r.engineBuild.slice(0,8),gf:c.score[ours],ga:c.score[1-ours],
  // our men: [id, seconds, goals, assists, shots, on target, key passes, passes, completed]
  men:lines.filter(l=>l.side===ours).map(l=>[l.id,Math.round(l.m??0),l.g,l.a,l.sh,l.so??0,l.kp??0,l.ps??0,l.pc??0]),og:lines.reduce((n,l)=>n+(l.og??0),0),sh};
}
