// The friendly modes' demo matches (21 Dec 2026): plays inputs.json's matches (row.ts) and writes each as the demo keeps it,
// results/<arm>.run.json.gz, with one summary row each in results/<label>.jsonl. Shardable for the public lab
// (../_ci/shard.mjs); never a laptop batch (the inputs are built on the laptop by make-inputs.mjs, which plays nothing).
//   node packages/football-engine/evidence/_ci/cloud.mjs --title "friendly modes demo matches" \
//     --command "node packages/football-engine/evidence/2026-12-21-modes-demo/run.mjs --label demo" \
//     --out "packages/football-engine/evidence/2026-12-21-modes-demo/results/*" --shards 10 --workers 1 \
//     --into packages/football-engine/evidence/2026-12-21-modes-demo/results/lab/ --keep <dir>
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const only=arg('arms')?.split(',');
const all=JSON.parse(readFileSync(path.join(here,'inputs.json'),'utf8')).tasks.filter(t=>!only||only.includes(t.arm));
const tasks=shardTasks(all);
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.row.bundle.mjs');
await build({entryPoints:[path.join(here,'row.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const mod=await import(pathToFileURL(bundle).href);
for(const t of tasks){
 const {row,run}=mod.play(t);
 writeFileSync(path.join(out,`${t.arm}.run.json.gz`),gzipSync(JSON.stringify(run)));
 appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify(row)+'\n');
 console.log(`${JSON.stringify(row)}${shardNote()}`);
}
