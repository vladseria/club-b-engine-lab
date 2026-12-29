// Paired matches of real league sides: match k of a club is the same opponent, side, kick-off and seed in every arm.
// An arm is <club>:<slot>:<who>:<trait or ->; who: own (the club's own man) or a profile of profiles.json in his place.
// <trait>/<name>: the trait with other values (LAB below).
// --arms a,b,... and --n from-to (k) choose them.
const CLUBS=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'];
// The pilots' variants (FINDINGS.md) are in the commits they ran on; these are the ones the present engine still knows.
export const LAB={s1:{t1:{pace:1.8,error:.25,worth:.6,rest:60}},s2:{t2:{fool:.97,tackle:.08}},s4:{t4:{top:1.35,acceleration:2.2,metres:14}},s5:{t5:{early:.45,range:9,top:1.7,acceleration:2.5}},s6:{t6:{fool:.3,tackle:.45,burst:1.1,carry:.97}},s9:{t9:{reach:1.6,nerve:.2,legs:1.2,win:.3,down:2.5}},s7:{t7:{near:8}},s10:{t10:{skill:1.4,top:1.1,acceleration:1.2,strike:1.12,dare:1.4}},b100:{t11:{breath:1}},b50:{t11:{breath:.5}},b25:{t11:{breath:.25}},b0:{t11:{breath:0}},rdg:{t8:{gap:.7,lead:.25,slack:.15,far:.8,near:1}}};
export function tasks(arms,from,to){
 const out=[];
 for(let k=from;k<=to;k++)for(const a of arms){
  const [club,slot,who,tv]=a.split(':'),[trait,v]=(tv??'-').split('/'),ci=CLUBS.indexOf(club),others=CLUBS.filter(c=>c!==club);if(ci<0)throw Error(a);
  out.push({club,slot:Number(slot),who,...(trait!=='-'?{trait}:{}),...(v?{v,lab:LAB[v]??(()=>{throw Error(v);})()}:{}),k,opp:others[k%11],side:Math.floor(k/11)%2,kickoff:Math.floor(k/22)%2,seed:(Math.imul(ci*1000+k+1,2654435761)^0x7a11e)>>>0});
 }
 return out;
}
