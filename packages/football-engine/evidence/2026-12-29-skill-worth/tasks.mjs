// What a point of each skill is worth (29 Dec 2026, evidence only): the match list. FINDINGS.md has the method.
//
// 62 blocks of 64 matches = 3,968. A block holds every (home style x home formation) x (away style x away formation)
// once, so styles and formations are exactly balanced and crossed in any whole number of blocks; the kick-off alternates.
// Every starter's every skill is one column of its own, drawn as a shuffled, evenly spread set over the block: each value
// comes up equally often, and no skill leans on another, on the slot, on the style or on the side.
//   blocks 0-1    the pilot (in the main sample: the same design, decided before it was read)
//   blocks 0-45   plain: 2,944 matches, nobody has a change order
//   blocks 46-61  subs:  1,024 matches, each side orders two of its outfielders off when "tired" (what most league sides do)
import {fileURLToPath} from 'node:url';

export const STYLES=['balanced','combinations','direct','counter'];
export const FORMATIONS=['1-2-1','2-2'];
/** Each slot's job, as the engine gives it (lib/ballers/league.ts FORMATIONS). */
export const JOBS_OF={'1-2-1':['GK','CB','W','W','ST'],'2-2':['GK','CB','CB','W','W']};
export const SKILLS=['pace','stamina','control','reading','passing','finishing','defending','strength','aerial','setPieces','keeping'];
export const BLOCK=64,BLOCKS=62,PLAIN_BLOCKS=46,PILOT_BLOCKS=2;
/** The values drawn, inclusive: 3 to 10, a keeper's keeping 6 to 10 (the league's own range); an outfielder's keeping is 1. */
const range=(slot,skill)=>skill==='keeping'?(slot===0?[6,10]:null):[3,10];

const rng=seed=>()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
const shuffled=(n,r)=>{const a=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};

export function tasks(){
 const out=[];
 for(let b=0;b<BLOCKS;b++){
  const r=rng(20261229*31+b*7919),cells=shuffled(BLOCK,r);
  const cols={};
  for(const side of [0,1])for(let slot=0;slot<5;slot++)for(const k of SKILLS){
   const g=range(slot,k);if(!g)continue;
   const levels=g[1]-g[0]+1;cols[`${side}${slot}${k}`]=shuffled(BLOCK,r).map(i=>g[0]+Math.min(levels-1,Math.floor((i+r())/BLOCK*levels)));
  }
  for(let i=0;i<BLOCK;i++){
   const c=cells[i],n=b*BLOCK+i;
   const sides=[0,1].map(side=>{const v=side?c>>3:c&7,formation=FORMATIONS[v>>2],style=STYLES[v&3];
    const outMen=b<PLAIN_BLOCKS?[]:shuffled(4,r).slice(0,2).map(x=>x+1);
    return {formation,style,skills:Array.from({length:5},(_,slot)=>SKILLS.map(k=>cols[`${side}${slot}${k}`]?.[i]??1)),...(outMen.length?{off:outMen}:{})};});
   out.push({n,block:b,kind:b<PLAIN_BLOCKS?'plain':'subs',seed:(Math.imul(n+1,2654435761)^0x29dec26)>>>0,kickoff:((c^(c>>3)^b)&1),sides});
  }
 }
 return out;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){// the design's own check, no match
 const t=tasks(),by={};for(const x of t)by[x.kind]=(by[x.kind]??0)+1;
 if(new Set(t.map(x=>x.seed)).size!==t.length)throw Error('two matches share a seed');
 const col=(s,p,k)=>t.map(x=>x.sides[s].skills[p][k]),mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
 const cor=(a,b)=>{const x=mean(a),y=mean(b);let xy=0,xx=0,yy=0;a.forEach((v,i)=>{xy+=(v-x)*(b[i]-y);xx+=(v-x)**2;yy+=(b[i]-y)**2;});return xy/Math.sqrt(xx*yy);};
 const all=[];for(const s of [0,1])for(let p=0;p<5;p++)SKILLS.forEach((k,j)=>{if(k==='keeping'&&p)return;all.push([`${s}${p}${k}`,col(s,p,j)]);});
 let worst=[0,''];for(let i=0;i<all.length;i++)for(let j=0;j<i;j++){const c=Math.abs(cor(all[i][1],all[j][1]));if(c>worst[0])worst=[c,all[i][0]+' '+all[j][0]];}
 const cells={};for(const x of t){const k=x.sides.map(s=>s.formation+s.style).join('|');cells[k]=(cells[k]??0)+1;}
 const lv=Object.values(cells);
 console.log(t.length,by,'cells',lv.length,Math.min(...lv),Math.max(...lv),'kickoff home',t.filter(x=>x.kickoff===0).length,'largest correlation between two columns',worst[0].toFixed(3),worst[1]);
 const hist={};for(const v of col(0,1,0))hist[v]=(hist[v]??0)+1;const hk={};for(const v of col(0,0,10))hk[v]=(hk[v]??0)+1;console.log('one pace column',hist,'keeping',hk);
}
