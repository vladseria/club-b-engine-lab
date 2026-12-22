import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,withBench} from './constructed-scenes.mjs';
import {runMatch,createSimulationRequest} from '../dist/index.js';
import {Cards,POWERS,validateCards,offsideMen,strikerOf,youngestTwo,campSpots,campArc,scoreHolds,CAMP_DEPTH,CAMP_RADIUS} from '../dist/practice-cards.js';
import {PlayerStates,STATE_EFFECTS} from '../dist/practice-states.js';
import {STEP} from '../dist/movement.js';
import {assignZones,rebalance,HOME,AWAY} from '../dist/practice-split.js';

// Cards in friendlies (practice-cards.ts; deliverables/ballers-friendlies/CARDS-ENGINE.md). The match-free tests guard the
// printed rules and the pure reads; the match tests (one short match each, played on the public lab, never on the laptop:
// CARDS_MATCHES=1) guard parity and that every power fires without breaking a match. What each card does to the football
// is the lab screen's job (evidence/2026-12-22-cards-first-set).
const MATCHES=process.env.CARDS_MATCHES==='1';
const SEED=13009;
const clock=(o)=>({time:0,shown:0,secondHalf:false,duration:900,score:[0,0],players:[],...o});

test('the printed rules: when each card is due',()=>{
 // If this fails: a card fires at the wrong moment, score or minute (POWERS is the printed card).
 const book=c=>new Cards(validateCards(c));
 const one=(power,side=0)=>book([{id:'c',side,power}]);
 // Ten Out of Ten: losing, from 7:30, second half only, in live play
 assert(!one('ten-out-of-ten').due(0,'live',clock({shown:460,secondHalf:true,score:[0,0]})));
 assert(one('ten-out-of-ten').due(0,'live',clock({shown:460,secondHalf:true,score:[0,1]})));
 assert(!one('ten-out-of-ten').due(0,'live',clock({shown:455,secondHalf:false,score:[0,1]})),'never in the first half\'s last attack');
 assert(!one('ten-out-of-ten').due(0,'interval',clock({shown:460,secondHalf:true,score:[0,1]})),'only at its own moment');
 // Shut the Shop: unless losing, from 13:00; The Tunnel: unless ahead, at the interval
 assert(one('shut-the-shop',1).due(0,'live',clock({shown:780,secondHalf:true,score:[1,1]})));
 assert(!one('shut-the-shop',1).due(0,'live',clock({shown:780,secondHalf:true,score:[2,1]})));
 assert(one('the-tunnel').due(0,'interval',clock({score:[0,0]})));assert(!one('the-tunnel').due(0,'interval',clock({score:[1,0]})));
 // the override (tests, demos, the lab): the change of plan's words
 const forced=book([{id:'c',side:0,power:'fly-keeper',trigger:{kind:'always'},notBefore:30}]);
 assert(forced.due(0,'live',clock({shown:30})));assert(!forced.due(0,'live',clock({shown:29})));
 // fires once, unless it repeats (Trojan Corner: every corner of theirs)
 const b=one('no-whistle');b.fire(0,500,null);assert(!b.due(0,'live',clock({shown:520,secondHalf:true})));
 const t=one('trojan-corner');t.fire(0,200,null);t.fire(0,400,null);
 assert(t.due(0,'corner',clock({shown:500})));assert.deepEqual(t.records[0].times,[200,400]);
 for(const [s,d,want] of [['any',-3,true],['losing',-1,true],['losing',0,false],['winning',1,true],['not-losing',0,true],['not-ahead',1,false]])assert.equal(scoreHolds(s,d),want,`${s} ${d}`);
});

test('card input: {id, side, power}, at most one a side, refused where it does not belong',()=>{
 assert.deepEqual(validateCards([{id:'a',side:1,power:'not-over'}]),[{id:'a',side:1,power:'not-over'}]);
 for(const bad of [[{id:'a',side:0,power:'nope'}],[{id:'a',side:0,power:'not-over'},{id:'b',side:0,power:'the-line'}],[{id:'a',side:2,power:'the-line'}],[{id:'a',side:0,power:'the-line',trigger:{kind:'tired'}}]])
  assert.throws(()=>validateCards(bad));
 const f=withBench(SEED);
 // cards play with a mode; never in training or with coaching
 for(const mode of ['jar','survival'])assert.equal(createSimulationRequest({kind:'match',fixture:f,mode,cards:[{id:'a',side:0,power:'no-whistle'}]}).input.cards.length,1);
 assert.throws(()=>createSimulationRequest({kind:'training',fixture:f,setup:{},cards:[{id:'a',side:0,power:'no-whistle'}]}),/matches|setup/);
 assert(!('cards' in createSimulationRequest({kind:'match',fixture:f,cards:[]}).input),'an empty list is no key');
});

