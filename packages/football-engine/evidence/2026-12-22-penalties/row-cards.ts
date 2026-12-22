// Penalties (22 Dec 2026, evidence only): row.ts for carded matches and friendly modes (the cards row, its own read kept).
import {setExtra} from '../2026-10-21-engine-as-data/parity';
import {readCards} from '../2026-12-22-cards-first-set/read';
export {init,setDry,play} from '../2026-12-22-cards-first-set/row';
import '../2026-12-22-cards-first-set/row';
const pens=(runs:any[])=>runs.flatMap((r:any)=>r.events.flatMap((e:any,i:number)=>{if(e.kind!=="shot"||e.restartKind!=="penalty")return [];const n=r.events.slice(i+1).find((q:any)=>["goal","save","block","restart"].includes(q.kind));return [{t:Math.round(e.time),out:n?.kind==="goal"?"goal":n?.kind==="save"?"save":n?.kind==="block"?"block":"off",aimY:Math.round(e.shot.aim.y*100)/100,...(e.penalty?{dive:e.penalty.dive}:{})}];}));
// a penalty given but not yet taken still counts: from the whistle on the two builds may differ
const given=(runs:any[])=>runs.reduce((n:number,r:any)=>n+r.events.filter((e:any)=>e.kind==="restart"&&/PENALTY/.test(e.text)||/Penalt/.test(e.text)&&e.kind!=="shot").length,0);
setExtra((runs:any[],_teams:any[],t:any)=>({given:given(runs),pens:pens(runs),mode:t.mode??'plain',...(t.power&&runs[0].frames.length?readCards(runs[0],t):{})}));
