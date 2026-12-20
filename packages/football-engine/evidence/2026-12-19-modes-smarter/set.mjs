// Friendly modes, "are the men still smart?" (19 Dec 2026, evidence only): the task list for row.ts. 64 league pairings
// (the tiredness calibration's block L at seed 0, every ninth of its 72 ordered pairings left out, as the headcount
// trial's directional run) x three arms (base: no mode; survival; jar) = 192 matches.
// (20 Dec) With MODES_ARMS=glass: the livelier glass's arms instead (the owner: "does a faster ball bounce off the glass
// more?"): base, the Jar as it is (keep 0.6, slide 0.85), and the Jar with keep 0.75 or 0.85, slide 0.85 or 0.9 = 6 arms,
// 384 matches. Each Jar arm carries the engine's `glass` key (practice-walls.ts GlassInput) except today's.
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const ARMS=['base','survival','jar'];
export const GLASS_ARMS={base:null,jar:{},k75:{keep:.75,slide:.85},k85:{keep:.85,slide:.85},k75s90:{keep:.75,slide:.9},k85s90:{keep:.85,slide:.9}};
// (20 Dec, the owner: "what if we moved how often they see it more? Reading 6: sees 50%") With MODES_ARMS=sight: the vision
// curve's arms on today's glass: base, the Jar as it is (reading 4 never to 10 always), 3 to 9 (one step down: reading 6
// sees half its looks) and 3 to 8 (a steeper top) = 4 arms, 256 matches; each carries the engine's `sight` key but today's.
export const SIGHT_ARMS={base:null,jar:{},see3:{from:3,to:9},see3t8:{from:3,to:8}};
export function tasks(){
 // (20 Dec, the Survival stall on the merged build, test branch only) MODES_ARMS=survival4: Survival alone at block L's seeds 0-3
 // (the same 64 pairings at each), 256 matches
 // MODES_ARMS=jar16 / survival16 (the v3 review's S1 and S2): one mode at 16 seeds of the same 64 pairings, 1,024 matches.
 // Seeds 0-3 are block L's own; further seeds follow its design (seed 31000 + pairing x 8 + n, the kickoff alternating,
 // the injuries' salt from the seed), from 4 to 7 in its own range and from 8 to 15 in a fresh one (131000 + ...)
 if(process.env.MODES_ARMS==='jar16'||process.env.MODES_ARMS==='survival16'){const m=process.env.MODES_ARMS.replace('16','');
  const salt=(s)=>Math.imul(s,2654435761)>>>0,l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8);
  return Array.from({length:16},(_,n)=>n).flatMap(n=>l0.map(t=>{const pi=(t.seed-31000)/8,seed=(n<8?31000:131000)+pi*8+(n%8);
   return {...t,id:`MS:${t.pair}:${n}:${m}`,block:'MS',n,seed,kickoff:(pi+n)%2,injuries:t.injuries?{...t.injuries,salt:salt(seed)}:t.injuries,arm:m,mode:m};}));}
 // MODES_ARMS=modes4: Survival and the Jar at block L's seeds 0-3, 512 matches (the corner step's check)
 if(process.env.MODES_ARMS==='modes4'){const L=lTasks().filter(t=>t.block==='L');return [0,1,2,3].flatMap(n=>L.filter(t=>t.n===n).filter((_,pi)=>pi%9!==8).flatMap(t=>['survival','jar'].map(m=>({...t,id:`MS:${t.pair}:${n}:${m}`,block:'MS',arm:m,mode:m}))));}
 if(process.env.MODES_ARMS==='survival4'){const L=lTasks().filter(t=>t.block==='L');return [0,1,2,3].flatMap(n=>L.filter(t=>t.n===n).filter((_,pi)=>pi%9!==8).map(t=>({...t,id:`MS:${t.pair}:${n}:survival`,block:'MS',arm:'survival',mode:'survival'})));}
 const l0=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%9!==8);
 // (20 Dec, the two open items) With MODES_ARMS=open: base, Survival (the lone defender's probe), the Jar, and the Jar with
 // every self-pass the men have pushed to the top of their list (a lab experiment: what really becomes of them)
 if(process.env.MODES_ARMS==='open')return l0.flatMap(t=>[['base',{}],['survival',{mode:'survival'}],['jar',{mode:'jar'}],['jarpush',{mode:'jar',selfPush:1}]].map(([arm,x])=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm,...x})));
 if(process.env.MODES_ARMS==='sight')return l0.flatMap(t=>Object.entries(SIGHT_ARMS).map(([arm,s])=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm,
  ...(s?{mode:'jar'}:{}),...(s&&s.from!==undefined?{sight:s}:{})})));
 if(process.env.MODES_ARMS==='glass')return l0.flatMap(t=>Object.entries(GLASS_ARMS).map(([arm,g])=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm,
  ...(g?{mode:'jar'}:{}),...(g&&g.keep!==undefined?{glass:g}:{})})));
 return l0.flatMap(t=>ARMS.map(arm=>({...t,id:`MS:${t.pair}:${arm}`,block:'MS',arm})));
}
if(process.argv[1]?.endsWith('2026-12-19-modes-smarter/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}`);
}
