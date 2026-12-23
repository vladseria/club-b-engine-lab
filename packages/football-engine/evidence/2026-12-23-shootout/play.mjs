// Real league fives (../2026-12-22-penalties/watch/inputs.json) played with the shootout key, on the public lab, exactly as the
// server plays a match (../2026-12-21-modes-demo/row.ts). Keeps the matches that ended level, for the watch page.
//   --seeds a-b            each match with these seeds (results/played.jsonl, results/watch/<arm>.run.json.gz)
//   --arms FDD-NEO-123,... only these (a match and its seed, as results/played.jsonl names them)
//   --cup a-b              the Cup's last night (cup-input.json, frozen by verificare/showcase-night.mjs CUP=freeze) with these seeds;
//                          only its score and its kicks are kept (results/cup.jsonl): which seed ends level.
//                          --whole: the match itself too, as the server computes it (results/cup-whole.jsonl)
//   --parity --revs base=<rev>   one seed a match, three ways: the base revision, this one, this one with the key: the match must
//                          be the same to the last byte in all three (results/parity.jsonl; a difference ends the run in error)
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks} from '../_ci/shard.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,'../../../..'),out=path.join(here,'results'),ROW='packages/football-engine/evidence/2026-12-21-modes-demo/row.ts';
const arg=k=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:null;};
const games=JSON.parse(readFileSync(path.join(here,'../2026-12-22-penalties/watch/inputs.json'),'utf8'));mkdirSync(path.join(out,'watch'),{recursive:true});
const load=async(root,name,entry=ROW)=>{const file=path.join(out,`.bundle.${name}.mjs`);await build({entryPoints:[path.join(root,entry)],bundle:true,format:'esm',platform:'node',target:'node22',outfile:file,logLevel:'warning',nodePaths:[path.join(repo,'node_modules')]});return import(pathToFileURL(file).href);};
const seedOf=(i,k)=>(Math.imul(i+1,2654435761)^Math.imul(k+1,1597334677))>>>0,mod=await load(repo,'here');
const play=(m,t,shootout)=>m.play({arm:`${t.name}-${t.seed}`,mode:'plain',seed:t.seed,input:{...t.input,seed:t.seed,...(shootout?{shootout:{v:1}}:{})}});
if(process.argv.includes('--parity')){
 const rev=/base=([\w.-]+)/.exec(arg('revs')??'')?.[1];if(!rev)throw Error('--revs base=<rev>');
 const dir=path.join(out,'.rev-base');if(!existsSync(dir)){mkdirSync(dir);writeFileSync(path.join(out,'.rev-base.tar'),execFileSync('git',['archive',rev,'lib','packages/football-engine/src',ROW],{cwd:repo,maxBuffer:1<<30}));execFileSync('tar',['-xf',path.join(out,'.rev-base.tar'),'-C',dir]);}
 const base=await load(dir,'base');let bad=0;
 // the match alone: without the build's stamp, and without what the key adds (its chunks past the match's, the last chunk's mark)
 const sha=({run})=>{const {engineBuild,...header}=run.header;return createHash('sha256').update(JSON.stringify({...run,header,chunks:run.chunks.filter(c=>c.i<header.chunks).map(({more,...c})=>c)})).digest('hex').slice(0,16);};
 for(const t of shardTasks(games.map((g,k)=>({...g,seed:seedOf(500,k)})))){
  const a=sha(play(base,t)),b=sha(play(mod,t)),with_=play(mod,t,true),c=sha(with_),ok=a===b&&b===c;if(!ok)bad++;
  const row={arm:`${t.name}-${t.seed}`,score:with_.row.score,base:a,here:b,key:c,shootout:with_.run.chunks.length>with_.run.header.chunks,ok};console.log(JSON.stringify(row));appendFileSync(path.join(out,'parity.jsonl'),JSON.stringify(row)+'\n');
 }
 process.exit(bad?1:0);
}
if(arg('cup')){
 const base=JSON.parse(readFileSync(path.join(here,'cup-input.json'),'utf8')),[a,b]=arg('cup').split('-').map(Number),whole=process.argv.includes('--whole')?await load(repo,'compute','lib/ballers/compute.ts'):null;
 for(const {seed} of shardTasks(Array.from({length:b-a+1},(_,i)=>({seed:a+i})))){
  // what the freeze derives from the seed: who kicks off, and the injuries' salt (private.ballers_showcase_injury_key)
  const input={...base,seed,kickoff:seed%2,injuries:{...base.injuries,salt:Number(BigInt(seed)*2654435761n%4294967296n)}};
  if(whole){const computed=whole.computeMatch(whole.validateInput(input));appendFileSync(path.join(out,'cup-whole.jsonl'),JSON.stringify({seed,input,computed})+'\n');console.log(seed,computed.compact.score,JSON.stringify(computed.compact.shootout));continue;}
  const {row,run}=mod.play({arm:`cup-${seed}`,mode:'plain',seed,input}),ev=run.chunks.flatMap(c=>c.e),kicks=ev.filter(e=>e.k==='penaltyKick');
  const out_={seed,score:row.score,build:row.build,...(kicks.length?{kicks:[0,1].map(s=>kicks.filter(k=>k.s===s).map(k=>k.pk.r==='goal'?1:0)),chunks:run.chunks.length}:{}),injuries:ev.filter(e=>e.k==='injury').length};
  console.log(JSON.stringify(out_));appendFileSync(path.join(out,'cup.jsonl'),JSON.stringify(out_)+'\n');
 }
 process.exit(0);
}
const [a,b]=(arg('seeds')??'1-1').split('-').map(Number),only=arg('arms')?.split(',');
for(const t of shardTasks(only?only.map(x=>{const [,name,seed]=/^(\w+-\w+)-(\d+)$/.exec(x);return {...games.find(g=>g.name===name),seed:+seed};}):games.flatMap((g,k)=>Array.from({length:b-a+1},(_,i)=>({...g,seed:seedOf(a+i,k)}))))){
 const {row,run}=play(mod,t,true),pens=run.chunks.filter(c=>c.i>=run.header.chunks),ev=pens.flatMap(c=>c.e),kicks=ev.filter(e=>e.k==='penaltyKick'),role=i=>run.header.players[i].role;
 const played=run.chunks.find(c=>c.i===run.header.chunks-1).end?.played??run.header.duration;
 const said=kicks.map(k=>`${k.s?'a':'h'}${role(k.a)==='GK'?'K':run.header.players[k.a].bench?'s':''}${k.pk.r==='goal'?'+':'-'}`).join(' '),won=ev.find(e=>e.k==='shootoutEnd');
 appendFileSync(path.join(out,'played.jsonl'),JSON.stringify({arm:row.arm,match:t.match,score:row.score,...(kicks.length?{kicks:kicks.length,said,won:won.s,keepers:kicks.filter(k=>role(k.a)==='GK').length,settled:+(won.t/1000-played).toFixed(1)}:{})})+'\n');
 if(kicks.length&&only)writeFileSync(path.join(out,'watch',`${row.arm}.run.json.gz`),gzipSync(JSON.stringify({...run,match:t.match})));
 console.log(row.arm,row.score.join('-'),said);
}
