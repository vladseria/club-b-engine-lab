// Outnumbered defence (21 Dec 2026, evidence only): the lab row. Played through ../2026-10-21-engine-as-data/run.mjs
// (--entry ../2026-12-21-outnumbered/row.ts --set ../2026-12-21-outnumbered/set.mjs --revs a=<rev>,b=<rev>), one league
// match per task (the tiredness calibration's block L: Global's round-7 sides, real squads, the league injuries key, the
// AI clubs' planned orders). The row adds only the friendly mode of the task's arm (survival, jar, or none for the plain
// league match) and reads the raw result with read.ts (what the side without the ball does about the man on it, by how
// many men each side has); it changes nothing in the match. Also, per match: goals, and the longest spell one man had on
// the ball with spells over 8 / 15 s (the league fix's review's measure).
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {outnumbered} from './read';
import {setPlanProbe} from '../../src/practice-defending';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

// (OB_PROBE=1 only: practice-defending.ts PLAN_PROBE, read only) each defence plan made while an outfielder has the ball:
// is the man on the ball unopposed (nobody of theirs within 5 m), and if so why: nobody is given him ('none'), the man
// given him holds off at the Press setting's waiting distance ('hold'), or he is engaging but not there yet ('far'); and
// whether a team-mate on a space job (cover, balance, screen) stands nearer the ball than that man ('nearer'). By the
// lineups (L) and the men in the play (G), as read.ts keys them. Plans are counted, not timed (one every planning tick).
const L=48;
let probe:Record<string,number>={},probeEx:any[]=[];
const pk=(k:string,v=1)=>{probe[k]=(probe[k]??0)+v;};
if(process.env.OB_PROBE==='1')setPlanProbe(({input,plan,presser,engaged})=>{
 const c=input.carrier;if(!c||c.role==='GK'||input.restart)return;
 const def=input.defending,att=input.attacking,ps=input.players;
 const dout=ps.filter(p=>p.side===def&&p.role!=='GK'),ao=ps.filter(p=>p.side===att&&p.role!=='GK');
 const depth=(s:number,x:number)=>s===0?x:L-x,bd=depth(att,c.x);
 const a=ao.filter(m=>m.id===c.id||depth(att,m.x)>=bd-1).length,d=dout.filter(m=>depth(att,m.x)>bd).length;
 const dist=(p:{x:number;y:number})=>Math.hypot(p.x-c.x,p.y-c.y);
 const nearest=Math.min(Infinity,...dout.map(dist)),unopp=nearest>5;
 const job=(id:string)=>plan.jobs.find(j=>j.player===id);
 const pr=presser?ps.find(p=>p.id===presser):undefined,prd=pr?dist(pr):Infinity;
 const why=!pr?'none':!engaged?'hold':'far';
 const free=dout.filter(q=>{const j=job(q.id);return j&&(j.purpose==='cover'||j.purpose==='balance'||j.purpose==='screen');}).sort((x,y)=>dist(x)-dist(y))[0];
 const nearer=!!free&&dist(free)<prd-1;
 const third=bd>=32?'3':'';
 // (second probe) the presser's stance and whether he reads himself covered (practice-defense.ts containMovement: a
 // team-mate goal-side of the ball along its line to our goal, within 12 m), whether anybody holds the cover role behind
 // him, and two on one by the jobs: a free man's diagonal cover (the balance, kind 'cover') on a man a team-mate marks
 const pj=pr?job(pr.id):undefined,gx=def===0?0:L,gl=Math.hypot(gx-c.x,-c.y)||1,ux=(gx-c.x)/gl,uy=-c.y/gl;
 const covered=!!pr&&dout.some(q=>q.id!==pr.id&&(q.x-c.x)*ux+(q.y-c.y)*uy>1&&dist(q)<12);
 const coverRole=plan.jobs.some(j=>j.purpose==='cover');
 const marked=new Set(plan.jobs.filter(j=>j.purpose==='mark'&&j.target).map(j=>j.target));
 const dbl=plan.jobs.some(j=>j.purpose==='balance'&&j.kind==='cover'&&j.target&&marked.has(j.target));
 for(const key of [`L:${ao.length}v${dout.length}`,`G:${a}v${d}`]){
  pk(`${key}|n`);if(unopp){pk(`${key}|u`);pk(`${key}|u_${why}`);if(nearer){pk(`${key}|u_nearer`);pk(`${key}|u_nearer_${job(free!.id)!.purpose}`);}}
  if(third){pk(`${key}|n3`);if(unopp){pk(`${key}|u3`);pk(`${key}|u3_${why}`);if(nearer)pk(`${key}|u3_nearer`);}}
  if(pr&&engaged){pk(`${key}|e`);if(pj?.kind==='jockey')pk(`${key}|e_jockey`);if(covered)pk(`${key}|e_covered`);if(pj?.kind==='jockey'&&!covered)pk(`${key}|e_jockey_open`);
   if(third){pk(`${key}|e3`);if(pj?.kind==='jockey')pk(`${key}|e3_jockey`);if(covered)pk(`${key}|e3_covered`);}}
  if(coverRole)pk(`${key}|coverRole`);if(dbl)pk(`${key}|dblJob`);if(dbl&&!coverRole)pk(`${key}|dblJob_noCover`);
 }
 if(unopp&&dout.length>ao.length&&probeEx.length<4&&bd>=24)probeEx.push({t:Math.round(input.time*10)/10,L:`${ao.length}v${dout.length}`,G:`${a}v${d}`,carrier:[Math.round(c.x*10)/10,Math.round(c.y*10)/10],press:input.tactics.press,line:input.tactics.line,why,
  men:dout.map(q=>{const j=job(q.id);return [q.role,Math.round(dist(q)*10)/10,j?.purpose??null,j?.kind??null,j?.target?(j.target===c.id?'ball':Math.round(Math.hypot(q.x-(ps.find(p=>p.id===j.target)?.x??q.x),q.y-(ps.find(p=>p.id===j.target)?.y??q.y))*10)/10):null,q.id===presser?'P':''];})});
});

