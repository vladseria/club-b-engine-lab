import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest} from '../dist/index.js';
import {Cards,POWERS} from '../dist/practice-cards.js';
import {QUICK_FORM} from '../dist/practice-states.js';
import {STEP} from '../dist/movement.js';
import {assignZones,HOME,AWAY} from '../dist/practice-split.js';

// Cards (practice-cards.ts; the 15 Dec spike, evidence/2026-12-15-cards-reach/REACH.md): the plumbing only. One scene,
// 150 s (no half-time), side 0 with a "tired" order that can fire from 75 s, so a man comes on while the window is open.
const SEED=13009,SECONDS=150;
const ORDER=[{id:'o0',side:0,in:'r10',trigger:{kind:'tired',player:'van',threshold:99.99},notBefore:75}];
const play=cards=>runMatch({fixture:withBench(SEED),durationSeconds:SECONDS,substitutionOrders:ORDER,...(cards?{cards}:{})}).result;
const card=(trigger,notBefore)=>({id:'c0',side:0,power:'probe',trigger,...(notBefore!==undefined?{notBefore}:{})});
let plain;const none=()=>plain??=play();
const ID=[0,1,2,3,4,5,6,7,8,9];

test('no cards: the card book never exists, and a card that never fires changes nothing on the pitch',()=>{
 // If this fails: cards reach a match without the key (league parity), or a waiting card moves the football.
 const saved={fire:Cards.prototype.fire,tick:Cards.prototype.tick};
 Cards.prototype.fire=()=>{throw Error('a card fired without the key');};
 Cards.prototype.tick=()=>{throw Error('a card ticked without the key');};
 try{
  const r=none();
  assert(!('cards' in r)&&!r.events.some(e=>e.kind==='card'||'card' in e));
  assert(!('cards' in createSimulationRequest({kind:'match',fixture:withBench(SEED),cards:[]}).input),'an empty list is no key');
 }finally{Object.assign(Cards.prototype,saved);}
 // the book on, its card never due (two up by 20): the same match, plus the note that it waited
 const r=play([card({kind:'margin',atLeast:20,direction:'up'})]);
 assert.deepEqual(r.cards,[{id:'c0',side:0,power:'probe',status:'waiting'}]);
 const {cards:_,...rest}=r;assert.deepEqual(rest,none(),'frames, events, stats and roster all equal');
});

test('a card fires at a stoppage, its side is quick for the window, a man who comes on joins it, and it closes',()=>{
 // If this fails: the trigger, the window, the state events or the substitute's legs broke.
 const r=play([card({kind:'always'},60)]),[rec]=r.cards,base=none();
 const fired=r.events.find(e=>e.kind==='card'&&e.card.on),closed=r.events.find(e=>e.kind==='card'&&!e.card.on);
 assert.equal(rec.status,'fired');assert(rec.from>=60,`fired at a stoppage from 60 s (${rec.from})`);
 assert.equal(rec.until,rec.from+POWERS.probe.seconds);
 assert.deepEqual([fired.time,fired.side,fired.card],[rec.from,0,{id:'c0',power:'probe',on:true,until:rec.until}]);
 assert(base.events.some(e=>Math.abs(e.time-rec.from)<1e-9&&['out','goal','foul','offside','stoppage'].includes(e.kind)),'the no-card match has a stoppage there');
 // the same match until it fires
 const before=x=>x.time<rec.from-1e-9;
 assert.deepEqual(r.frames.filter(before),base.frames.filter(before));assert.deepEqual(r.events.filter(before),base.events.filter(before));
 // every man of side 0 on the pitch is quick from the next tick to the close; side 1 never
 const on=r.events.filter(e=>e.kind==='state'&&e.state.on),off=r.events.filter(e=>e.kind==='state'&&!e.state.on);
 assert(on.every(e=>e.side===0&&e.state.id==='quick'));assert(on.length>=5);
 const starters=on.filter(e=>Math.abs(e.time-(rec.from+STEP))<1e-6);assert.equal(starters.length,5,'the five at the next tick');
 const sub=r.events.find(e=>e.kind==='substitution'&&e.time>rec.from&&e.time<rec.until);
 assert(sub,'the scene: the order fires inside the window');
 assert(on.some(e=>e.actor===sub.actor&&e.time>sub.time&&e.time<=sub.time+STEP+1e-9),'the man who came on is quick from his first tick');
 assert(off.some(e=>e.actor===sub.target&&e.time<=sub.time+STEP+1e-9),'the man who went off leaves it');
 assert(closed&&Math.abs(closed.time-rec.until)<=STEP+1e-9,'the window closes on time');
 assert.equal(off.filter(e=>Math.abs(e.time-closed.time)<1e-9).length,5,'the five on the pitch then leave it together');
 assert(!('form' in r.players.find(p=>p.id===sub.actor)),'the roster: the newcomer carries no state of his own');
 assert.deepEqual(r.players.slice(0,10),base.players.slice(0,10),'the starters keep their own skills and habits');
 // legs: side 0's top speed in the window, against the same men in the same stretch without the card
 const top=(res,side,from,to)=>{let m=0;for(const f of res.frames)if(f.time>=from&&f.time<to)for(const [k,q] of f.players.entries()){const p=res.players[(f.lineup??ID)[k]];if(p.side===side&&p.role!=='GK')m=Math.max(m,Math.hypot(q.vx,q.vy));}return m;};
 const fast=top(r,0,rec.from+1,rec.until),was=top(base,0,rec.from+1,rec.until);
 assert(fast>was*1.1,`quick: ${fast.toFixed(2)} m/s in the window, ${was.toFixed(2)} without the card`);
 assert(fast<=Math.max(...r.players.filter(p=>p.side===0).map(p=>p.basePace))*QUICK_FORM.top*1.07,'never past his legs times the state');
});

