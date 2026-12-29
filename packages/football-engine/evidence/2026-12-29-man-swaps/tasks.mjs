// Paired matches of real sides with one man changed. An arm is <club>:<slot>:<change>:
//   base    the side as it is
//   f4 f7 f10   that man's finishing set to 4, 7 or 10
//   avg     that man replaced by an average man of his job (skills and habits)
// Match k of a club is the same opponent, side, kick-off and seed in every arm. 11 opponents x home and away = 22.
import {fileURLToPath} from 'node:url';
export const CLUBS=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'];
/** [club, slot, his own finishing] */
export const SHOOTERS=[['INT',4,9],['INT',3,7],['TRS',4,10],['MEN',3,7],['FDD',4,10],['ADJ',4,8],['FCD',4,9],['MCB',4,5]];
export const MEN=[['INT',4],['INT',3],['MEN',3],['MAL',2],['RCS',1],['MCB',0],['MEN',1],['TRS',3]];
export const KA=66,KB=132;
export function tasks(){
 const out=[],add=(club,arm,n)=>{const ci=CLUBS.indexOf(club),others=CLUBS.filter(c=>c!==club);
  for(let k=0;k<n;k++)out.push({club,arm,k,opp:others[k%11],side:Math.floor(k/11)%2,kickoff:Math.floor(k/22)%2,seed:(Math.imul(ci*1000+k+1,2654435761)^0x51ab17)>>>0});};
 for(const c of new Set(MEN.map(m=>m[0])))add(c,`${c}:-:base`,KB);
 for(const [c,s] of MEN)add(c,`${c}:${s}:avg`,KB);
 // a level he already has is the club's base: not played twice
 const based=new Set(MEN.map(m=>m[0]));
 for(const [c,s,own] of SHOOTERS)for(const f of [4,7,10])if(!(f===own&&based.has(c)))add(c,`${c}:${s}:f${f}`,KA);
 return out.sort((a,b)=>a.k-b.k);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const t=tasks(),by={};for(const x of t)by[x.arm]=(by[x.arm]??0)+1;console.log(t.length,by,'k=0:',t.filter(x=>x.k===0).length);}