test('the pure reads: the offside line, the striker, the youngest, the camp',()=>{
 // side 0 attacks x = 48. Their back: keeper at 47, a defender at 40: the line is 40 (the second-last), the ball at 30
 const men=[{id:'0:a',side:0,x:42},{id:'0:b',side:0,x:40.2},{id:'0:c',side:0,x:20},{id:'1:k',side:1,x:47},{id:'1:d',side:1,x:40}];
 assert.deepEqual(offsideMen(men,0,{x:30}),['0:a'],'beyond the second-last defender and the ball; level (0.2 m) is onside');
 assert.deepEqual(offsideMen(men,0,{x:43}),[],'never ahead of the ball');
 assert.deepEqual(offsideMen([{id:'0:a',side:0,x:22},{id:'1:d',side:1,x:20},{id:'1:k',side:1,x:47}],0,{x:10}),[],'never in his own half');
 const sk={passing:5,control:5,finishing:5,defending:5,pace:5,strength:5,stamina:5,reading:5,aerial:5,setPieces:5,keeping:5};
 const side=[{id:'0:g',side:0,role:'GK',number:1,x:2,skills:sk},{id:'0:c',side:0,role:'CB',number:2,x:30,skills:sk},{id:'0:w',side:0,role:'W',number:3,x:25,skills:{...sk,passing:2}},{id:'0:s',side:0,role:'ST',number:5,x:20,skills:sk}];
 assert.equal(strikerOf(side,0).id,'0:s','the most forward role, wherever he stands');
 assert.deepEqual(youngestTwo(side,0,id=>({c:19,s:31,w:24})[id]).map(p=>p.id),['0:c','0:w']);
 assert.deepEqual(youngestTwo(side,0,()=>undefined).map(p=>p.id)[0],'0:w','no ages: the lowest skill total first');
 const spots=campSpots([{id:'a',y:5},{id:'b',y:-5},{id:'c',y:0},{id:'d',y:1}],1);
 assert.deepEqual([...spots.keys()],['b','c','d','a'],'in the order they stand across, so nobody crosses');
 assert([...spots.values()].every(s=>Math.abs(s.x-(48-CAMP_DEPTH))<1e-9),'shoulder to shoulder, in front of his own goal');
 // the wall (tuning round): on an arc round side 0's goal, facing the ball, shoulder to shoulder, nobody crossing
 const wall=campArc([{id:'a',x:6,y:3},{id:'b',x:6,y:-3},{id:'c',x:7,y:0},{id:'d',x:5,y:1}],0,{x:20,y:8});
 assert([...wall.values()].every(s=>Math.abs(Math.hypot(s.x,s.y)-CAMP_RADIUS)<1e-6),'all at the box edge, round the goal');
 const mid=[...wall.values()].reduce((m,s)=>({x:m.x+s.x/4,y:m.y+s.y/4}),{x:0,y:0});
 assert(Math.abs(Math.atan2(mid.y,mid.x)-Math.atan2(8,20))<.05,'centred on the line from the goal to the ball');
 assert.deepEqual([...wall.keys()],['b','c','d','a'],'in the order they stand round the goal');
});

test('player states: set to 10 never lowers, legs of a faster man, tireless; a window can end early',()=>{
 const skills={passing:6,control:6,finishing:11,defending:4,pace:6,strength:6,stamina:6,reading:6,aerial:6,setPieces:6,keeping:2};
 const p={id:'0:s',name:'S',side:0,skills:{...skills},traits:{risk:.5,dribble:.5,runs:.5,comesShort:.5,engagement:.4,discipline:.5}};
 const book=new PlayerStates();book.begin(p,'perfect',0,10);book.tick(0,()=>true);
 assert.equal(p.skills.passing,10);assert.equal(p.skills.finishing,11,'an 11 stays an 11');assert.equal(p.traits.engagement,.4,'habits are his own');
 assert(p.form.tireless&&p.form.top>1.15&&p.form.top<1.25,`a pace-10 man's legs (${p.form.top.toFixed(3)})`);
 // injured and perfect: the injury's multipliers, then the 10s
 book.begin(p,'injured',1);book.tick(1,()=>true);assert.equal(p.skills.strength,10);assert(p.form.top<1,'his legs are still hurt');
 book.cut('0:s','perfect',2);book.tick(2,()=>true);assert.equal(p.skills.passing,6*1*.9,'perfect ended early; injured holds');
 const q={id:'1:h',name:'H',side:1,skills:{...skills},traits:{risk:.5,dribble:.5,runs:.5,comesShort:.5,engagement:.2,discipline:.5}};
 book.begin(q,'hard',3);book.tick(3,()=>true);assert.equal(q.traits.engagement,1);
 assert(Object.keys(STATE_EFFECTS).every(k=>STATE_EFFECTS[k].begins('X').startsWith('X')));
 for(const [k,power] of Object.entries(POWERS))assert(!power.state||STATE_EFFECTS[power.state],`${k}: its state exists`);
});