test('card input: refused where it does not belong',()=>{
 const f=withBench(SEED),bad=[[{...card({kind:'always'}),power:'nope'}],[{...card({kind:'tired',player:'van',threshold:50})}],[card({kind:'always'}),{...card({kind:'always'}),id:'c1'}]];
 for(const cards of bad)assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,cards}));
 assert.throws(()=>createSimulationRequest({kind:'training',fixture:f,setup:{},cards:[card({kind:'always'})]}),/matches|setup/);
});

// The Scissors (practice-split.ts; the 22 Dec spike, evidence/2026-12-22-scissors-spike/FINDINGS.md): who keeps which half,
// and the boundary held. One 150 s scene (no half-time, so the shown clock is the match's), the quake moved to 60 s.
test('the scissors: who keeps which half, by each rule',()=>{
 // If this fails: the split rules changed (the findings' tables were read under these).
 const men=[{id:'k0',side:0,role:'GK',x:3},{id:'a',side:0,role:'CB',x:30},{id:'b',side:0,role:'FB',x:10},{id:'c',side:0,role:'CM',x:20},{id:'d',side:0,role:'ST',x:22},
  {id:'k1',side:1,role:'GK',x:45},{id:'e',side:1,role:'CB',x:40},{id:'g',side:1,role:'ST',x:30}];
 const stand=assignZones(men,'stand'),roles=assignZones(men,'roles');
 assert.deepEqual(['k0','a','b','c','d','k1','e','g'].map(id=>stand.get(id)),[HOME,AWAY,HOME,HOME,HOME,AWAY,AWAY,AWAY],'where each stands');
 assert.deepEqual(['k0','a','b','c','d'].map(id=>roles.get(id)),[HOME,HOME,HOME,AWAY,AWAY],'the two most attacking go up');
 assert.deepEqual(['k1','e','g'].map(id=>roles.get(id)),[AWAY,AWAY,HOME],'two outfielders: one each, the more attacking up');
});

test('the scissors: the quake at its second, nothing before it changes, and nobody crosses halfway after it',()=>{
 // If this fails: the card leaks into play before it fires, or a man crosses the split.
 const r=play([{id:'s',side:1,power:'the-scissors',split:'roles',notBefore:60}]),[rec]=r.cards,base=none();
 assert.equal(rec.status,'fired');assert(Math.abs(rec.from-60)<=STEP+1e-9,`fired live at 60 s (${rec.from})`);
 const before=x=>x.time<rec.from-1e-9;
 assert.deepEqual(r.frames.filter(before),base.frames.filter(before));assert.deepEqual(r.events.filter(before),base.events.filter(before));
 assert(r.events.some(e=>e.kind==='cardMoment'&&e.cardMoment.kind==='quake'&&Math.abs(e.time-rec.from)<1e-9),'the quake moment');
 assert.deepEqual(rec.split.counts,[[2,2],[2,2]],'two and two each');
 let lineup=ID,over=0;
 for(const f of r.frames){if(f.lineup)lineup=f.lineup;if(f.time<rec.from+8)continue;
  f.players.forEach((q,k)=>{const p=r.players[lineup[k]],z=rec.split.zones[p.id]??rec.split.zones[r.events.find(e=>e.kind==='substitution'&&e.actor===p.id)?.target];
   const home=p.side===0?q.x<=24:q.x>=24;if(z!==undefined&&(z===0)!==home&&Math.abs(q.x-24)>.05)over++;});}
 assert.equal(over,0,'no man past his half from 8 s after the quake');
 assert(r.events.some(e=>e.time>rec.from&&e.kind==='pass'),'and the ball still moves');
});
