// Plays inputs.json on the public lab (never a laptop batch), each match with --seeds a-b, exactly as the server does
// (../../2026-12-21-modes-demo/row.ts: validateInput + computeMatch), and keeps the ones with a penalty.
import {build} from "esbuild";
import {mkdirSync,readFileSync,writeFileSync,appendFileSync} from "node:fs";
import {gzipSync} from "node:zlib";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {shardTasks} from "../../_ci/shard.mjs";
const here=path.dirname(fileURLToPath(import.meta.url)),out=path.join(here,"../results/watch");mkdirSync(out,{recursive:true});
const arg=k=>{const i=process.argv.indexOf("--"+k);return i>0?process.argv[i+1]:null;},games=JSON.parse(readFileSync(path.join(here,"inputs.json"),"utf8"));
const [a,b]=(arg("seeds")??"1-1").split("-").map(Number);
// --arms ADJ-RCS-2185684014,...: these matches only; otherwise every match with seeds a-b, each its own number, as the league does
const all=arg("arms")?arg("arms").split(",").map(x=>{const [,name,seed]=/^(\w+-\w+)-(\d+)$/.exec(x);return {...games.find(m=>m.name===name),seed:Number(seed)};})
 :games.flatMap((m,k)=>Array.from({length:b-a+1},(_,i)=>({...m,seed:(Math.imul(a+i+1,2654435761)^Math.imul(k+1,1597334677))>>>0})));
const bundle=path.join(out,".row.bundle.mjs");
await build({entryPoints:[path.join(here,"../../2026-12-21-modes-demo/row.ts")],bundle:true,format:"esm",platform:"node",target:"node22",outfile:bundle,logLevel:"warning"});
const mod=await import(pathToFileURL(bundle).href);
for(const t of shardTasks(all)){
 const arm=`${t.name}-${t.seed}`,{row,run}=mod.play({arm,mode:"plain",seed:t.seed,input:{...t.input,seed:t.seed}});
 const pens=run.chunks.flatMap(c=>c.e).filter(e=>/penalt/i.test(JSON.stringify(e)));
 appendFileSync(path.join(out,"played.jsonl"),JSON.stringify({...row,match:t.match,pens})+"\n");
 if(pens.length)writeFileSync(path.join(out,`${arm}.run.json.gz`),gzipSync(JSON.stringify({...run,match:t.match})));
 console.log(arm,row.score.join("-"),pens.length);
}
