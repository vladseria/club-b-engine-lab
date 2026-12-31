// Earned traits (practice-earned.ts): how the points are shared out, when each trait holds, and what it does beside a card, a star's own
// trait or an injury. No match but the last tests, which play short ones on the lab (CARDS_MATCHES=1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {practicePlayers} from '../dist/practice.js';
import {createSimulationRequest,runMatch} from '../dist/index.js';
import {E,EARNED,SKILL_ORDER,Earned,alwaysSkills,earnedBody,setEarnedLab,validateEarned,weakestTwo,whileSkills,withAlways,withPoints} from '../dist/practice-earned.js';
import {PlayerStates} from '../dist/practice-states.js';
import {keeperReach} from '../dist/practice-football.js';
import {shootoutMen} from '../dist/practice-shootout.js';
import {T3,T4,keeperGift,overBoost} from '../dist/practice-star.js';
import {WORLD} from '../dist/world.js';
import {withBench} from './constructed-scenes.mjs';

const S=(o={})=>({passing:5,control:5,finishing:5,defending:5,pace:5,strength:5,stamina:5,reading:5,aerial:5,setPieces:5,keeping:1,...o});
const diff=(a,b)=>Object.fromEntries(Object.keys(b).filter(k=>a[k]!==b[k]).map(k=>[k,b[k]]));
const t=(id,strength)=>({id,strength}),got=(s,pos,...traits)=>diff(s,withPoints(s,pos,traits));
const total=s=>Object.values(s).reduce((a,b)=>a+b,0);

