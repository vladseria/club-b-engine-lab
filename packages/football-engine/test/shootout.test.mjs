// The penalty shootout alone (practice-shootout.ts, 23 Dec 2026): its rules, its order, its kicks and its pictures. No match is
// played here; the hook behind a match is in shootout-match.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {practicePlayers} from '../dist/practice.js';
import {playShootout,shootoutMen,shootoutOrder,shootoutTakers,shootoutStake,shootoutTurn,shootoutWinner,validateShootout} from '../dist/practice-shootout.js';
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
const men=()=>practicePlayers(fixture).map((p,index)=>({...p,index,energy:78}));
const play=(seed,o={})=>{const m=men();return playShootout({seed,from:900,men:m,teams:['Acasă','Oaspeți'],order:o.order??[shootoutOrder(m,0),shootoutOrder(m,1)],...o});};
const t=(a,b,x,y)=>({taken:[a,b],score:[x,y]});

test('over as soon as one side cannot be caught, whoever kicks first or next',()=>{
 for(const [tally,winner] of [
  [t(3,3,3,0),0],[t(3,3,0,3),1],// 3-0 after three each: two left
  [t(3,2,3,0),null],[t(4,3,3,0),0],// 3-0 with three left for them, then with two
  [t(4,4,4,2),0],[t(4,4,3,2),null],[t(5,4,3,2),null],[t(5,4,4,2),0],[t(5,4,2,3),1],// the second side settles it with a kick in hand
  [t(4,5,2,3),null],[t(4,5,1,3),1],[t(5,5,4,3),0],[t(5,5,4,4),null],[t(0,0,0,0),null],
 ])assert.equal(shootoutWinner(tally),winner,JSON.stringify(tally));
});
test('sudden death: only a full pair settles it, and only when one scored and the other did not',()=>{
 assert.equal(shootoutWinner(t(6,5,5,4)),null);assert.equal(shootoutWinner(t(5,6,4,5)),null);
 assert.equal(shootoutWinner(t(6,6,5,4)),0);assert.equal(shootoutWinner(t(6,6,4,5)),1);assert.equal(shootoutWinner(t(6,6,5,5)),null);
});
test('what a kick can settle is said before it: in, out, or nothing',()=>{
 assert.equal(shootoutStake(t(0,0,0,0),0),undefined);
 assert.deepEqual(shootoutStake(t(4,4,4,2),1),{out:0,in:0},'already over: either way');
 assert.deepEqual(shootoutStake(t(4,4,3,2),0),{in:0});// 4-2 with one left
 assert.deepEqual(shootoutStake(t(5,4,3,2),1),{out:0});// they must score
 assert.deepEqual(shootoutStake(t(6,5,5,4),1),{out:0});
 assert.deepEqual(shootoutStake(t(6,5,4,4),1),{in:1});
});
test('they take turns',()=>{assert.equal(shootoutTurn(t(0,0,0,0),1),1);assert.equal(shootoutTurn(t(0,1,0,0),1),0);assert.equal(shootoutTurn(t(1,1,0,0),1),1);});

test('the order: the best from the spot first, the keeper last; a plan names its taker; an explicit order goes before it',()=>{
 const m=men(),value=x=>x.skills.finishing+x.skills.setPieces,o=shootoutOrder(m,0);
 assert.equal(o.length,5);assert.equal(o[4].role,'GK');
 for(let i=1;i<4;i++)assert.ok(value(o[i-1])>=value(o[i]));
 const last=o[3].id.slice(2);assert.equal(shootoutOrder(m,0,{nominated:last})[0].id,`0:${last}`);
 const keeper=o[4].id.slice(2),mine=shootoutOrder(m,0,{order:[keeper,'nobody',last]});
 assert.deepEqual(mine.slice(0,2).map(x=>x.id),[`0:${keeper}`,`0:${last}`]);assert.equal(new Set(mine.map(x=>x.id)).size,5);
});
test('the key is checked',()=>{
 assert.deepEqual(validateShootout({v:1},fixture),{v:1});
 const ids=fixture.teams[0].lineup;assert.deepEqual(validateShootout({v:1,order:[ids,null]},fixture).order,[ids,null]);
 for(const bad of [null,true,{},{v:2},{v:1,order:[ids]},{v:1,order:[[ids[0],ids[0]],null]},{v:1,order:[null,['x']]}])assert.throws(()=>validateShootout(bad,fixture));
});

