// Builds the practice "good chances" table from results/calib.jsonl (run.mjs)
// and writes lib/ballers/chances-table.ts stamped with this tree's
// ENGINE_BUILD, plus results/table.md (what it was measured on).
//   node packages/football-engine/evidence/2026-10-04-practice-chances/table.mjs [--label calib-<build8>]
//   node .../table.mjs --label calib-<build8> --builds <measured full hash>,<identical full hash>,...
// Refuses rows from another build: regenerate after any engine change
// (verificare/ballers-chances.test.ts fails until you do).
// --builds (engine as data, 2026-10-21): the table holds for every build in the list, the first being the one the rows
// were measured on and the rest builds whose engine was proven byte-identical to it (the same matches, frame for
// frame, e.g. the 512/512 parity gate of evidence/2026-10-21-engine-as-data). This tree's build must be in the list.
// Without it the list is this tree's build alone.
//
// Method:
//  - read shots (q present): 0.05-wide bins of q, adjacent bins pooled left to
//    right until each holds >= 80 shots (a short last group joins the one
//    before it); then a weighted monotone fit across the pooled bins (pool
//    adjacent violators, PAVA): a better read is never worth less. Knots at
//    each pooled bin's mean q; linear between knots, flat beyond the ends.
//  - unread shots (header, volley, direct free kick): their kind's own goal
//    rate shrunk toward all unread shots pooled with PRIOR (30) pseudo-shots:
//    (goals + PRIOR x pooled) / (shots + PRIOR). (Release 6, 2026-10-20: was
//    the kind's own rate at >= 30 shots, else the pooled rate; that cliff gave
//    b767cca3's 40 headers with 0 goals a worth of 0.000.) A kind with no
//    shots takes the pooled rate.
//  - penalties (marked by a fifth value in the row, 22 Dec 2026): their own goal rate, goals / kicks, and left out of the
//    read shots' fit: their read is an ordinary shot's. Rows without the mark give a table without a penalty rate.
//  - sdDiff / sdFor: the per-match sd of (side 0 chances - side 1) and of side
//    0's chances between kick-offs of one FIXED setup (groups mcb, int, short,
//    high, dvc; the styles group changes club by seed and is left out), pooled
//    over groups with n - 1 weights. This is the floor practice uses for its se.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,'../../../..');
const arg=(k,d)=>{const i=process.argv.indexOf(`--${k}`);return i>0?process.argv[i+1]:d;};
const TREE=readFileSync(path.join(repo,'packages/football-engine/src/build-info.ts'),'utf8').match(/'([0-9a-f]{64})'/)[1];
const BUILDS=(arg('builds','')||TREE).split(',').filter(Boolean);
if(BUILDS.some(b=>!/^[0-9a-f]{64}$/.test(b))||new Set(BUILDS).size!==BUILDS.length)throw Error(`--builds takes distinct full 64-hex build hashes: ${BUILDS}`);
if(!BUILDS.includes(TREE))throw Error(`this tree's build ${TREE.slice(0,8)} is not in --builds: the table would never show on it`);
const BUILD=BUILDS[0];
const label=arg('label',`calib-${BUILD.slice(0,8)}`);
const rows=readFileSync(path.join(here,'results',`${label}.jsonl`),'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
const stale=rows.filter(r=>r.build!==BUILD.slice(0,8));
if(stale.length)throw Error(`${stale.length} rows were played on another build (${[...new Set(stale.map(r=>r.build))]}); this tree is ${BUILD.slice(0,8)}. Re-run run.mjs with a fresh --label.`);
const full=rows.filter(r=>r.duration===900);
const shots=full.flatMap(r=>r.shots.map(([side,q,kind,goal,pen])=>({side,q,kind,goal,pen:!!pen})));
if(shots.some(s=>s.kind<0))throw Error('a shot without q or sk: the compactor did not stamp it');
const pens=shots.filter(s=>s.pen),penGoals=pens.filter(s=>s.goal).length,read=shots.filter(s=>s.kind===0&&!s.pen).sort((a,b)=>a.q-b.q),unread=shots.filter(s=>s.kind!==0);

// --- bins pooled to >= MIN shots
const W=.05,MIN=80;
const raw=[];for(const s of read){const i=Math.min(19,Math.floor(s.q/W));(raw[i]??=[]).push(s);}
const pooled=[];let cur=null;
for(let i=0;i<20;i++){const b=raw[i]??[];if(!b.length&&!cur)continue;
 cur??={lo:i*W,hi:0,shots:[]};cur.shots.push(...b);cur.hi=(i+1)*W;
 if(cur.shots.length>=MIN){pooled.push(cur);cur=null;}}
if(cur){if(pooled.length){const p=pooled.at(-1);p.shots.push(...cur.shots);p.hi=cur.hi;}else pooled.push(cur);}
for(const p of pooled){p.n=p.shots.length;p.goals=p.shots.filter(s=>s.goal).length;p.rate=p.goals/p.n;p.q=p.shots.reduce((a,s)=>a+s.q,0)/p.n;}
// --- PAVA, weighted by n
const blocks=pooled.map(p=>({w:p.n,v:p.rate,members:[p]}));
for(let i=0;i<blocks.length-1;){
 if(blocks[i].v<=blocks[i+1].v){i++;continue;}
 const a=blocks[i],b=blocks[i+1],m={w:a.w+b.w,v:(a.v*a.w+b.v*b.w)/(a.w+b.w),members:[...a.members,...b.members]};
 blocks.splice(i,2,m);if(i>0)i--;
}
for(const b of blocks)for(const p of b.members)p.fit=b.v;
const r4=v=>Math.round(v*10000)/10000;
const knots=pooled.map(p=>[r4(p.q),r4(p.fit)]);

// --- unread kinds
const KIND={1:'header',2:'volley',3:'direct free kick'};
const all={n:unread.length,goals:unread.filter(s=>s.goal).length};
// shrunk toward the pooled unread rate with PRIOR pseudo-shots (method note at the top)
const PRIOR=30,pooledRate=all.n?all.goals/all.n:0;
const kinds={},kindRows=[];
for(const k of [1,2,3]){const xs=unread.filter(s=>s.kind===k),g=xs.filter(s=>s.goal).length;
 kinds[k]=r4((g+PRIOR*pooledRate)/(xs.length+PRIOR));
 kindRows.push(`| ${KIND[k]} | ${xs.length} | ${g} | ${xs.length?(g/xs.length).toFixed(3):'–'} | ${kinds[k]} |`);}

const penalty=pens.length?r4(penGoals/pens.length):undefined;

// --- chances per match and the floor
const rate=q=>{if(q<=knots[0][0])return knots[0][1];for(let i=1;i<knots.length;i++)if(q<=knots[i][0]){const [q0,a]=knots[i-1],[q1,b]=knots[i];return q1===q0?b:a+(b-a)*(q-q0)/(q1-q0);}return knots.at(-1)[1];};
const chance=s=>s.pen?penalty:s.kind===0?rate(s.q):kinds[s.kind];
for(const r of full){r.ch=[0,1].map(side=>r.shots.filter(s=>s[0]===side).reduce((a,[,q,kind,,pen])=>a+chance({q,kind,pen}),0));}
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length,sdv=xs=>{const m=mean(xs);return Math.sqrt(xs.reduce((a,x)=>a+(x-m)**2,0)/(xs.length-1));};
const FIXED=['mcb','int','short','high','dvc'],groups=[...new Set(full.map(r=>r.group))];
let ssD=0,ssF=0,df=0;const groupRows=[];
for(const g of groups){const rs=full.filter(r=>r.group===g),d=rs.map(r=>r.ch[0]-r.ch[1]),f=rs.map(r=>r.ch[0]);
 const goals=rs.reduce((a,r)=>a+r.score[0]+r.score[1],0),ch=rs.reduce((a,r)=>a+r.ch[0]+r.ch[1],0),gd=rs.map(r=>r.score[0]-r.score[1]);
 if(FIXED.includes(g)&&rs.length>=3){ssD+=sdv(d)**2*(rs.length-1);ssF+=sdv(f)**2*(rs.length-1);df+=rs.length-1;}
 groupRows.push(`| ${g}${FIXED.includes(g)?'':' (not fixed)'} | ${rs.length} | ${(ch/rs.length).toFixed(2)} | ${(goals/rs.length).toFixed(2)} | ${(goals/ch).toFixed(2)} | ${mean(d).toFixed(2)} | ${rs.length>1?sdv(d).toFixed(2):'–'} | ${mean(gd).toFixed(2)} | ${rs.length>1?sdv(gd).toFixed(2):'–'} |`);}
const sdDiff=Math.round(Math.sqrt(ssD/df)*100)/100,sdFor=Math.round(Math.sqrt(ssF/df)*100)/100;
// how well the read sorts goals from misses within the matches (diff in chances v diff in goals, per match)
const dc=full.map(r=>r.ch[0]-r.ch[1]),dg=full.map(r=>r.score[0]-r.score[1]);
const corr=(()=>{const mx=mean(dc),my=mean(dg);let a=0,b=0,c=0;for(let i=0;i<dc.length;i++){a+=(dc[i]-mx)*(dg[i]-my);b+=(dc[i]-mx)**2;c+=(dg[i]-my)**2;}return a/Math.sqrt(b*c);})();
const sameSign=full.filter(r=>{const a=Math.sign(Math.round((r.ch[0]-r.ch[1])*10)),b=Math.sign(r.score[0]-r.score[1]);return a&&b&&a===b;}).length,decided=full.filter(r=>Math.round((r.ch[0]-r.ch[1])*10)&&r.score[0]!==r.score[1]).length;

const table=`// Generated by packages/football-engine/evidence/2026-10-04-practice-chances/table.mjs
// from ${full.length} full matches (${shots.length} shots) on ENGINE_BUILD ${BUILD.slice(0,8)}. Do not edit.${BUILDS.length>1?`
// Also holds for ${BUILDS.slice(1).map(b=>b.slice(0,8)).join(', ')}: engines proven byte-identical to ${BUILD.slice(0,8)} (table.mjs --builds).`:''}
// kinds (header, volley, direct free kick): each kind's goal rate shrunk toward all unread shots pooled
// (${r4(pooledRate)}) with ${PRIOR} pseudo-shots, (goals + ${PRIOR} x pooled) / (shots + ${PRIOR}); before release 6 a kind under
// 30 shots took the pooled rate and one at 30 or more its own, so 40 headers with 0 goals were worth 0.
// Regenerate after any engine change (verificare/ballers-chances.test.ts fails until you do):
//   node packages/football-engine/evidence/2026-10-04-practice-chances/run.mjs
//   node packages/football-engine/evidence/2026-10-04-practice-chances/table.mjs
import type {ChanceTable} from './chances';

export const CHANCE_TABLE:ChanceTable={
 build:'${BUILD}',${BUILDS.length>1?`\n builds:[${BUILDS.map(b=>`'${b}'`).join(',')}],`:''}
 knots:${JSON.stringify(knots)},
 kinds:{1:${kinds[1]},2:${kinds[2]},3:${kinds[3]}},${penalty===undefined?'':`\n penalty:${penalty},`}
 sdDiff:${sdDiff},sdFor:${sdFor},
 matches:${full.length},shots:${shots.length},
};
`;
writeFileSync(path.join(repo,'lib/ballers/chances-table.ts'),table);

const md=`# Practice good chances: the table (${BUILD.slice(0,8)})

Generated by \`table.mjs\` from \`results/${label}.jsonl\`: ${full.length} full (900 s) matches, ${shots.length} shots (${read.length} with the engine's quality read, ${unread.length} without${pens.length?`, ${pens.length} penalties`:''}), played through \`lib/ballers/compute.ts computeMatch\` (the code path of both the official compute route and the practice worker) on ENGINE_BUILD \`${BUILD.slice(0,8)}\`.

## Read shots: goal rate by the engine's quality read

0.05-wide bins pooled left to right to at least ${MIN} shots; then a weighted monotone fit (PAVA). The table's knots are (mean q of the bin, fitted rate).

| q from | q to | shots | goals | rate | ±1 se | mean q | fitted |
|---|---|---|---|---|---|---|---|
${pooled.map(p=>`| ${p.lo.toFixed(2)} | ${p.hi.toFixed(2)} | ${p.n} | ${p.goals} | ${p.rate.toFixed(3)} | ${Math.sqrt(p.rate*(1-p.rate)/p.n).toFixed(3)} | ${p.q.toFixed(3)} | ${p.fit.toFixed(3)} |`).join('\n')}

## Shots without a read

Each kind's rate shrunk toward all ${all.n} unread shots pooled (${all.goals} goals, ${pooledRate.toFixed(4)}) with ${PRIOR} pseudo-shots: used = (goals + ${PRIOR} × pooled) / (shots + ${PRIOR}).

| kind | shots | goals | rate | used |
|---|---|---|---|---|
${kindRows.join('\n')}
${pens.length?`\n## Penalties\n\n${penGoals} of ${pens.length} scored: used ${penalty}. Left out of the read shots above.\n`:''}
## Per setup: chances against goals, and the spread between kick-offs

Chances use the table above. "diff" = side 0's good chances − side 1's in a match; GD = goal difference. The floor practice uses for its standard error is the per-match sd of diff pooled over the fixed setups: **sdDiff ${sdDiff}** (one side's chances: sdFor ${sdFor}), ${df} degrees of freedom.

| group | matches | chances a match | goals a match | goals / chances | diff mean | diff sd | GD mean | GD sd |
|---|---|---|---|---|---|---|---|---|
${groupRows.join('\n')}

Across all ${full.length} matches the chance difference and the goal difference correlate at r = ${corr.toFixed(2)}; where both point somewhere, they point the same way in ${sameSign} of ${decided}.
`;
writeFileSync(path.join(here,'results','table.md'),md);
console.log(md);
