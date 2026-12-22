// Plays tasks.mjs on the public lab (../_ci/cloud.mjs), one row per task; FINDINGS.md has the command. A match with a blue
// (blocks L and O) also leaves its stored-shape replay, one .json.gz a match, in results/replays-<label>/ (not committed).
//   MATCHES=2 node run.mjs --label laptop --revs base=<rev>,cand=working --only '^L:ADJ-FCD:0$'     (laptop: at most 4 plays)
// --keep-all: a forced blue's (block F) replay too, for watching.
// --orders '<json>': [{task, side, in, out, notBefore, trigger}], for chosen matches: that side's orders become this one (the
// replay with a booking order; FINDINGS.md).
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const mods={};for(const [n,f] of Object.entries(workerData.bundles))mods[n]=await import(pathToFileURL(f).href);
 parentPort.on('message',t=>{try{
  const row={id:t.id,block:t.block,pair:t.pair,n:t.n,styles:t.sides.map(s=>s.style),...(t.force?{force:t.force}:{})};
  for(const [rev,key] of t.plays){const {out,kept}=mods[rev].play(t,key,!'FP'.includes(t.block)&&!(t.block==='R'&&rev==='base')||workerData.keepAll);row[rev]=out;
   if(kept)writeFileSync(path.join(workerData.dir,`${t.id.replaceAll(':','_')}.json.gz`),gzipSync(JSON.stringify(kept)));}
  parentPort.postMessage({row});
 }catch(e){parentPort.postMessage({error:`${t.id} ${e?.stack??e}`});}});
}else{
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const {tasks}=await import('./tasks.mjs');
 const label=arg('label','blue'),only=arg('only')?new RegExp(arg('only')):null,outDir=path.join(here,'results'),dir=path.join(outDir,`replays-${label}`);mkdirSync(dir,{recursive:true});
 const orders=arg('orders')?JSON.parse(arg('orders')):null;
 let all=tasks().filter(t=>!only||only.test(t.id));
 if(orders)all=orders.map(({task,side,...o},i)=>{const t=all.find(x=>x.id===task);return {...t,id:`${t.id}:order${i}`,block:'X',plays:[['cand',{v:1}]],sides:t.sides.map((s,k)=>k===side?{...s,substitutions:[{id:'booked',...o}]}:s)};});
 const todo=shardTasks(all),plays=todo.reduce((n,t)=>n+t.plays.length,0);
 const local=!process.env.SHARD_TOTAL;if(local&&(plays>4||!(Number(process.env.MATCHES)>=plays)))throw Error(`${plays} matches: at most 4 here, declared in MATCHES; the rest on the public lab`);
 const bundles=await bundleRevs({entry:path.join(here,'row.ts'),revs:parseRevs(arg('revs')),outDir,tag:'blue'});
 const workers=local?2:simWorkers(4);let failed=0,done=0;console.log(`${label}${shardNote()}: ${todo.length} tasks, ${plays} plays, ${workers} workers`);
 await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise(res=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:{bundles,dir,keepAll:argv.includes('--keep-all')}}),next=()=>{const t=todo.shift();if(!t){w.terminate();res();}else w.postMessage(t);};
  w.on('message',m=>{if(m.error){failed++;console.error('FAILED',m.error);}else{done++;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify(m.row)+'\n');}next();});
  w.on('error',e=>{failed++;console.error(e);res();});next();
 })));
 console.log(`${label}: ${done} written, ${failed} failed`);if(failed)process.exitCode=1;
}
