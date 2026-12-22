// The Scissors spike (22 Dec 2026): plays tasks.json's matches (row.ts), one summary row each in results/<label>.jsonl;
// a task marked `keep` is also written whole, in the app's stored shape, as results/<key>.run.json.gz. Shardable for the
// public lab (../_ci/shard.mjs); never a laptop batch.
//   node packages/football-engine/evidence/_ci/cloud.mjs --title "scissors spike" \
//     --command "node packages/football-engine/evidence/2026-12-22-scissors-spike/run.mjs --label lab" \
//     --out "packages/football-engine/evidence/2026-12-22-scissors-spike/results/*" --shards 20 --workers 1 \
//     --into packages/football-engine/evidence/2026-12-22-scissors-spike/results/
// Options: --label (required), --only <regex on the task key>, --at <second> (a notBefore override, debug scenes only),
// --duration <s> (debug scenes only).
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const only=arg('only')?new RegExp(arg('only')):null,at=arg('at')?Number(arg('at')):undefined,duration=arg('duration')?Number(arg('duration')):undefined;
const {base,tasks:all}=JSON.parse(readFileSync(path.join(here,'tasks.json'),'utf8'));
const tasks=shardTasks(all.filter(t=>!only||only.test(t.key)));
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.row.bundle.mjs');
await build({entryPoints:[path.join(here,'row.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const mod=await import(pathToFileURL(bundle).href);
for(const t of tasks){
 const input={...structuredClone(base[t.pair]),...(duration?{duration}:{})};
 const {row,kept}=mod.play({...t,input,...(at!==undefined?{at}:{})});
 if(kept)writeFileSync(path.join(out,`${t.key.replace(/:/g,'-')}.run.json.gz`),gzipSync(JSON.stringify(kept)));
 appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify({key:t.key,...row})+'\n');
 console.log(`${t.key} ${row.score.join('-')} cpu ${row.cpuS}s${shardNote()}`);
}
