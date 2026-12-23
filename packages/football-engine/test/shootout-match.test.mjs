// The penalty shootout behind a match (practice-shootout.ts, index.ts): the match is the same with or without the key; a
// shootout only when it ends level. Short matches; the rules themselves are in shootout.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSimulationRequest,runMatch} from '../dist/index.js';
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
const run=(seed,o={},durationSeconds=60)=>{const f=structuredClone(fixture);f.seed=seed;return runMatch({fixture:f,durationSeconds,...o});};
const bare=r=>{const {shootout,...rest}=r.result;return JSON.stringify(rest);};

test('without the key nothing changes, and with it the match itself does not either',()=>{
 let level=0;
 for(const seed of [11,12,13,14]){
  const a=run(seed),b=run(seed,{shootout:{v:1}});
  assert.ok(!('shootout' in a.input)&&!('shootout' in a.result));
  assert.equal(JSON.stringify(a.result),bare(b));
  if(a.result.score[0]===a.result.score[1]){level++;assert.ok(b.result.shootout);assert.equal(b.result.shootout.from,a.result.frames.at(-1).time);
   assert.deepEqual(b.result.shootout,run(seed,{shootout:{v:1}}).result.shootout);}
  else assert.equal(b.result.shootout,undefined);
 }
 assert.ok(level>0,'a level match among them');
});
test('its men stand where the whistle left them',()=>{
 const r=run(11,{shootout:{v:1},bookings:{v:1}}).result;if(!r.shootout)return;
 const last=r.frames.at(-1),f=r.shootout.frames[0],on=last.lineup??last.players.map((_,i)=>i);
 on.forEach((k,i)=>{const j=f.lineup.indexOf(k);assert.ok(j>=0);assert.equal(f.players[j].x,last.players[i].x);assert.equal(f.players[j].y,last.players[i].y);});
});
test('it belongs to plain recorded matches',()=>{
 const ask=o=>createSimulationRequest({kind:'match',fixture,shootout:{v:1},...o});
 assert.deepEqual(ask({}).input.shootout,{v:1});
 for(const o of [{mode:'jar'},{record:false},{shootout:{v:3}},{headcount:[{id:'h',side:0,change:'join',from:10}]}])assert.throws(()=>ask(o));
});