test('every position names every skill once, keeping only the keeper\'s',()=>{
 const all=Object.keys(S()).sort();
 for(const [pos,order] of Object.entries(SKILL_ORDER))assert.deepEqual([...order].sort(),pos==='GK'?all:all.filter(k=>k!=='keeping'),pos);
});
test('e3: reading and passing; what is over goes to control, then on',()=>{
 assert.deepEqual(got(S({reading:5,passing:5}),'W',t('e3',2)),{reading:8,passing:7});
 assert.deepEqual(got(S({reading:6,passing:7}),'CM',t('e3',1)),{reading:8,passing:8});
 assert.deepEqual(got(S({reading:9,passing:9,control:6}),'CM',t('e3',3)),{reading:10,passing:10,control:10,stamina:6});
 assert.deepEqual(got(S({reading:9,passing:10,control:9}),'CB',t('e3',3)),{reading:10,control:10,defending:5+5},'then his position\'s own order');
});
test('e4: defending, then strength, then aerial',()=>{
 assert.deepEqual(got(S({defending:2}),'ST',t('e4',3)),{defending:6});
 assert.deepEqual(got(S({defending:9,strength:9,aerial:4}),'CB',t('e4',3)),{defending:10,strength:10,aerial:6});
});
test('e8: strength and defending; what is over goes to aerial, then stamina',()=>{
 assert.deepEqual(got(S(),'CM',t('e8',2)),{strength:7,defending:7});
 assert.deepEqual(got(S({strength:9,defending:8,aerial:9}),'CB',t('e8',3)),{strength:10,defending:10,aerial:10,stamina:7});
});
test('e7 and e9: the two weakest of the first four; 9, 10 or past 10 gives way to the next',()=>{
 assert.deepEqual(got(S({pace:7,control:3,finishing:8,passing:4}),'W',t('e7',2)),{control:6,passing:7});
 assert.deepEqual(got(S({finishing:9,control:4,pace:7,strength:9}),'ST',t('e9',2)),{control:7,pace:10});
 assert.deepEqual(got(S({finishing:9,control:4,pace:8,strength:9,aerial:6}),'ST',t('e9',2)),{control:7,aerial:9},'8 and 3 more would pass 10');
 assert.deepEqual(weakestTwo(S({defending:6,aerial:6,strength:6,reading:6}),'CB',2),['defending','aerial'],'a tie: his position\'s order');
 assert.deepEqual(weakestTwo(S({keeping:8,reading:7,aerial:5,passing:3}),'GK',2),['passing','aerial'],'a keeper');
 assert.deepEqual(weakestTwo(S({keeping:9,reading:9,aerial:9,passing:3,pace:9,strength:4}),'GK',3),['passing','strength']);
 for(const [id,s] of [['e7',S()],['e9',S({control:9,passing:9})]])assert.deepEqual(diff(s,alwaysSkills(s,'CM',[t(id,1)])),id==='e7'?{passing:7,reading:7}:{},'only e7 is always his');
});
test('e10: each point to whichever of the three is lowest then',()=>{
 assert.deepEqual(got(S({finishing:6,control:8,pace:8}),'ST',t('e10',1)),{finishing:8});
 assert.deepEqual(got(S({finishing:6,control:6,pace:6}),'W',t('e10',2)),{finishing:8,control:7,pace:7});
 assert.deepEqual(got(S({finishing:10,control:10,pace:9}),'ST',t('e10',3)),{pace:10,strength:10},'full: his position\'s order');
});
test('e1: control at the third strength only',()=>{
 assert.deepEqual(got(S(),'W',t('e1',1)),{});assert.deepEqual(got(S(),'W',t('e1',3)),{control:7});assert.deepEqual(got(S({control:9}),'W',t('e1',3)),{control:10,pace:6});
});
test('no point is lost, nothing passes 10, his own skills are untouched, and the order they are listed in changes nothing',()=>{
 const points={e1:n=>E.e1.control[n],e3:n=>E.e3.reading[n]+E.e3.passing[n],e4:n=>E.e4.defending[n],e7:n=>2*E.e7.points[n],e8:n=>2*E.e8.points[n],e9:n=>2*E.e9.points[n],e10:n=>E.e10.points[n]};
 let seed=7;const roll=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n;
 for(let i=0;i<4000;i++){
  const s=S();for(const k of Object.keys(s))s[k]=1+roll(10);const kept={...s},pos=Object.keys(SKILL_ORDER)[roll(8)],id=Object.keys(points)[roll(7)],n=roll(3);
  const w=withPoints(s,pos,[t(id,n+1)]),room=SKILL_ORDER[pos].reduce((a,k)=>a+10-s[k],0);
  assert.deepEqual(s,kept);assert(Object.values(w).every(v=>v<=10));assert(Object.keys(w).every(k=>w[k]>=s[k]));
  assert.equal(total(w)-total(s),Math.min(room,points[id](n)),`${id} ${n+1} ${pos} ${JSON.stringify(s)}`);
  const two=[t('e9',1+roll(3)),t('e3',1+roll(3)),t('e8',1)];assert.deepEqual(withPoints(s,pos,two),withPoints(s,pos,[...two].reverse()));
 }
});
test('always and for a while: the first are in his skills, a note counts from there',()=>{
 const s=S({finishing:3,control:3,pace:9,strength:9}),his=[t('e7',1),t('e9',1)];
 assert.deepEqual(diff(s,alwaysSkills(s,'ST',his)),{finishing:5,control:5});assert.deepEqual(diff(s,whileSkills(s,'ST',his,'e9')),{finishing:7,control:7});
});

