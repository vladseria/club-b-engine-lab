// Jar saves diagnosis (22 Dec 2026, evidence only): the runner. ../2026-10-21-engine-as-data/run.mjs (its task loop,
// sharding, resumable rows and laptop guard, copied) with this folder's row.ts bundled through hook.mjs's read-only
// probes, and this folder's set.mjs. One revision: the engine the cards tuning round's T2 ran (`--revs t2=134de2264`),
// or main (`--revs main=working`, the plain and Jar matches without the card: set JS_NOCARD=1).
//   lab:    node packages/football-engine/evidence/_ci/cloud.mjs --command "node packages/football-engine/evidence/2026-12-22-jar-saves/run.mjs --label jar-saves --workers 4 --revs t2=134de2264" --into repo
//   check:  node run.mjs --label build --revs t2=134de2264 --build-only     (every input built and validated, the hook
//           applied and the bundle loaded; no match is played)
// Laptop: MATCHES must be declared and may not pass 4.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {existsSync,readFileSync,appendFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {shardTasks,simWorkers,shardNote} from '../_ci/shard.mjs';
import {bundleRevs,parseRevs} from '../_ci/revs.mjs';
import {hook} from './hook.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const EAD=path.join(here,'../2026-10-21-engine-as-data');
/** Frozen sides, each md5-checked against its CHECKSUMS.json (engine-as-data run.mjs loadSides, copied). */
function loadSides(){
 const load=(dir)=>{
  const sums=JSON.parse(readFileSync(path.join(dir,'CHECKSUMS.json'),'utf8')).files,out={};
  for(const f of Object.keys(sums)){const txt=readFileSync(path.join(dir,f),'utf8'),md5=createHash('md5').update(txt).digest('hex');
   if(md5!==sums[f].md5)throw Error(`${f}: md5 ${md5} is not the recorded ${sums[f].md5}`);
   const s=JSON.parse(txt);if('manager' in s||'manager' in (s.club??{}))throw Error(f+': has a manager field');out[f.split('.')[0]]=s;}
  return out;
 };
 return {scen:load(path.join(here,'../2026-10-09-scenarios/sides')),g7:load(path.join(EAD,'global-r7'))};
}

if(!isMainThread){
 const mod=await import(pathToFileURL(workerData.bundle).href);mod.init(workerData.sides);if(workerData.buildOnly)mod.setDry(true);
 parentPort.on('message',task=>{try{
  const r=mod.play(task);
  parentPort.postMessage({ok:true,line:{label:task.label,id:task.id,block:task.block,kind:task.kind,score:r.score,frames:r.frames,plat:r.plat,rev:workerData.rev,
   ms:r.ms,cpuMs:r.cpuMs,print:r.print,full:r.full,build:r.build,...(r.extra!==undefined?{extra:r.extra}:{})}});
 }catch(e){parentPort.postMessage({ok:false,task,error:String(e?.stack??e)});}});
}else if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const argv=process.argv.slice(2);
 const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
 const label=arg('label');if(!label)throw Error('--label is required');
 const sides=loadSides();
 const revs=parseRevs(arg('revs','t2=134de2264'));
 if(Object.keys(revs).length!==1)throw Error('one rev per run');
 const rev=Object.keys(revs)[0];
 const outDir=path.join(here,'results');mkdirSync(outDir,{recursive:true});
 const {tasks:allTasks}=await import(pathToFileURL(path.join(here,'set.mjs')).href);
 const bundle=(await bundleRevs({entry:path.join(here,'row.ts'),revs,outDir,extraPlugins:[hook],tag:'jarsaves'}))[rev];
 const only=arg('only')?new RegExp(arg('only')):null;
 const nocard=process.env.JS_NOCARD==='1';
 const every=allTasks().filter(t=>!only||only.test(t.id)).map(t=>nocard?(({power:_p,side:_s,...x})=>({...x,id:x.id.replace(/:phantom-penalty$/,':nocard'),arm:'nocard'}))(t):t).map(t=>({...t,label}));
 const out=path.join(outDir,`${label}.jsonl`);
 const done=new Set(existsSync(out)?readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l).id):[]);
 const todo=shardTasks(every).filter(t=>!done.has(t.id));
 const local=!process.env.SHARD_TOTAL&&!process.env.GITHUB_ACTIONS;
 const buildOnly=argv.includes('--build-only');
 if(local&&!buildOnly){const declared=Number(process.env.MATCHES);if(!(declared>=todo.length))throw Error(`MATCHES=${process.env.MATCHES} but ${todo.length} matches would be played`);if(todo.length>4)throw Error('more than 4 matches: use the public lab');}
 const workers=local?1:Math.min(4,simWorkers(Number(arg('workers',3))));
 console.log(`${label}${shardNote()}: ${todo.length} tasks of ${every.length} on ${workers} workers; rev ${rev}=${revs[rev]}${buildOnly?' BUILD ONLY':''} (${done.size} already in ${path.basename(out)})`);
 if(argv.includes('--dry'))process.exit(0);
 let finished=0,failed=0;const t0=Date.now();
 await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise(resolve=>{
  const w=new Worker(fileURLToPath(import.meta.url),{workerData:{bundle,sides,buildOnly,rev}});
  const next=()=>{const t=todo.shift();if(!t){w.terminate();resolve();return;}w.postMessage(t);};
  w.on('message',m=>{
   if(m.ok){if(!buildOnly)appendFileSync(out,JSON.stringify(m.line)+'\n');finished++;}
   else{failed++;console.error('FAILED',m.task.id,m.error);}
   if((finished+failed)%10===0)console.log(`${finished+failed} done, ${((Date.now()-t0)/1000).toFixed(0)} s`);
   next();
  });
  w.on('error',e=>{console.error(e);failed++;resolve();});
  next();
 })));
 console.log(`${label}: ${finished} ${buildOnly?'built':'written'}, ${failed} failed, ${((Date.now()-t0)/1000).toFixed(0)} s -> ${path.relative(process.cwd(),out)}`);
 if(failed)process.exitCode=1;
}
