// Plays tasks.mjs, one row a pair. The public lab only (../_ci/cloud.mjs).   node run.mjs --label a --arms e2:2,e8:2 --n 0-99   |   --cost --n 0-19
// --ks 3,7: only those matches; --with: only the match with the trait, when the one without is in earlier rows
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {appendFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const m=await import(pathToFileURL(workerData).href);
 parentPort.on('message',t=>{try{parentPort.postMessage({row:m.play(t)});}catch(e){parentPort.postMessage({error:`${t.arm} ${t.us} ${t.them} ${t.k} ${e?.stack??e}`});}});
}else{
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const {tasks,cost}=await import('./tasks.mjs'),label=arg('label','run'),outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const local=!process.env.SHARD_TOTAL,[from,to]=arg('n','0-0').split('-').map(Number),ks=arg('ks')?.split(',').map(Number),all=argv.includes('--cost')?cost(from,to):tasks(arg('arms').split(','),from,to),todo=shardTasks(all.filter(t=>!ks||ks.includes(t.k)).map(t=>argv.includes('--with')?{...t,only:true}:t));
 if(local)throw Error(`${todo.length} matches: the public lab only`);
 const {eng}=await bundleRevs({entry:path.join(here,'row.ts'),revs:{eng:'working'},outDir});
 const workers=argv.includes('--cost')?1:simWorkers(4),t0=Date.now();let failed=0,done=0;console.log(`${label}${shardNote()}: ${todo.length} matches, ${workers} workers`);
 await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise(res=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:eng}),next=()=>{const t=todo.shift();if(!t){w.terminate();res();}else w.postMessage(t);};
  w.on('message',m=>{if(m.error){failed++;console.error('FAILED',m.error);}else{done++;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify(m.row)+'\n');}next();});
  w.on('error',e=>{failed++;console.error(e);res();});next();
 })));
 console.log(`${label}: ${done} written, ${failed} failed, ${((Date.now()-t0)/1000).toFixed(0)} s`);if(failed)process.exitCode=1;
}
