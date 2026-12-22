// Plays tasks.mjs on the public lab (../_ci/cloud.mjs), one row per task; FINDINGS.md has the command.
//   MATCHES=2 node run.mjs --label laptop --revs base=<rev>,cand=working --only '^L:ADJ-FCD:0$'     (laptop: at most 4 plays)
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {appendFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const mods={};for(const [n,f] of Object.entries(workerData))mods[n]=await import(pathToFileURL(f).href);
 parentPort.on('message',t=>{try{
  const row={id:t.id,block:t.block,pair:t.pair,n:t.n,press:t.sides.map(s=>s.approach.press),...(t.pressed!==undefined?{pressed:t.pressed}:{})};let traces=[];
  for(const [rev,key] of t.plays){const {traces:x,...r}=mods[rev].play(t,key);row[rev]=r;if(x)traces=x;}
  parentPort.postMessage({row,traces});
 }catch(e){parentPort.postMessage({error:`${t.id} ${e?.stack??e}`});}});
}else{
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const {tasks}=await import('./tasks.mjs');
 const label=arg('label','count'),only=arg('only')?new RegExp(arg('only')):null,outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const todo=shardTasks(tasks().filter(t=>(!only||only.test(t.id))&&(!argv.includes('--clash')||t.clash))),plays=todo.reduce((n,t)=>n+t.plays.length,0);
 const local=!process.env.SHARD_TOTAL;if(local&&(plays>4||!(Number(process.env.MATCHES)>=plays)))throw Error(`${plays} matches: at most 4 here, declared in MATCHES; the rest on the public lab`);
 const bundles=await bundleRevs({entry:path.join(here,'row.ts'),revs:parseRevs(arg('revs')),outDir,tag:'bookings'});
 const workers=local?1:simWorkers(4);let failed=0,done=0;console.log(`${label}${shardNote()}: ${todo.length} tasks, ${plays} plays, ${workers} workers`);
 await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise(res=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:bundles}),next=()=>{const t=todo.shift();if(!t){w.terminate();res();}else w.postMessage(t);};
  w.on('message',m=>{if(m.error){failed++;console.error('FAILED',m.error);}else{done++;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify(m.row)+'\n');
   if(m.traces.length)appendFileSync(path.join(outDir,`traces-${label}.jsonl`),m.traces.map(x=>JSON.stringify(x)).join('\n')+'\n');}next();});
  w.on('error',e=>{failed++;console.error(e);res();});next();
 })));
 console.log(`${label}: ${done} written, ${failed} failed`);if(failed)process.exitCode=1;
}
