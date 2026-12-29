// Played cards and the referee's book in one match (practice-bookings.ts says how they meet). Matches on the lab only
// (CARDS_MATCHES=1): 480 s and 600 s, a blue forced by the lab's `force`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {createSimulationRequest,runMatch} from '../dist/index.js';
const skip=!process.env.CARDS_MATCHES&&'plays matches: CARDS_MATCHES=1';
const f=withBench(41),slot=(side,n)=>f.teams[side].lineup[n];
const play=(power,force,o={})=>runMatch({fixture:withBench(o.seed??41),durationSeconds:o.seconds??480,bookings:{v:1,lab:{force,seconds:o.away??60}},cards:[{id:'c',side:0,power,trigger:{kind:'always'},...(o.at!==undefined?{notBefore:o.at}:{})}]}).result;
const men=(r,x)=>(x.lineup??[0,1,2,3,4,5,6,7,8,9]).map(k=>r.players[k]);

test('the input: both together; still not with a mode or headcount windows',()=>{
 const cards=[{id:'c',side:0,power:'not-over'}],i=createSimulationRequest({kind:'match',fixture:f,bookings:{v:1},cards}).input;
 assert.deepEqual([i.bookings,i.cards],[{v:1},cards]);
 assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,bookings:{v:1},cards,mode:'jar'}),/plain matches/);
});
test('a man sent off loses the card\'s ten and has it again when he is back',{skip},()=>{
 const id=`0:${slot(0,4)}`,r=play('ten-out-of-ten',[{side:0,player:slot(0,4),at:60}],{at:20});
 const his=r.states.filter(s=>s.player===id&&s.id==='perfect'),[b]=r.blues;
 assert.equal(b.player,id,'the premise: the striker is the man sent off');assert(b.left!==undefined&&b.back!==undefined,JSON.stringify(b));
 assert.equal(his.length,2);assert(his[0].from<b.left&&Math.abs(his[0].until-b.left)<.2&&his[1].from>=b.back&&his[1].from<b.back+.2&&his[1].until===undefined,JSON.stringify(his));
});
test('a keeper up front is still the keeper: another man serves his blue',{skip},()=>{
 const r=play('fly-keeper',[{side:0,player:slot(0,0),at:70}],{at:50}),k=`0:${slot(0,0)}`,[b]=r.blues;
 assert.equal(b.player,k);assert(b.left!==undefined&&b.serves&&b.serves!==k,JSON.stringify(b));
 assert(r.frames.every(x=>men(r,x).some(p=>p.id===k)),'never off');
});
test('Earthquake with a man off: the halves re-form when he goes and when he is back, and everybody has one',{skip},()=>{
 const r=play('earthquake',[{side:1,player:slot(1,3),at:60}],{at:90,away:80}),[b]=r.blues,z=r.cards[0].split;
 assert(b.left<r.cards[0].from&&b.back>r.cards[0].from,'the premise: off as it splits, back after');
 const zone=new Map(Object.entries(z.zones));for(const m of z.moves)zone.set(m.id,m.to);
 assert.equal(zone.size,10);const up=s=>[...zone].filter(([id,to])=>id.startsWith(`${s}:`)&&to===1).length;assert.deepEqual([up(0),up(1)],[2,2]);
});
test('The Tunnel: the man who comes on takes over a blue that waits, and a short side is never left under a keeper and two',{skip},()=>{
 const r=play('the-tunnel',[{side:1,player:slot(1,1),at:200},{side:1,player:slot(1,2),at:210},{side:1,player:slot(1,3),at:220},{side:1,player:slot(1,4),at:220}],{seconds:600,away:200});
 assert.equal(r.cards[0].status,'fired');for(const x of r.frames)assert(men(r,x).filter(p=>p.side===1).length>=3);
 const out=r.events.find(e=>e.kind==='cardMoment'&&e.cardMoment.kind==='tunnel');
 if(out)assert(!r.blues.some(b=>b.left>out.time&&(b.serves??b.player)===out.actor),'a man in the tunnel serves nothing');
});
