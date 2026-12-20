// Friendly modes, "are the men still smart?" (19 Dec 2026, evidence only): the lab row. Played through
// ../2026-10-21-engine-as-data/run.mjs (--entry ../2026-12-19-modes-smarter/row.ts --set ../2026-12-19-modes-smarter/set.mjs
// --revs cand=working), one match per task, on the public lab.
//
// The match is the tiredness calibration's league match (../2026-11-02-tiredness-calibration/row.ts: Global's round-7
// sides, real squads with their benches, the league injuries key, the AI clubs' planned orders, the human clubs' own
// frozen orders), through parity.ts play (computeMatch's own runMatch call). This row only adds the friendly mode of the
// task's arm: base (no key, the control), survival or jar. The three arms of one pairing share the seed.
// The row keeps (as `extra`) measure.ts's sums by situation (what the men do, side on the ball against side without it,
// keepers counted) and, in the Jar, what became of each ball that met the glass. Nothing here changes the match.
// (20 Dec) Also `lone` (each side's only outfielder, by the man: measure.ts) and, in the Jar, `probe`: at each decision of
// the man on the ball, what the honest glass options offered beside what he chose (practice-glass.ts GLASS_PROBE, set
// here for the lab row only; it reads and never changes the match). Counts: decisions; a glass pass AVAILABLE (honestly
// priced, seen by his vision or not); SAFER (lower risk than the ground pass he chose); BETTER (a higher expected value
// than what he chose, after the same adjustments as his other options); both; the same for what his vision showed him
// (`Seen`); TOP (better than the best option he had); the self-pass beside a chosen carry or take-on. By the chooser's
// reading too (`_r<n>`).
import {setCall,setExtra} from '../2026-10-21-engine-as-data/parity';
import {callFor} from '../2026-11-02-tiredness-calibration/row';
import {measure,jar,pinball} from './measure';
import {setGlassProbe,setSteerProbe,setSelfPush} from '../../src/practice-glass';
import {setLoneProbe} from '../../src/practice-defending';
import {flightSamples} from '../../src/practice-flight';
import {arrivalTime} from '../../src/practice-arrival';
import {WORLD} from '../../src/world';
import {L,W} from '../../src/pitch';
import {actionWeights} from '../../src/practice-selection';
export {init,setDry,play} from '../2026-10-21-engine-as-data/parity';

