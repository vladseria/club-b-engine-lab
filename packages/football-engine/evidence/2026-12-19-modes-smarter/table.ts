// Turns measure() sums into a readable per-situation table (rates per live minute on the ball, shares of man-time).
type Acc=Record<string,number>;
const f1=(v:number)=>Number.isFinite(v)?v.toFixed(1):'-';
const pc=(v:number)=>Number.isFinite(v)?`${Math.round(v*100)}%`:'-';
export function rows(m:Record<string,Acc>){
 return Object.entries(m).filter(([,a])=>(a.T??0)>0).sort((x,y)=>y[1].T-x[1].T).map(([k,a])=>{
  const min=a.T/60,g=(q:string)=>a[q]??0;
  return {sit:k,secs:Math.round(a.T),
   width:g('width')/g('wW'),length:g('length')/g('wW'),height:g('height')/a.T,top:g('top')/a.T,
   gap:g('gap')/g('manT'),free5:g('free5')/g('manT'),anyFree:g('anyFree')/g('offT'),run:g('run')/g('manT'),ahead:g('ahead')/g('manT'),beyond:g('beyond')/g('manT'),rest:g('rest')/a.T,oppUp:g('oppUp')/a.T,
   runStartsPerManMin:g('runStarts')/(g('manT')/60),
   passesPerMin:g('passes')/min,compl:g('completed')/g('passes'),intoSpace:g('intoSpace')/g('passes'),forward:g('forward')/g('passes'),toKeeper:g('toKeeper')/g('passes'),lofts:g('lofts')/g('passes'),
   toFreest:g('toFreest')/g('choicePasses'),chance:g('chance')/g('choicePasses'),choicePasses:g('choicePasses'),recvGap:g('recvGap')/g('choicePasses'),bestGap:g('bestGap')/g('choicePasses'),
   shotsPerMin:g('shots')/min,takeonsPerMin:g('takeons')/min,goals:g('goals'),
   dheight:g('dheight')/a.T,dline:g('dline')/a.T,dwidth:g('dwidth')/g('dW'),press:g('press')/a.T,dbehind:g('dbehind')/a.T,
   dmark:g('dmark')/g('dmanT'),dball:g('dball')/g('dmanT'),dspace:g('dspace')/g('dmanT'),ddrop:g('ddrop')/g('dmanT'),dcollect:g('dcollect')/g('dmanT'),dother:g('dother')/g('dmanT'),
   freeAheadExists:g('freeAheadExists')/g('aheadPasses'),toFreeAhead:g('toFreeAhead')/g('freeAheadExists'),freeAheadShare:g('freeAheadShare')/g('freeAheadExists'),toAhead:g('toAhead')/g('aheadPasses'),
   jockey:g('dJockey')/(g('dJockey')+g('dIn')+g('dBallOther')),goIn:g('dIn')/(g('dJockey')+g('dIn')+g('dBallOther')),goalSide:g('dGoalSide')/a.T};
 });
}
export function table(m:Record<string,Acc>){
 const rs=rows(m);
 const lines=['sit   secs | ATT: width length height top | offball: gap free5 anyFree run ahead beyond runSt/mm | passes/min compl space fwd toGK | freest(chance) n | shots/min takeons/min | DEF: height line width press behind | mark ball space drop collect other'];
 for(const r of rs)lines.push(`${r.sit.padEnd(5)} ${String(r.secs).padStart(4)} | ${f1(r.width)} ${f1(r.length)} ${f1(r.height)} ${f1(r.top)} | ${f1(r.gap)} ${pc(r.free5)} ${pc(r.anyFree)} ${pc(r.run)} ${pc(r.ahead)} ${pc(r.beyond)} ${f1(r.runStartsPerManMin)} rest${f1(r.rest)}/up${f1(r.oppUp)} | ${f1(r.passesPerMin)} ${pc(r.compl)} ${pc(r.intoSpace)} ${pc(r.forward)} ${pc(r.toKeeper)} | ${pc(r.toFreest)}(${pc(r.chance)}) ${r.choicePasses} | ${f1(r.shotsPerMin)} ${f1(r.takeonsPerMin)} | ${f1(r.dheight)} ${f1(r.dline)} ${f1(r.dwidth)} ${f1(r.press)} ${pc(r.dbehind)} | ${pc(r.dmark)} ${pc(r.dball)} ${pc(r.dspace)} ${pc(r.ddrop)} ${pc(r.dcollect)} ${pc(r.dother)} | freeAhead ${pc(r.freeAheadExists)} took ${pc(r.toFreeAhead)}(${pc(r.freeAheadShare)}) toAhead ${pc(r.toAhead)} | jockey ${pc(r.jockey)} in ${pc(r.goIn)} goalSide ${pc(r.goalSide)}`);
 return lines.join('\n');
}
