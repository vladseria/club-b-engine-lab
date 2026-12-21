// The league fix and two app suites (21 Dec 2026): runs app-study.ts on every engine revision given, every task on each,
// on the public lab (it plays matches). Rows -> results/app-study.jsonl {rev, ...play()}.
//   node app-study.mjs --revs off=<sha>,on=<sha> [--workers 4] starts:1-32 match:1-48 fitdiag:1234
// (APP_REVS in place of --revs, e.g. a copy of this tree with the fix's constants switched off: off=dir:/tmp/x,on=working)
// Each block is <kind>:<from>-<to>; starts and match run once per keeper setting (line, sweeper), fitdiag once.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdirSync,appendFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const mods={};for(const [name,file] of Object.entries(workerData.bundles))mods[name]=await import(pathToFileURL(file).href);
 parentPort.on('message',task=>{try{parentPort.postMessage({ok:true,line:{rev:task.rev,...mods[task.rev].play(task)}});}catch(e){parentPort.postMessage({ok:false,task,error:String(e?.stack??e)});}});
}else{
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const revs=parseRevs(process.env.APP_REVS??arg('revs','cand=working')),vals=new Set([arg('workers'),arg('revs')].filter(Boolean));
 const blocks=argv.filter(a=>a.includes(':')&&!a.startsWith('--')&&!vals.has(a));
 const every=blocks.flatMap(b=>{const [kind,r]=b.split(':'),[a,z]=r.split('-').map(Number);const seeds=Array.from({length:(z??a)-a+1},(_,i)=>a+i);
  return seeds.flatMap(seed=>kind==='fitdiag'?[{kind,seed}]:kind==='trace8s'?[{kind:'trace8',seed,setting:'sweeper'}]:['line','sweeper'].map(setting=>({kind,seed,setting})));});
 const outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const bundles=await bundleRevs({entry:path.join(here,'app-study.ts'),revs,outDir,tag:'appstudy'});
 const tasks=shardTasks(every).flatMap(t=>Object.keys(revs).map(rev=>({...t,rev}))),workers=simWorkers(Math.min(4,Number(arg('workers',1))));
 console.log(`app-study${shardNote()}: ${tasks.length} runs on ${workers} workers; revs ${JSON.stringify(revs)}`);
 const out=path.join(outDir,'app-study.jsonl');let failed=0;
 await Promise.all(Array.from({length:Math.min(workers,tasks.length)},()=>new Promise(resolve=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:{bundles}});
  const next=()=>{const t=tasks.shift();if(!t){w.terminate();resolve();return;}w.postMessage(t);};
  w.on('message',m=>{if(m.ok)appendFileSync(out,JSON.stringify(m.line)+'\n');else{failed++;console.error('FAILED',JSON.stringify(m.task),m.error);}next();});
  w.on('error',e=>{console.error(e);failed++;resolve();});
  next();
 })));
 console.log(`app-study: done, ${failed} failed`);if(failed)process.exitCode=1;
}
