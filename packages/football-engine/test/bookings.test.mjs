// The referee's bookings (practice-bookings.ts; the blue itself: blue-card.test.mjs; deliverables/ballers-referee-cards/DESIGN.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest,createTrainingSetup} from '../dist/index.js';
import {Bookings,foulFacts} from '../dist/practice-bookings.js';

const man=(id,side,x,y,vx=0,vy=0,role='CM')=>({id:`${side}:${id}`,side,role,x,y,vx,vy});
// Side 1 attacks the goal at x = 0; side 0 defends it. The runner is 20 m out; `behind` team-mates of the fouler are
// nearer their goal line than he is. The fouler comes from behind him, so he is not one of them.
const scene=({run=6,chase=6.5,behind=1,x=20}={})=>{
 const victim=man('runner',1,x,0,-run,0),fouler=man('fouler',0,x+1,0,-chase,0);
 const mates=[man('gk',0,1,0,0,0,'GK'),...Array.from({length:3},(_,i)=>man(`m${i}`,0,i<behind?8:35,5))];
 return [fouler,victim,[fouler,victim,...mates,man('other',1,30,8)]];
};
const facts=(scn,o={})=>foulFacts({time:100,kind:'tackle',penalty:false,speed:.5,...o},...scn);
const book=(...fouls)=>{const b=new Bookings();for(const f of fouls)b.foul(f);return b.records;};
const calm={...facts(scene({run:0,chase:0,behind:3}))};

