// The blue card (practice-blue.ts; deliverables/ballers-referee-cards/DESIGN.md §2 and CONTRACT.md): two minutes off for a
// second yellow. The rules first, on the class alone; then short matches with forced blues (the lab's `force`), so no test
// hunts a seed for two fouls by one man.
import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest,BLUE_SECONDS} from '../dist/index.js';
import {Blues,spareCommit} from '../dist/practice-blue.js';
import {defaultPlans} from '../dist/practice-playbook.js';
import {forwardRank} from '../dist/practice-headcount.js';

const man=(id,side=0,role='CM')=>({id:`${side}:${id}`,side,role});
/** The class with a side's men on the pitch in `on`; `leaves` as practice.ts calls it (a floor of two outfielders). */
const book=(...men)=>{
 const b=new Blues(120),on=new Map(men.map(m=>[m.id,m])),log=[];
 return {b,on,log,
  stop(clock,time=clock){
   for(const p of b.returns(clock,time)){on.set(p.id,p);log.push(`${p.id} back`);}
   b.leaves(clock,time,id=>on.get(id)??null,s=>[...on.values()].filter(p=>p.side===s).length>2,p=>{on.delete(p.id);log.push(`${p.id} off`);},p=>log.push(`${p.id} waits`));
   b.returned();
  }};
};

test('two minutes from his leaving, then the first stoppage; his time up is said once',()=>{
 assert.equal(BLUE_SECONDS,120);
 const {b,stop,log}=book(man('a'),man('b'),man('c'),man('d'));
 b.ask('0:a',0,60);stop(60);assert.deepEqual(log,['0:a off']);
 stop(179.9);assert.deepEqual(log,['0:a off'],'a stoppage before it is up brings nobody back');
 assert.equal(b.timeUp(179.9,179.9).length,0);
 assert.deepEqual(b.timeUp(180,180).map(x=>x.man.id),['0:a']);assert.equal(b.timeUp(181,181).length,0,'said once');
 stop(193);assert.deepEqual(log,['0:a off','0:a back']);
 assert.deepEqual(b.records,[{id:'blue-0',side:0,player:'0:a',given:60,left:60,up:180,back:193,how:'time'}]);
});
test('two men off: each his own clock, and a goal brings back the one with the least time left',()=>{
 const {b,stop,log}=book(man('a'),man('b'),man('c'),man('d'));
 b.ask('0:a',0,10);stop(10);b.ask('0:b',0,50);stop(50);
 b.conceded(0);stop(70);assert.deepEqual(log,['0:a off','0:b off','0:a back']);
 b.conceded(0);stop(90);assert.equal(log.at(-1),'0:b back');
 assert.deepEqual(b.records.map(r=>[r.back,r.how,r.up]),[[70,'goal',undefined],[90,'goal',undefined]]);
});
test('a third blue waits for a man to come back, said once; his substitute serves it if he is replaced',()=>{
 for(const replaced of [false,true]){
  const {b,on,stop,log}=book(man('a'),man('b'),man('c'),man('d'));
  b.ask('0:a',0,10);stop(10);b.ask('0:b',0,20);stop(20);b.ask('0:c',0,30);stop(30);stop(40);
  assert.deepEqual(log,['0:a off','0:b off','0:c waits']);
  if(replaced){on.delete('0:c');on.set('0:e',man('e'));b.heir('0:c','0:e');}
  stop(131);const who=replaced?'0:e':'0:c';
  assert.deepEqual(log.slice(3),['0:a back',`${who} off`],'he goes as the first comes back');
  assert.equal(b.records[2].serves,replaced?'0:e':undefined);assert.equal(b.records[2].left,131);
 }
});
test('full time drops the rest: a blue nobody left for, and one still running, have no return',()=>{
 const {b,stop}=book(man('a'),man('b'),man('c'),man('d'));
 b.ask('0:a',0,800);stop(800);b.ask('0:b',0,899);
 assert.deepEqual(b.records,[{id:'blue-0',side:0,player:'0:a',given:800,left:800},{id:'blue-1',side:0,player:'0:b',given:899}]);
});

