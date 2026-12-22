// Cards, first set: the integration check's runner (22 Dec 2026; FINDINGS.md here). Plays set.mjs's units (check.ts) and
// writes one row per match played to results/<label>.jsonl, and each unit's replay, in the demo's shape, to
// results/replays/<natural|demo>-<card>.json.gz. Shardable for the public lab (../_ci/shard.mjs); never a laptop batch.
//   node packages/football-engine/evidence/_ci/cloud.mjs --title "cards first set: the app's compute path" \
//     --command "node packages/football-engine/evidence/2026-12-22-cards-integration/check.mjs --label lab" \
//     --out "packages/football-engine/evidence/2026-12-22-cards-integration/results/**" --shards 20 --workers 1 --into repo
// compute.ts's engine import is pointed at ./capture.ts (the same engine; runMatch keeps the raw result it returns).
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';
import {units,AGES} from './set.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const inputs=JSON.parse(readFileSync(path.join(here,'../2026-12-21-modes-demo/inputs.json'),'utf8')).tasks;
const todo=shardTasks(units(arg('only')?.split(',')));
const out=path.join(here,'results'),reps=path.join(out,'replays');mkdirSync(reps,{recursive:true});
const bundle=path.join(out,'.check.bundle.mjs'),capture=path.join(here,'capture.ts');
const toCapture={name:'capture',setup(b){b.onResolve({filter:/football-engine\/src\/index$/},a=>
 a.importer.endsWith(path.join('lib','ballers','compute.ts'))?{path:capture}:undefined);}};
// (Earthquake, 22 Dec) compute.ts's card list knows the engine's new card (cards-shim.ts: the app's own list gains it on its
// branch; until then only this one card is let through, every other field checked as ever)
const toShim={name:'cards-shim',setup(b){b.onResolve({filter:/friendlies\/cards$/},a=>
 a.importer.endsWith(path.join('lib','ballers','compute.ts'))?{path:path.join(here,'cards-shim.ts')}:undefined);}};
await build({entryPoints:[path.join(here,'check.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning',plugins:[toCapture,toShim]});
const mod=await import(pathToFileURL(bundle).href);
for(const u of todo){
 const {rows,run}=u.kind==='natural'?mod.natural(u,inputs,AGES):mod.demo(u,inputs);
 for(const row of rows){appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify(row)+'\n');console.log(`${JSON.stringify(row)}${shardNote()}`);}
 if(run)writeFileSync(path.join(reps,`${u.kind}-${u.id.split(':')[1].replace('#','-')}.json.gz`),gzipSync(JSON.stringify(run)));
}
