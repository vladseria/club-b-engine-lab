// Plays tasks.mjs, one row a match (row.ts). More than 4 matches: the public lab only (FINDINGS.md has the commands).
// (The owner's rule is 4 matches in all on the laptop, not 4 a command.)
//   MATCHES=2 node run.mjs --label laptop --n 0-0 --arms INT:4:own:-,INT:4:own:t11 [--keep]   (this machine)
// --cost: five matches a task, one worker (row.ts cost).
// --meet <sets>: the matches of meet-tasks.mjs through meet.ts, instead of --arms and --n; the set `cost` runs one worker a shard.
// --keep writes whole replays instead of rows (split.mjs, watch.mjs).
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const m=await import(pathToFileURL(workerData).href);
 parentPort.on('message',t=>{try{parentPort.postMessage({row:m.play(t)});}catch(e){parentPort.postMessage({error:`${JSON.stringify(t)} ${e?.stack??e}`});}});
}else{
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const {tasks}=await import('./tasks.mjs');
 const label=arg('label','run'),meet=arg('meet'),[from,to]=arg('n','0').split('-').map(Number),outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const cost=argv.includes('--cost')||meet==='cost',all=meet?(await import('./meet-tasks.mjs')).tasks:null,only=new RegExp(arg('only','.')),todo=shardTasks(all?meet.split(',').flatMap(all).filter(t=>only.test(t.arm+'|'+t.k)):tasks(arg('arms').split(','),from,to??from).map(t=>cost?{...t,cost}:t)),local=!process.env.SHARD_TOTAL;
 if(local&&(todo.length>4||!(Number(process.env.MATCHES)>=todo.length)))throw Error(`${todo.length} matches: at most 4 here, declared in MATCHES; the rest on the public lab`);
 const {eng}=await bundleRevs({entry:path.join(here,meet?'meet.ts':'row.ts'),revs:{eng:'working'},outDir});
 if(argv.includes('--keep')){
  // (the lab too) every match's whole replay, one line each: split.mjs makes files of them for watch.mjs
  const m=await import(pathToFileURL(eng).href);
  for(const t of todo){const x=m.compute(t),compact=x.compact??x.r.compact;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify({t,compact})+'\n');console.log(t.club,t.trait??t.arm??'-',t.k,compact.score.join('-'));}
  process.exit(0);
 }
 const workers=local||cost?1:simWorkers(4),t0=Date.now();let failed=0,done=0;console.log(`${label}${shardNote()}: ${todo.length} matches, ${workers} workers`);
 await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise(res=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:eng}),next=()=>{const t=todo.shift();if(!t){w.terminate();res();}else w.postMessage(t);};
  w.on('message',m=>{if(m.error){failed++;console.error('FAILED',m.error);}else{done++;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify(m.row)+'\n');}next();});
  w.on('error',e=>{failed++;console.error(e);res();});next();
 })));
 console.log(`${label}: ${done} written, ${failed} failed, ${((Date.now()-t0)/1000).toFixed(0)} s`);if(failed)process.exitCode=1;
}
