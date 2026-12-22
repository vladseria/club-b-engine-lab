// Penalties (22 Dec 2026, evidence only): one penalty kick on one engine revision, read off the raw result. The match opens
// on the penalty (initialRestart), so a kick is about 14 simulated seconds; nothing in the engine is changed or hooked.
import {simulatePractice} from '../../src/practice';
import fixture from '../../test/fixture.json';
import squads from './squads.json';

const r2=(x:number)=>Math.round(x*100)/100;
/** A task: {id, seed, side} plus either {att, def} (two league codes of squads.json) or {taker, keeper} (skills laid over
 * the fixture's taker and keeper), and `energy`. */
export function kick(t:any,keepFrames=false){
 const f:any=structuredClone(fixture);f.seed=t.seed;f.kickoff=0;
 const side=t.side??0,put=(team:number,code:string)=>{
  const s=(squads as any)[code],T=f.teams[team],spare=T.squad[0];
  T.squad=s.men.map((m:any)=>({...spare,id:m.id,name:`${code} ${m.id}`,roles:[m.role,...m.roles.filter((r:string)=>r!==m.role)],skills:{...m.skills},traits:{...m.traits},energy:t.energy??85}));
  T.lineup=s.men.map((m:any)=>m.id);T.tactics={...T.tactics,formation:s.formation};delete T.tactics.taker;
 };
 if(t.att){put(side,t.att);put(1-side,t.def);}
 else{
  const men=f.teams[side].squad,tk=men.find((p:any)=>p.id===f.teams[side].lineup[4]),gk=f.teams[1-side].squad.find((p:any)=>p.id===f.teams[1-side].lineup[0]);
  f.teams[side].tactics.taker=tk.id;Object.assign(tk.skills,t.taker??{});Object.assign(tk.traits,t.takerTraits??{});Object.assign(gk.skills,t.keeper??{});
 }
 const x=side===0?42:6,c0=performance.now();
 const r:any=simulatePractice(f,14,undefined,true,{policy:'coordinated',initialRestart:{kind:'penalty',side,spot:{x,y:0}}} as any);
 const i=r.events.findIndex((e:any)=>e.kind==='shot'),shot=r.events[i];if(!shot)return {id:t.id,out:'none'};
 const tk=r.players.find((p:any)=>p.id===shot.actor),gi=r.players.findIndex((p:any)=>p.side!==side&&p.role==='GK'),gk=r.players[gi];
 // the kick ends at the first of: a goal, the keeper's hand on it, a body, the ball out
 const after=r.events.slice(i+1),end=after.find((e:any)=>['goal','save','block'].includes(e.kind)||e.kind==='restart'||e.kind==='out');
 const s=shot.shot,vx=Math.abs(s.velocity.vx),T=6/vx,yAt=s.origin.y+s.velocity.vy*T,zAt=Math.max(0,s.origin.z+s.velocity.vz*T-4.905*T*T);
 const score=r.score[side]>0,direct=end?.kind==='goal';
 const out=direct?'goal':end?.kind==='save'?'save':end?.kind==='block'?(end.actor===gk.id?'save':'block'):'off';
 const at=(d:number)=>{const q=r.frames.filter((fr:any)=>fr.time<=shot.time+d+1e-6).at(-1);return q.players[gi];};
 const row:any={id:t.id,out,rebound:!direct&&score,held:end?.kind==='save'&&/prinde/.test(end.text),wait:r2(shot.time),aimY:r2(s.aim.y),y:r2(yAt),z:r2(zAt),v:r2(Math.hypot(s.velocity.vx,s.velocity.vy)),q:Math.round((s.assessment?.quality??-1)*1000)/1000,
  gk0:r2(at(0).y),gk25:r2(at(.25).y),gk60:r2(at(.6).y),taker:[tk.skills.finishing,tk.skills.setPieces,tk.skills.control],keeper:[gk.skills.keeping,gk.skills.reading,gk.skills.pace],hurry:r2(s.contest?.hurry??0),...(shot.penalty?{plan:shot.penalty}:{}),ms:Math.round(performance.now()-c0)};
 if(keepFrames)row.trace={side,gi,ti:r.players.indexOf(tk),t0:shot.time,men:r.players.map((p:any)=>({side:p.side,n:p.number,role:p.role})),events:r.events.map((e:any)=>[r2(e.time),e.kind,e.text]),
  frames:r.frames.filter((fr:any)=>fr.time>=shot.time-1&&fr.time<=shot.time+2.5).map((fr:any)=>({t:r2(fr.time-shot.time),p:fr.players.map((p:any)=>[r2(p.x),r2(p.y)]),b:[r2(fr.ball.x),r2(fr.ball.y),r2(fr.ball.z)]}))};
 return row;
}
