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
import {setGlassProbe} from '../../src/practice-glass';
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
setCall((t:any,teams:any[])=>{probe={};const call=callFor(t,teams)??{};return {...call,...(t.arm==='base'?{}:{mode:t.mode??t.arm}),...(t.glass?{glass:t.glass}:{})};});

const r1=(x:number)=>Math.round(x*10)/10;
export function read(runs:any[],_teams:any[],t:any){
 const r=runs[0];
 if(!r.frames.length)return {arm:t.arm,dry:true};// --build-only: nothing was played
 const goals=r.events.filter((e:any)=>e.kind==='goal').map((e:any)=>[r1(e.time),e.side]);
 const left=r.mode?.kind==='survival'?r.mode.departures.map((d:any)=>[d.side,d.status,r1(d.at??d.goal)]):undefined;
 const {lone,...m}=measure(r) as any;
 return {arm:t.arm,pair:t.pair,goals,left,m,lone,jar:jar(r),pin:pinball(r),rebounds:r.mode?.kind==='jar'?r.mode.rebounds:undefined,probe:t.arm==='jar'?probe:undefined,played:r1(r.played??r.duration)};
}
setExtra(read);
