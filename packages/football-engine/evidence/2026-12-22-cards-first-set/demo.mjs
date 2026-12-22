// Cards, first set (22 Dec 2026): the demo replays (demo.ts), two seeds per card, each written as
// results/demo/<card>-<mode>-<seed>.run.json.gz with one summary row in results/<label>.jsonl. Shardable for the public lab
// (../_ci/shard.mjs); never a laptop batch.
//   node packages/football-engine/evidence/_ci/cloud.mjs --title "cards first set: demo replays" \
//     --command "node packages/football-engine/evidence/2026-12-22-cards-first-set/demo.mjs --label demo" \
//     --out "packages/football-engine/evidence/2026-12-22-cards-first-set/results/**" --shards 11 --workers 1 --into repo
// The demo match is the friendly modes' demo match (Ceata Mentala v F.C Chior Dior): `jar-<seed>` and `survival-<seed>` in
// their mode, a plain friendly from the same input with no mode. The card is side 0's (Ceata's); a card with a score
// condition is forced (the override trigger `always` at its printed minute), so every demo shows its card.
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';
import {CONDITIONAL} from './set.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const only=arg('cards')?.split(',');
const inputs=JSON.parse(readFileSync(path.join(here,'../2026-12-21-modes-demo/inputs.json'),'utf8')).tasks;
/** card -> [mode, the demo input's arm] x 2 seeds */
export const PLAN={
 'ten-out-of-ten':[['plain','jar-19'],['plain','jar-7']],
 'the-man-he-will-be':[['jar','jar-19'],['jar','jar-7']],
 'phantom-penalty':[['survival','survival-19'],['survival','survival-7']],
 'no-whistle':[['plain','jar-19'],['plain','jar-23']],
 'ghost-tackle':[['jar','jar-19'],['jar','jar-23']],
 'the-line':[['plain','jar-19'],['plain','jar-7']],
 'fly-keeper':[['survival','survival-19'],['survival','survival-23']],
 'trojan-corner':[['plain','jar-19'],['plain','jar-7']],
 'shut-the-shop':[['jar','jar-19'],['jar','jar-7']],
 'the-tunnel':[['survival','survival-19'],['survival','survival-7']],
 'not-over':[['plain','jar-19'],['plain','jar-23']],
};
const all=Object.entries(PLAN).filter(([p])=>!only||only.includes(p)).flatMap(([power,list])=>list.map(([mode,from])=>{
 const src=inputs.find(t=>t.arm===from);if(!src)throw Error(`no demo input ${from}`);
 const input=structuredClone(src.input);if(mode==='plain')delete input.mode;else input.mode=mode;
 return {id:`${power}-${mode}-${src.seed}`,from,mode,seed:src.seed,card:{id:`demo-${power}`,side:0,power,...(CONDITIONAL.has(power)?{trigger:{kind:'always'}}:{})},input};
}));
const tasks=shardTasks(all);
const out=path.join(here,'results'),demo=path.join(out,'demo');mkdirSync(demo,{recursive:true});
const bundle=path.join(out,'.demo.bundle.mjs');
await build({entryPoints:[path.join(here,'demo.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const mod=await import(pathToFileURL(bundle).href);
for(const t of tasks){
 const {row,run}=mod.play(t);
 writeFileSync(path.join(demo,`${t.id}.run.json.gz`),gzipSync(JSON.stringify(run)));
 appendFileSync(path.join(out,`${label}.jsonl`),JSON.stringify(row)+'\n');
 console.log(`${JSON.stringify(row)}${shardNote()}`);
}