const men=()=>practicePlayers(withBench(5)),fixture=()=>withBench(5);
test('the input: what is refused',()=>{
 const f=fixture(),id=f.teams[0].lineup[4],ok={men:[{side:0,player:id,traits:[t('e9',2),t('e2',1)]}],scorer:['sold-last-week',null]};
 assert.deepEqual(validateEarned(ok,f),{men:[{side:0,player:id,traits:[t('e2',1),t('e9',2)]}],scorer:[['sold-last-week'],null]});
 assert.deepEqual(validateEarned({men:ok.men,scorer:[['a','b'],[]]},f).scorer,[['a','b'],null]);
 for(const bad of [null,[],{men:[{side:0,player:'nobody',traits:[t('e1',1)]}]},{men:[{side:0,player:id,traits:[]}]},{men:[{side:0,player:id,traits:[t('e11',1)]}]},{men:[{side:0,player:id,traits:[t('e1',4)]}]},{men:[{side:0,player:id,traits:[t('e1',1),t('e1',2)]}]},{men:[ok.men[0],ok.men[0]]},{...ok,scorer:['a']},{...ok,scorer:[[1],null]},{...ok,scorer:[{},null]}])assert.throws(()=>validateEarned(bad,f),undefined,JSON.stringify(bad));
 assert(!('earned' in createSimulationRequest({kind:'match',fixture:f}).input));assert(!('earned' in createSimulationRequest({kind:'match',fixture:f,earned:{men:[]}}).input));
 assert.deepEqual(createSimulationRequest({kind:'match',fixture:f,earned:ok,stars:[{side:0,player:id,trait:'t4'}]}).input.stars.length,1,'a star may have some too');
});
test('the squad the match is made from has the points a man always has; nobody else\'s changes',()=>{
 const f=fixture(),p=f.teams[0].squad.find(q=>q.id===f.teams[0].lineup[4]),out=withAlways(f.teams,{men:[{side:0,player:p.id,traits:[t('e4',1),t('e9',3)]}]});
 assert.equal(out[1],f.teams[1]);for(const q of out[0].squad)assert.deepEqual(q,q.id===p.id?{...p,skills:withPoints(p.skills,p.roles[0],[t('e4',1)])}:f.teams[0].squad.find(x=>x.id===q.id));
});

// ---- when they hold: a book fed by hand
const pitch=[...['k','a','b','c','d'].map((n,i)=>({id:`0:${n}`,side:0,role:i?'W':'GK'})),...['k','v','w','x','y'].map((n,i)=>({id:`1:${n}`,side:1,role:i?'W':'GK'}))];
const teams=[{lineup:['k','a','b','c','d']},{lineup:['k','v','w','x','y']}];
const book=(player,id,strength,scorer)=>{const b=new Earned({men:[{side:0,player,traits:[t(id,strength)]}],...(scorer?{scorer}:{})},teams,900);
 return (time,score=[0,0],on=pitch,shown=time)=>{b.see(on,time,score);const p=on.find(q=>q.id===`0:${player}`);return !!p&&b.holds(p,t(id,strength),on,time,shown,score);};};
