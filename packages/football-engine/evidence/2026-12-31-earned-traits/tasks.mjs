// The match list of the earned traits: pairs of the same match without and with a man's trait. Neutral ids only (C01 to C13).
// An arm: <trait>:<strength>[/<other sizes, LAB>] ; two for one man: e1:2+e2:2. Match k of an arm: another host, opponent, end, kick-off and seed.
export const LAB={
 e1half:{e1:{faster:[1,1.15,1.2]}},e1ctl:{e1:{faster:[1,1.15,1.2],control:[1,2,3]}},
 e2x:{e2:{minutes:[4,6,8]}},
 e5x:{e5:{react:.1,reach:.5,dive:1.5}},e5m:{e5:{react:.08,reach:.4,dive:1.4}},
 e6x:{e6:{minutes:[4,6,8]}},
 e8x:{e8:{points:[2,3,4]}},
};
const HOSTS=Array.from({length:13},(_,i)=>`C${String(i+1).padStart(2,'0')}`);
export function tasks(arms,from,to){
 const out=[];
 for(const a of arms)for(let k=from;k<=to;k++){
  const [what,v]=a.split('/'),traits=what.split('+').map(x=>{const [id,s]=x.split(':');return {t:id,s:Number(s)};}),hi=k%13,rest=HOSTS.filter((_,i)=>i!==hi);
  if(v&&!LAB[v])throw Error(v);
  out.push({arm:a,traits,...(v?{lab:LAB[v]}:{}),k,us:HOSTS[hi],them:rest[(k*5+Math.floor(k/13))%12],side:Math.floor(k/13)%2,kickoff:Math.floor(k/26)%2,seed:(Math.imul(hi*1000+k+1,2654435761)^0x31ea12)>>>0});
 }
 return out;
}
/** What four such men cost: one worker a shard. */
export const cost=(from,to)=>tasks(['cost'.concat(':0')],from,to).map(t=>({...t,cost:true}));
