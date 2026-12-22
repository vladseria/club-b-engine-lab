import test from 'node:test';
import assert from 'node:assert/strict';
import {withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest} from '../dist/index.js';
import {JAR_WALLS,WALLS,raiseWalls,lowerWalls,offTheGlass,wallAt,backOffWall,jarWalls} from '../dist/practice-walls.js';
import {Departures,smallSideRoles,creditedScorer,loneLean} from '../dist/practice-departures.js';
import {slotsPlaceable,applyTacticsSwitch} from '../dist/practice-switch.js';
import {forwardRank} from '../dist/practice-headcount.js';
import {shapes} from '../dist/model.js';
import {advanceFlight} from '../dist/practice-flight.js';
import {L,W,GH,HEIGHT} from '../dist/pitch.js';

// The friendly modes (practice-modes.ts, 19 Dec): Inside the Jar (glass on all four lines) and Survival (whoever scores
// leaves for good). Most of this guards the pieces without playing; two short matches (90 s each, no half-time) check
// each mode end to end. Parity of matches without the key is the lab's job (the prepared three-block run).
const SECONDS=90;
const play=(mode,seed=13009)=>runMatch({fixture:withBench(seed),durationSeconds:SECONDS,...(mode?{mode}:{})}).result;
const ball=(o)=>({x:24,y:0,z:0,vx:0,vy:0,vz:0,owner:null,mode:'loose',...o});

test('mode input: carried only when set, refused where it does not belong',()=>{
 const f=withBench(1);
 assert(!('mode' in createSimulationRequest({kind:'match',fixture:f}).input),'no key, no mode');
 assert.equal(createSimulationRequest({kind:'match',fixture:f,mode:'jar'}).input.mode,'jar');
 assert.equal(createSimulationRequest({kind:'match',fixture:f,mode:'survival'}).input.mode,'survival');
 // (22 Dec, the cards contract: cards play in every friendly mode; this used to assert a mode refused them)
 assert.equal(createSimulationRequest({kind:'match',fixture:f,mode:'jar',cards:[{id:'c',side:0,power:'the-scissors'}]}).input.cards.length,1);
 for(const extra of [{mode:'moon'},
  {mode:'survival',headcount:[{id:'h',side:0,change:'join',count:1,trigger:{kind:'always'},seconds:30}]},
  {mode:'jar',coaching:{side:0,focus:'press'}}])assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,...extra}));
 assert.throws(()=>createSimulationRequest({kind:'training',fixture:f,setup:{},mode:'jar'}),/match|setup/);
});

test('sight input: the Jar\'s vision curve, carried only when set, the Jar only, never below always',()=>{
 // If this fails: the lab's vision arms or the dev demo's &see= reach the engine wrong (20 Dec).
 const f=withBench(1);
 assert(!('sight' in createSimulationRequest({kind:'match',fixture:f,mode:'jar'}).input),'no key, no sight');
 assert.deepEqual(createSimulationRequest({kind:'match',fixture:f,mode:'jar',sight:{from:3,to:9}}).input.sight,{from:3,to:9});
 for(const extra of [{sight:{from:3,to:9}},{mode:'survival',sight:{from:3,to:9}},{mode:'jar',sight:{from:9,to:3}},{mode:'jar',sight:{from:3}},
  {mode:'jar',sight:{from:-1,to:9}},{mode:'jar',sight:{from:3,to:9,x:1}}])assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,...extra}),/sight|Sight/);
 const w=jarWalls(undefined,{from:3,to:9});assert.deepEqual({...w.sight},{from:3,to:9});assert.equal(w.keep,JAR_WALLS.keep,'the glass as it is');
 assert.equal(jarWalls(),JAR_WALLS);
});

