// The matches of meet.ts, by set. Match k of a set is the same opponent, side, kick-off and seed in every arm.
const CLUBS=['ADJ','FCD','FDD','INT','MAL','MCB','MEN','NEO','RAP','RCS','TRS','UMA'],HOSTS=['FCD','INT','RAP','UMA','FDD','MCB'];// the hosts play 1-2-1
const at=(k,salt,hosts=HOSTS)=>{const club=hosts[k%hosts.length],n=Math.floor(k/hosts.length),opp=CLUBS.filter(c=>c!==club)[n%11];return {k,club,opp,side:(Math.floor(n/11)+k)%2,kickoff:Math.floor(k/3)%2,seed:(Math.imul(k+1,2654435761)^salt)>>>0};};
const m=(who,slot,o={})=>({who,slot,...o}),star=(n,slot,o={})=>m(n===11?'m11f':`m${n}`,slot,{trait:`t${n}`,...o});
const PLACE={1:4,2:3,3:0,4:3,5:1,6:3,7:4,8:1,9:1,10:4,11:4};
const PAIRS=[['p17',[1,4],[7,3]],['p26',[2,2],[6,3]],['p38',[3,0],[8,1]],['p27',[2,3],[7,4]],['p610',[6,3],[10,4]]];
// a star in every line, and a side of five
const TEAMS=[['three',[[3,0],[2,3],[7,4]]],['five',[[3,0],[8,1],[2,2],[6,3],[1,4]]]];
const both=([,[a,x],[b,y]],o={})=>[star(a,x,o),star(b,y,o)];
// each club's two outfield starters with the most chances a match (rows of g1confirm to t2fresh, no t8), by place
const RANK={FCD:[4,3],ADJ:[4,2],FDD:[4,2],MAL:[2,4],INT:[4,3],MEN:[4,3],NEO:[3,4],MCB:[4,2],RAP:[4,3],TRS:[3,4],RCS:[4,3],UMA:[4,2]};
export function tasks(set){
 const out=[];
 // two stars in one side: neither, one, the other, both
 if(set==='pairs')for(let k=0;k<132;k++)for(const [id,[a,x],[b,y]] of PAIRS)for(const [arm,men] of [['none',[m('avg',x),m('avg',y)]],['first',[star(a,x),m('avg',y)]],['second',[m('avg',x),star(b,y)]],['both',[star(a,x),star(b,y)]]])
  out.push({set,arm:`${id}:${arm}`,...at(k,0x3e37),men});
 // three stars, and five, against an ordinary side; the same matches with average men in those places
 if(set==='teams')for(let k=0;k<40;k++)for(const [id,men] of TEAMS)out.push({set,arm:`${id}:stars`,...at(k,0x7ea3),men:men.map(([n,s])=>star(n,s))},{set,arm:`${id}:average`,...at(k,0x7ea3),men:men.map(([,s])=>m('avg',s))});
 // pair against pair, both sides 1-2-1; and the same matches with average men in those places
 if(set==='facing')for(let k=0;k<40;k++)for(const [A,B] of [[PAIRS[0],PAIRS[1]],[PAIRS[0],PAIRS[2]]]){
  const club=HOSTS[k%6],opp=HOSTS[(k+1+Math.floor(k/6)%5)%6],t={...at(k,0xface),club,opp},stars=[...both(A),...both(B,{them:true})];
  out.push({set,arm:`${A[0]}-${B[0]}:stars`,...t,men:stars},{set,arm:`${A[0]}-${B[0]}:average`,...t,men:stars.map(s=>m('avg',s.slot,s.them?{them:true}:{}))});}
 // a star under a card, the star alone, the same man without his trait under the card
 if(set==='cards')for(const [power,who] of [['ten-out-of-ten',[1,7,10,11]],['the-man-he-will-be',[4,7,11]]])for(let k=0;k<40;k++){
  const n=who[k%who.length],age={4:18,7:19,11:20}[n],o=power==='ten-out-of-ten'?{}:{age},s=star(n,PLACE[n],o),plain={...s};delete plain.trait;
  out.push({set,arm:`${power}:both`,...at(k,0xca4d),men:[s],power},{set,arm:`${power}:star`,...at(k,0xca4d),men:[s]},{set,arm:`${power}:card`,...at(k,0xca4d),men:[plain],power});}
 // every star in the three friendly modes; every star sent off for two minutes; t8 when it is his man who goes
 if(set==='each'){for(let n=1;n<=11;n++)for(let j=0;j<3;j++){
   for(const mode of ['jar','survival','draft'])out.push({set,arm:`${mode}:t${n}`,...at(n*3+j,0x40de),men:[star(n,PLACE[n])],mode});
   out.push({set,arm:`blue:t${n}`,...at(n*3+j,0xb10e),men:[star(n,PLACE[n])],force:[[false,PLACE[n],150+j*250]]});}
  for(let j=0;j<4;j++)out.push({set,arm:`their-blue:t8`,...at(40+j,0xb10e),men:[star(8,1)],force:[[true,1+j,200]]});}
 // whom a t8 follows: nobody has the trait, his own choice, their man with the most chances, the second, their centre-back
 if(set==='mark')for(let k=0;k<132;k++){const f=at(k,0x3a4c),r=RANK[f.opp];
  for(const [arm,o,mark] of [['none',{trait:undefined}],['own',{}],['best',{},r[0]],['second',{},r[1]],['harmless',{},1]]){const s=star(8,1,o);if(!s.trait)delete s.trait;out.push({set,arm,...f,men:[s],...(mark?{mark}:{})});}}
 if(set==='cost')for(let k=0;k<20;k++)out.push({set,arm:'two stars and a card',...at(k,0xc057),men:k%2?both(PAIRS[0]):both(PAIRS[1]),power:k%4<2?'ten-out-of-ten':'the-man-he-will-be',cost:true});
 return out;
}
