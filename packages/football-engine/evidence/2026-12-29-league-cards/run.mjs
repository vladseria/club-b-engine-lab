// The lab only: node run.mjs --set strength --n 0-395 --label main     |     --set stress --label stress
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {appendFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!isMainThread){
 const mods={};for(const [n,f] of Object.entries(workerData))mods[n]=await import(pathToFileURL(f).href);const names=Object.keys(mods),m=mods[names[0]];
 parentPort.on('message',t=>{try{if(names.length>1){const by=Object.fromEntries(names.map(n=>[n,mods[n].play(t)]));parentPort.postMessage({row:{...by[names[0]],prints:names.map(n=>by[n].print),same:new Set(names.map(n=>by[n].print)).size===1}});return;}
  parentPort.postMessage({row:m.play(t)});}catch(e){parentPort.postMessage({row:{error:String(e?.stack??e).slice(0,600),...t}});}});
}else{
 if(!process.env.SHARD_TOTAL)throw Error('The public lab only.');
 const argv=process.argv.slice(2),arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const T=await import('./tasks.mjs'),[a,b]=arg('n','0-0').split('-').map(Number),label=arg('label','run'),outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const todo=shardTasks(arg('set')==='cost'?T.cost().filter(t=>!arg('arms')||arg('arms').split(',').includes(t.power)).map(t=>argv.includes('--friendly')?{...t,friendly:true}:t):arg('set')==='stress'?T.stress():arg('set')==='alone'?T.alone():T.strength(a,b,arg('arms')?.split(',')));
 const bundles=await bundleRevs({entry:path.join(here,'row.ts'),revs:arg('revs')?parseRevs(arg('revs')):{eng:'working'},outDir});
 if(arg('set')==='cost'){
  // each match in a worker of its own, as the server computes one: a match changes how fast the next one in its process runs
  const one=t=>new Promise((res,rej)=>{const w=new Worker(fileURLToPath(import.meta.url),{workerData:bundles});w.on('message',m=>{w.terminate();m.row.error?rej(Error(m.row.error)):res(m.row);});w.on('error',rej);w.postMessage(t);});
  for(const t of todo){const plain={...t};delete plain.power;const ms=[0,0],end=[0,0];for(const k of t.k%2?[0,1,1,0]:[1,0,0,1]){const r=await one(k?t:plain);ms[k]+=r.ms;end[k]=r.end;}
   appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify({k:t.k,power:t.power,ms:ms.map(Math.round),end})+'\n');}
  process.exit(0);
 }
 let failed=0,done=0;console.log(`${label}${shardNote()}: ${todo.length} matches`);
 await Promise.all(Array.from({length:Math.min(simWorkers(4),todo.length)},()=>new Promise(res=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:bundles}),next=()=>{const t=todo.shift();if(!t){w.terminate();res();}else w.postMessage(t);};
  w.on('message',m=>{if(m.row.error){failed++;console.error('FAILED',JSON.stringify(m.row));}done++;appendFileSync(path.join(outDir,`${label}.jsonl`),JSON.stringify(m.row)+'\n');next();});
  w.on('error',e=>{failed++;console.error(e);res();});next();
 })));
 console.log(`${label}: ${done} written, ${failed} failed`);
}
