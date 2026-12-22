// The penalty as a duel (22 Dec 2026, evidence/2026-12-22-penalties): the taker picks a place, their keeper commits, the
// ball and his reach decide. Each kick is a 10 s match that opens on the penalty.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulatePractice} from '../dist/practice.js';
import {penaltyDeviation} from '../dist/practice-penalty.js';
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
const kick=(seed,taker,keeper)=>{
 const f=structuredClone(fixture);f.seed=seed;f.teams[0].tactics.taker='golusor';
 Object.assign(f.teams[0].squad.find(p=>p.id==='golusor').skills,taker);Object.assign(f.teams[1].squad.find(p=>p.id===f.teams[1].lineup[0]).skills,keeper);
 const r=simulatePractice(f,10,undefined,true,{policy:'coordinated',initialRestart:{kind:'penalty',side:0,spot:{x:42,y:0}}});
 const i=r.events.findIndex(e=>e.kind==='shot'),shot=r.events[i],g=r.players.findIndex(p=>p.side===1&&p.role==='GK');
 const next=r.events.slice(i+1).find(e=>['goal','save','block','restart'].includes(e.kind));
 return {shot,goal:next?.kind==='goal',saved:next?.kind==='save',keeper:d=>r.frames.filter(fr=>fr.time<=shot.time+d+1e-6).at(-1).players[g]};
};
const many=(n,taker,keeper)=>Array.from({length:n},(_,i)=>kick(9000+i*7919,taker,keeper));
const typical=many(80,{finishing:8,setPieces:7,control:6},{keeping:8,reading:8});

test('typical men: most penalties are scored, not all',()=>{
 const goals=typical.filter(k=>k.goal).length;
 assert.ok(goals>=48&&goals<=74,`${goals} of 80`);
});
test('both sides are used, and their keeper goes both ways: with the ball and against it',()=>{
 const side=s=>typical.filter(k=>Math.sign(k.shot.shot.aim.y)===s).length;
 assert.ok(side(-1)>=20&&side(1)>=20,`${side(-1)} / ${side(1)}`);
 const gone=typical.filter(k=>k.shot.penalty.dive);
 const right=gone.filter(k=>Math.sign(k.shot.shot.aim.y)===k.shot.penalty.dive).length;
 assert.ok(right>=15&&gone.length-right>=15,`right ${right} of ${gone.length}`);
});
test('a keeper who has gone is on his line and moving at the strike, and does not turn back for the ball',()=>{
 for(const k of typical.filter(k=>k.shot.penalty.dive)){
  const d=k.shot.penalty.dive,at=k.keeper(0),later=k.keeper(.25);
  assert.ok(48-at.x<=.55,`off his line: ${48-at.x}`);
  assert.ok(at.y*d>.02&&later.y*d>at.y*d,`dive ${d}: ${at.y} then ${later.y}`);
  // he lands by his post and stays there (he ran on past it once); one who saves it stops where the ball meets his hands
  const down=k.keeper(1.3).y*d;assert.ok(down<2.8&&(k.saved||down>1.6),`he lands by his post, not past it: ${down}`);
 }
});
test('set pieces and a cool head make a truer kick; a great keeper costs goals',()=>{
 const p=(setPieces,discipline)=>({id:'0:x',side:0,energy:90,skills:{finishing:7,control:6,reading:6,setPieces},traits:{discipline}});
 assert.ok(penaltyDeviation(p(9,.8))<penaltyDeviation(p(4,.8)));
 assert.ok(penaltyDeviation(p(7,.95))<penaltyDeviation(p(7,.5)));
 const poor=many(60,{finishing:8,setPieces:7,control:6},{keeping:5,reading:5}).filter(k=>k.goal).length,great=many(60,{finishing:8,setPieces:7,control:6},{keeping:10,reading:10}).filter(k=>k.goal).length;
 assert.ok(poor>=great+5,`keeping 5: ${poor}, 10: ${great} of 60`);
});
