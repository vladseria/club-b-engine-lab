// Paired matches of real league sides: match k of a club is the same opponent, side, kick-off and seed in every arm.
// An arm is <club>:<slot>:<who>:<trait or ->; who: own (the club's own man) or a profile of profiles.json in his place.
// --arms a,b,... and --n from-to (k) choose them.
const CLUBS=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'];
export function tasks(arms,from,to){
 const out=[];
 for(let k=from;k<=to;k++)for(const a of arms){
  const [club,slot,who,trait]=a.split(':'),ci=CLUBS.indexOf(club),others=CLUBS.filter(c=>c!==club);if(ci<0)throw Error(a);
  out.push({club,slot:Number(slot),who,...(trait&&trait!=='-'?{trait}:{}),k,opp:others[k%11],side:Math.floor(k/11)%2,kickoff:Math.floor(k/22)%2,seed:(Math.imul(ci*1000+k+1,2654435761)^0x7a11e)>>>0});
 }
 return out;
}
