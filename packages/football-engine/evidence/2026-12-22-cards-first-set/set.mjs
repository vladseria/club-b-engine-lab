// Cards, first set (22 Dec 2026, evidence only): the task list for row.ts. 12 league pairings (the tiredness
// calibration's block L at seed 0, every sixth of its 72 ordered pairings) x 3 friendly modes (plain, the Glass House,
// Survival) x 12 arms: base (no card, the control) and each of the 11 cards = 432 matches, 36 per card.
// The card goes to side k % 2 (k: the pairing's place in the 12). A card with a score condition (losing, winning, not
// losing, not ahead) is played as printed on the first six pairings and forced on the other six (the override trigger
// `always` at the printed minute: "does it work" in every mode even when the score never asks for it).
//   node set.mjs     prints the counts
import {lTasks} from '../2026-11-02-tiredness-calibration/set.mjs';
export const POWERS=['ten-out-of-ten','the-man-he-will-be','phantom-penalty','no-whistle','ghost-tackle','the-line','fly-keeper','trojan-corner','shut-the-shop','the-tunnel','not-over'];
export const CONDITIONAL=new Set(['ten-out-of-ten','the-line','fly-keeper','shut-the-shop','the-tunnel','not-over']);
export const MODES=[null,'jar','survival'];
export function tasks(){
 const pairs=lTasks().filter(t=>t.block==='L'&&t.n===0).filter((_,pi)=>pi%6===0);
 const only=process.env.CARDS_ONLY?.split(',');
 // (CARDS_CPU=1) the CPU block: the first six pairings, plain, base and every card (forced when it has a score condition),
 // ARM-major so that with SHARD_TOTAL=6 one shard plays all twelve arms of one pairing, one after another, alone (workers 1)
 if(process.env.CARDS_CPU==='1')return [null,...POWERS].flatMap(power=>pairs.slice(0,6).map((t,k)=>({...t,id:`CPU:${t.pair}:${power??'base'}`,block:'CPU',arm:power??'base',
  ...(power?{power,side:k%2,...(CONDITIONAL.has(power)?{forced:true}:{})}:{})})));
 // (CARDS_CPU=2) the CPU pairs: four pairings, plain, each card (forced when it has a score condition) played in one task
 // twice, without the card and with it, back to back, the order alternating (row.ts cpuPair); run with one worker a shard
 if(process.env.CARDS_CPU==='2')return pairs.slice(0,4).flatMap((t,k)=>POWERS.map((power,j)=>({...t,id:`CPU2:${t.pair}:${power}`,block:'CPU2',arm:power,power,side:k%2,
  cpuPair:k*POWERS.length+j+1,...(CONDITIONAL.has(power)?{forced:true}:{})})));
 // (CARDS_ROUND=2) the second screen, after the first one's fixes: the first six pairings, every card forced when it has a
 // score condition; which cards and modes by CARDS_R2 (power:mode,mode;power:...)
 if(process.env.CARDS_ROUND==='2')return (process.env.CARDS_R2??'').split(';').filter(Boolean).flatMap(spec=>{const [power,ms]=spec.split(':');
  const B=process.env.CARDS_BLOCK??'R2',n=Number(process.env.CARDS_PAIRS??6);
  return pairs.slice(0,n).flatMap((t,k)=>ms.split(',').map(m=>({...t,id:`${B}:${t.pair}:${m}:${power}`,block:B,arm:power,...(m==='plain'?{}:{mode:m}),...(power==='base'?{}:{power,side:k%2,...(CONDITIONAL.has(power)?{forced:true}:{})})})));});
 return pairs.flatMap((t,k)=>MODES.flatMap(mode=>[null,...POWERS].filter(p=>!only||only.includes(p??'base')).map(power=>({...t,id:`CF:${t.pair}:${mode??'plain'}:${power??'base'}`,block:'CF',
  arm:power??'base',...(mode?{mode}:{}),...(power?{power,side:k%2,...(CONDITIONAL.has(power)&&k>=6?{forced:true}:{})}:{})}))));
}
if(process.argv[1]?.endsWith('2026-12-22-cards-first-set/set.mjs')){
 const t=tasks();
 console.log(`${t.length} tasks (${new Set(t.map(x=>x.id)).size} distinct ids), ${new Set(t.map(x=>x.pair)).size} pairings, arms ${[...new Set(t.map(x=>x.arm))].join(' ')}, forced ${t.filter(x=>x.forced).length}`);
}