test('glass input: the Jar\'s keep and slide, carried only when set, the Jar only, each 0.3..1',()=>{
 // If this fails: the lab's livelier-glass arms or the dev demo's &glass= reach the engine wrong (20 Dec).
 const f=withBench(1);
 assert(!('glass' in createSimulationRequest({kind:'match',fixture:f,mode:'jar'}).input),'no key, no glass');
 assert.deepEqual(createSimulationRequest({kind:'match',fixture:f,mode:'jar',glass:{keep:.75,slide:.9}}).input.glass,{keep:.75,slide:.9});
 for(const extra of [{glass:{keep:.75,slide:.85}},{mode:'survival',glass:{keep:.75,slide:.85}},{mode:'jar',glass:{keep:1.2,slide:.85}},
  {mode:'jar',glass:{keep:.75}},{mode:'jar',glass:{keep:.75,slide:.85,bounce:2}},{mode:'jar',glass:{keep:'x',slide:.85}}])
  assert.throws(()=>createSimulationRequest({kind:'match',fixture:f,...extra}),/glass|Glass/);
 assert.equal(jarWalls(),JAR_WALLS,'no glass: the Jar\'s own');
 const w=jarWalls({keep:.85,slide:.9});assert.equal(w.keep,.85);assert.equal(w.slide,.9);assert(w.touch&&w.ends);
 // a livelier glass gives more of the ball back square to it, the same share whatever its speed
 for(const v of [6,18]){const b=ball({x:20,y:W/2+.1,vx:0,vy:v});offTheGlass(b,20,W/2-.3,0,w);assert(Math.abs(Math.abs(b.vy)-.85*v)<1e-9,'85% back');}
});

test('the glass: a ball through a line comes back, the goal mouth stays open',()=>{
 // touchline: mirrored, square speed turned and cut, along speed cut
 let b=ball({x:20,y:W/2+.2,vx:4,vy:10});offTheGlass(b,19.9,W/2-.05,0,JAR_WALLS);
 assert(Math.abs(b.y-(W/2-.2))<1e-12&&b.vy===-10*JAR_WALLS.keep&&b.vx===4*JAR_WALLS.slide);
 // end line beside the post: back
 b=ball({x:-.2,y:GH+1,vx:-10,vy:0,z:.3});assert(offTheGlass(b,.1,GH+1,.3,JAR_WALLS));assert(b.x>0&&b.vx>0);
 // end line over the bar: back
 b=ball({x:L+.2,y:0,vx:12,z:HEIGHT+.5});assert(offTheGlass(b,L-.1,0,HEIGHT+.5,JAR_WALLS));assert(b.x<L&&b.vx<0);
 // end line between the posts under the bar: a goal, untouched
 b=ball({x:-.2,y:1,vx:-10,z:.5});assert(!offTheGlass(b,.1,1,.5,JAR_WALLS));assert.equal(b.x,-.2);
 // already inside a goal (a forecast running on): never pulled back onto the pitch
 b=ball({x:-1.2,y:GH+.5,vx:-3,vy:4});assert(!offTheGlass(b,-1,GH-.2,0,JAR_WALLS));
 // a line a ball was put over by play
 assert(wallAt(JAR_WALLS,{endLine:false,y:W/2},0)&&wallAt(JAR_WALLS,{endLine:true,y:GH+.3,z:0},0));
 assert(!wallAt(JAR_WALLS,{endLine:true,y:0,z:.4},.4),'the mouth is no wall');
 b=ball({x:30,y:-W/2-.4,vx:1,vy:-3});backOffWall(b,{endLine:false,x:30,y:-W/2},JAR_WALLS);
 assert(Math.abs(b.y-(-W/2+.4))<1e-12&&b.vy>0);
});

test('walls are up for one match only, and the live ball and every forecast share them',()=>{
 assert.equal(WALLS,null);
 raiseWalls(JAR_WALLS);
 try{
  assert.throws(()=>raiseWalls(JAR_WALLS),/already/);
  const b=ball({x:24,y:W/2-1,vy:15});for(let i=0;i<30;i++)advanceFlight(b);
  assert(b.vy<0&&Math.abs(b.y)<=W/2,'it came back off the touchline glass');
 }finally{lowerWalls();}
 assert.equal(WALLS,null);
 const b=ball({x:24,y:W/2-1,vy:15});for(let i=0;i<30;i++)advanceFlight(b);
 assert(b.y>W/2,'without walls the ball goes out as it always did');
});

