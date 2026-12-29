// Each star trait beside the same man without it (practice-star.ts). Pure reads; one short match on the lab (CARDS_MATCHES=1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {practicePlayers} from '../dist/practice.js';
import {runMatch} from '../dist/index.js';
import {assessShot,strikeShot,keeperReach,shotZone} from '../dist/practice-football.js';
import {duelChance} from '../dist/practice-challenge.js';
import {feintFoolChance} from '../dist/practice-feints.js';
import {Stars,stepIn,shotSight,T1,T2,T4} from '../dist/practice-star.js';
import {withBench} from './constructed-scenes.mjs';

const men=()=>practicePlayers(withBench(5)),plain=()=>men()[4];
const as=(p,star,o={})=>({...p,star,...o});
const half=()=>.5;

test('nobody else has one: a man without a trait has the field, undefined, from the start',()=>{
 for(const p of men()){assert('star' in p&&'ready' in p&&'form' in p);assert.equal(p.star,undefined);}
});
test('t1: he looks at goal from where nobody does, and strikes harder there; near goal he is himself',()=>{
 const p={...plain(),x:26,y:0};assert.equal(shotZone(p),false);assert.equal(shotZone(as(p,'t1',{ready:true})),true);assert.equal(shotZone(as({...p,x:20},'t1',{ready:true})),false,'not from his own half');
 const v=q=>{const s=strikeShot(q,q,{aim:{x:48,y:0},deviation:0,pressure:0},half);return Math.hypot(s.vx,s.vy);};
 assert(Math.abs(v(as(p,'t1',{ready:true}))/v(p)-T1.pace)<1e-9);const close={...p,x:41};assert.equal(v(as(close,'t1',{ready:true})),v(close));
});
test('t2: ready for one man, whoever he is; after him he is an ordinary dribbler',()=>{
 const p=plain(),d=men()[6];
 assert.equal(feintFoolChance(as(p,'t2',{ready:true}),d),T2.fool);assert.equal(feintFoolChance(as(p,'t2',{ready:false}),d),feintFoolChance(p,d));
 assert(duelChance(as(p,'t2',{ready:true}),d,1)<duelChance(p,d,1)*.3);assert.equal(duelChance(as(p,'t2',{ready:false}),d,1),duelChance(p,d,1));
});
test('t2: just past his man his shot strays a share of what it would and is meant for nearer the post; a man in the way still counts',()=>{
 const all=men(),p={...all.find(m=>m.side===0&&m.role!=='GK'),x:40,y:3},rest=all.filter(m=>m.id!==p.id&&m.role==='GK'),go=as(p,'t2',{free:true});
 const a=assessShot(p,[p,...rest]),b=assessShot(go,[go,...rest]);assert(Math.abs(b.deviation/a.deviation-T2.stray)<1e-9);assert.equal(b.quality,a.quality,'the stored chance is an ordinary man\'s');
 assert.equal(assessShot(as(p,'t2',{free:false}),[p,...rest]).deviation,a.deviation);
});
test('t3: his hands are there sooner and further',()=>{
 const k=men()[0];for(const t of [.1,.3,.6])assert(keeperReach(as(k,'t3'),t)>keeperReach(k,t));
});
test('t4: his burst lasts his first metres and is ready again once he has slowed to a jog',()=>{
 const s=new Stars([]);let d=0;while(d<T4.metres){assert.equal(s.burst('a',5,.1),1);d+=.5;}
 for(let i=0;i<8;i++)s.burst('a',5,.1);assert.equal(s.burst('a',5,.1),0);assert.equal(s.burst('a',1,.1),1);
});
test('t5: the first place on the pass he reaches before the ball; none when it is out of his range or already gone',()=>{
 const me={x:20,y:4,vx:0,vy:0,pace:5,acceleration:4},from={x:10,y:0},to={x:30,y:0};
 const at=stepIn(me,from,to,13,.3);assert(at&&at.y===0&&at.x>14&&at.x<26,JSON.stringify(at));
 assert.equal(stepIn({...me,y:12},from,to,13,.3),null);assert.equal(stepIn({...me,y:6},from,to,40,0),null);
});
test('t6: every man is easier for him, none is certain',()=>{
 const p=plain(),d=men()[6],h=as(p,'t6');assert(feintFoolChance(h,d)>feintFoolChance(p,d)&&feintFoolChance(h,d)<=.9);assert(duelChance(h,d,1)<duelChance(p,d,1));
});
test('t7: near goal he aims nearer the post and errs less; the chance stored with the shot stays anybody\'s',()=>{
 const all=men(),p={...all[4],x:42.5,y:1},k=all.find(q=>q.side===1&&q.role==='GK'),scene=q=>[q,{...k,x:46.5,y:0}],a=assessShot(p,scene(p)),b=assessShot(as(p,'t7'),scene(as(p,'t7')));
 assert(b.deviation<a.deviation*.3&&Math.abs(b.aim.y)>Math.abs(a.aim.y));
 assert.equal(shotSight(p,5,a.open,0),a.open);assert(shotSight(as(p,'t7'),5,a.open,0)>a.open);
 const far={...p,x:30};assert.equal(assessShot(as(far,'t7'),scene(far)).deviation,assessShot(far,scene(far)).deviation);
});
test('t9: he wins more of his tackles',()=>{const p=plain(),d=men()[6];assert(duelChance(p,as(d,'t9'),1)>duelChance(p,d,1)+.1);});

test('t10: in it from the goal that puts his side behind until they are level; the others never',{skip:!process.env.CARDS_MATCHES&&'plays a match: CARDS_MATCHES=1'},()=>{
 const f=withBench(5);let r,side=0;
 for(const s of [0,1]){r=runMatch({fixture:f,durationSeconds:600,stars:[{side:s,player:f.teams[s].lineup[4],trait:'t10'}]}).result;side=s;if(r.states?.length)break;}
 assert(r.states?.length,'the premise: that side goes behind at some point');
 const id=`${side}:${f.teams[side].lineup[4]}`;assert(r.states.every(x=>x.player===id&&x.id==='t10'));
 for(const x of r.frames){const behind=x.score[side]<x.score[1-side],on=r.states.some(s=>x.time>=s.from+.2&&x.time<(s.until??Infinity)-.2);if(on)assert(behind,`in it at ${x.time} though ${x.score}`);}
});
