// Part C: real sides, every skill moved. 32 blocks x the 132 ordered pairings of the twelve sides = 4,224 matches.
// In each match every starter plays every skill (a keeper his keeping too) either 3 points down or 3 points up from his real
// value, held inside 1-10, so a man at 9 plays 6 or 10. A man starts 22 times a block; each of his skills is up in exactly 11 of
// them and down in 11, on a shuffle of its own. So "his skill in this match minus his own average over the block" is pure chance:
// it owes nothing to who he is, his habits, his team or the other skills. Mean of a man at 9 is 8, not 9: clamping costs range, not
// fairness. Styles, formations, habits and team-mates are the real ones.
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {CLUBS} from "./tasks.mjs";
export const SKILLS=["pace","stamina","control","reading","passing","finishing","defending","strength","aerial","setPieces","keeping"];
export const BLOCKS=32,STEP=3;
const DATA=JSON.parse(readFileSync(new URL("./sides.json",import.meta.url),"utf8"));
export const PAIRS=CLUBS.flatMap(h=>CLUBS.filter(a=>a!==h).map(a=>[h,a]));
export const levels=(club,slot,k)=>{const v=DATA.sides[club].five[slot].skills[k];return [Math.max(1,v-STEP),Math.min(10,v+STEP)];};
const rng=seed=>()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
export function tasks(){
 const out=[];
 for(let b=0;b<BLOCKS;b++){
  const r=rng(77003*(b+1)),up={};
  for(const c of CLUBS)for(let s=0;s<5;s++)for(const k of SKILLS){if(k==="keeping"&&s)continue;
   const a=Array.from({length:22},(_,i)=>i<11?1:0);for(let i=21;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}up[c+s+k]=a;}
  const seen={};
  PAIRS.forEach(([h,a],pi)=>{
   const sk=[h,a].map(c=>{const n=seen[c]=(seen[c]??-1)+1;return Array.from({length:5},(_,s)=>SKILLS.map(k=>k==="keeping"&&s?1:levels(c,s,k)[up[c+s+k][n]]));});
   out.push({arm:"shift",k:b,pi,home:h,away:a,kickoff:(b+pi)%2,seed:(Math.imul(b*1000+pi+500001,2654435761)^0x3c6ef3)>>>0,skills:sk});
  });
 }
 return out;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const t=tasks(),m={};
 for(const x of t)[x.home,x.away].forEach((c,s)=>x.skills[s].forEach((v,p)=>v.forEach((z,i)=>{const q=m[c+p+SKILLS[i]]??=[0,0,z];q[0]++;if(z!==levels(c,p,SKILLS[i])[0])q[1]++;})));
 const bad=Object.entries(m).filter(([k,q])=>!(k.endsWith("keeping")&&!k.includes("0keeping"))&&q[1]*2!==q[0]);console.log(t.length,"matches;",Object.keys(m).length,"columns; not half up:",bad.length,"; seeds distinct:",new Set(t.map(x=>x.seed)).size===t.length);}

