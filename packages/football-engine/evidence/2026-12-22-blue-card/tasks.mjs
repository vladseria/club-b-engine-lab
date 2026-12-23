// The blue card's matches. The sides, orders, injuries and seeds are the counting run's (../2026-12-22-bookings/tasks.mjs):
// the 12 Global clubs as frozen for league rounds 12 and 13.
//   L  132 ordered pairings x seeds 0-3 (528): the released engine without the key, this branch with it (the full rules).
//   K  L's seed 0 on this branch WITHOUT the key (132): the key absent changes nothing.
//   F  L's 528 with one forced blue and no other: the side alternates, the man is one of its four outfield starters and the
//      moment (2:00 to 11:00) both drawn from the seed. Its control is L's match without the key.
//   R  L's and O's matches in which somebody went off (56 in the first run), this branch before and after the owner's rule on
//      the penalty of the blue's own foul: only where that penalty was scored may the football differ.
//   P  L's 528 with every man who gives a penalty away sent off for it (the lab's `penalties`): many such penalties.
//   O  L's seeds 0 and 1 (264) with "if he's booked" orders: each side's two least disciplined outfield starters, for its
//      first two outfield men on the bench (in place of the side's own orders).
//   J  (23 Dec, the fourth reason: a foul that injures the man) L's 528, the rules before it and with it; J2: the same pairings
//      on two new seeds each time (1,056), with it only, for the count; JK: L's seed 0, both without the key.
import {readFileSync} from 'node:fs';
import {tasks as league} from '../2026-12-22-bookings/tasks.mjs';
const key={v:1},outfield=(s,id)=>!s.players.find(p=>p.id===id).roles.includes('GK');
const mix=(a,b)=>{let h=Math.imul(a^(b*0x9e3779b1),0x85ebca6b)>>>0;h^=h>>>13;h=Math.imul(h,0xc2b2ae35)>>>0;return ((h^h>>>16)>>>0)/4294967296;};
/** The matches of the first run with a man off (results/blue.jsonl.gz). */
const WITH=JSON.parse(readFileSync(new URL('./with-blue.json',import.meta.url),'utf8'));
export function tasks(){
 const L=league().filter(t=>t.block==='L').map(({plays,clash,...t})=>t),PAIR=132;
 const all=[
  ...L.map(t=>({...t,plays:[['base',null],['cand',key]]})),
  ...L.filter(t=>t.n===0).map(t=>({...t,block:'K',id:t.id.replace('L:','K:'),plays:[['cand',null]]})),
  ...L.map((t,i)=>{const side=(i%PAIR+t.n+(i%PAIR>>1))%2,men=t.sides[side].lineup.slice(1),player=men[Math.floor(mix(t.seed,1)*4)],at=Math.round(120+mix(t.seed,2)*540);
   return {...t,block:'F',id:t.id.replace('L:','F:'),force:{side,slot:men.indexOf(player)+1,at},plays:[['cand',{v:1,lab:{force:[{side,player,at}]}}]]};}),
  ...L.filter(t=>t.n<2).map(t=>({...t,block:'O',id:t.id.replace('L:','O:'),plays:[['cand',key]],
   sides:t.sides.map((s,k)=>{const bench=s.bench.filter(id=>outfield(s,id)).slice(0,2),D=id=>s.players.find(p=>p.id===id).traits.discipline??.5;
    const men=s.lineup.slice(1).sort((a,b)=>D(a)-D(b)).slice(0,bench.length);
    return {...s,substitutions:men.map((id,i)=>({id:`booked-${k}-${i}`,in:bench[i],out:id,trigger:{kind:'booked',player:id}}))};})})),
 ];
 const again=(t,k)=>{const seed=Math.floor(mix(t.seed,10+k)*4294967296);return {...t,seed,injuries:{...t.injuries,salt:Math.imul(seed,1597334677)>>>0}};};
 return [...all,
  ...L.map(t=>({...t,block:'J',id:t.id.replace('L:','J:'),plays:[['base',key],['cand',key]]})),
  ...[0,1].flatMap(k=>L.map(t=>({...again(t,k),block:'J2',id:t.id.replace('L:',`J2:${k}:`),plays:[['cand',key]]}))),
  ...L.filter(t=>t.n===0).map(t=>({...t,block:'JK',id:t.id.replace('L:','JK:'),plays:[['base',null],['cand',null]]})),
  ...all.filter(t=>WITH.includes(t.id)).map(t=>({...t,block:'R',id:`R:${t.id}`,plays:[['base',key],['cand',key]]})),
  ...L.map(t=>({...t,block:'P',id:t.id.replace('L:','P:'),plays:[['cand',{v:1,lab:{penalties:true}}]]})),
 ];
}
if(process.argv[1]?.endsWith('blue-card/tasks.mjs')){const t=tasks(),by={};for(const x of t)by[x.block]=(by[x.block]??0)+1;console.log(t.length,new Set(t.map(x=>x.id)).size,t.reduce((n,x)=>n+x.plays.length,0),by);
 const f=t.filter(x=>x.block==='F'),c={};for(const x of f)c[`${x.force.side}/${x.force.slot}`]=(c[`${x.force.side}/${x.force.slot}`]??0)+1;console.log(c,Math.min(...f.map(x=>x.force.at)),Math.max(...f.map(x=>x.force.at)));}