const runs=Array.from({length:400},(_,i)=>play(1000+i*7919,{record:false}));
test('every shootout is played by the rules, kick by kick',()=>{
 for(const r of runs){
  const taken=[0,0],score=[0,0];let turn=r.first;
  r.kicks.forEach((k,i)=>{
   assert.equal(shootoutWinner({taken,score}),null,'no kick after it is settled');
   assert.equal(k.side,turn);assert.equal(k.taker,r.order[k.side][taken[k.side]%5]);assert.notEqual(k.keeper[0],k.taker[0]);
   assert.deepEqual(k.stake,shootoutStake({taken,score},k.side));
   taken[k.side]++;if(k.result==='goal')score[k.side]++;
   assert.equal(k.round,taken[k.side]);assert.equal(k.n,i+1);assert.deepEqual(k.score,score);turn=1-turn;
  });
  assert.equal(shootoutWinner({taken,score}),r.winner);assert.deepEqual(r.score,score);
  for(const s of [0,1]){const mine=r.kicks.filter(k=>k.side===s).map(k=>k.taker);
   for(let i=0;i<mine.length;i+=5)assert.equal(new Set(mine.slice(i,i+5)).size,mine.slice(i,i+5).length,'nobody twice before all five');
   assert.deepEqual(mine.slice(5),mine.slice(0,-5),'then the same order again');}
 }
 assert.ok(runs.some(r=>r.kicks.length<10)&&runs.some(r=>r.kicks.length>10)&&runs.some(r=>r.kicks.some(k=>k.taker===r.order[k.side][4])),'early, sudden death and a keeper all seen');
 assert.ok(runs.some(r=>r.first===0)&&runs.some(r=>r.first===1));
});
test('the same seed gives the same shootout; another gives another',()=>{
 assert.deepEqual(play(5),play(5));assert.notDeepEqual(play(5).kicks,play(6).kicks);
 const a=play(5),b=play(5,{record:false});assert.deepEqual(a.kicks,b.kicks,'recording it changes nothing');assert.equal(b.frames.length,0);
});
test('better men score more, a better keeper stops more, and most go in',()=>{
 const with_=(taker,keeper)=>{let goals=0,n=0;for(let i=0;i<120;i++){const m=men();for(const p of m){if(p.role==='GK')p.skills={...p.skills,keeping:keeper,reading:keeper};p.skills={...p.skills,finishing:taker,setPieces:taker,control:taker};}
  const r=playShootout({seed:i*104729,from:0,men:m,teams:['a','b'],order:[shootoutOrder(m,0),shootoutOrder(m,1)],record:false});n+=r.kicks.length;goals+=r.score[0]+r.score[1];}return goals/n;};
 const strong=with_(9,7),weak=with_(3,7),tough=with_(9,10);
 assert.ok(strong>.7&&strong<.97,`${strong}`);assert.ok(strong>weak+.08,`${strong} ${weak}`);assert.ok(strong>tough+.05,`${strong} ${tough}`);
});
test('the pictures: nobody jumps, ten men, and the ball is where the kick says',()=>{
 for(const seed of [3,8,21]){const r=play(seed);
  assert.equal(r.frames[0].time,900);assert.equal(r.frames.at(-1).time,r.to);
  for(let i=1;i<r.frames.length;i++){const a=r.frames[i-1],b=r.frames[i],dt=b.time-a.time;assert.ok(dt>0&&dt<.26,`${dt}`);assert.equal(b.players.length,10);
   b.players.forEach((p,j)=>assert.ok(Math.hypot(p.x-a.players[j].x,p.y-a.players[j].y)<8.5*dt+.05,`man ${j} at ${b.time}`));
   assert.ok(Math.hypot(b.ball.x-a.ball.x,b.ball.y-a.ball.y)<32*dt+.7,`ball at ${b.time}`);}
  for(const k of r.kicks){const f=r.frames.find(f=>Math.abs(f.time-k.at)<1e-6);assert.ok(f,'a picture at the strike');assert.ok(Math.hypot(f.ball.x-42,f.ball.y)<.01);
   const j=f.lineup.findIndex(i=>men()[i].id===k.keeper);assert.ok(f.players[j].x>46.8&&Math.abs(f.players[j].y)<.6);
   const over=r.frames.filter(f=>f.time<=k.end+.4).at(-1).ball;if(k.result==='goal')assert.ok(over.x>47.5&&Math.abs(over.y)<2.5);
   assert.ok(k.at-k.from>4&&k.at-k.from<22,`${k.at-k.from}`);}
 }
});
test('who takes part: not a man off for a blue with time left, not a hurt man; a man whose time was up is back',()=>{
 const players=men(),pose=p=>({x:p.x,y:p.y,vx:0,vy:0,angle:0,energy:61,duty:'hold'}),nine=players.filter((_,i)=>i!==3);
 const r={players,frames:[{lineup:players.map((_,i)=>i),players:players.map(p=>({...pose(p),energy:70}))},{lineup:nine.map(p=>p.index),players:nine.map(pose)}],
  blues:[{id:'b0',side:0,player:players[3].id,given:700,left:701,up:850}],states:[{player:players[1].id,side:0,id:'injured',from:850}]};
 const got=shootoutMen(r);assert.equal(got.length,10);assert.equal(got.filter(m=>m.side===0).length,5);
 assert.equal(got.find(m=>m.id===players[3].id).energy,70);assert.ok(!got.find(m=>m.id===players[3].id).out);assert.ok(got.find(m=>m.id===players[1].id).out);assert.equal(got.find(m=>m.id===players[2].id).energy,61);
 assert.ok(got.find(m=>m.id===players[1].id).skills.finishing<players[1].skills.finishing&&got.find(m=>m.id===players[1].id).form.strike<1);
 assert.equal(shootoutMen({...r,blues:[{id:'b0',side:0,player:players[3].id,given:800,left:801}]}).length,9,'time left: he stays off');
 const late=shootoutMen({...r,blues:[{id:'b0',side:0,player:players[2].id,given:899}]});assert.ok(late.find(m=>m.id===players[2].id).out,'a blue in the last attack: no kick');
});
test('who takes part: a hurt man takes no kick whenever he was hurt, and is hurt once; the man who came on for one kicks',()=>{
 const players=men(),pose=p=>({x:p.x,y:p.y,vx:0,vy:0,angle:0,energy:61,duty:'hold'}),r={players,frames:[{lineup:players.map((_,i)=>i),players:players.map(pose)}]},hit={side:0,cause:'tackle',hard:true,energy:60,matches:2};
 const man=(o,i=2)=>shootoutMen({...r,...o}).find(m=>m.id===players[i].id),state=[{player:players[2].id,side:0,id:'injured',from:880}];
 const as=man({states:state});assert.ok(as.out&&as.form.strike<1&&as.skills.finishing<players[2].skills.finishing);
 const {out:_,...whole}=man({});assert.equal(whole.form,undefined);
 for(const [name,o] of Object.entries({
  'hurt in the last attack':{injuries:[{...hit,time:905,player:players[2].id}],states:[]},
  'waiting for the stoppage at the whistle':{injuries:[{...hit,time:860,player:players[2].id}]},
  'no change left, the whistle before he is up':{injuries:[{...hit,time:890,player:players[2].id,playedOn:true}],states:[]},
  'playing on hurt':{injuries:[{...hit,time:870,player:players[2].id,playedOn:true}],states:state},
 }))assert.deepEqual(man(o),as,name);
 const keeper=players.findIndex(p=>p.side===0&&p.role==='GK'),k=man({injuries:[{...hit,time:905,player:players[keeper].id}]},keeper);
 assert.ok(k.out&&k.form.reach<1&&k.skills.keeping<players[keeper].skills.keeping,'a hurt keeper is there, as hurt as any man');
 // he went off: the roster keeps him, the pitch has the man who came on for him
 const sub={...players[2],id:'0:sub',index:10},roster=[...players,sub],on=players.map((_,i)=>i===2?10:i);
 const got=shootoutMen({players:roster,frames:[{lineup:on,players:on.map(i=>pose(roster[i]))}],injuries:[{...hit,time:500,player:players[2].id,off:510,replacement:'0:sub'}]});
 assert.equal(got.length,10);assert.ok(!got.some(m=>m.id===players[2].id));const came=got.find(m=>m.id==='0:sub');assert.ok(!came.out&&!came.form);assert.deepEqual(came.skills,players[2].skills);
});
test('who takes part: for a keeper booked too late, the outfielder who would have gone off for him',()=>{
 const players=men(),pose=p=>({x:p.x,y:p.y,vx:0,vy:0,angle:0,energy:61,duty:'hold'}),r={players,frames:[{lineup:players.map((_,i)=>i),players:players.map(pose)}]};
 const keeper=players.find(p=>p.side===0&&p.role==='GK'),front=players.find(p=>p.side===0&&p.role==='ST')??assert.fail('a striker'),out=blues=>shootoutMen({...r,blues}).filter(m=>m.out).map(m=>m.id);
 const blue=(id,player,o={})=>({id,side:0,player,given:899,...o});
 assert.deepEqual(out([blue('b0',keeper.id)]),[front.id]);
 const both=out([blue('b0',front.id),blue('b1',keeper.id)]);assert.equal(both.length,2);assert.ok(both.includes(front.id)&&!both.includes(keeper.id),'the next man serves it');
 assert.deepEqual(out([blue('b0',keeper.id,{given:600,left:601,serves:front.id,up:721,back:730,how:'time'})]),[],'served in the match');
});
test('both sides have as many takers: the one with more leaves out its last; the rules hold with fewer, and nobody skipped kicks',()=>{
 const none=()=>({}),full=men(),mine=full.filter(m=>m.side===0),theirs=shootoutOrder(full,1);
 assert.deepEqual(shootoutTakers(full,none).map(o=>o.length),[5,5]);
 const best=shootoutOrder(full,0)[0],keeper=mine.find(m=>m.role==='GK');
 for(const [skip,gone] of [[[best.id],false],[[best.id],true],[[keeper.id],false],[[best.id,shootoutOrder(full,0)[1].id],false]]){
  const m=gone?men().filter(x=>!skip.includes(x.id)):men().map(x=>skip.includes(x.id)?{...x,out:true}:x),order=shootoutTakers(m,none),n=5-skip.length;
  assert.deepEqual(order.map(o=>o.length),[n,n]);assert.deepEqual(order[1].map(x=>x.id),theirs.slice(0,n).map(x=>x.id),'their last is left out');
  for(let i=0;i<40;i++){const r=playShootout({seed:77+i*7919,from:900,men:m,teams:['a','b'],order,record:i<2});
   for(const k of r.kicks){assert.ok(!skip.includes(k.taker));assert.equal(k.taker,r.order[k.side][(k.round-1)%n]);}
   for(const f of r.frames){assert.equal(f.players.length,m.length);assert.ok(f.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));}
   if(i<2){// at halfway nobody stands on anybody
    const f=r.frames.filter(f=>f.time<=r.kicks[0].from).at(-1),wait=f.players.filter(p=>Math.abs(p.x-24)<1);
    for(const a of wait)for(const b of wait)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>2.5);}
  }
 }
 // nobody able to kick: they send the men they have
 assert.equal(shootoutTakers(men().map(x=>x.side===0?{...x,out:true}:x),none)[0].length,5);
});