// ---- short matches: the public lab only (CARDS_MATCHES=1) ----
const play=(cards,extra={})=>runMatch({fixture:withBench(SEED),durationSeconds:240,...(cards?{cards}:{}),...extra}).result;

test('no key changes nothing, and a waiting card changes nothing until it fires',{skip:!MATCHES},()=>{
 // If this fails: cards reach a match without the key (league parity), or a waiting card moves the football (review M-9: the
 // full-time check moved the whistle a tick in a match that ends without a last attack; three lengths, so one is likely to).
 for(const seconds of [240,180,300]){
  const saved={due:Cards.prototype.due};Cards.prototype.due=()=>{throw Error('a card was asked without the key');};
  let plain;try{plain=play(undefined,{durationSeconds:seconds});}finally{Object.assign(Cards.prototype,saved);}
  assert(!('cards' in plain)&&!plain.events.some(e=>e.kind==='card'||e.kind==='cardMoment'));
  const waiting=play([{id:'c',side:0,power:'not-over',trigger:{kind:'margin',atLeast:20,direction:'down'}}],{durationSeconds:seconds});
  assert.deepEqual(waiting.cards,[{id:'c',side:0,power:'not-over',status:'waiting'}]);
  const {cards:_,...rest}=waiting;assert.deepEqual(rest,plain,`${seconds} s: frames, events, stats and roster all equal`);
 }
});

test('The Tunnel never takes a side\'s last outfielder: it fires, does nothing, says why, and the match plays on',{skip:!MATCHES},()=>{
 // If this fails: The Tunnel left a side with only its keeper (nobody to take its next kick-off, throw or corner: the engine
 // throws), or kept its last man in without saying so (review I-2). No bench (the plain fixture) and side 0 down to its keeper
 // and one man from the first stoppage on (a headcount leave of three for the whole match), as Survival can leave a side;
 // at the interval side 1's Tunnel, forced, finds nobody to bring on (600 s: the shortest match with a half-time, HALF_FROM).
 const r=runMatch({fixture:{...structuredClone(fixture),seed:SEED},durationSeconds:600,headcount:[{id:'h',side:0,change:'leave',count:3,trigger:{kind:'always'},seconds:900}],
  cards:[{id:'c1',side:1,power:'the-tunnel',trigger:{kind:'always'}}]}).result;
 assert(r.headcount[0].from<r.events.find(e=>e.kind==='half').time,'the premise: side 0 is its keeper and one man at the interval');
 assert.equal(r.cards[0].status,'fired');
 assert.deepEqual(r.events.filter(e=>e.kind==='cardMoment').map(e=>e.cardMoment.kind),['no-effect']);
 assert(!r.events.some(e=>e.kind==='substitution'),'nobody kept in, nobody on');
 assert(r.frames.at(-1).time>=599,'the match reached full time');
});

test('every power fires when forced, in a plain match and a mode, and the match plays on',{skip:!MATCHES},()=>{
 // If this fails: a card breaks a match (an error, a stuck restart), or never fires at its moment.
 for(const [i,power] of Object.keys(POWERS).entries()){
  const side=i%2,mode=['jar','survival',undefined][i%3];
  const r=play([{id:'c',side,power,trigger:{kind:'always'},notBefore:30}],mode?{mode}:{});
  const fired=r.cards[0].status==='fired',corner=power==='trojan-corner';
  assert(fired||corner||power==='the-man-he-will-be'||power==='the-tunnel',`${power} fired`);
  assert(r.frames.at(-1).time>=239,'the match reached full time');
  if(power==='not-over'&&fired)assert(r.played>=240+POWERS['not-over'].seconds-STEP,'Not Over plays on');
 }
});

