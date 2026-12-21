import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest} from '../dist/index.js';
import {Headcount} from '../dist/practice-headcount.js';

// Headcount windows (practice-headcount.ts; the 16 Dec trial, evidence/2026-12-16-headcount/HEADCOUNT.md): a side fields
// more or fewer men for a window. One scene, 150 s (no half-time), a third outfield reserve per side so three can join.
const SEED=13009,SECONDS=150;
const fixture=()=>{const f=withBench(SEED);for(const [side,t] of f.teams.entries())t.squad.push({...structuredClone(t.squad[2]),id:`r3${side}`,name:`Rezerva trei ${side}`});return f;};
const play=headcount=>runMatch({fixture:fixture(),durationSeconds:SECONDS,...(headcount?{headcount}:{})}).result;
const win=(change,count,extra={})=>({id:'h0',side:0,change,count,trigger:{kind:'always'},notBefore:40,seconds:45,...extra});
let plain;const none=()=>plain??=play();
// who stands on the pitch in a frame, by side
const count=(r,f,side)=>(f.lineup??[0,1,2,3,4,5,6,7,8,9]).filter(k=>r.players[k].side===side).length;
const stoppage=e=>['out','goal','foul','offside','stoppage'].includes(e.kind);

test('no headcount: the book never exists, and a window that never fires changes nothing on the pitch',()=>{
 // If this fails: headcount code reaches a match without the key (league parity), or a waiting window moves the football.
 const saved={opening:Headcount.prototype.opening,closing:Headcount.prototype.closing,busy:Headcount.prototype.busy};
 for(const k of Object.keys(saved))Headcount.prototype[k]=()=>{throw Error(`headcount ${k} without the key`);};
 try{
  const r=none();
  assert(!('headcount' in r)&&!r.events.some(e=>e.kind==='headcount'||'headcount' in e));
  assert(!('headcount' in createSimulationRequest({kind:'match',fixture:fixture(),headcount:[]}).input),'an empty list is no key');
 }finally{Object.assign(Headcount.prototype,saved);}
 const r=play([win('join',3,{trigger:{kind:'margin',atLeast:20,direction:'up'}})]);
 assert.deepEqual(r.headcount,[{id:'h0',side:0,change:'join',status:'waiting'}]);
 const {headcount:_,...rest}=r;assert.deepEqual(rest,none(),'frames, events, stats and roster all equal');
});

test('three join at a stoppage, play with their side, and go off at the first stoppage from the close',()=>{
 // If this fails: the window, the extra men's entry or exit, or the frames' lineup broke.
 const r=play([win('join',3)]),[rec]=r.headcount,base=none();
 assert.equal(rec.status,'closed');assert(rec.from>=40&&rec.until>=rec.from+45,JSON.stringify(rec));
 assert.deepEqual(rec.men,['0:r10','0:r20','0:r30']);
 assert(base.events.some(e=>Math.abs(e.time-rec.from)<1e-9&&stoppage(e)),'it opened at a stoppage');
 const before=x=>x.time<rec.from-1e-9;
 assert.deepEqual(r.frames.filter(before),base.frames.filter(before));assert.deepEqual(r.events.filter(before),base.events.filter(before));
 const on=r.events.filter(e=>e.kind==='headcount'&&e.headcount.on),off=r.events.filter(e=>e.kind==='headcount'&&!e.headcount.on);
 assert.equal(on.length,3);assert.equal(off.length,3);
 assert(on.every(e=>e.time===rec.from)&&off.every(e=>e.time===rec.until));
 const inside=r.frames.filter(f=>f.time>rec.from+1&&f.time<rec.until-1e-9);
 assert(inside.length&&inside.every(f=>f.players.length===13&&count(r,f,0)===8&&count(r,f,1)===5),'eight against five in the window');
 assert(r.frames.filter(f=>f.time>rec.until).every(f=>f.players.length===10&&count(r,f,0)===5),'five again after it');
 // the extra men really play: each moves, and at least one touches the ball
 const ids=new Set(rec.men);
 assert(r.events.some(e=>e.time>rec.from&&e.time<rec.until&&ids.has(e.actor)&&['pass','receive','shot','tackle','carry','turnover'].includes(e.kind)),'an extra man takes part');
});

test('one man goes off for a window and comes back to his slot; never the keeper',()=>{
 // If this fails: the leave, the return, the cover rule or the keeper guard broke.
 const r=play([win('leave',1,{men:['mircea']})]),[rec]=r.headcount;
 assert.equal(rec.status,'closed');assert.equal(rec.men.length,1);
 const man=r.players.find(p=>p.id===rec.men[0]);assert.notEqual(man.role,'GK','a keeper never goes off');
 const inside=r.frames.filter(f=>f.time>rec.from+1e-9&&f.time<rec.until-1e-9);
 assert(inside.length&&inside.every(f=>f.players.length===9&&count(r,f,0)===4),'four against five in the window');
 const after=r.frames.find(f=>f.time>rec.until);
 assert.equal(after.players.length,10);assert.equal(r.players[after.lineup[r.players.findIndex(p=>p.id===man.id)]]?.id??man.id,man.id);
});

test('headcount input: refused where it does not belong',()=>{
 const f=fixture(),bad=[[win('join',4)],[win('both',1)],[win('join',1,{men:['nope']})],[win('join',1,{men:['van']})],[win('join',1,{slots:[['GK',0]]})],[win('join',1,{seconds:2})],[win('join',1),win('leave',1)]];
 for(const headcount of bad)assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,headcount}));
 assert.throws(()=>createSimulationRequest({kind:'training',fixture:f,setup:{},headcount:[win('join',1)]}),/matches|setup/);
});