test('Survival book: keepers stay, the last outfielder stays, a man already off stays off',()=>{
 const men=[{id:'0:gk',side:0,role:'GK'},{id:'0:a',side:0,role:'CB'},{id:'0:b',side:0,role:'ST'},{id:'1:gk',side:1,role:'GK'},{id:'1:c',side:1,role:'W'}];
 const d=new Departures(1),gone=[];
 d.ask('0:gk',0,'scored',10);d.ask('0:b',0,'scored',20);d.ask('1:c',1,'scored',30);d.ask('0:zz',0,'scored',40);
 d.settle(50,()=>men,(p)=>{gone.push(p.id);men.splice(men.indexOf(p),1);});
 assert.deepEqual(gone,['0:b']);
 assert.deepEqual(d.records.map(r=>[r.player,r.status,r.why??r.at]),[['0:gk','kept','keeper'],['0:b','gone',50],['1:c','kept','floor'],['0:zz','kept','off']]);
 // the side is now at its floor: its last outfielder never goes
 d.ask('0:a',0,'scored',60);d.settle(61,()=>men,()=>assert.fail('the last outfielder went off'));
 assert.equal(d.records.at(-1).why,'floor');
 // a scorer who stays is said too (the `stays` callback): the keeper and the last outfielder
 const said=[],d2=new Departures(1);d2.ask('0:gk',0,'scored',70);d2.ask('0:a',0,'scored',71);
 d2.settle(72,()=>men,()=>assert.fail('nobody goes'),(p,r)=>said.push([p.id,r.why]));
 assert.deepEqual(said,[['0:gk','keeper'],['0:a','floor']]);
});

test('Survival credits the goal as every screen does: the shooter of a shot on target, not the last touch',()=>{
 // If this fails: the man who leaves is not the man the goal card names (lib/ballers/incidents.ts creditGoal).
 const side=id=>id.startsWith('0:')?0:1;
 const shot=(t,actor,y=0)=>({time:t,kind:'shot',side:side(actor),actor,shot:{aim:{y}}}),goal=t=>({time:t,kind:'goal',side:0});
 const at=(evs,last)=>creditedScorer(evs,evs.length-1,0,last,side);
 assert.equal(at([shot(10,'0:st'),{time:10.4,kind:'save',side:1,actor:'1:gk'},goal(10.9)],'1:gk'),'0:st','a parry spilled in belongs to the shooter');
 assert.equal(at([shot(10,'0:st',2.49),{time:10.2,kind:'block',side:1,actor:'1:cb'},goal(10.5)],'1:cb'),'0:st','a block deflected in belongs to the shooter');
 assert.equal(at([shot(10,'0:st'),goal(10.6)],'0:w'),'0:w','a team-mate who turns it in scores it');
 assert.equal(at([shot(10,'0:st',3.2),goal(10.8)],'1:cb'),null,'a shot going wide turned in by a defender is an own goal: nobody leaves');
 assert.equal(at([shot(10,'0:st'),{time:11,kind:'receive',side:1,actor:'1:cb'},goal(12)],'1:cb'),null,'a new phase ends the shot');
 assert.equal(at([shot(10,'0:st'),goal(15.2)],'1:gk'),null,'more than 5 s: the shot no longer owns it');
 assert.equal(at([goal(3)],'0:st'),'0:st','no shot: the last touch');
 assert.equal(at([shot(10,'1:st'),goal(10.5)],'1:st'),null,'a shot by the other side owns nothing');
});

test('Survival, the lone defender by his make: a short fuse, engagement and legs chase; discipline and reading hold',()=>{
 // If this fails: a side's only outfielder no longer chooses by his own habits (the owner, 20 Dec: "case by case").
 const man=(t,s)=>({traits:{engagement:.5,discipline:.85,...t},skills:{stamina:6,reading:7,...s}});
 assert.equal(loneLean(man({},{})),0,'a typical man: neither');
 assert(loneLean(man({engagement:.8,frustration:1},{stamina:9,reading:5}))>.8,'a fiery, fit man chases');
 assert(loneLean(man({engagement:.35,discipline:.98},{reading:10,stamina:4}))<-.8,'a calculating man holds');
 assert(loneLean(man({frustration:1},{}))>0&&loneLean(man({discipline:.95},{}))<0,'each habit leans its own way');
 for(const v of [loneLean(man({engagement:2,frustration:3},{stamina:20,reading:0})),loneLean(man({engagement:-1,discipline:3},{stamina:0,reading:20}))])assert(v>=-1&&v<=1,'bounded');
});