// ---- Earthquake (practice-split.ts; evidence/2026-12-22-scissors/FINDINGS.md) ----
test('earthquake: who keeps which half (the keeper and the most defensive home, the most attacking up), and the re-form',()=>{
 // If this fails: the split's rule changed (the lab's tables were read under it), or a keeper up for another card was
 // counted as an outfielder.
 const men=[{id:'k0',side:0,role:'GK',x:3},{id:'a',side:0,role:'CB',x:30},{id:'b',side:0,role:'FB',x:10},{id:'c',side:0,role:'CM',x:20},{id:'d',side:0,role:'ST',x:22},
  {id:'k1',side:1,role:'AM',x:30},{id:'e',side:1,role:'CB',x:40},{id:'g',side:1,role:'ST',x:30},{id:'h',side:1,role:'W',x:36}];
 const keeper=p=>p.role==='GK'||p.id==='k1',zones=assignZones(men,keeper),z=id=>zones.get(id);
 assert.deepEqual(['k0','a','b','c','d'].map(z),[HOME,HOME,HOME,AWAY,AWAY],'four: the two most attacking go up, wherever they stand');
 assert.deepEqual(['k1','e','g','h'].map(z),[AWAY,AWAY,HOME,HOME],'three: two up; a keeper up front (an AM now) keeps his own half');
 // Survival: side 0 loses c and d (they scored): the more attacking of the two at home (the FB) walks up; side 1 down to
 // one man: he goes up, his keeper alone at home
 const left=men.filter(p=>!['c','d','g','h'].includes(p.id)),split={zones};
 assert.deepEqual(rebalance(split,left,keeper).sort(),['b','e']);
 assert.deepEqual(['a','b','e','k1'].map(z),[HOME,AWAY,HOME,AWAY]);
});
const halfOf=(rec,id,t)=>rec.split.moves.filter(m=>m.id===id&&m.at<=t+1e-9).at(-1)?.to??rec.split.zones[id];
/** Men past their half, frame by frame, from `from` on: how far past his line each is (a man whose zone changed is given
 * 8 s to walk; a body pushed a few centimetres over the line in a contact is not a man across it: the spike's own
 * tolerance). (The first lab run counted a man held exactly on his line, on his own side, as across it: fixed.) */
const CROSS_TOLERANCE=.05;
const crossings=(r,rec,from)=>{
 let lineup=r.frames[0].lineup??r.players.map((_,i)=>i),over=0;
 for(const f of r.frames){if(f.lineup)lineup=f.lineup;if(f.time<from)continue;
  f.players.forEach((q,k)=>{const p=r.players[lineup[k]],z=halfOf(rec,p.id,f.time);if(z===undefined||rec.split.moves.some(m=>m.id===p.id&&f.time<m.at+8))return;
   const past=(z===0)===(p.side===0)?q.x-24:24-q.x;if(past>CROSS_TOLERANCE)over++;});}
 return over;
};

test('earthquake: at its second, nothing before it changes, nobody crosses after it, and no restart waits on the split',{skip:!MATCHES},()=>{
 // If this fails: the card leaks into play before it fires, a man crosses the split, or a restart waited for a man the split
 // held (the safety net's `held`).
 const cards=[{id:'q',side:1,power:'earthquake',notBefore:60}],r=play(cards,{durationSeconds:150}),[rec]=r.cards,base=play(undefined,{durationSeconds:150});
 assert.equal(rec.status,'fired');assert(Math.abs(rec.from-60)<=STEP+1e-9,`fired at 60 s (${rec.from})`);
 const before=x=>x.time<rec.from-1e-9;
 assert.deepEqual(r.frames.filter(before),base.frames.filter(before));assert.deepEqual(r.events.filter(before),base.events.filter(before));
 const at=r.events.filter(e=>Math.abs(e.time-rec.from)<1e-9);
 assert.deepEqual(at.filter(e=>e.kind==='card'||e.kind==='cardMoment').map(e=>e.kind==='card'?`card ${e.card.on}`:e.cardMoment.kind),['card true','quake']);
 assert.equal(Object.values(rec.split.zones).filter(z=>z===1).length,4,'two up on each side');
 assert.equal(crossings(r,rec,rec.from+8),0,'no man past his half from 8 s after the quake');
 assert(r.events.some(e=>e.time>rec.from&&e.kind==='pass'),'and the ball still moves');
 assert.equal(rec.split.held,undefined,'no restart let go by the safety net');
});

test('earthquake meets Fly Keeper or Trojan Corner: the quake wins, the keeper up stays in his half, nothing breaks',{skip:!MATCHES},()=>{
 // If this fails: two cards at once broke a match, or a keeper up front for another card crossed the split.
 for(const [other,mode] of [['fly-keeper','survival'],['trojan-corner',undefined]]){
  const r=play([{id:'q',side:0,power:'earthquake',notBefore:30},{id:'o',side:1,power:other,trigger:{kind:'always'},notBefore:30}],mode?{mode}:{}),rec=r.cards[0];
  assert.equal(rec.status,'fired');assert(r.frames.at(-1).time>=239,`${other}: the match reached full time`);
  assert.equal(crossings(r,rec,rec.from+8),0,`${other}: nobody past his half, the keepers included`);
 }
});
