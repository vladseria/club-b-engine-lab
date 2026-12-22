// Jar saves diagnosis (22 Dec 2026, evidence only): the read-only bundle-time transform (run.mjs), the pattern of
// ../2026-10-19-keeper-position/hook.mjs. Five calls are added to practice.ts, each `(globalThis as any).__js*?.(...)`:
// with no probe set (every bundle but this harness's, and this one until row.ts sets them) each is a no-op, and every
// argument is a value already computed there or a pure read (edgeOf), so the match is the one the engine plays. The
// callbacks in row.ts copy numbers and never write into what they are handed. run.mjs's rows carry print and full, so
// the hooked bundle is checked against the same tasks' unhooked lab rows (FINDINGS.md: T2's 24, identical).
//  - __jsStrike: a shot is struck, right where its keeper's edge is set (the keeper, set, hurry, edge, the struck ball,
//    the restart it was, the shooter's error and the contest);
//  - __jsRead: a keeper's read of the free ball this tick (readKeeperFlight), before his aim is chosen from it;
//  - __jsHand: a keeper's hand test this tick (the radius he is given and whether the ball met it);
//  - __jsSave: the keeper's handling of a contact the step confirmed (gap, reach, the catch chance);
//  - __jsTick: the free ball after its step (advanceFlight), every tick.
import {readFileSync} from 'node:fs';
const G='(globalThis as any)';
export const ANCHORS=[
 ['shotEdge={id:k.id,...keeperEdge(set,hurry,k.skills.keeping)};',
  `shotEdge={id:k.id,...keeperEdge(set,hurry,k.skills.keeping)};${G}.__jsStrike?.({time,p,k,set,ready,face,hurry,edge:shotEdge,ball,restart:takingRestart?.kind,aim,deviation:shotRead?.deviation,contest,freeKick:!!o.freeKick,aerial:!!aerial});`],
 ['const incoming=mates?null:read;',
  `const incoming=mates?null:read;if(read)${G}.__jsRead?.(p,read,time,releaseAt,ball.mode,edgeOf(p),kind);`],
 ["const catchAt=canUseHands(p)&&time>=(duelAfter.get('touch:'+p.id)??0)?flightContact(before,ball,previous,p,handRadius,BODY_REACH_HAND_REACH_HEIGHT,area):null;",
  `const catchAt=canUseHands(p)&&time>=(duelAfter.get('touch:'+p.id)??0)?flightContact(before,ball,previous,p,handRadius,BODY_REACH_HAND_REACH_HEIGHT,area):null;if(p.role==='GK')${G}.__jsHand?.(p,handRadius,catchAt,before,ball,previous,time,releaseAt,goalThreats.has(p.id));`],
 ['     const handling=hit.hands?keeperHandling(',
  `     const handling=hit.hands?keeperHandling(`],
 ['const before={...ball};advanceFlight(ball);',
  `const before={...ball};advanceFlight(ball);${G}.__jsTick?.(time,before,ball);`],
];
// the handling call is one statement on one line: the probe goes after the end of that line
const HANDLING=/(     const handling=hit\.hands\?keeperHandling\([^\n]*\):null;)\n/;
export const hook={name:'jar-saves-hook',setup(b){
 b.onLoad({filter:/[\\/]src[\\/]practice\.ts$/},a=>{
  let src=readFileSync(a.path,'utf8');
  for(const [from,to] of ANCHORS){if(src.split(from).length!==2)throw Error(`jar-saves hook: anchor not found exactly once: ${from.slice(0,60)}`);if(from!==to)src=src.replace(from,to);}
  if(!HANDLING.test(src))throw Error('jar-saves hook: handling line not found');
  src=src.replace(HANDLING,(_,line)=>`${line}${G}.__jsSave?.(p,hit,handling,time,releaseAt,ball,edgeOf(p));\n`);
  return {contents:src,loader:'ts'};
 });
}};
