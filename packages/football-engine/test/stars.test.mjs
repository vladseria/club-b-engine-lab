// Star traits (practice-star.ts): the key, what each trait does, and that a match without one is untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runMatch,createSimulationRequest,validateStars,STAR_TRAITS} from '../dist/index.js';
import {Stars,shadowMan,shadowSpot,shadowCut,shadowRest,setTraitLab,T8} from '../dist/practice-star.js';

const fixture=()=>JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url),'utf8'));
const f=fixture(),him=(side,slot)=>f.teams[side].lineup[slot];

test('the key: a side, a man of its squad, a trait this build has; one a man; absent or empty it is not in the input',()=>{
 const ok=[{side:0,player:him(0,1),trait:'t8'}];
 assert.deepEqual(validateStars(ok,f),ok);
 for(const bad of [null,{},[{}],[{side:2,player:him(0,1),trait:'t8'}],[{side:1,player:him(0,1),trait:'t8'}].filter(()=>him(0,1)!==him(1,1)),[{side:0,player:'nobody',trait:'t8'}],[{side:0,player:him(0,1),trait:'t99'}],[...ok,{...ok[0],trait:'t11'}]])
  if(!Array.isArray(bad)||bad.length)assert.throws(()=>validateStars(bad,f));
 assert.ok(!('stars' in createSimulationRequest({kind:'match',fixture:f,stars:[]}).input));
 assert.ok(STAR_TRAITS.every(t=>/^t\d+$/.test(t)),'ids only: this ships to every browser');
});

const man=(id,side,role,pace,x=20,y=0,o={})=>({id,side,role,x,y,vx:0,vy:0,skills:{pace,control:5,finishing:5,strength:5},traits:{dribble:.3},...o});
test('t8 takes their most dangerous outfielder, keeps him while he is on the pitch, then takes the next',()=>{
 const me=man('0:a',0,'CB',3),men=[me,man('1:g',1,'GK',10),man('1:b',1,'W',9),man('1:c',1,'ST',7),man('1:d',1,'CB',5)];
 assert.equal(shadowMan(men,0).id,'1:b');
 const s=new Stars([{side:0,player:'a',trait:'t8'}]);
 assert.equal(s.shadows(men,0).get('0:a'),'1:b');
 men[3].skills.pace=12;assert.equal(s.shadows(men,10).get('0:a'),'1:b','not a better one while he is there');
 assert.equal(s.shadows(men.filter(p=>p.id!=='1:b'),20).get('0:a'),'1:c');
 assert.deepEqual(s.records[0].clients,[{player:'1:b',from:0},{player:'1:c',from:20}]);
 assert.equal(s.shadows([{...me,role:'GK'},...men.slice(1)],30),undefined,'a keeper never');
});
test('t8 told whom to follow: him whenever he is on the pitch, his own choice until then, while he sits out and after',()=>{
 const me=man('0:a',0,'CB',3),men=[me,man('1:g',1,'GK',10),man('1:b',1,'W',9),man('1:c',1,'ST',7),man('1:d',1,'CB',5)],later=man('1:e',1,'ST',4);
 const at=(s,l,t)=>s.shadows(l,t).get('0:a'),told=mark=>new Stars([{side:0,player:'a',trait:'t8',mark}]);
 const start=told('d');assert.equal(at(start,men,0),'1:d');assert.deepEqual(start.records[0].clients,[{player:'1:d',from:0}],'from the start, and never the other first');
 assert.equal(at(start,men.filter(p=>p.id!=='1:d'),20),'1:b','gone, or sitting out a blue: he picks');
 assert.equal(at(start,men,140),'1:d','back again');assert.equal(at(start,men.filter(p=>p.id!=='1:d'),300),'1:b');
 assert.deepEqual(start.records[0].clients.map(c=>[c.player,c.from]),[['1:d',0],['1:b',20],['1:d',140],['1:b',300]]);
 const bench=told('e');assert.equal(at(bench,men,0),'1:b');assert.equal(at(bench,[...men.slice(0,4),later],400),'1:e');
 const goal=told('g');assert.equal(at(goal,men,0),'1:b','never the man in their goal');
 const never=told('z'),own=new Stars([{side:0,player:'a',trait:'t8'}]);assert.equal(at(never,men,0),at(own,men,0));
});
test('the man to follow: only for a t8, only one of theirs; without him the key is what it was',()=>{
 const t8={side:0,player:him(0,1),trait:'t8'};
 assert.deepEqual(validateStars([{...t8,mark:him(1,4)}],f),[{...t8,mark:him(1,4)}]);assert.deepEqual(Object.keys(validateStars([{...t8,mark:undefined}],f)[0]),['side','player','trait']);
 for(const bad of [{...t8,mark:'nobody'},{...t8,mark:4},{...t8,mark:null},{...t8,trait:'t11',mark:him(1,4)}])assert.throws(()=>validateStars([bad],f));
});
test('where he stands: a step off his man, never further from the pass than he is; on the line of a pass being prepared',()=>{
 const m={x:20,y:5,vx:0,vy:0},goal={x:0,y:0},ball={x:30,y:-5},spot=shadowSpot({x:20,y:4},m,ball,goal),far=v=>Math.hypot(v.x-m.x,v.y-m.y);
 assert.ok(Math.abs(far(spot)-T8.gap)<1e-9);
 const cut=shadowCut(m,ball);assert.ok(Math.abs((cut.x-m.x)*(ball.y-m.y)-(cut.y-m.y)*(ball.x-m.x))<1e-9&&far(cut)<=T8.cut+1e-9);
 const rest=shadowRest(m,goal);assert.ok(Math.hypot(rest.x,rest.y)<Math.hypot(m.x,m.y),'goal-side while his own side has it');
});
test('the lab\'s other values are put back',()=>{const was={...T8},back=setTraitLab({t8:{gap:3}});assert.equal(T8.gap,3);back();assert.deepEqual({...T8},was);});

test('in a match: t11 ends as fresh as he began and nobody else does; the same input without the key is the match without it',{skip:!process.env.CARDS_MATCHES&&'plays 3 matches: CARDS_MATCHES=1'},()=>{
 const play=stars=>runMatch({fixture:fixture(),durationSeconds:240,...(stars?{stars}:{})}).result;
 const plain=play(),empty=play([]),r=play([{side:0,player:him(0,4),trait:'t11'}]);
 assert.deepEqual(empty,plain);assert.ok(!('stars' in plain));
 const last=r.frames.at(-1).players,start=f.teams[0].squad.find(p=>p.id===him(0,4)).energy;
 assert.equal(last[4].energy,start);assert.ok([1,2,3,6,7,8,9].every(i=>last[i].energy<99));
 assert.deepEqual(r.stars,[{side:0,player:him(0,4),trait:'t11'}]);
});
test('matches only',()=>{
 const setup={};
 assert.throws(()=>createSimulationRequest({kind:'training',fixture:f,setup,stars:[{side:0,player:him(0,1),trait:'t8'}]}),/matches/);
});
