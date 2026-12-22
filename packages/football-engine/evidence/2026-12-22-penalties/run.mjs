// Penalties: plays the kicks of one set on every revision in --revs, one row per kick and revision.
//   node run.mjs --label before --revs base=90661cd78 --set league --seeds 0-1        (laptop: a few hundred kicks, 1 worker)
// Sets: league = every ordered pair of the clubs in squads.json, per seed; grid = fixture men, taker f x keeper k (--grid
// "10v6,8v8", with --n kicks each; a taker's set pieces and control follow his finishing unless --sp / --control); --frames keeps the traces. Shardable (../_ci/shard.mjs).
import {appendFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
import {table} from './read.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label'),set=arg('set','league'),[s0,s1]=arg('seeds','0-0').split('-').map(Number);
const codes=Object.keys(JSON.parse(readFileSync(path.join(here,'squads.json'),'utf8'))),tasks=[];
const seedOf=(a,b)=>(Math.imul(a+1,2654435761)^Math.imul(b+1,1597334677))>>>0;
if(set==='league')for(let s=s0;s<=(s1??s0);s++)codes.forEach((att,i)=>codes.forEach((def,j)=>{if(i!==j)tasks.push({id:`L:${att}-${def}:${s}`,att,def,side:(i+j+s)%2,seed:seedOf(s*1000+i,j)});}));
else for(const g of arg('grid').split(',')){const [f,k]=g.split('v').map(Number),sp=Number(arg('sp',f)),c=Number(arg('control',f));
 for(let n=s0*1000;n<s0*1000+Number(arg('n',60));n++)tasks.push({id:`G:${g}:${n}`,side:n%2,seed:seedOf(n,77),taker:argv.includes('--only-finishing')?{finishing:f}:{finishing:f,setPieces:sp,control:c},keeper:argv.includes('--only-keeping')?{keeping:k}:{keeping:k,reading:k}});}
const onlyIds=arg('only')?.split(',');if(onlyIds)tasks.splice(0,tasks.length,...tasks.filter(t=>onlyIds.includes(t.id)));
const revs=parseRevs(arg('revs','cand=working')),mine=shardTasks(tasks),outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
const bundles=await bundleRevs({entry:path.join(here,'kick.ts'),revs,outDir,tag:'kick'+(arg('tag')??'')});
const out=path.join(outDir,`${label}.jsonl`);writeFileSync(out,'');
for(const [rev,file] of Object.entries(bundles)){
 const {kick}=await import(pathToFileURL(file).href),rows=mine.map(t=>({rev,...kick(t,argv.includes('--frames'))}));
 appendFileSync(out,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
 console.log(`\n${label} ${rev}: ${rows.length} kicks`);table(rows,set==='grid');
}
