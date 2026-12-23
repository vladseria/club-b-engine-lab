// The penalty shootout alone, with no match before it (23 Dec 2026): thousands of kicks straight from the engine's own module.
//   node packages/football-engine/scripts/build.mjs && node measure.mjs [--shootouts 4000] [--energy 60-90] [--keepers 95-99]
// Whole shootouts between real league fives (../2026-12-22-penalties/squads.json), each man's energy drawn from --energy (a
// match's usual end). That one kick is a match's penalty is same-kick.mjs's question.
import {readFileSync} from 'node:fs';
import {practicePlayers} from '../../dist/practice.js';
import {rng} from '../../dist/model.js';
import {playShootout,shootoutOrder} from '../../dist/practice-shootout.js';
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
const json=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const fixture=json('../../test/fixture.json'),squads=json('../2026-12-22-penalties/squads.json');
const pct=(a,b)=>b?`${(100*a/b).toFixed(1)}% (${a}/${b})`:'none';
const keepers=arg('keepers','95-99').split('-').map(Number); // a keeper hardly tires: his energy at the end is his own range
const five=(f,energy,random=Math.random)=>practicePlayers(f).map((p,index)=>({...p,index,energy:p.role==='GK'?keepers[0]+(keepers[1]-keepers[0])*random():typeof energy==='number'?energy:energy[0]+(energy[1]-energy[0])*random()}));

const codes=Object.keys(squads),n=+arg('shootouts','4000'),energy=arg('energy','60-90').split('-').map(Number),rows=[],lengths=[],kinds={};
let sudden=0,firstWon=0,early=0;const longest={kicks:0};
for(let i=0;i<n;i++){
 const a=i%codes.length,b=(a+1+Math.floor(i/codes.length)%(codes.length-1))%codes.length,f=structuredClone(fixture),pick=rng(77+i);
 [codes[a],codes[b]].forEach((c,s)=>{const q=squads[c],T=f.teams[s],spare=T.squad[0];T.squad=q.men.map(m=>({...spare,id:m.id,name:m.id,roles:[m.role,...m.roles.filter(r=>r!==m.role)],skills:{...m.skills},traits:{...m.traits}}));T.lineup=q.men.map(m=>m.id);T.tactics={...T.tactics,formation:q.formation};});
 const men=five(f,energy,pick),by=new Map(men.map(m=>[m.id,m]));
 const r=playShootout({seed:(Math.imul(i+1,2654435761))>>>0,from:900,men,teams:['A','B'],order:[shootoutOrder(men,0),shootoutOrder(men,1)],record:false});
 for(const k of r.kicks){rows.push({goal:k.result==='goal',gk:by.get(k.taker).role==='GK',keeping:by.get(k.keeper).skills.keeping,tech:(by.get(k.taker).skills.finishing+by.get(k.taker).skills.setPieces)/2,sudden:k.round>5,nth:(k.round-1)%5+1});kinds[k.result]=(kinds[k.result]??0)+1;}
 lengths.push(r.decided-r.from);if(r.kicks.length>10)sudden++;if(r.kicks.length<10)early++;if(r.winner===r.first)firstWon++;longest.kicks=Math.max(longest.kicks,r.kicks.length);
}
const rate=q=>pct(rows.filter(r=>q(r)&&r.goal).length,rows.filter(q).length);
lengths.sort((a,b)=>a-b);const at=q=>Math.round(lengths[Math.min(lengths.length-1,Math.floor(q*lengths.length))]);
console.log(`\n${n} shootouts between league fives, ${rows.length} kicks, energy ${energy.join('-')}, keepers ${keepers.join('-')}`);
console.log('  scored          ',rate(()=>true));console.log('  outfield takers ',rate(r=>!r.gk));console.log('  keepers as takers',rate(r=>r.gk));
for(let i=1;i<=5;i++)console.log(`  taker ${i} of 5    `,rate(r=>r.nth===i));
console.log('  v keeper 9+     ',rate(r=>r.keeping>=9));console.log('  v keeper 7-9    ',rate(r=>r.keeping>=7&&r.keeping<9));console.log('  v keeper under 7',rate(r=>r.keeping<7));
console.log('  sudden-death kicks',rate(r=>r.sudden));console.log('  every end       ',JSON.stringify(kinds));
console.log(`  sudden death ${pct(sudden,n)}; over before ten kicks ${pct(early,n)}; the side kicking first won ${pct(firstWon,n)}; most kicks ${longest.kicks}`);
console.log(`  length from the whistle to the deciding kick (s): middle ${at(.5)}, 9 in 10 under ${at(.9)}, longest ${at(1)}, shortest ${at(0)}`);
