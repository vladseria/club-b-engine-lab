// strength: match k (132 ordered pairings of the twelve real sides, then again on other seeds) without a card and with each of
// the eight played ones, as printed. The holder is the home side on even rounds of the 132, the away side on odd ones.
// stress: every card there is, with blues forced round its moment (row.ts checks the match stays legal after every change).
export const CODES=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'];
export const LIVE=['ten-out-of-ten','the-man-he-will-be','phantom-penalty','no-whistle','the-line','the-tunnel','not-over','earthquake'];
export const ALL=[...LIVE,'ghost-tackle','fly-keeper','trojan-corner','shut-the-shop'];
const AT={'ten-out-of-ten':450,'the-man-he-will-be':0,'phantom-penalty':450,'no-whistle':450,'the-line':600,'the-tunnel':0,'not-over':0,earthquake:600,'ghost-tackle':600,'fly-keeper':720,'trojan-corner':120,'shut-the-shop':780};
const PAIRS=CODES.flatMap(h=>CODES.filter(a=>a!==h).map(a=>[h,a]));
const match=(k,salt)=>{const [home,away]=PAIRS[k%132],r=Math.floor(k/132);return {k,home,away,kickoff:r%2,seed:(Math.imul(k+1,2654435761)^salt)>>>0,side:r%2};};
export function strength(from,to,arms){const out=[];for(let k=from;k<=to;k++)for(const a of arms??['-',...LIVE])out.push({...match(k,0x3ca4d),...(a==='-'?{}:{power:a})});return out;}
/** Bookings alone (half of them with blues forced) and played cards alone (every card, in every mode it is played in). */
export function alone(){
 const out=[];for(let k=0;k<64;k++)out.push({...match(k,0xa10e),only:'bookings',...(k%2?{force:[[k%4>1?1:0,1+k%4,200+7*k]]}:{})});
 let k=64;for(const power of ALL)for(const mode of [undefined,'jar','survival'])for(let n=0;n<2;n++)out.push({...match(k++,0xa10e),only:'cards',power,...(mode?{mode}:{})});
 return out;
}
export function cost(){return LIVE.flatMap((power,i)=>[0,1,2,3,4,5].map(n=>({...match(200+i*6+n,0xc057),power,cost:true})));}
export function stress(){
 const out=[];let k=0;
 for(const power of ALL){
  // his own side's man and theirs, before the card and in its window; a keeper's; two of the holder's; the bench empty
  const t=AT[power]||440,late=power==='not-over'?880:Math.max(t+25,480);
  const plans=[[[0,4,t-25]],[[0,4,late]],[[1,4,t-25]],[[1,2,late]],[[0,0,late]],[[1,0,late]],[[0,4,t-40],[0,3,late]],[[1,4,t-40],[1,3,t-20],[1,2,late]]];
  plans.forEach((blues,i)=>out.push({...match(k++,0x57e55),side:0,power,forced:true,blues,...(i>=6?{noBench:true}:{})}));
 }
 return out;
}
