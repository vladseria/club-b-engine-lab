// The lane read follow-up (20 Dec 2026, evidence only): the confirmation's task list for row.ts, pursuit off against on as
// two engine revisions (--revs base=<the commit with PURSUIT_DEFAULT false>,cand=<the commit with it true>), no key, each
// task played on both on the same worker.
//   LR  the league: the 64 pairings of set.mjs (Global's round-7 sides, the league injuries key, the AI clubs' orders) at
//       seeds 0-7 (512): seeds 0-3 exactly set.mjs's tasks, seeds 4-7 the same block L design further on (seed
//       31000 + 8 x pairing + n, kickoff (pairing + n) % 2, the injuries salt from the seed, as the tiredness calibration's
//       set.mjs builds them).
//   R   the style round robin (../2026-10-22-whatif/set.mjs block R): 64 ordered set-ups, 4 presets x 1-2-1 / 2-2 on each
//       side, the neutral five, seeds 0-3 (256).
//   P   the press settings (whatif block P): Short against Balanced, Direct and Counter at each press setting (Selective,
//       Balanced, Aggressive), formations crossed, home and away, seeds 0-1 (144).
// CONFIRM_PART=balance: the style round robin at seeds 0-11 and the press settings at seeds 0-5, no league.
// CONFIRM_PART=league: the league block alone (the goal-origin run, with LANE_GOALS=1).
// CONFIRM_RSEEDS=a-b (v2, the direct.1-2-1 shift): the style round robin alone at seeds a to b, nothing else.
// CONFIRM_MORE=1: the second round, to sharpen the balance tables: R at seeds 4-11 (512) and P at seeds 2-5 (288), no league.
//   node confirm.mjs   prints the counts
import {tasks as laneTasks,ARMS} from './set.mjs';
import {STYLES,FORMATIONS,SETUPS,PRESSES} from '../2026-10-22-whatif/set.mjs';
const salt=seed=>Math.imul(seed,2654435761)>>>0;
// CONFIRM_ARMS=a,b (follow-up 2): every task once per named set.mjs arm (its laneRead key), on one revision
function armed(out){
 const arms=process.env.CONFIRM_ARMS?.split(',');
 if(arms)return out.flatMap(t=>arms.map(arm=>{if(!(arm in ARMS))throw Error('unknown arm '+arm);return {...t,id:`${t.id}:${arm}`,arm,...(ARMS[arm]?{lane:ARMS[arm]}:{})};}));
 return out;
}
export function tasks(){
 const out=[],more=process.env.CONFIRM_MORE==='1';
 if(process.env.CONFIRM_RSEEDS){const [a,b]=process.env.CONFIRM_RSEEDS.split('-').map(Number);
  for(let seed=a;seed<=b;seed++)for(const h of SETUPS)for(const x of SETUPS){const [hs,hf]=h.split('.'),[as,af]=x.split('.');
   out.push({id:`R:${h}-${x}:${seed}`,block:'R',kind:'match',seed:1000+seed,kickoff:seed%2,arm:'base',sides:[{src:'neutral',code:'H',style:hs,formation:hf},{src:'neutral',code:'A',style:as,formation:af}]});}
  return armed(out);}
 const l0=laneTasks().filter(t=>t.n===0);// set.mjs: one task per kept pairing at seed 0, block L's design
 const leagueOnly=process.env.CONFIRM_PART==='league',balance=process.env.CONFIRM_PART==='balance';
 if(!more&&!balance)for(let n=0;n<8;n++)for(const t of l0){
  const pi=(t.seed-31000)/8,seed=31000+pi*8+n;
  out.push({...t,id:`LR:${t.pair}:${n}`,block:'LR',arm:'base',n,seed,kickoff:(pi+n)%2,injuries:{...t.injuries,salt:salt(seed)}});
 }
 if(!leagueOnly)for(let seed=more?4:0;seed<(more||balance?12:4);seed++)for(const h of SETUPS)for(const a of SETUPS){
  const [hs,hf]=h.split('.'),[as,af]=a.split('.');
  out.push({id:`R:${h}-${a}:${seed}`,block:'R',kind:'match',seed:1000+seed,kickoff:seed%2,arm:'base',sides:[{src:'neutral',code:'H',style:hs,formation:hf},{src:'neutral',code:'A',style:as,formation:af}]});
 }
 if(!leagueOnly)for(let seed=more?2:0;seed<(more||balance?6:2);seed++)for(const opp of ['balanced','direct','counter'])for(const press of PRESSES)for(const sf of FORMATIONS)for(const of of FORMATIONS)for(const home of [true,false]){
  const short={src:'neutral',code:home?'H':'A',style:'combinations',formation:sf},other={src:'neutral',code:home?'A':'H',style:opp,formation:of,approach:{press}};
  const tag=[`combinations.${sf}`,`${opp}.${press}.${of}`],sides=home?[short,other]:[other,short];
  out.push({id:`P:${home?tag[0]:tag[1]}_${home?tag[1]:tag[0]}:${seed}`,block:'P',kind:'match',seed:2000+seed,kickoff:seed%2,arm:'base',sides});
 }
 return armed(out);
}
if(process.argv[1]?.endsWith('2026-12-20-lane-read/confirm.mjs')){
 const t=tasks(),by={};for(const x of t)by[x.block]=(by[x.block]??0)+1;
 const ref=new Map(laneTasks().map(x=>[x.id,x]));
 const same=t.filter(x=>x.block==='LR'&&x.n<4).every(x=>{const r=ref.get(x.id);return r&&r.seed===x.seed&&r.kickoff===x.kickoff&&r.injuries.salt===x.injuries.salt;});
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids): ${JSON.stringify(by)}; league seeds 0-3 identical to set.mjs: ${same}; styles ${STYLES.join(' ')}`);
}
