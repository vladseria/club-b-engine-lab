// Rewind spike (22 Dec 2026): plays the stored-run candidates (store.ts) and writes each as
// results/<arm>.run.json.gz with one summary row each in results/<label>.jsonl. Shardable for the public lab
// (../_ci/shard.mjs); never a laptop batch. The candidates: four demo inputs of ../2026-12-21-modes-demo/inputs.json
// (Ceata Mentala v F.C Chior Dior at seeds 7 and 19, as a plain friendly, in The Glass House and in Survival), each with
// the rewind card on the home side and, separately, on the away side.
//   node packages/football-engine/evidence/_ci/cloud.mjs --title "rewind stored runs" \
//     --command "node packages/football-engine/evidence/2026-12-22-rewind-spike/store.mjs --label store" \
//     --out "packages/football-engine/evidence/2026-12-22-rewind-spike/results/*" --shards 8 --workers 1 \
//     --into packages/football-engine/evidence/2026-12-22-rewind-spike/results/lab-store/
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const demo=JSON.parse(readFileSync(path.join(here,'../2026-12-21-modes-demo/inputs.json'),'utf8')).tasks;
const PICK=[['plain','jar-7'],['plain','jar-19'],['jar','jar-7'],['survival','survival-19']];
const all=PICK.flatMap(([mode,src])=>{const d=demo.find(t=>t.arm===src);if(!d)throw Error(`no demo input ${src}`);
 return [0,1].map(side=>({arm:`${mode}-${src.replace(/^[a-z]+-/,'')}-card${side}`,mode,seed:d.seed,input:d.input,cards:[{id:'rw',side,power:'rewind'}]}));});
const only=arg('arms')?.split(',');
const tasks=shardTasks(all.filter(t=>!only||only.includes(t.arm)));
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.store.bundle.mjs');
await build({entryPoints:[path.join(here,'store.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const mod=await import(pathToFileURL(bundle).href);
for(const t of tasks){
 const {row,run}=mod.play(t);
 writeFileSync(path.join(out,`${t.arm}.run.json.gz`),gzipSync(JSON.stringify(run)));
 appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify(row)+'\n');
 console.log(`${JSON.stringify(row)}${shardNote()}`);
}
