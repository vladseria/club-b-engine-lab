// Cards, first set: the review fixes' own engine check (22 Dec 2026; deliverables/ballers-friendlies/CARDS-INTEGRATION.md
// "Review fixes"). Plays short engine matches on the public lab (never a laptop batch) and checks two fixes on real output:
//  - COMPOSE (review M-6): Fly Keeper (side 0, forced from `notBefore`) and Trojan Corner (side 1, at every corner of side 0's)
//    on one keeper. Wherever their windows overlap, he is up while either holds: one `keeper-up` per stretch of overlapping
//    windows, no `keeper-back` while a window is still open, and his `flying` state on through the stretch.
//  - ORDER (review M-7): The Man He'll Be and The Tunnel at the same interval, each side holding each in turn: The Tunnel
//    resolves first whichever side is at home, and The Man He'll Be's two never include the man kept in.
// One row per match in results/review-<label>.jsonl.
//   node packages/football-engine/evidence/_ci/cloud.mjs --command "node packages/football-engine/evidence/2026-12-22-cards-integration/review.mjs --label lab" ...
import {build} from 'esbuild';
import {mkdirSync,readFileSync,appendFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {shardTasks,shardNote} from '../_ci/shard.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),argv=process.argv.slice(2);
const arg=(k,d)=>{const i=argv.indexOf(`--${k}`);return i>=0?argv[i+1]:d;};
const label=arg('label');if(!label)throw Error('--label is required');
const out=path.join(here,'results');mkdirSync(out,{recursive:true});
const bundle=path.join(out,'.review.bundle.mjs');
await build({entryPoints:[path.join(here,'../../src/index.ts')],bundle:true,format:'esm',platform:'node',target:'node22',outfile:bundle,logLevel:'warning'});
const {runMatch}=await import(pathToFileURL(bundle).href);
// the engine tests' fixture with a bench (test/constructed-scenes.mjs withBench, without its dist import)
const base=JSON.parse(readFileSync(path.join(here,'../../test/fixture.json'),'utf8'));
const withBench=seed=>{const f=structuredClone(base);f.seed=seed;for(const [side,t] of f.teams.entries()){const gk=t.squad.find(p=>p.roles[0]==='GK');
 t.squad.push({...structuredClone(gk),id:`rgk${side}`,name:`Portar rezervă ${side}`},{...structuredClone(t.squad[3]),id:`r1${side}`,name:`Rezerva unu ${side}`},{...structuredClone(t.squad[4]),id:`r2${side}`,name:`Rezerva doi ${side}`});}return f;};

const tasks=[
 ...Array.from({length:24},(_,i)=>i+1).flatMap(seed=>[60,200].map(from=>({kind:'compose',seed,from}))),
 ...Array.from({length:8},(_,i)=>i+101).flatMap(seed=>[0,1].map(man=>({kind:'order',seed,man}))),
];

/** Each window of a card as [from, to] (to: its `on: false`, a repeat `on`, or the whistle). */
function windows(r,id){
 const out=[];let open=null;
 for(const e of r.events){if(e.kind!=='card'||e.card.id!==id)continue;if(open!==null)out.push([open,e.time]);open=e.card.on?e.time:null;}
 if(open!==null)out.push([open,r.played??r.duration]);
 return out;
}
function compose(t){
 const r=runMatch({fixture:withBench(t.seed),durationSeconds:300,cards:[{id:'c0',side:0,power:'fly-keeper',trigger:{kind:'always'},notBefore:t.from},{id:'c1',side:1,power:'trojan-corner',notBefore:0}]}).result;
 const k=r.players.find(p=>p.side===0&&p.role==='GK').id,fails=[];
 const all=[...windows(r,'c0').map(w=>[...w,'fly']),...windows(r,'c1').map(w=>[...w,'trojan'])].sort((a,b)=>a[0]-b[0]);
 // stretches of overlapping windows (one closing at a stoppage and another opening at it are two: he is back, then up)
 const stretches=[];for(const w of all){const s=stretches.at(-1);if(s&&w[0]<s.to-1e-9){s.to=Math.max(s.to,w[1]);s.cards.add(w[2]);}else stretches.push({from:w[0],to:w[1],cards:new Set([w[2]])});}
 const both=stretches.filter(s=>s.cards.size===2).length;
 const mom=r.events.filter(e=>e.kind==='cardMoment'&&e.actor===k);
 const up=mom.filter(e=>e.cardMoment.kind==='keeper-up'),back=mom.filter(e=>e.cardMoment.kind==='keeper-back');
 if(up.length!==stretches.length)fails.push(`keeper-up ${up.length} for ${stretches.length} stretches`);
 for(const b of back)if(all.some(([f,to])=>f<b.time-1e-9&&to>b.time+1e-9))fails.push(`keeper-back at ${b.time.toFixed(2)} with a window open`);
 // his flying state holds through each stretch (sampled at every close inside it)
 // (two windows can each hold a `flying` record on him: he is flying while any is on)
 const fl=[];let on=null,n=0;for(const e of r.events){if(e.kind!=='state'||e.actor!==k||e.state.id!=='flying')continue;if(e.state.on){if(n++===0)on=e.time;}else if(n>0&&--n===0){fl.push([on,e.time]);on=null;}}
 if(on!==null)fl.push([on,Infinity]);
 for(const s of stretches)for(const [,to] of all.filter(w=>w[1]<s.to-1e-9&&w[0]>=s.from-1e-9))if(!fl.some(([a,b])=>a<=to+.05&&b>to+.05))fails.push(`not flying at ${to.toFixed(2)}, inside a stretch to ${s.to.toFixed(2)}`);
 return {fails,facts:{stretches:stretches.length,both,fly:windows(r,'c0').length,trojan:windows(r,'c1').length,keeperUp:up.length,keeperBack:back.length,played:r.played,score:r.score}};
}
function order(t){
 const man=t.man,tun=1-man;
 // (600 s: the shortest match with a half-time)
 const r=runMatch({fixture:withBench(t.seed),durationSeconds:600,cards:[{id:`c${man}`,side:man,power:'the-man-he-will-be'},{id:`c${tun}`,side:tun,power:'the-tunnel',trigger:{kind:'always'}}].sort((a,b)=>a.side-b.side)}).result;
 const fails=[],ev=r.events;
 const mi=ev.findIndex(e=>e.kind==='card'&&e.card.power==='the-man-he-will-be'&&e.card.on),ti=ev.findIndex(e=>e.kind==='cardMoment'&&e.cardMoment.power==='the-tunnel');
 const kept=ti>=0?ev[ti].actor:null,prime=ev.filter(e=>e.kind==='state'&&e.state.id==='prime'&&e.state.on).map(e=>e.actor);
 if(mi<0)fails.push('The Man He\'ll Be never fired');
 if(ti<0)fails.push('The Tunnel never acted');
 if(mi>=0&&ti>=0&&ti>mi)fails.push('The Man He\'ll Be resolved before The Tunnel');
 if(kept&&prime.includes(kept))fails.push('a man kept in the tunnel was one of The Man He\'ll Be\'s two');
 // (The Tunnel always hits The Man He'll Be's side here) both of his two play: none was taken in the tunnel after being picked
 if(mi>=0&&prime.length!==2)fails.push(`The Man He'll Be's men in prime: ${prime.length}`);
 return {fails,facts:{man,kept,keptSide:kept?r.players.find(p=>p.id===kept)?.side:null,prime,played:r.played}};
}

// `--only compose|order` and `--limit <n>` (a laptop smoke: MATCHES=<n>)
const todo=shardTasks(tasks).filter(t=>!arg('only')||t.kind===arg('only')).slice(0,Number(arg('limit',tasks.length)));
for(const t of todo){
 const t0=Date.now();let row;
 try{const {fails,facts}=t.kind==='compose'?compose(t):order(t);row={...t,ok:fails.length===0,fails,...facts};}
 catch(e){row={...t,ok:false,fails:[`threw: ${e instanceof Error?e.message:String(e)}`]};}
 row.wallS=+((Date.now()-t0)/1000).toFixed(1);
 appendFileSync(path.join(out,`review-${label}.jsonl`),JSON.stringify(row)+'\n');console.log(`${JSON.stringify(row)}${shardNote()}`);
}
