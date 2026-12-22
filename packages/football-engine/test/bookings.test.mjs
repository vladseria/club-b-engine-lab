// The referee's bookings, on paper (practice-bookings.ts; deliverables/ballers-referee-cards/DESIGN.md).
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
 assert.deepEqual(book(facts(scene({run:1})))[0].reasons,[]);
 assert.deepEqual(book(facts(scene({x:34})))[0].reasons,[]);
 assert.deepEqual(book(facts(scene(),{penalty:true}))[0].reasons,[]);
});
test('came in hard: the engine\'s contact speed, a penalty too',()=>{
 assert.deepEqual(book({...calm,speed:3.1})[0].reasons,['hard']);
 assert.deepEqual(book({...calm,speed:3.1,penalty:true})[0].reasons,['hard']);
 assert.deepEqual(book({...calm,speed:3})[0].reasons,[]);
});
test('a first soft foul and a plain penalty are not booked; his second foul is, whatever kind, and his only',()=>{
 const soft=book(calm,{...calm,fouler:'0:m0'},{...calm,penalty:true,fouler:'0:m1'},calm);
 assert.deepEqual(soft.map(r=>r.reasons),[[],[],[],['again']]);
 assert.deepEqual(soft.map(r=>r.nth),[1,1,1,2]);
 assert.ok(soft.every(r=>!r.blue),'one yellow is not a blue');
});
test('the second yellow is the blue; his slate is clean after it',()=>{
 const hard={...calm,speed:5},r=book(hard,hard,hard,hard);
 assert.deepEqual(r.map(x=>!!x.blue),[false,true,false,true]);
 assert.deepEqual(r[1].reasons,['hard','again'],'strongest first');
});
test('the key: checked, matches only, plain matches only, kept only when given',()=>{
 const fixture=withBench();
 assert(!('bookings' in createSimulationRequest({kind:'match',fixture}).input));
 assert.deepEqual(createSimulationRequest({kind:'match',fixture,bookings:{v:1}}).input.bookings,{v:1});
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:2}}),/v: 1/);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture,bookings:{v:1},mode:'survival'}),/plain matches/);
 assert.throws(()=>createSimulationRequest({kind:'training',fixture,setup:createTrainingSetup('middle'),bookings:{v:1}}),/plain matches/);
});
test('the match with the book is the match without it, and every foul on a man is in it',()=>{
 // Reckless men, so that short matches have fouls (which ones differs by platform). If this fails, the book reaches the football.
 let seen=0;
 for(const seed of [1,6]){
 const fixture=withBench(seed);
 for(const t of fixture.teams)for(const p of t.squad){p.skills.defending=2;Object.assign(p.traits,{discipline:0,engagement:1,frustration:1});}
 const run={fixture,durationSeconds:180};
 const base=runMatch(run).result,{bookings,...rest}=runMatch({...run,bookings:{v:1}}).result;
 assert(!('bookings' in base));
 assert.deepEqual(rest,base,'every frame, event and choice');
 const fouls=base.events.filter(e=>e.kind==='foul'&&e.target);
 seen+=fouls.length;
 assert.deepEqual(bookings.map(b=>[b.time,b.fouler,b.victim]),fouls.map(e=>[e.time,e.actor,e.target]));
 for(const b of bookings.filter(b=>b.kind==='tackle'))assert.equal(b.speed,fouls.find(e=>e.time===b.time).challengeContact.closingSpeed);
 }
 assert.ok(seen>=1,'no foul in either match: the check saw nothing');
});