const swap=(out,inn)=>pitch.map(p=>p.id===`0:${out}`?{...p,id:`0:${inn}`}:p);
test('e1: only a man who comes from the bench, to the end',()=>{
 const starter=book('a','e1',1);assert.equal(starter(10),false);assert.equal(starter(899),false);
 const sub=book('s','e1',1),on=swap('a','s');assert.equal(sub(500),false);assert.equal(sub(500,[0,0],on),true);assert.equal(sub(905,[3,0],on),true);
});
test('e2: the last minutes by the clock the match shows, a man who comes on late too',()=>{
 const h=book('a','e2',2);assert.equal(h(599.9),false);assert.equal(h(600),true);assert.equal(h(640,[0,0],pitch,595),false,'the first half ran over: the clock counts');assert.equal(h(903),true);
 assert.equal(book('s','e2',1)(860,[0,0],swap('a','s')),true);
});
test('e5: the keeper, for minutes after a goal against; another starts the time again',()=>{
 const h=book('k','e5',1);assert.equal(h(100),false);assert.equal(h(101,[1,0]),false,'ours');assert.equal(h(110,[1,1]),true);assert.equal(h(229,[1,1]),true);assert.equal(h(230,[1,1]),false);
 assert.equal(h(300,[1,2]),true);assert.equal(h(400,[1,3]),true);assert.equal(h(519,[1,3]),true);assert.equal(h(520,[1,3]),false);
 const late=book('s','e5',3),on=swap('k','s');assert.equal(late(50,[0,1]),false);assert.equal(late(60,[0,1],on),false,'the goal was not his');assert.equal(late(70,[0,2],on),true);
 assert.equal(book('a','e5',3)(50,[0,1]),false,'nobody but a keeper');
});
test('e6: the first minutes, a starter only',()=>{const h=book('a','e6',2);assert.equal(h(0),true);assert.equal(h(239.9),true);assert.equal(h(240),false);assert.equal(book('s','e6',3)(60,[0,0],swap('a','s')),false);});
test('e8: behind, until level, every time',()=>{const h=book('a','e8',1);assert.deepEqual([[0,0],[0,1],[0,2],[1,2],[2,2],[2,3],[3,3],[4,3]].map((s,i)=>h(i,s)),[false,true,true,true,false,true,false,false]);});
test('e9: from two behind until level, a man who comes on then too; again when two behind again',()=>{
 const h=book('a','e9',1);assert.deepEqual([[0,1],[0,2],[1,2],[2,2],[2,3],[2,4],[3,4],[4,4],[5,4]].map((s,i)=>h(i,s)),[false,true,true,false,false,true,true,false,false]);
 const s=book('s','e9',1);s(1,[0,2]);assert.equal(s(2,[1,2],swap('a','s')),true);
});
test('e10: whenever the top scorer is not on the pitch; never himself, never when nobody is named',()=>{
 const h=book('a','e10',1,['d',null]);assert.equal(h(1),false);assert.equal(h(2,[0,0],swap('d','s')),true);assert.equal(h(3),false,'back on');
 assert.equal(book('a','e10',1,['sold',null])(0),true);assert.equal(book('a','e10',1,['a',null])(0),false);assert.equal(book('a','e10',1)(0),false);
 // best first: he waits for the first who isn't himself
 const first=book('a','e10',1,[['a','d'],null]);assert.equal(first(0),false);assert.equal(first(1,[0,0],swap('d','s')),true);assert.equal(first(2,[0,0],swap('b','s')),false);
 const second=book('a','e10',1,[['d','b'],null]);assert.equal(second(0,[0,0],swap('b','s')),false,'only the best counts');assert.equal(second(1,[0,0],swap('d','s')),true);
assert.equal(book('a','e10',1,[null,'v'])(0),false,'theirs is not ours');
});

