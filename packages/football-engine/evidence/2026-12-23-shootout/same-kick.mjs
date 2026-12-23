// Is a shootout's kick a match's penalty? The match study's own kicks (../2026-12-22-penalties/results/confirm.jsonl, played in
// the engine's match from the penalty on), each taken again by takeKick with the same men and the same random stream.
//   node packages/football-engine/scripts/build.mjs && node same-kick.mjs
import {readFileSync} from 'node:fs';
import {practicePlayers} from '../../dist/practice.js';
import {rng} from '../../dist/model.js';
import {shootoutOrder,takeKick} from '../../dist/practice-shootout.js';
import {energyTop,legs} from '../../dist/practice-match.js';
const json=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8')),pens='../2026-12-22-penalties/';
const fixture=json('../../test/fixture.json'),squads=json(pens+'squads.json'),codes=Object.keys(squads);
const seedOf=(a,b)=>(Math.imul(a+1,2654435761)^Math.imul(b+1,1597334677))>>>0;
const rows=readFileSync(new URL(pens+'results/confirm.jsonl',import.meta.url),'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>r.rev==='cand'&&r.id.startsWith('L:'));
let n=0,same=0,was=0,now=0;const table={};
for(const r of rows){
 const [,pair,s]=r.id.split(':'),[att,def]=pair.split('-'),i=codes.indexOf(att),j=codes.indexOf(def),side=(i+j+ +s)%2,seed=seedOf(+s*1000+i,j);
 const f=structuredClone(fixture);[[side,att],[1-side,def]].forEach(([t,c])=>{const q=squads[c],T=f.teams[t],spare=T.squad[0];T.squad=q.men.map(m=>({...spare,id:m.id,name:m.id,roles:[m.role,...m.roles.filter(x=>x!==m.role)],skills:{...m.skills},traits:{...m.traits},energy:85}));T.lineup=q.men.map(m=>m.id);T.tactics={...T.tactics,formation:q.formation};});
 const men=practicePlayers(f).map((p,index)=>({...p,index})),t=shootoutOrder(men,side)[0],g=men.find(m=>m.side!==side&&m.role==='GK');
 const k={...g,side:1,x:47.7,y:0,vx:0,vy:0,angle:Math.PI,duty:'restart',pace:g.basePace*energyTop(85,true),acceleration:g.acceleration*legs(85).acceleration};
 const out=takeKick(t,k,rng(seed^0x51c07a)),o=out.result==='goal'?'goal':out.result==='saved'?'save':'off',old=r.out==='block'?'save':r.out;
 n++;if(o===old)same++;if(old==='goal')was++;if(o==='goal')now++;const key=`${old} -> ${o}`;table[key]=(table[key]??0)+1;
}
console.log(`${n} kicks: the same end in ${same} (${(100*same/n).toFixed(1)}%); scored in the match ${was} (${(100*was/n).toFixed(1)}%), here ${now} (${(100*now/n).toFixed(1)}%)`,table);
