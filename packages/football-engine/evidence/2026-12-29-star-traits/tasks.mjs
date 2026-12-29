// Paired matches of real league sides: match k of a club is the same opponent, side, kick-off and seed in every arm.
// An arm is <club>:<slot>:<who>:<trait or ->; who: own (the club's own man) or a profile of profiles.json in his place.
// <trait>/<name>: the trait with other values (LAB below).
// --arms a,b,... and --n from-to (k) choose them.
const CLUBS=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'];
export const LAB={
 goalside:{t8:{far:.8,near:1}},half:{t8:{far:.5,near:.8}},
 front:{t8:{client:'front'}},'front-goalside':{t8:{client:'front',far:.8,near:1}},'front-half':{t8:{client:'front',far:.5,near:.8}},
 own:{t8:{client:'own'}},'own-goalside':{t8:{client:'own',far:.8,near:1}},'own-half':{t8:{client:'own',far:.5,near:.8}},
 a:{t8:{far:.2,near:.5}},b:{t8:{far:.5,near:.8}},c:{t8:{far:.8,near:1}},
 a0:{t8:{far:.2,near:.5,slack:0}},b0:{t8:{far:.5,near:.8,slack:0}},c0:{t8:{far:.8,near:1,slack:0}},off:{t8:{always:false}},
 r:{},nr:{t8:{restarts:false}},rd:{t8:{deep:true}},rdg:{t8:{deep:true,gap:.7,lead:.25,slack:.15}},rf:{t8:{deep:true,far:.5,near:.9}},
 fresh:{t11:{reserve:true}},
};
export function tasks(arms,from,to){
 const out=[];
 for(let k=from;k<=to;k++)for(const a of arms){
  const [club,slot,who,tv]=a.split(':'),[trait,v]=(tv??'-').split('/'),ci=CLUBS.indexOf(club),others=CLUBS.filter(c=>c!==club);if(ci<0)throw Error(a);
  out.push({club,slot:Number(slot),who,...(trait!=='-'?{trait}:{}),...(v?{v,lab:LAB[v]??(()=>{throw Error(v);})()}:{}),k,opp:others[k%11],side:Math.floor(k/11)%2,kickoff:Math.floor(k/22)%2,seed:(Math.imul(ci*1000+k+1,2654435761)^0x7a11e)>>>0});
 }
 return out;
}