let probe:Record<string,number>={};
const count=(k:string,rd:number,yes=true)=>{if(!yes)return;probe[k]=(probe[k]??0)+1;probe[`${k}_r${rd}`]=(probe[`${k}_r${rd}`]??0)+1;};
// only when asked (GLASS_PROBE=1): the probe prices every glass option at every decision, which would weigh on the CPU read
if(process.env.GLASS_PROBE==="1")setGlassProbe(g=>{
 const c=g.chosen,rd=Math.round(g.reading);
 const cat=c.bank?.self?'self':c.bank?'bank':c.kind==='pass'||c.kind==='through'?'pass':c.kind==='loft'?'loft':c.kind==='carry'?'carry':c.kind==='feint'?'feint':c.kind==='shoot'?'shoot':'other';
 const banks=g.banks,seen=banks.filter(b=>b.seen),risk=c.pass?.risk??Infinity;
 const better=(b:{o:any})=>b.o.score>c.score,safer=(b:{o:any})=>(b.o.pass?.risk??1)<risk;
 count('n',rd);count(`${cat}N`,rd);
 // (20 Dec) the self-passes he played, at what risk they were priced
 if(cat==='self'&&Number.isFinite(c.pass?.risk)){probe.selfChosen=(probe.selfChosen??0)+1;probe.selfChosenRisk=(probe.selfChosenRisk??0)+c.pass.risk;if(c.bank?.legs){probe.selfLeg1=(probe.selfLeg1??0)+c.bank.legs[0];probe.selfLeg2=(probe.selfLeg2??0)+c.bank.legs[1];}}
 count('avail',rd,banks.length>0);count('availSeen',rd,seen.length>0);
 count('better',rd,banks.some(better));count('betterSeen',rd,seen.some(better));
 // better than every option he had (the best one, not only the one his choice landed on)
 count('top',rd,banks.some(b=>b.o.score>g.best));count('topSeen',rd,seen.some(b=>b.o.score>g.best));
 if(cat==='pass'){
  count('pAvail',rd,banks.length>0);count('pSafer',rd,banks.some(safer));count('pBetter',rd,banks.some(better));count('pBoth',rd,banks.some(b=>safer(b)&&better(b)));
  count('pSaferSeen',rd,seen.some(safer));count('pBetterSeen',rd,seen.some(better));count('pBothSeen',rd,seen.some(b=>safer(b)&&better(b)));
 }
 // why: each glass pass beside the straight pass to the same man (the options he had; absent before the probe carried them)
 for(const b of banks){
  const s=g.available?.find((o:any)=>o.kind==='pass'&&!o.bank&&o.target===b.o.target&&o.pass);if(!s)continue;
  count('pair',rd);count('beatsStraight',rd,b.o.score>s.score);count('saferThanStraight',rd,(b.o.pass?.risk??1)<s.pass!.risk);
  const add=(k:string,v:number)=>{if(Number.isFinite(v))probe[k]=(probe[k]??0)+v;};
  add('sScoreGap',b.o.score-s.score);add('sFlightRatio',(b.o.pass?.flight??0)/Math.max(.05,s.pass!.flight));
  add('sRiskBank',b.o.pass?.risk??0);add('sRiskStraight',s.pass!.risk);add('sCtlBank',b.o.pass?.controlRisk??0);add('sCtlStraight',s.pass!.controlRisk);
  add('sArrBank',b.o.pass?.arrivalSpeed??0);add('sArrStraight',s.pass!.arrivalSpeed);
 }
 // (20 Dec, why a livelier glass gave fewer glass passes) each glass option he had in his list (seen), and every one there
 // was (seen or not): how hard it is struck, its time to the glass and from it to its man, its risk and value, its gap to
 // his best option, and its chance in his draw (practice-selection actionWeights over what he had, the same draw he makes)
 {
  const add=(k:string,v:number)=>{if(Number.isFinite(v))probe[k]=(probe[k]??0)+v;};
  const avail=g.available??[],w=avail.length?actionWeights(avail as any[]):[],total=w.reduce((s,x)=>s+x.weight,0)||1;
  const chance=new Map<any,number>();for(const x of w)chance.set(x.option,(chance.get(x.option)??0)+x.weight/total);
  const mine=avail.filter((o:any)=>o.bank&&!o.bank.self);
  add('dN',1);if(['pass','bank','loft'].includes(cat))add('dPass',1);if(mine.length)add('dWithGlass',1);add('dGlassSeen',mine.length);
  let pGlass=0;
  for(const o of mine as any[]){
   const p=chance.get(o)??0;pGlass+=p;
   add('cN',1);add('cSpd',o.pass.speed);add('cT1',o.bank.glass??NaN);add('cT2',o.pass.flight-(o.bank.glass??NaN));add('cFlight',o.pass.flight);
   add('cArr',o.pass.arrivalSpeed);add('cRisk',o.pass.risk);add('cScore',o.score);add('cGap',g.best-o.score);add('cChance',p);
   if(c.bank&&!c.bank.self&&c.target===o.target)add('cChosen',1);
  }
  add('dChance',pGlass);
  for(const b of banks as any[]){add('aN',1);add('aSpd',b.o.pass.speed);add('aT1',b.o.bank.glass??NaN);add('aT2',b.o.pass.flight-(b.o.bank.glass??NaN));add('aArr',b.o.pass.arrivalSpeed);add('aRisk',b.o.pass.risk);add('aGap',g.best-b.o.score);}
 }
 if(cat==='carry'||cat==='feint'){const s=g.self;count('cN',rd);count('cSelf',rd,!!s);count('cSelfBetter',rd,!!s&&s.o.score>c.score);count('cSelfBetterSeen',rd,!!s&&s.seen&&s.o.score>c.score);}
 if(g.self){count('selfAvail',rd);count('selfBetter',rd,g.self.o.score>c.score);count('selfBetterSeen',rd,g.self.seen&&g.self.o.score>c.score);}
});
// (20 Dec) the glass arms (set.mjs, MODES_ARMS=glass) carry their own mode and, but for today's Jar, the engine's `glass` key
// (20 Dec, the owner: "I also see them running towards where the ball is when it's aimed towards the glass") only when
// asked (STEER_PROBE=1): at each quarter second while a ground ball nobody has is heading into the glass within 2 s, each
// man chasing it (receive, intercept): the point he steers to against where the shared forecast (the glass in it) says
// he could first meet it, and against where a straight-line read (assignFlight's ground-ball read, the lines ending it)
// puts that meeting. Counted only when those two are 2 m or more apart; a few cases kept as examples.
let steer:any={};
if(process.env.STEER_PROBE==='1')setSteerProbe(tick=>{
 if(Math.abs(tick.time*4-Math.round(tick.time*4))>1e-6)return;
 const b=tick.ball;if(b.z>.05||Math.abs(b.vz)>.5)return;
 const speed=Math.hypot(b.vx,b.vy);if(speed<1)return;
 const samples=flightSamples(b,2.4,.05);
 const turn=samples.find(s=>s.time>0&&((Math.abs(b.vx)>.3&&Math.sign(s.vx)!==Math.sign(b.vx))||(Math.abs(b.vy)>.3&&Math.sign(s.vy)!==Math.sign(b.vy))));
 if(!turn||turn.time>2)return;
 steer.ticks=(steer.ticks??0)+1;
 const ux=b.vx/speed,uy=b.vy/speed,drag=WORLD.ball.flight.PASS_DRAG.v,half=WORLD.ball.flight.halfDrag.v;
 const straight=[0,.05,.1,...Array.from({length:16},(_,i)=>.15*(i+1))].map(time=>{const moving=Math.min(time,speed/drag),travel=speed*moving-half*moving*moving;return {time,x:b.x+ux*Math.max(0,travel),y:b.y+uy*Math.max(0,travel)};})
  .filter(q=>q.x>=0&&q.x<=L&&Math.abs(q.y)<=W/2);
 const r1=(v:number)=>Math.round(v*10)/10;
 for(const m of tick.men){
  if(m.kind!=='receive'&&m.kind!=='intercept')continue;
  const man={...m} as any,reach=(q:{time:number;x:number;y:number})=>arrivalTime(man,q)<=q.time+.12;
  const F=samples.find(s=>s.time>=.1&&reach(s)),S=straight.find(reach)??straight.at(-1);
  if(!F||!S)continue;
  const group=m.intended&&b.mode==='pass'?'receiver':m.kind==='receive'?'receive':'intercept';
  const k=(n:string)=>{steer[`${group}_${n}`]=(steer[`${group}_${n}`]??0)+1;};
  if(Math.hypot(F.x-S.x,F.y-S.y)<2){k('same');continue;}
  const dF=Math.hypot(m.aim.x-F.x,m.aim.y-F.y),dS=Math.hypot(m.aim.x-S.x,m.aim.y-S.y),dB=Math.hypot(m.aim.x-b.x,m.aim.y-b.y);
  const cls=dF<=Math.min(dS,dB)?'forecast':dS<=dB?'straight':'ball';k(cls);
  if(cls!=='forecast'&&(steer.examples?.length??0)<4)(steer.examples??=[]).push({t:r1(tick.time),man:m.id,role:m.role,kind:m.kind,group,mode:b.mode,
   at:{x:r1(m.x),y:r1(m.y)},ball:{x:r1(b.x),y:r1(b.y),vx:r1(b.vx),vy:r1(b.vy)},glassIn:r1(turn.time),aim:{x:r1(m.aim.x),y:r1(m.aim.y)},
   forecast:{x:r1(F.x),y:r1(F.y),t:r1(F.time)},straight:{x:r1(S.x),y:r1(S.y),t:r1(S.time)}});
 }
});
// (20 Dec, the lone defender) only when asked (LONE_PROBE=1): each choice the marking solver makes for a side's only
// outfielder, by his make (calc: lean -0.25 or less; chase: 0.25 or more; mid): by which rule (free, kept, pinned), what
// he took and what was best for the team, whether the cover was on offer, the benefit of each (weight x (what leaving it
// costs - what taking it costs him)), and how often the ball's man was taken while the cover was better for the team.
let loneSolve:any={};
if(process.env.LONE_PROBE==='1')setLoneProbe(r=>{
 const type=r.lean<=-.25?'calc':r.lean>=.25?'chase':'mid',k=(n:string,v=1)=>{if(Number.isFinite(v))loneSolve[`${type}_${n}`]=(loneSolve[`${type}_${n}`]??0)+v;};
 const kindOf=(id?:string)=>{const t=r.targets.find(x=>x.id===id);return t?(t.id==='#cover'?'cover':t.id==='#balance'?'balance':t.kind):'none';};
 const benefit=(t:{weight:number;unowned:number;cost:number})=>t.weight*(t.unowned-t.cost);
 k('n');k(`b_${r.branch}`);k(`r_${kindOf(r.result)}`);k(`f_${kindOf(r.free)}`);
 const cover=r.targets.find(t=>t.id==='#cover'),ball=r.targets.find(t=>t.kind==='ball');
 if(cover){k('coverOn');k('coverBenefit',benefit(cover));}
 if(ball){k('ballOn');k('ballBenefit',benefit(ball));k('ballWeight',ball.weight);k('ballCost',ball.cost);}
 if(cover&&ball){k('both');if(benefit(cover)>benefit(ball))k('coverBetter');if(r.result===ball.id&&kindOf(r.free)==='cover')k('ballKeptOverCover');}
 if(r.chase!==1)k('leaned');
 if((loneSolve.examples?.length??0)<3&&cover&&ball&&r.result===ball.id&&type==='calc')(loneSolve.examples??=[]).push({t:Math.round(r.time*10)/10,lean:r.lean,branch:r.branch,free:kindOf(r.free),
  ball:{w:+ball.weight.toFixed(2),u:+ball.unowned.toFixed(2),c:+ball.cost.toFixed(2)},cover:{w:+cover.weight.toFixed(2),u:+cover.unowned.toFixed(2),c:+cover.cost.toFixed(2)}});
});
setCall((t:any,teams:any[])=>{probe={};steer={};loneSolve={};setSelfPush(t.selfPush??0);const call=callFor(t,teams)??{};return {...call,...(t.arm==='base'?{}:{mode:t.mode??t.arm}),...(t.glass?{glass:t.glass}:{}),...(t.sight?{sight:t.sight}:{})};});

