import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest,REWIND_AGAIN} from '../dist/index.js';

// Rewind (practice-rewind.ts; the 22 Dec spike, evidence/2026-12-22-rewind-spike/FINDINGS.md): once a match, the first
// time the side that played it concedes, the tape goes back 5 s and the move is played again. Two scenes of 300 s (no
// half-time): a plain match, then Survival with both sides holding the card.
const SEED=13009,SECONDS=300;
const play=(extra={})=>runMatch({fixture:withBench(SEED),durationSeconds:SECONDS,...extra}).result;
const rewind=(side,id='rw')=>({id,side,power:'rewind'});
const pose=f=>JSON.stringify([f.time,f.half,f.lineup??null,f.players,f.ball,f.score,f.restart]);

test('rewind input: prints its own moment (no trigger), plays in a mode, an empty list is no key',()=>{
 const f=withBench(SEED);
 assert.deepEqual(createSimulationRequest({kind:'match',fixture:f,cards:[{...rewind(1),notBefore:60}]}).input.cards,[{...rewind(1),notBefore:60}]);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,cards:[{...rewind(0),trigger:{kind:'always'}}]}),/no trigger/);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,cards:[{id:'p',side:0,power:'probe'}]}),/trigger/,'a window card still needs one');
 assert.equal(createSimulationRequest({kind:'match',fixture:f,mode:'jar',cards:[rewind(0)]}).input.mode,'jar');
});

test('the first goal the holder concedes is played again from 5 s before it; nothing counts it',()=>{
 // If this fails: the replay from kick-off is not the same match up to the point (a stream, a state or an event the
 // passes do not share), the first take is not what was played, or a cancelled goal reaches the score or the stats.
 const base=play(),g=base.events.find(e=>e.kind==='goal');
 assert(g,'the scene: a goal in the plain match');
 const holder=1-g.side,r=play({cards:[rewind(holder)]}),[rec]=r.rewinds;
 assert.equal(r.rewinds.length,1);
 assert.deepEqual([rec.side,rec.goalAt,rec.goal],[holder,g.time,g],'the cancelled goal is the plain match\'s first goal against him');
 assert(rec.back>=5&&rec.back<5.1+1e-9&&Math.abs(rec.goalAt-rec.back-rec.at)<1e-9,`5 s back, on a frame tick (${rec.back})`);
 const pre=x=>x.time<=rec.at+1e-9,take=x=>x.time>rec.at+1e-9&&x.time<=rec.take.until+1e-9;
 assert.equal(r.frames.filter(pre).map(pose).join('|'),base.frames.filter(pre).map(pose).join('|'),'the same match up to the point');
 const E=base.events.filter(pre).length;
 assert.deepEqual(r.events.slice(0,E),base.events.slice(0,E));
 assert.deepEqual(rec.take.frames.map(pose),base.frames.filter(take).map(pose),'the first take is what was played');
 assert.deepEqual(rec.take.events,base.events.filter(take));
 assert(rec.take.frames.every(f=>f.event>=-1&&f.event<rec.take.events.length));
 assert.notEqual(r.frames.filter(take).map(pose).join('|'),rec.take.frames.map(pose).join('|'),'the second take draws fresh dice');
 // the card: fired over the stretch played twice; its events at the point; the close at the cancelled goal's second
 assert.deepEqual(r.cards,[{...rewind(holder),status:'fired',from:rec.at,until:rec.goalAt}]);
 assert.deepEqual(r.events.slice(E,E+2).map(e=>[e.kind,e.time,e.card??e.cardMoment]),[['card',rec.at,{id:'rw',power:'rewind',on:true,until:rec.goalAt}],['cardMoment',rec.at,{id:'rw',power:'rewind',kind:'rewind',...(rec.scorer?{player:rec.scorer}:{})}]]);
 assert(r.events.some(e=>e.kind==='card'&&!e.card.on&&e.time>=rec.goalAt-1e-9&&e.time<rec.goalAt+0.02));
 // the main timeline is a match without that goal: its goals are the score and the stats
 for(const s of [0,1])assert.equal(r.score[s],r.events.filter(e=>e.kind==='goal'&&e.side===s).length),assert.equal(r.stats[s].goals,r.score[s]);
 const ends=r.events.find(e=>e.time>rec.at+1e-9&&['goal','out','foul','offside','stoppage','half','end'].includes(e.kind));
 assert.equal(!!rec.again,ends.kind==='goal'&&ends.side===g.side&&ends.time<=rec.goalAt+REWIND_AGAIN+1e-9,'again: the second take\'s move ended in their goal');
 assert(!('rewinds' in base)&&!('cards' in base),'no card, no key');
});

test('Survival: both sides hold it, each fires once at its own first concession, and the scorer is back on',()=>{
 // If this fails: a second rewind (a third pass) breaks, a card fires twice, or the cancelled goal's scorer is still gone.
 const r=play({mode:'survival',cards:[rewind(0,'a'),rewind(1,'b')]});
 assert(r.rewinds?.length>=1,'the scene: a rewind');
 assert.equal(new Set(r.rewinds.map(x=>x.id)).size,r.rewinds.length,'once each');
 for(let i=1;i<r.rewinds.length;i++)assert(r.rewinds[i].at>=r.rewinds[i-1].at-1e-9,'a later rewind never goes back past an earlier point');
 for(const rec of r.rewinds){
  assert.equal(r.cards.find(c=>c.id===rec.id).status,'fired');
  assert(!r.events.some(e=>e.kind==='goal'&&e.side!==rec.side&&e.time<rec.at),'it fired at the first goal against him');
  if(!rec.scorer)continue;
  const ri=r.players.findIndex(p=>p.id===rec.scorer),fr=r.frames.find(f=>f.time>rec.at+1e-9);
  assert((fr.lineup??[...fr.players.keys()]).includes(ri),'the scorer of the goal that did not count is on the pitch');
 }
});
