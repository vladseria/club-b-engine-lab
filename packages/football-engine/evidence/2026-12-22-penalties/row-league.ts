// Penalties (22 Dec 2026, evidence only): row.ts for the league block (the tiredness calibration row: benches, orders, injuries).
import {setExtra} from '../2026-10-21-engine-as-data/parity';
export * from '../2026-11-02-tiredness-calibration/row';
import '../2026-11-02-tiredness-calibration/row';
const pens=(runs:any[])=>runs.flatMap((r:any)=>r.events.flatMap((e:any,i:number)=>{if(e.kind!=="shot"||e.restartKind!=="penalty")return [];const n=r.events.slice(i+1).find((q:any)=>["goal","save","block","restart"].includes(q.kind));return [{t:Math.round(e.time),out:n?.kind==="goal"?"goal":n?.kind==="save"?"save":n?.kind==="block"?"block":"off",aimY:Math.round(e.shot.aim.y*100)/100,...(e.penalty?{dive:e.penalty.dive}:{})}];}));
// a penalty given but not yet taken still counts: from the whistle on the two builds may differ
const given=(runs:any[])=>runs.reduce((n:number,r:any)=>n+r.events.filter((e:any)=>e.kind==="restart"&&/PENALTY/.test(e.text)||/Penalt/.test(e.text)&&e.kind!=="shot").length,0);
setExtra((runs:any[])=>({given:given(runs),pens:pens(runs)}));