// ---- what a man is while they hold
const body=(o={})=>{const p=men()[4];p.skills=S(o);p.roles=['ST'];return p;};
const under=(p,...list)=>{const s=new PlayerStates();for(const [id,strength] of list)s.begin(p,id,0,undefined,strength);s.tick(0,()=>true);return s;};
const top=v=>WORLD.motion.legs.paceBase.v+v*WORLD.motion.legs.pacePer.v,near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} ${b}`);
test('points work at once and are gone with the state; pace brings its legs; two traits\' points add up',()=>{
 const p=body({finishing:4,control:4,pace:4}),own=p.skills,s=under(p,['e10',2],['e8',1]);
 assert.deepEqual(diff(own,p.skills),{finishing:6,control:5,pace:5,strength:6,defending:6});near(p.form.top,top(5)/top(4));
 s.cut(p.id,'e10',1);s.cut(p.id,'e8',1);s.tick(1,()=>true);assert.equal(p.skills,own);assert.equal(p.form,undefined);
 assert.deepEqual(s.records.map(r=>[r.id,r.strength,r.from,r.until]),[['e10',2,0,1],['e8',1,0,1]]);
});
test('of two that quicken him the stronger counts; different kinds add up',()=>{
 const p=body();under(p,['e1',3],['e2',1]);near(p.form.top,1.25);near(p.form.acceleration,1.25);assert.equal(p.form.tireless,true);assert.equal(p.skills.control,7);
 const q=body();under(q,['e6',1]);near(q.form.top,1);near(q.form.acceleration,1.25);
 const r=body({finishing:9,control:9,pace:5});under(r,['e2',1],['e10',2]);near(r.form.top,1.25*top(9)/top(5));
 for(const id of ['e8','e9'])for(const s of [1,2,3])assert.deepEqual(earnedBody([t(id,s)]),{top:1.1,acceleration:1.1,tireless:true});
 assert.deepEqual(earnedBody([t('e10',3)]),{top:1,acceleration:1,tireless:false});
 const two=body();under(two,['e8',1],['e9',1]);near(two.form.top,1.1*top(two.skills.pace)/top(5));
});
test('with a star\'s own trait: skills on top of the points, never two quickenings',()=>{
 const p=body();under(p,['t10'],['e8',2]);near(p.skills.strength,7*1.25);near(p.form.top,1.1);
 const q=body();under(q,['t10'],['e2',1]);near(q.form.top,1.25);near(q.form.strike,1.08);
 assert.equal(overBoost(T4.top,undefined),T4.top);assert.equal(overBoost(T4.top,1.25),1);near(overBoost(T4.acceleration,1.25)*1.25,T4.acceleration);
});
test('with a card: ten stays ten, and its legs are not quickened further unless he is quicker by himself',()=>{
 const p=body({pace:4});under(p,['perfect'],['e9',3],['e10',3]);assert(Object.values(p.skills).every(v=>v===10));near(p.form.top,top(10)/top(4));
 const q=body({pace:4});under(q,['perfect'],['e2',1]);near(q.form.top,top(10)/top(4));
 const r=body({pace:9});under(r,['perfect'],['e2',1]);near(r.form.top,1.25);
});
test('hurt and playing on: slowed as anyone is, points and all',()=>{
 const p=body();under(p,['injured'],['e2',1],['e8',1]);near(p.form.top,.55*1.25);near(p.skills.strength,6*.6);assert.equal(p.form.reach,.75);
});
test('e5: his hands are there sooner and further, less than a star\'s; a star keeps his own',()=>{
 const k=men()[0],s=under(k,['e5',1]);assert.deepEqual({...k.form.gift},{react:E.e5.react,reach:E.e5.reach,dive:E.e5.dive});
 for(const f of ['react','reach','dive'])assert(E.e5[f]<T3[f]);
 const plain={...k,form:undefined};for(const age of [.1,.3,.6]){const mine=keeperReach(k,age);assert(mine>keeperReach(plain,age));assert(mine<keeperReach({...plain,star:'t3'},age));}
 assert.equal(keeperGift({...k,star:'t3'}),T3);s.cut(k.id,'e5',1);s.tick(1,()=>true);assert.equal(keeperGift(k).reach,0);
});
test('a keeper\'s pace points give a keeper\'s legs',()=>{const k=men()[0],L=WORLD.motion.legs;k.roles=['GK'];k.skills=S({keeping:9,reading:9,aerial:9,passing:9,pace:4,strength:4});under(k,['e9',2]);near(k.form.top,(L.keeperPaceBase.v+7*L.keeperPacePer.v)/(L.keeperPaceBase.v+4*L.keeperPacePer.v));});
test('a shootout: what still holds at the whistle holds there, what has ended doesn\'t',()=>{
 const players=men(),p=players[4];p.skills=S({finishing:6,control:8,pace:8});p.roles=['ST'];
 const of=states=>shootoutMen({players,frames:[{players:players.map(()=>({x:24,y:0,angle:0,energy:60}))}],states}).find(m=>m.id===p.id),row={player:p.id,side:0,id:'e10',from:700,strength:2};
 assert.deepEqual(diff(p.skills,of([row]).skills),{finishing:9,control:9});assert.deepEqual(of([{...row,until:800}]).skills,p.skills);assert.equal(p.skills.finishing,6);
 const k=players[0];assert(shootoutMen({players,frames:[{players:players.map(()=>({x:24,y:0,angle:0,energy:60}))}],states:[{player:k.id,side:0,id:'e5',from:880,strength:1}]}).find(m=>m.id===k.id).form.gift.reach>0);
});
test('the lab\'s other sizes are put back',()=>{const back=setEarnedLab({e2:{faster:1.5}});assert.equal(E.e2.faster,1.5);back();assert.equal(E.e2.faster,1.25);assert.throws(()=>setEarnedLab({e2:{slower:1}}));});

const lab={skip:!process.env.CARDS_MATCHES&&'plays a match: CARDS_MATCHES=1'};
test('in a match: every state begins and ends when its rule says, each an event at its own second, and not before',lab,()=>{
 const f=fixture(),all=[1,3,2,1,2,3,1,2,3,1],mans=[0,1].flatMap(side=>f.teams[side].squad.map((p,i)=>({side,player:p.id,traits:EARNED.map((id,k)=>t(id,all[(k+i)%10]))})));
 const scorer=[f.teams[0].lineup[4],f.teams[1].lineup[4]];
 const orders=[0,1].map(side=>({id:`o${side}`,side,in:f.teams[side].squad.find(p=>!f.teams[side].lineup.includes(p.id)&&!p.roles.includes('GK')).id,trigger:{kind:'tired',player:scorer[side],threshold:97}}));
 const run=()=>runMatch({fixture:f,durationSeconds:900,earned:{men:mans,scorer},injuries:{on:true,salt:3},bookings:{v:1},substitutionOrders:orders,stars:[{side:0,player:f.teams[0].lineup[2],trait:'t4'}]}).result;
 const r=run(),strength=(pid,id)=>{const [side,p]=[Number(pid[0]),pid.slice(2)];return mans.find(m=>m.side===side&&m.player===p).traits.find(x=>x.id===id).strength;};
 const seen=new Set(r.states.map(s=>s.id));for(const id of ['e1','e2','e5','e6','e10'])assert(seen.has(id),id);for(const id of ['e3','e4','e7'])assert(!seen.has(id));
 for(const s of r.states)if(EARNED.includes(s.id)){
  assert.equal(s.strength,strength(s.player,s.id));
  const on=r.events.filter(e=>e.kind==='state'&&e.actor===s.player&&e.state.id===s.id&&e.time===s.from&&e.state.on);assert.equal(on.length,1);assert.equal(on[0].state.strength,s.strength);
  if(s.until!==undefined)assert(r.events.some(e=>e.kind==='state'&&e.actor===s.player&&e.state.id===s.id&&e.time===s.until&&!e.state.on));
 }
 const goals=r.events.filter(e=>e.kind==='goal');
 for(const s of r.states){
  const side=s.side,off=r.frames.filter(x=>x.time>s.from+.21&&x.time<(s.until??Infinity)-.21);
  if(s.id==='e8')for(const x of off)assert(x.score[side]<x.score[1-side]);
  if(s.id==='e5')assert(goals.some(g=>g.side!==side&&s.from>=g.time&&s.from-g.time<.1));
  if(s.id==='e10')assert(off.every(x=>!x.players.some((_,i)=>r.players[x.lineup?x.lineup[i]:i].id===`${side}:${scorer[side]}`)));
  if(s.id==='e1')assert(!f.teams[side].lineup.includes(s.player.slice(2)));
 }
 // the points a man always has are in the roster the result carries
 for(const p of r.players){const side=p.side,q=f.teams[side].squad.find(x=>`${side}:${x.id}`===p.id),m=mans.find(x=>x.side===side&&x.player===q.id);if(f.teams[side].lineup.includes(q.id))assert.deepEqual(p.skills,alwaysSkills(q.skills,q.roles[0],m.traits));}
 assert.deepEqual(run().score,r.score,'the same input, the same match');
});
test('in a match: an empty list, or a trait that never comes to hold, changes nothing',lab,()=>{
 const f=fixture(),play=o=>{const r=runMatch({fixture:f,durationSeconds:300,...o}).result;return JSON.stringify([r.frames,r.events,r.score,r.players]);},plain=play({});
 assert.equal(play({earned:{men:[]}}),plain);assert.equal(play({earned:{men:[{side:0,player:f.teams[0].lineup[4],traits:[t('e1',3)]}]}}),plain);
 assert.notEqual(play({earned:{men:[{side:0,player:f.teams[0].lineup[4],traits:[t('e6',3)]}]}}),plain);
});