setCall((t:any,teams:any[])=>{probe={};probeEx=[];const call=callFor(t,teams)??{};return {...call,...(t.arm==='base'?{}:{mode:t.arm})};});
const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 let cur:any=null,start=0,last=0,longest=0,o8=0,o15=0,who:any=null,from=0;
 const close=(end:number)=>{if(cur==null)return;const d=end-start;if(d>longest){longest=d;who=cur;from=start;}if(d>8)o8++;if(d>15)o15++;};
 for(const f of r.frames){const o=f.restart?null:(f.ball.owner??null);if(o!==cur){close(f.time);cur=o;start=f.time;}last=f.time;}
 close(last);
 // a spell over 15 s, traced (the glass-pass row's trace, copied): who, his on-ball choices in it, and every 2 s each man
 // on the pitch (side, role, x, y, vx, vy, duty, on the ball) and the ball
 let stall:any;
 if(longest>15){
  const P=r.players as any[],wi=P.findIndex((p:any)=>p.id===who),to=from+longest,cs:any[]=[];
  for(const c of r.choices as any[]){if(c.player!==wi||c.time<from-1e-9||c.time>to+1e-9)continue;const a=c.action??c.kind,lc=cs[cs.length-1];if(lc&&lc[1]===a&&lc[2]===c.reason){lc[3]++;continue;}cs.push([r1(c.time),a,c.reason,1]);}
  const fr:any[]=[];let next=from;
  for(const f of r.frames as any[]){if(f.time<next-1e-9||f.time>to+1e-9)continue;next=f.time+2;const on=f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
   fr.push([r1(f.time),[r1(f.ball.x),r1(f.ball.y)],on.map((i:number,slot:number)=>{const q=f.players[slot];return [P[i].side,P[i].role,r1(q.x),r1(q.y),r1(q.vx),r1(q.vy),q.duty??null,i===wi?1:0];})]);}
  stall={side:P[wi]?.side,role:P[wi]?.role,from:r1(from),to:r1(to),choices:cs.slice(0,200),frames:fr.slice(0,160)};
 }
 const left=r.mode?.kind==='survival'?r.mode.departures.filter((d:any)=>d.status==='gone').length:undefined;
 const {o,ex}=outnumbered(r);
 return {arm:t.arm,pair:t.pair,n:t.n,goals,spell:[r1(longest),o8,o15],...(stall?{stall}:{}),...(left!==undefined?{left}:{}),o,ex,played:r1(r.played??r.duration),
  ...(process.env.OB_PROBE==='1'?{probe,probeEx}:{})};
}
setExtra(read);
