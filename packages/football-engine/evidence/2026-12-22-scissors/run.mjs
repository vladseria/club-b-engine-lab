// Earthquake, the build's screen (22 Dec 2026; FINDINGS.md here): plays tasks.json's matches (row.ts), one summary row each
// in results/<label>.jsonl. Shardable for the public lab (../_ci/shard.mjs), --workers child processes per runner; never a
// laptop batch. The command is in FINDINGS.md "Reproduce".
// Options: --label (required), --only <regex on the task key>, --workers <n>, --raw (and each task's raw engine result,
// .raw.json.gz, for a trace).
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote,simWorkers} from '../_ci/shard.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const only=arg('only')?new RegExp(arg('only')):null,part=arg('part'),rawAll=argv.includes('--raw');
const {base,tasks:all}=JSON.parse(readFileSync(path.join(here,'tasks.json'),'utf8'));
const mine=shardTasks(all.filter(t=>!only||only.test(t.key)));
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.row.bundle.mjs');
if(!part){
 await build({entryPoints:[path.join(here,'row.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
 const workers=Math.max(1,Math.min(simWorkers(Number(arg('workers',1))),mine.length));
 if(workers>1){
  const codes=await Promise.all(Array.from({length:workers},(_,k)=>new Promise(res=>{
   const c=spawn(process.execPath,[fileURLToPath(import.meta.url),...argv,'--part',`${k}/${workers}`],{stdio:'inherit'});c.on('exit',res);})));
  if(codes.some(c=>c!==0))throw Error(`a worker failed: ${codes.join(',')}`);
  process.exit(0);
 }
}
const [k,n]=(part??'0/1').split('/').map(Number),tasks=mine.filter((_,i)=>i%n===k);
const mod=await import(pathToFileURL(bundle).href);
// one short match first, not recorded, so no task's CPU carries the process's warm-up (the first task of every worker used to)
if(tasks.length)mod.play({...tasks[0],input:{...structuredClone(base[tasks[0].pair]),duration:120}});
for(const t of tasks){
 const input=structuredClone(base[t.pair]);
 const {row,raw}=mod.play({...t,input,...(rawAll?{raw:true}:{})});
 if(raw)writeFileSync(path.join(out,`${t.key.replace(/:/g,'-')}.raw.json.gz`),gzipSync(JSON.stringify(raw)));
 appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify({key:t.key,...row})+'\n');
 console.log(`${t.key} ${row.score.join('-')} cpu ${row.cpuS}s${shardNote()}`);
}