test('stopped a break: a man running at goal with one left to beat; not with two, not standing, not far out, not a penalty',()=>{
 const f=facts(scene());
 assert.equal(f.cover,1,'the keeper and the man behind the play are not counted');
 assert.ok(Math.abs(f.run-6)<1e-9&&Math.abs(f.toGoal-20)<1e-9&&Math.abs(f.own-6.5)<1e-9&&Math.abs(f.together-.5)<1e-9,JSON.stringify(f));
 assert.deepEqual(book(f)[0].reasons,['break']);
 assert.deepEqual(book(facts(scene({behind:2})))[0].reasons,[]);
 assert.deepEqual(book(facts(scene({run:1,chase:1.5})))[0].reasons,[]);
 assert.deepEqual(book(facts(scene({x:34})))[0].reasons,[]);
 assert.deepEqual(book(facts(scene(),{penalty:true}))[0].reasons,[]);
});
test('came in hard: his own run at the man, 3 m/s or more, the two closing by 1 m/s; a penalty too',()=>{
 const r=(own,together,o={})=>book({...calm,own,together,...o})[0].reasons;
 assert.deepEqual(r(3,1),['hard']);assert.deepEqual(r(3,1,{penalty:true}),['hard']);
 assert.deepEqual(r(2.9,4),[],'a man run into');assert.deepEqual(r(6,.9),[],'running level with the man he trips');
 assert.deepEqual(r(1,1,{speed:6}),[],'the contact speed alone is no reason');
});
test('a first soft foul and a plain penalty are not booked; his second foul is, whatever kind, and his only',()=>{
 const soft=book(calm,{...calm,fouler:'0:m0'},{...calm,penalty:true,fouler:'0:m1'},calm);
 assert.deepEqual(soft.map(r=>r.reasons),[[],[],[],['again']]);
 assert.deepEqual(soft.map(r=>r.nth),[1,1,1,2]);
 assert.ok(soft.every(r=>!r.blue),'one yellow is not a blue');
});
test('the second yellow is the blue; his slate is clean after it',()=>{
 const hard={...calm,own:5,together:3},r=book(hard,hard,hard,hard);
 assert.deepEqual(r.map(x=>!!x.blue),[false,true,false,true]);
 assert.deepEqual(r[1].reasons,['hard','again'],'strongest first');
});
test('a foul that injures the man is a yellow, the first reason shown, one yellow however many reasons hold; a blue when he is on one',()=>{
 const hurt={...calm,hurt:true};
 assert.deepEqual(book(hurt)[0].reasons,['hurt']);assert.ok(!book(hurt)[0].blue,'never a blue by itself');
 assert.deepEqual(book({...calm,hurt:false})[0].reasons,[]);
 const r=book({...calm,own:5,together:3,hurt:true},hurt);
 assert.deepEqual(r.map(x=>x.reasons),[['hurt','hard'],['hurt','again']]);assert.deepEqual(r.map(x=>!!x.blue),[false,true]);
});
test('in a match: every foul that hurt its man is booked for it, no other foul is, and a clean tackle that hurt somebody books nobody',()=>{
 let fouls=0,clean=0;
 for(const seed of [1,6]){
  const fixture=withBench(seed);
  for(const t of fixture.teams)for(const p of t.squad){p.skills.defending=2;Object.assign(p.traits,{discipline:0,engagement:1,frustration:1});}
  const r=runMatch({fixture,durationSeconds:180,bookings:{v:1},injuries:{on:true,salt:7,scale:10}}).result;
  const by=i=>r.bookings.find(b=>b.time===i.time&&b.fouler===i.by&&b.victim===i.player),tackles=r.injuries.filter(i=>i.cause==='tackle');
  for(const i of tackles){const b=by(i);if(b){fouls++;assert.equal(b.reasons[0],'hurt');}else clean++;}
  assert.equal(r.bookings.filter(b=>b.reasons.includes('hurt')).length,tackles.filter(by).length);
  for(const e of r.events.filter(e=>e.kind==='booking'&&e.booking.reason==='hurt'))assert.match(e.text,/accidentat adversarul/);
 }
 assert.ok(fouls>=1&&clean>=1,`nothing seen: ${fouls} fouls that hurt, ${clean} clean tackles that did`);
});
test('the key: checked, matches only, plain matches only, kept only when given',()=>{
 const fixture=withBench();
 assert(!('bookings' in createSimulationRequest({kind:'match',fixture}).input));
 assert.deepEqual(createSimulationRequest({kind:'match',fixture,bookings:{v:1}}).input.bookings,{v:1});
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:2}}),/v: 1/);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:1},mode:'survival'}),/plain matches/);
 assert.equal(createSimulationRequest({kind:'match',fixture,bookings:{v:1},cards:[{id:'c',side:0,power:'earthquake'}]}).input.cards.length,1,'with played cards: yes');
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:1},headcount:[{id:'h',side:0,change:'join',count:1,trigger:{kind:'always'},seconds:30}]}),/plain matches/);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:1,lab:{seconds:-1}}}),/bookings.lab/);
 assert.throws(()=>createSimulationRequest({kind:'training',fixture,setup:createTrainingSetup('middle'),bookings:{v:1}}),/plain matches/);
});
test('until somebody goes off, the match with the book is the match without it, and every foul on a man is in it',()=>{
 // Reckless men, so that short matches have fouls (which ones differs by platform). If this fails, the book reaches the football.
 let seen=0,cards=0;
 for(const seed of [1,6]){
 const fixture=withBench(seed);
 for(const t of fixture.teams)for(const p of t.squad){p.skills.defending=2;Object.assign(p.traits,{discipline:0,engagement:1,frustration:1});}
 const run={fixture,durationSeconds:180};
 const base=runMatch(run).result,r=runMatch({...run,bookings:{v:1}}).result,until=r.blues[0]?.left??Infinity;
 assert(!('bookings' in base)&&!('blues' in base));
 const before=x=>x.time<until-1e-9,booking=e=>e.kind==='booking';
 assert.deepEqual(r.events.filter(e=>before(e)&&!booking(e)),base.events.filter(before));
 // (a frame's `event` is only the index of the newest event, and the cards are events)
 const frames=x=>x.frames.filter(before).map(({event,...f})=>f);assert.deepEqual(frames(r),frames(base));
 const fouls=r.events.filter(e=>e.kind==='foul'&&e.target);seen+=fouls.length;
 assert.deepEqual(r.bookings.map(b=>[b.time,b.fouler,b.victim]),fouls.map(e=>[e.time,e.actor,e.target]));
 // each card: right after its foul, before the restart, naming the reason shown
 r.events.forEach((e,i)=>{if(!booking(e))return;cards++;const b=r.bookings.find(b=>b.time===e.time);
  assert.equal(e.actor,b.fouler);assert.equal(e.target,b.victim);assert.equal(e.booking.reason,b.reasons[0]);assert.equal(e.booking.colour,b.blue?'blue':'yellow');
  assert(r.events.slice(0,i).some(x=>x.kind==='foul'&&x.time===e.time)&&!r.events.slice(0,i).some(x=>x.kind==='restart'&&x.time===e.time));});
 assert.equal(r.events.filter(booking).length,r.bookings.filter(b=>b.reasons.length).length);
 for(const b of r.bookings.filter(b=>b.kind==='tackle'))assert.equal(b.speed,fouls.find(e=>e.time===b.time).challengeContact.closingSpeed);
 }
 assert.ok(seen>=1&&cards>=1,`nothing seen: ${seen} fouls, ${cards} cards`);
});
