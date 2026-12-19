import test from 'node:test';
import assert from 'node:assert/strict';
import {JAR_WALLS,raiseWalls,lowerWalls} from '../dist/practice-walls.js';
import {glassPoint,unfold,bankSpeed,bankPass,selfPass,BANK_READING} from '../dist/practice-glass.js';
import {advanceFlight} from '../dist/practice-flight.js';
import {laneRisk} from '../dist/practice.js';
import {W} from '../dist/pitch.js';

// Inside the Jar, the glass plays (practice-glass.ts; MODES-SMARTER.md (a), (b)): the pieces, without a match.
const man=(id,side,x,y,o={})=>({id,side,x,y,vx:0,vy:0,angle:0,role:o.role??'W',number:o.number??3,pace:7,basePace:7,acceleration:5,energy:100,
 skills:{pace:6,strength:6,stamina:6,passing:7,control:7,reading:o.reading??8,finishing:6,defending:6,aerial:6,keeping:2,...(o.skills??{})},traits:{risk:.5,dribble:.6,runs:.5,comesShort:.5,engagement:.5,discipline:.8},duty:'hold',job:''});

test('the glass geometry: a mirror, the glass point, a kick that reaches its man off the glass',()=>{
 const e=W/2;
 const from={x:10,y:11},to={x:20,y:12},via=glassPoint(from,to,e,JAR_WALLS);
 assert.deepEqual(glassPoint(from,to,e,{...JAR_WALLS,keep:.85}),{x:10+(20-10)*4/7,y:e},'a mirror when keep = slide');
 assert.equal(via.y,e);assert(via.x>from.x&&via.x<to.x);
 // struck at the image with bankSpeed, the real ball (glass up) passes close to `to` at about the asked speed
 const {speed,flight}=bankSpeed(from,via,to,5,JAR_WALLS),img=unfold(from,via,to),len=Math.hypot(img.x-from.x,img.y-from.y);
 raiseWalls(JAR_WALLS);
 try{
  const b={x:from.x,y:from.y,z:0,vx:(img.x-from.x)/len*speed,vy:(img.y-from.y)/len*speed,vz:0,owner:null,mode:'pass'};
  let best=Infinity,at=0;for(let t=0;t<flight+1;t+=1/60){advanceFlight(b);const d=Math.hypot(b.x-to.x,b.y-to.y);if(d<best){best=d;at=Math.hypot(b.vx,b.vy);}}
  assert(best<.3,`it passes ${best.toFixed(2)} m from him`);assert(Math.abs(at-5)<1,`at ${at.toFixed(1)} m/s`);
 }finally{lowerWalls();}
});

test('the bank pass: only for a man who reads the game, only when the straight pass is risky, at most one per team-mate',()=>{
 const p=man('0:p',0,14,12),q=man('0:q',0,24,12.5),d=man('1:d',1,19,12.2,{role:'CB'}),k=man('1:k',1,47,0,{role:'GK'});
 const players=[p,q,d,k],straight={kind:'pass',target:q.id,aim:{x:24,y:12.5},score:.3,reason:'',pass:{aim:{x:24,y:12.5},speed:12,flight:1,arrivalSpeed:6,risk:.7,controlRisk:0,reachMargin:0,weight:'measured'}};
 const o=bankPass(p,q,players,straight,JAR_WALLS,laneRisk);
 assert(o,'offered');assert.equal(o.target,q.id);assert(o.bank&&o.aim.y>W/2,'struck beyond the glass');assert(o.pass.risk<straight.pass.risk);
 assert.equal(bankPass({...p,skills:{...p.skills,reading:BANK_READING-1}},q,players,straight,JAR_WALLS,laneRisk),null,'reading under 8: never');
 assert.equal(bankPass(p,q,players,{...straight,pass:{...straight.pass,risk:.1}},JAR_WALLS,laneRisk),null,'a clear straight pass: no need');
 assert.equal(bankPass(p,q,players,straight,{...JAR_WALLS,touch:false},laneRisk),null,'no glass on the touchline: never');
 assert.equal(bankPass(man('0:p',0,14,-2),man('0:q',0,24,-3),players,straight,JAR_WALLS,laneRisk),null,'far from the glass: no');
});

test('the self-pass: offered only when one forecast says he wins the race to the rebound',()=>{
 raiseWalls(JAR_WALLS);
 try{
  // a defender 3.5 m in front, 4.5 m inside the glass; the man on the ball moving forward at 3 m/s
  const p={...man('0:p',0,20,10),pace:8,acceleration:6,vx:3},d=man('1:d',1,23.5,10.5,{role:'W',reading:6}),k=man('1:k',1,47,0,{role:'GK'});
  const o=selfPass(p,[p,d,k],JAR_WALLS);
  assert(o,'offered');assert.equal(o.target,p.id);assert(o.bank?.self);assert(o.aim.y>W/2);
  assert.equal(selfPass({...p,skills:{...p.skills,reading:7}},[p,d,k],JAR_WALLS),null,'reading under 8: never');
  // a second defender sitting on the rebound: he loses the race, so it is not offered
  const cover=man('1:c',1,26,13.5,{role:'CB'});
  assert.equal(selfPass(p,[p,d,cover,k],JAR_WALLS),null,'a man on the rebound: no');
 }finally{lowerWalls();}
});
