// The match list of the earned traits: pairs of the same match without and with a man's trait. Neutral ids only (C01 to C13).
// An arm: <trait>:<strength>[/<other sizes, LAB>] ; two for one man: e1:2+e2:2. Match k of an arm: another host, opponent, end, kick-off and seed.
// `lift`: the same minutes also quicken his legs and he doesn't tire (only the engine of the local branch ballers-tr-earned-lab knows it: build cb799ac5).
// `final`: e8 and e9 as they are since, 10% faster and tireless (the engine's own sizes).
export const LAB={final:{},more:{e8:{points:[3,4,5]}},lift8:{e8:{lift:1.1}},lift9:{e9:{lift:1.1}}};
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