const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};// --build-only: nothing was played
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 const left=r.mode?.kind==='survival'?r.mode.departures.map((d:any)=>[d.side,d.status,r1(d.at??d.goal)]):undefined;
 const {lone,...m}=measure(r) as any;
 // (20 Dec, the league fix's review: REVIEW-LEAGUE-FIX.md S1) spells on the ball: one man's unbroken time on it in live play
 // (frames, a restart breaks it): the longest (s, who), and how many over 8 s and over 15 s
 let cur:any=null,start=0,last=0,longest=0,who:any=null,o8=0,o15=0,from=0;
 const close=(end:number)=>{if(cur==null)return;const d=end-start;if(d>longest){longest=d;who=cur;from=start;}if(d>8)o8++;if(d>15)o15++;};
 for(const f of r.frames){const o=f.restart?null:(f.ball.owner??null);if(o!==cur){close(f.time);cur=o;start=f.time;}last=f.time;}
 close(last);
 const spell=[r1(longest),o8,o15,who];
 // (20 Dec, the v3 review's S2) the ball at a corner, whoever owns it: the longest unbroken stretch of live play with the
 // ball within 2 m of one corner flag (a restart breaks it), which corner, and how many owners it had; a re-gather or a
 // loose ball nobody claims shows here though no one man's spell is long. Over 15 s, traced every 2 s like a spell.
 let cc:number|null=null,cs=0,cl=0,best=0,bestAt=0,bestC:number|null=null,owners=new Set<string>(),bestOwners=0;
 const near=(b:any)=>{const k=[[0,-W/2],[0,W/2],[L,-W/2],[L,W/2]].findIndex(([x,y])=>Math.hypot(b.x-x,b.y-y)<=2);return k<0?null:k;};
 const shut=(end:number)=>{if(cc!==null&&end-cs>best){best=end-cs;bestAt=cs;bestC=cc;bestOwners=owners.size;}};
 for(const f of r.frames as any[]){const k=f.restart?null:near(f.ball);if(k!==cc){shut(f.time);cc=k;cs=f.time;owners=new Set();}if(k!==null&&f.ball.owner)owners.add(f.ball.owner);cl=f.time;}
 shut(cl);
 const corner=[r1(best),bestC,bestOwners];
 let cornerStall:any;
 if(best>15){const P=r.players as any[],fr:any[]=[];let next=bestAt;
  for(const f of r.frames as any[]){if(f.time<next-1e-9||f.time>bestAt+best+1e-9)continue;next=f.time+2;const on=f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
   fr.push([r1(f.time),[r1(f.ball.x),r1(f.ball.y),f.ball.owner?P.find((p:any)=>p.id===f.ball.owner)?.role??'?':null],on.map((i:number,slot:number)=>{const q=f.players[slot];return [P[i].side,P[i].role,r1(q.x),r1(q.y),r1(q.vx),r1(q.vy),q.duty??null,f.ball.owner===P[i].id?1:0];})]);}
  cornerStall={from:r1(bestAt),to:r1(bestAt+best),corner:bestC,owners:bestOwners,frames:fr.slice(0,160)};}
 // (20 Dec, the Survival stall on the merged build) a spell over 15 s, traced: who (side, role, how many men each side has),
 // his on-ball choices in it (time, action, reason; a run of the same one kept once with its count), and every 2 s each man
 // on the pitch (side, role, x, y, vx, vy, duty) and the ball, so the picture can be read without watching
 let stall:any;
 if(longest>15){
  const P=r.players as any[],wi=P.findIndex((p:any)=>p.id===who),to=from+longest,cs:any[]=[];
  for(const c of r.choices as any[]){if(c.player!==wi||c.time<from-1e-9||c.time>to+1e-9)continue;const a=c.action??c.kind,last=cs[cs.length-1];if(last&&last[1]===a&&last[2]===c.reason){last[3]++;continue;}cs.push([r1(c.time),a,c.reason,1]);}
  const fr:any[]=[];let next=from;
  for(const f of r.frames as any[]){if(f.time<next-1e-9||f.time>to+1e-9)continue;next=f.time+2;const on=f.lineup??P.slice(0,f.players.length).map((_:any,i:number)=>i);
   fr.push([r1(f.time),[r1(f.ball.x),r1(f.ball.y)],on.map((i:number,slot:number)=>{const q=f.players[slot];return [P[i].side,P[i].role,r1(q.x),r1(q.y),r1(q.vx),r1(q.vy),q.duty??null,i===wi?1:0];})]);}
  stall={side:P[wi]?.side,role:P[wi]?.role,from:r1(from),to:r1(to),choices:cs.slice(0,200),frames:fr.slice(0,160)};
 }
 return {arm:t.arm,pair:t.pair,goals,left,m,lone,spell,stall,corner,cornerStall,jar:jar(r),pin:pinball(r),rebounds:r.mode?.kind==='jar'?r.mode.rebounds:undefined,probe:t.arm==='jar'||t.mode==='jar'?probe:undefined,steer:process.env.STEER_PROBE==='1'&&(t.arm==='jar'||t.mode==='jar')?steer:undefined,loneSolve:process.env.LONE_PROBE==='1'&&t.arm==='survival'?loneSolve:undefined,played:r1(r.played??r.duration)};
}
setExtra(read);
