// Penalties: Phantom Penalty before and after. The 72 league pairings (tiredness block L, seed 0) x 3 modes with the card,
// and every sixth pairing without it (the modes parity). Played with row-cards.ts.
import {lTasks} from "../2026-11-02-tiredness-calibration/set.mjs";
export function tasks(){
 const pairs=lTasks().filter(t=>t.block==="L"&&t.n===0);
 return pairs.flatMap((t,k)=>[null,"jar","survival"].flatMap(mode=>["phantom-penalty",null].filter(p=>p||k%6===0).map(power=>({...t,id:`PP:${t.pair}:${mode??"plain"}:${power??"base"}`,block:"PP",arm:power??"base",...(mode?{mode}:{}),...(power?{power,side:k%2}:{})}))));
}