test('Survival and the change of plan: a side of four, three or two outfielders still switches; small sides play small-side roles',()=>{
 // If this fails: a change of plan is skipped (or misplaces men) once a scorer has gone (the owner, 19 Dec: it must work in Survival).
 const order={id:'s',side:0,trigger:{kind:'always'},tactics:{formation:'2-2'},slots:[0,3,1,2,4]};
 const side=(numbers)=>numbers.map(n=>({id:`0:m${n}`,side:0,number:n,role:n===1?'GK':['CB','W','W','ST'][n-2],lane:0}));
 for(const n of [[1,2,3,4],[1,3,5],[1,4]]){
  assert(!slotsPlaceable(order,side(n)),'outside Survival, five or nothing (as today)');
  assert(slotsPlaceable(order,side(n),true),`a side of ${n.length} switches in Survival`);
 }
 assert(!slotsPlaceable(order,side([2,3]),true),'never without the keeper');
 assert(slotsPlaceable(order,side([1,2,3,4,5]),true)&&slotsPlaceable(order,side([1,2,3,4,5])),'five as today');
 // 1-2-1 -> 2-2 for a side of a keeper and two (slots 4 and 5): each man takes his own new slot
 const men=side([1,4,5]).map(p=>({...p}));const f={teams:[{tactics:{formation:'1-2-1'}},{tactics:{}}]};
 applyTacticsSwitch({...order,slots:[0,4,3,1,2]},f,men);   // 4 -> slot 1 (CB -1), 5 -> slot 2 (CB +1)
 assert.deepEqual(men.map(p=>[p.number,p.role]),[[1,'GK'],[2,'CB'],[3,'CB']]);
 // (MODES-SMARTER A) two outfielders: a holder and a forward, never a centre-back; the slots stay
 assert(smallSideRoles(men,forwardRank));
 assert.deepEqual(men.map(p=>[p.number,p.role,p.lane]),[[1,'GK',0],[2,'CM',0],[3,'ST',0]]);
 assert(!smallSideRoles(men,forwardRank),'already set: nothing changes');
 // one outfielder: a free man in the middle; three or four: their places as they are (no cover rule)
 const one=side([1,2]).map(p=>({...p}));assert(smallSideRoles(one,forwardRank));assert.deepEqual(one.map(p=>p.role),['GK','AM']);
 const three=side([1,3,4,5]).map(p=>({...p}));assert(!smallSideRoles(three,forwardRank));assert.deepEqual(three.map(p=>p.role),['GK','W','W','ST']);
});

test('Inside the Jar, a short match: nothing goes out, the ball comes back, the glass comes down after',()=>{
 // If this fails: a line still gives a throw-in, corner or goal kick, a ball ends a frame outside the glass, or the
 // walls outlive the match (every later match in the process would be played in the Jar).
 const r=play('jar');
 assert.equal(WALLS,null,'the glass is down after the match');
 assert.equal(r.mode.kind,'jar');assert(r.mode.rebounds>0,'some ball met the glass');
 assert(!r.events.some(e=>e.kind==='out'),'nothing went out');
 assert(!r.events.some(e=>['throw','corner','goalKick'].includes(e.restartKind)),'no throw-in, corner or goal kick');
 // a goal's own frame already shows the ball on the centre spot (the kick-off is set in the same tick)
 for(const f of r.frames)assert(Math.abs(f.ball.y)<=W/2+1e-9&&f.ball.x>=-1e-9&&f.ball.x<=L+1e-9,`ball outside the glass at ${f.time}`);
});

test('Survival, a short match: every scorer who may go has gone, for good, and the count is the frames\' truth',()=>{
 // If this fails: a scorer stayed on, came back, or the lineup in the frames does not follow the leaves.
 const r=play('survival',2026);
 assert.equal(r.mode.kind,'survival');
 const goals=r.events.filter(e=>e.kind==='goal'),leaves=r.events.filter(e=>e.kind==='headcount'&&e.headcount.forGood);
 // one leave asked per goal that is not an own goal, for the man the screens credit (creditedScorer), on the scoring side
 const sideOf=id=>r.players.find(p=>p.id===id)?.side;
 const credited=goals.map(g=>creditedScorer(r.events,r.events.indexOf(g),g.side,g.lastTouch,sideOf)).filter(Boolean);
 assert.deepEqual(r.mode.departures.map(d=>d.player),credited);
 assert(r.mode.departures.every(d=>sideOf(d.player)===d.side));
 for(const d of r.mode.departures.filter(d=>d.status==='gone')){
  const k=r.players.findIndex(p=>p.id===d.player);
  assert(leaves.some(e=>e.actor===d.player&&e.time===d.at));
  for(const f of r.frames.filter(f=>f.time>d.at))assert(!(f.lineup??[]).includes(k),'he never comes back');
 }
 for(const f of r.frames)assert(f.players.length===(f.lineup?.length??10));
 console.log(`survival test: ${goals.length} goals, ${r.mode.departures.map(d=>`${d.player} ${d.status}${d.why?` (${d.why})`:''}`).join(', ')||'no leave'}`);
});
