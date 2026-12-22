// The counting run's matches. Sides: ../2026-12-22-penalties/watch/inputs.json, the 12 Global clubs exactly as they were
// frozen for league rounds 12 and 13 (real fives, benches, setups and change orders; two setups a club).
//   L  132 ordered pairings x seeds 0-3 (528). Seeds 0 and 2 use the round-12 setups, 1 and 3 the round-13 ones. Each is
//      played on the released engine without the key and on this branch with it.
//   K  L's seed 0 on this branch WITHOUT the key (132): the key absent changes nothing.
//   P  L's seeds 0 and 1 with one side's press set to aggressive (264; the side alternates): no real setup presses
//      aggressively. Control: the same match in L. (A Short or Counter side loses its style's own trait with it.)
import {readFileSync} from 'node:fs';
const games=JSON.parse(readFileSync(new URL('../2026-12-22-penalties/watch/inputs.json',import.meta.url),'utf8'));
const setup={12:{},13:{}};
for(const g of games)for(const s of g.input.sides)setup[g.round][s.club.code]=s;
export const CLUBS=Object.keys(setup[12]).sort();
export const PAIRS=CLUBS.flatMap(h=>CLUBS.filter(a=>a!==h).map(a=>[h,a]));
// The recorded orders are numbered per match, so two clubs from different matches can share an id, which the engine
// refuses: then the away side's get a prefix. (The first lab run lost those 356 tasks; run.mjs --clash plays only them.)
const ids=s=>(s.substitutions??[]).map(o=>o.id);
const apart=(h,a)=>ids(h).some(x=>ids(a).includes(x))?{clash:true,sides:[h,{...a,substitutions:a.substitutions.map(o=>({...o,id:'away-'+o.id}))}]}:{sides:[h,a]};
export function tasks(){
 const league=(n,pi)=>{const [h,a]=PAIRS[pi],round=n%2?13:12,seed=(Math.imul(n*1000+pi+1,2654435761)^0x5bd1e995)>>>0;
  return {pair:`${h}-${a}`,n,seed,kickoff:(pi+n)%2,...apart(setup[round][h],setup[round][a]),
   // the league's own injuries key (private.ballers_showcase_config 'league'), without ages
   injuries:{on:true,salt:Math.imul(seed,1597334677)>>>0,scale:.47,strength:.15}};};
 const all=(ns,f)=>ns.flatMap(n=>PAIRS.map((_,pi)=>f(league(n,pi),pi)));
 return [
  ...all([0,1,2,3],t=>({...t,block:'L',id:`L:${t.pair}:${t.n}`,plays:[['base',false],['cand',true]]})),
  ...all([0],t=>({...t,block:'K',id:`K:${t.pair}:${t.n}`,plays:[['cand',false]]})),
  ...all([0,1],(t,pi)=>{const side=(Math.floor(pi/2)+t.n)%2;return {...t,block:'P',id:`P:${t.pair}:${t.n}:s${side}`,pressed:side,plays:[['cand',true]],
   sides:t.sides.map((s,i)=>i===side?{...s,approach:{...s.approach,press:'aggressive'}}:s)};}),
 ];
}
if(process.argv[1]?.endsWith('bookings/tasks.mjs')){const t=tasks(),by={};for(const x of t)by[x.block]=(by[x.block]??0)+1;console.log(t.length,new Set(t.map(x=>x.id)).size,by,CLUBS.join(' '));}