// ---- in the match
const SECONDS=180,fixture=(seed,edit)=>{const f=withBench(seed);edit?.(f);return f;};
const play=(lab,{seed=13009,seconds=SECONDS,edit,...input}={})=>runMatch({fixture:fixture(seed,edit),durationSeconds:seconds,...(lab?{bookings:{v:1,lab}}:{}),...input}).result;
const slot=(side,n,f=withBench())=>f.teams[side].lineup[n];
const men=(r,f)=>(f.lineup??[0,1,2,3,4,5,6,7,8,9]).map(k=>r.players[k]);
const count=(r,f,side)=>men(r,f).filter(p=>p.side===side).length;
const at=(r,t)=>r.frames.filter(f=>f.time<=t+1e-9).at(-1);
const blueEvents=r=>r.events.filter(e=>e.kind==='blue').map(e=>e.blue.is);
const stoppage=e=>['out','goal','foul','offside','stoppage','half'].includes(e.kind);
let one;const forced=()=>one??=play({seconds:40,force:[{side:0,player:slot(0,4),at:30}]});

test('he goes off at a stoppage, his side has four until the first stoppage after his time, and he is back in his place',()=>{
 const r=forced(),[b]=r.blues,id=`0:${slot(0,4)}`;
 assert(b.left>=30&&b.up-b.left>=40-1e-9&&b.up-b.left<40.1&&b.back>=b.up,JSON.stringify(b));
 assert.equal(b.how,'time');assert.deepEqual(blueEvents(r),['left','up','back']);
 for(const t of [b.left,b.back])assert(r.events.some(e=>e.time===t&&stoppage(e)),'at a stoppage');
 assert(!r.events.some(e=>stoppage(e)&&e.time>b.up&&e.time<b.back),'the first one after his time');
 const off=r.frames.filter(f=>f.time>b.left&&f.time<b.back);
 assert(off.length&&off.every(f=>count(r,f,0)===4&&count(r,f,1)===5&&f.players.length===9&&!men(r,f).some(p=>p.id===id)));
 const on=r.frames.filter(f=>f.time>b.back);
 assert(on.length&&on.every(f=>f.players.length===10&&men(r,f).some(p=>p.id===id)));
 const cut=t=>r.frames.some(f=>f.time===t&&f.cut);assert(cut(b.left)&&cut(b.back),'a cut frame at each change');
 // he runs on from the bench line, and never takes the restart he comes back at
 const back=at(r,b.back+.05),k=men(r,back).findIndex(p=>p.id===id);
 assert(back.restartInfo?.taker!==id,'not the taker');assert(Math.abs(back.players[k].y)>10,`from the bench: y ${back.players[k].y}`);
 // the same ten as before, in the same order
 assert.deepEqual(men(r,on[0]).map(p=>p.id),men(r,r.frames[0]).map(p=>p.id));
});
test('until he goes off, the match is the match without the key; without the key none of its code runs',()=>{
 const saved={};for(const k of ['returns','leaves','timeUp','ask','conceded','heir']){saved[k]=Blues.prototype[k];Blues.prototype[k]=()=>{throw Error(`blue ${k} without the key`);};}
 let base;try{base=play();}finally{Object.assign(Blues.prototype,saved);}
 assert(!('blues' in base)&&!('bookings' in base));
 const r=forced(),before=x=>x.time<r.blues[0].left-1e-9,plain=e=>e.kind!=='booking';
 // (a frame's `event` is only the index of the newest event, and the cards are events)
 const frames=x=>x.frames.filter(before).map(({event,...f})=>f);assert.deepEqual(frames(r),frames(base));
 assert.deepEqual(r.events.filter(before).filter(plain),base.events.filter(before));
});
test('the side with five sends one more man forward while it lasts; every man is back in his own place after it',()=>{
 assert.deepEqual([[3,5,4],[3,5,3],[5,5,4],[3,5,5],[3,4,5]].map(([base,mine,theirs])=>spareCommit(base,mine,theirs,5)),[4,5,5,3,3]);
 const r=forced(),b=r.blues[0];
 assert.deepEqual(men(r,at(r,b.back+1)).map(p=>`${p.id} ${p.role}`),men(r,at(r,b.left-1)).map(p=>`${p.id} ${p.role}`));
});
test('a defender off: the forward-most man covers for him, and the shape is four men in four places',()=>{
 // the live roles are not in the frames; the positions are: with the centre-back off somebody holds the middle behind the ball
 const r=play({seconds:60,force:[{side:0,player:slot(0,1),at:20}]}),b=r.blues[0],own=[];
 for(const f of r.frames.filter(f=>f.time>b.left+5&&f.time<(b.back??1e9)&&!f.restart))own.push(Math.min(...men(r,f).flatMap((p,k)=>p.side===0&&p.role!=='GK'?[f.players[k].x]:[]))-f.ball.x);
 assert(own.length>20);assert(own.filter(x=>x<0).length/own.length>.6,'a man behind the ball most of the time');
});
test('conceding while a man short brings him back at the kick-off; four against four, a goal brings nobody back',()=>{
 // side 0 cannot defend or keep goal, so side 1 scores soon after the man goes (checked: a goal while he is off)
 const weak=f=>{for(const p of f.teams[0].squad)Object.assign(p.skills,{keeping:1,defending:1,reading:1,pace:2});for(const p of f.teams[1].squad)Object.assign(p.skills,{finishing:10,pace:9,control:9,passing:9});};
 let alone=0,level=0;
 for(const seed of [1,2,3,4,5,6]){
  const x=[{side:0,player:slot(0,4),at:5}];
  if(!alone){const r=play({seconds:900,force:x},{seed,edit:weak}),b=r.blues[0],goal=r.events.find(e=>e.kind==='goal'&&e.side===1&&e.time>b.left);
   const against=r.events.find(e=>e.kind==='goal'&&e.time>b.left);
   if(goal&&against===goal){alone++;assert.equal(b.back,goal.time);assert.equal(b.how,'goal');assert(!('up' in b));assert(!blueEvents(r).includes('up'));}}
  if(!level){const r=play({seconds:900,force:[...x,{side:1,player:slot(1,4),at:5}]},{seed,edit:weak}),goal=r.events.find(e=>e.kind==='goal'&&r.blues.every(b=>e.time>b.left));
   if(goal){level++;assert(r.blues.every(b=>b.back===undefined),'level numbers: nobody back');}}
  if(alone&&level)return;
 }
 assert.fail(`no goal seen in one of the cases (alone ${alone}, level ${level})`);
});
test('three off a side: the third plays on; the side never has fewer than a keeper and two',()=>{
 const r=play({seconds:60,force:[4,3,2].map(n=>({side:0,player:slot(0,n),at:10}))},{seconds:300});
 const f=r.frames.filter(f=>f.time>r.blues[0].left);
 assert.equal(Math.min(...f.map(x=>count(r,x,0))),3);assert(f.every(x=>men(r,x).some(p=>p.side===0&&p.role==='GK')));
 assert.deepEqual(blueEvents(r).slice(0,3),['left','left','waits']);
 assert.equal(r.blues[2].left,r.blues[0].back,'he goes as the first comes back');
});
test('drawn plans and a change of plan while a side is short: the match plays on, and everyone ends in the new shape',()=>{
 const plans=[0,1].map(side=>({side,adaptive:true,plans:defaultPlans().map(p=>({...p,id:`t${side}-${p.id}`}))}));
 const r=play({seconds:60,force:[{side:0,player:slot(0,2),at:10}]},{playbooks:plans});
 assert(r.playbookSelections.length&&r.blues[0].back!==undefined);
 // the change of plan comes while he is off: he takes his new place with the others
 const f=withBench(13009),was=f.teams[0].tactics.formation,to=was==='2-2'?'1-2-1':'2-2',lab={seconds:100,force:[{side:0,player:slot(0,4),at:10}]};
 const run=l=>play(l,{tacticsSwitches:[{id:'s',side:0,trigger:{kind:'always'},notBefore:30,tactics:{...f.teams[0].tactics,formation:to},slots:[0,1,2,3,4]}]});
 const s=run(lab),plain=run(null),b=s.blues[0],e=s.events.find(e=>e.kind==='switch'),p=plain.events.find(e=>e.kind==='switch');
 assert.equal(s.switchNotes[0].status,'made');assert(e.time>b.left&&(b.back===undefined||e.time<b.back),'while he is off');
 assert.deepEqual(e.switch.players.map(x=>`${x.id} ${x.role} ${x.lane}`),p.switch.players.map(x=>`${x.id} ${x.role} ${x.lane}`),'the same places as with five');
});
test('a keeper\'s blue: he stays, the forward-most man serves it',()=>{
 const gk=slot(0,0),r=play({seconds:40,force:[{side:0,player:gk,at:10}]}),b=r.blues[0];
 assert.equal(b.player,`0:${gk}`);assert(b.serves&&b.serves!==b.player);
 const top=Math.max(...men(r,r.frames[0]).filter(p=>p.side===0&&p.role!=='GK').map(p=>forwardRank(p.role)));
 assert.equal(forwardRank(r.players.find(p=>p.id===b.serves).role),top);
 assert(r.frames.every(f=>men(r,f).some(p=>p.id===b.player)));
 const e=r.events.find(e=>e.kind==='blue');assert.equal(e.actor,b.serves);assert.equal(e.blue.for,b.player);
});
test('half-time: the clock stops at the whistle and goes on from the second half\'s kick; he had the break too',()=>{
 const r=play({seconds:90,force:[{side:0,player:slot(0,4),at:230}]},{seconds:600}),b=r.blues[0],half=r.events.find(e=>e.kind==='half').time;
 const kick=r.events.find(e=>e.time>=half&&e.restartKind==='kickoff'&&e.kind!=='restart').time;
 assert(b.left<half&&b.left+90>half&&b.how==='time',`the blue does not cross half-time: ${JSON.stringify({b,half})}`);
 assert(Math.abs((half-b.left)+(b.up-kick)-90)<.11,JSON.stringify({b,half,kick}));
 assert(r.frames.filter(f=>f.time>half&&f.time<b.back).every(f=>count(r,f,0)===4),'still four after the break');
});
test('an order naming the man who is off waits, and the substitute comes on in his place when he would be back',()=>{
 const out=slot(0,4),r=play({seconds:40,force:[{side:0,player:out,at:30}]},{substitutionOrders:[{id:'o',side:0,in:'r20',notBefore:31,trigger:{kind:'tired',player:out,threshold:99.9}}]});
 const b=r.blues[0],note=r.substitutionNotes[0],back=r.events.find(e=>e.kind==='blue'&&e.blue.is==='back');
 assert.equal(note.status,'made');assert.equal(note.time,b.back,'never while he is off');assert.equal(b.in,'0:r20');
 assert.equal(back.actor,'0:r20');assert.equal(back.target,`0:${out}`);
 const after=r.frames.filter(f=>f.time>b.back);assert(after.every(f=>count(r,f,0)===5&&!men(r,f).some(p=>p.id===`0:${out}`)));
});
test('"if he is booked": only once he has a card, at that stoppage; validated; never without the key',()=>{
 const f=withBench(1),order=(o={})=>({id:'b',side:0,in:'r20',trigger:{kind:'booked',player:slot(0,4)},...o});
 const ok=createSimulationRequest({kind:'match',fixture:f,substitutionOrders:[order()]}).input.substitutionOrders[0];
 assert.equal(ok.out,slot(0,4));
 for(const bad of [{out:slot(0,3)},{trigger:{kind:'booked',player:'nobody'}},{trigger:{kind:'booked'}}])assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,substitutionOrders:[order(bad)]}));
 // reckless men, so that a short match has a booked one; the order is on the first man booked
 const reckless=f=>{for(const t of f.teams)for(const p of t.squad){p.skills.defending=2;Object.assign(p.traits,{discipline:0,engagement:1,frustration:1});}};
 for(const seed of [1,6,2,3,4,5,7,8]){
  const a=runMatch({fixture:fixture(seed,reckless),durationSeconds:180,bookings:{v:1}}).result,first=a.events.find(e=>e.kind==='booking');
  if(!first||first.time>=180||r0(first)===slot(first.side,0))continue;
  const o={id:'b',side:first.side,in:`r2${first.side}`,trigger:{kind:'booked',player:r0(first)}},run=k=>runMatch({fixture:fixture(seed,reckless),durationSeconds:180,substitutionOrders:[o],...k}).result;
  const on=run({bookings:{v:1}}),off=run({});
  assert.equal(on.substitutionNotes[0].status,'made');assert.equal(on.substitutionNotes[0].time,first.time);
  assert.match(on.events.find(e=>e.kind==='substitution').text,/a primit cartonaș/);
  assert.equal(off.substitutionNotes[0].status,'waiting');
  return;
 }
 assert.fail('nobody was booked in eight short matches');
});
const r0=e=>e.actor.slice(2);
