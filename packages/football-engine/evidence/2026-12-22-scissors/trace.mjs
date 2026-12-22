// Earthquake, a trace (FINDINGS.md here): plays the units named (`scene:eq`, `scene:eq-fly`: the engine tests' scenes;
// `task:<tasks.json key>`: a screen match) and writes what trace.ts reads to results/trace-<label>.jsonl. Shardable for the
// public lab (one unit a shard is plenty); a handful of matches, never a batch.
//   node trace.mjs --label <l> --units scene:eq,task:card:jar:MEN-FCD:7
import {build} from 'esbuild';
import {mkdirSync,readFileSync,appendFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const units=shardTasks(arg('units','').split(',').filter(Boolean));
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.trace.bundle.mjs');
await build({entryPoints:[path.join(here,'trace.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const mod=await import(pathToFileURL(bundle).href);
// the engine tests' fixture with a bench (test/constructed-scenes.mjs withBench, without its dist import)
const fx=JSON.parse(readFileSync(path.join(here,'../../test/fixture.json'),'utf8'));
for(const [side,t] of fx.teams.entries()){const gk=t.squad.find(p=>p.roles[0]==='GK');
 t.squad.push({...structuredClone(gk),id:`rgk${side}`,name:`Portar rezervă ${side}`},{...structuredClone(t.squad[3]),id:`r1${side}`,name:`Rezerva unu ${side}`},{...structuredClone(t.squad[4]),id:`r2${side}`,name:`Rezerva doi ${side}`});}
const {base,tasks}=JSON.parse(readFileSync(path.join(here,'tasks.json'),'utf8'));
for(const u of units){
 const [kind,...rest]=u.split(':'),key=rest.join(':');
 const raw=kind==='scene'?mod.scene(key,fx):(()=>{const t=tasks.find(x=>x.key===key);if(!t)throw Error(`no task ${key}`);return mod.task({...t,input:structuredClone(base[t.pair])});})();
 const row={unit:u,...mod.dig(raw)};
 appendFileSync(path.join(out,`trace-${label}.jsonl`),JSON.stringify(row)+'\n');
 console.log(`${u}: ${row.runs.length} stretches${shardNote()}`);
}
