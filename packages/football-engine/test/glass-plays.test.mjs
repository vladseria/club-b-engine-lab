import test from 'node:test';
import assert from 'node:assert/strict';
import {JAR_WALLS,raiseWalls,lowerWalls,jarWalls} from '../dist/practice-walls.js';
import {glassPoint,unfold,bankSpeed,glassPass,glassSelfPass,glassSight,seesGlass,glassReception,glassReaim} from '../dist/practice-glass.js';
import {assignFlight} from '../dist/practice-defense.js';
import {receptionTarget} from '../dist/decisions.js';
import {groundOptions,passPricing,groundPass} from '../dist/practice-passing.js';
import {advanceFlight,flightSamples} from '../dist/practice-flight.js';
import {laneRisk} from '../dist/practice.js';
import {strikePowerLimit} from '../dist/practice-striking.js';
import {W} from '../dist/pitch.js';

// Inside the Jar, the glass plays (practice-glass.ts; MODES-SMARTER.md (a), (b); priced, not rationed, 20 Dec): the
// pieces, without a match.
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

// (20 Dec, the owner: "way too rare") the honest glass plays: priced, not rationed
test('vision on another curve (the Jar\'s sight setting): reading 3 never to 9 always sees about half the looks at 6',()=>{
 assert.equal(glassSight(3,{from:3,to:9}),0);assert.equal(glassSight(9,{from:3,to:9}),1);assert(Math.abs(glassSight(6,{from:3,to:9})-.5)<1e-9);
 assert.equal(glassSight(5.5),.5,'the Jar\'s own curve (3 to 8) otherwise');
 raiseWalls(jarWalls(undefined,{from:3,to:9}));
 try{
  let n=0,k=0;for(let i=0;i<40;i++)for(let t=0;t<60;t+=.25){if(seesGlass(man(`0:m${i}`,0,10+i%20,(i%7)-3,{reading:6}),'0:q',t))k++;n++;}
  assert(k/n>.35&&k/n<.65,`reading 6 sees ${(k/n).toFixed(2)}`);
  assert(seesGlass(man('0:a',0,10,0,{reading:9}),'0:q',1),'reading 9: every look');assert(!seesGlass(man('0:b',0,10,0,{reading:3}),'0:q',1),'reading 3: never');
 }finally{lowerWalls();}
});

test('vision is a scale (the owner\'s pick): never at reading 3, always from 8, three looks in five at 6, steady from look to look',()=>{
 assert.equal(glassSight(3),0);assert.equal(glassSight(8),1);assert.equal(glassSight(9),1);assert(Math.abs(glassSight(6)-.6)<1e-9);assert(Math.abs(glassSight(4)-.2)<1e-9);
 const seen=r=>{let n=0,k=0,flips=0,last;for(let i=0;i<40;i++)for(let t=0;t<60;t+=.25){const p=man(`0:m${i}`,0,10+i%20,(i%7)-3,{reading:r});const s=seesGlass(p,'0:q',t);n++;if(s)k++;if(last!==undefined&&s!==last)flips++;last=s;}return {share:k/n,flips:flips/n};};
 assert.equal(seen(3).share,0);assert.equal(seen(8).share,1);
 const at6=seen(6),at4=seen(4);
 assert(at6.share>.45&&at6.share<.75,`reading 6 sees ${at6.share.toFixed(2)}`);assert(at4.share<at6.share,'a poorer reader sees fewer');
 assert(at6.flips<.15,`the angle he sees stays seen (changes at ${at6.flips.toFixed(2)} of looks)`);
});

test('the glass pass is priced as the straight pass is: offered wherever a ball off the glass exists, its risk its two legs',()=>{
 raiseWalls(JAR_WALLS);
 try{
  // both well inside the pitch, on either side of the middle, the straight lane shut by a man in it: still offered (no
  // gate on the flank, the distance to the glass or the straight pass's risk), priced, whatever it comes to
  {
   const p=man('0:p',0,14,3),q=man('0:q',0,26,-2),d=man('1:d',1,20,.8,{role:'CB'}),e=man('1:e',1,30,4,{role:'W'}),k=man('1:k',1,47,0,{role:'GK'});
   const players=[p,q,d,e,k],straight=groundOptions(p,q,players,false,undefined,p,laneRisk)[0];
   const far=glassPass(p,q,players,straight.pass,JAR_WALLS,laneRisk,passPricing(p,q,players,false,p));
   assert(far&&Number.isFinite(far.score)&&far.pass.risk>=0&&far.pass.risk<=1,'offered and priced');
   // the long way round gives the man in the lane time to get across to where it comes back: no safer here
   assert(far.pass.risk>=straight.pass.risk,'a slow ball off the glass past the man in the lane is no safer');
  }
  // the man right in front of him, in the straight lane, and nobody near the ball's way round: off the glass is the safer
  // and the better ball
  const p=man('0:p',0,14,4),q=man('0:q',0,22,5),d=man('1:d',1,16,4,{role:'CB'}),e=man('1:e',1,36,-6,{role:'W'}),k=man('1:k',1,47,0,{role:'GK'});
  const players=[p,q,d,e,k],straight=groundOptions(p,q,players,false,undefined,p,laneRisk)[0];
  const o=glassPass(p,q,players,straight.pass,JAR_WALLS,laneRisk,passPricing(p,q,players,false,p));
  assert(o,'offered');assert.equal(o.target,q.id);assert(o.bank&&Math.abs(o.aim.y)>W/2,'struck beyond the glass');
  assert(o.pass.risk<straight.pass.risk,`round the man in the lane (${o.pass.risk.toFixed(2)} against ${straight.pass.risk.toFixed(2)})`);
  assert(o.score>straight.score,'and the better ball');
  assert.equal(glassPass(p,q,players,straight.pass,{...JAR_WALLS,touch:false},laneRisk,passPricing(p,q,players,false,p)),null,'no glass on the touchline: never');
  // a man standing on the glass point makes it worse than the straight ball
  const via=o.bank.via,block=man('1:b',1,via.x,via.y-Math.sign(via.y)*.8,{role:'W'});
  const blocked=glassPass(p,q,[...players,block],straight.pass,JAR_WALLS,laneRisk,passPricing(p,q,[...players,block],false,p));
  assert(!blocked||blocked.pass.risk>o.pass.risk,'a man at the glass point is in its way');
 }finally{lowerWalls();}
});

test('a glass pass is struck for its real path and what the glass takes, within his power (the owner, 20 Dec)',()=>{
 // the case where the ball off the glass is the better one: a man right in front of him in the straight lane
 const p=man('0:p',0,14,4),q=man('0:q',0,22,5),d=man('1:d',1,16,4,{role:'CB'}),e=man('1:e',1,36,-6,{role:'W'}),k=man('1:k',1,47,0,{role:'GK'});
 const players=[p,q,d,e,k],straight=groundOptions(p,q,players,false,undefined,p,laneRisk)[0];
 const struck=walls=>{
  raiseWalls(walls);
  try{
   const o=glassPass(p,q,players,straight.pass,walls,laneRisk,passPricing(p,q,players,false,p));
   // the real ball, struck at its point beyond the glass at its speed: does it reach its man at the planned speed?
   const len=Math.hypot(o.pass.aim.x-p.x,o.pass.aim.y-p.y),b={x:p.x,y:p.y,z:0,vx:(o.pass.aim.x-p.x)/len*o.pass.speed,vy:(o.pass.aim.y-p.y)/len*o.pass.speed,vz:0,owner:null,mode:'pass'};
   let best=Infinity,at=0;for(let t=0;t<o.pass.flight+1;t+=1/60){advanceFlight(b);const g=Math.hypot(b.x-o.bank.to.x,b.y-o.bank.to.y);if(g<best){best=g;at=Math.hypot(b.vx,b.vy);}}
   return {o,best,at};
  }finally{lowerWalls();}
 };
 const today=struck(JAR_WALLS),lively=struck(jarWalls({keep:.85,slide:.9}));
 for(const {o,best,at} of [today,lively]){
  assert(best<.5,`it reaches its man (${best.toFixed(2)} m)`);assert(Math.abs(at-o.pass.arrivalSpeed)<1,`at the planned speed (${at.toFixed(1)} against ${o.pass.arrivalSpeed.toFixed(1)} m/s)`);
  assert(o.pass.speed<=strikePowerLimit(p,p,o.pass.aim)+1e-9,'within his power');
 }
 assert(today.o.pass.speed>straight.pass.speed,`struck harder than the straight ball (${today.o.pass.speed.toFixed(1)} against ${straight.pass.speed.toFixed(1)} m/s)`);
 assert(lively.o.pass.speed<today.o.pass.speed,'a livelier glass takes less, so less is needed');
});

// (21 Dec, GLASS-PASS.md) while he set a glass pass, the prepared pass's refresh re-planned it every tick as a straight
// ground pass (groundPass), so it was struck at the man's feet with the glass pass's label: now it is re-aimed off its glass
test('a glass pass he is setting is re-aimed off its glass at the moving man, never turned into a straight pass',()=>{
 const p=man('0:p',0,16,0),q={...man('0:q',0,27,8),vx:2.5,vy:.5},d=man('1:d',1,21,3.5,{role:'CB'}),e=man('1:e',1,34,-4,{role:'W'}),k=man('1:k',1,47,0,{role:'GK'});
 const players=[p,q,d,e,k],straight=groundOptions(p,q,players,false,undefined,p,laneRisk)[0],ball={x:p.x+.3,y:p.y};
 raiseWalls(JAR_WALLS);
 try{
  const o=glassPass(p,q,players,straight.pass,JAR_WALLS,laneRisk,passPricing(p,q,players,false,p));
  assert(o&&Math.abs(o.pass.aim.y)>W/2,'he chose a ball off the glass');
  // a tick on, his team-mate has moved: the refresh's two readings of the same option
  const q2={...q,x:q.x+q.vx/60,y:q.y+q.vy/60},old=groundPass(p,q2,false,undefined,ball,[d,e,k],undefined,o.pass.meetingTime,o.pass.weight);
  const r=glassReaim(p,ball,q2,o.pass,o.bank,JAR_WALLS);
  assert(Math.abs(old.aim.y)<W/2,'the old refresh: a straight ball at his feet');
  assert(r&&Math.abs(r.aim.y)>W/2&&r.aim===r.pass.aim&&Math.sign(r.bank.via.y)===Math.sign(o.bank.via.y),'re-aimed: still beyond the same glass');
  assert(r.pass.weight===o.pass.weight&&Math.abs(r.pass.arrivalSpeed-o.pass.arrivalSpeed)<.5,'at the weight he chose');
  // the real ball, struck so: it meets the glass, then comes to where the man is going
  const len=Math.hypot(r.aim.x-ball.x,r.aim.y-ball.y),b={x:ball.x,y:ball.y,z:0,vx:(r.aim.x-ball.x)/len*r.pass.speed,vy:(r.aim.y-ball.y)/len*r.pass.speed,vz:0,owner:null,mode:'pass'};
  let glass=null,best=Infinity;for(let t=1/60;t<r.pass.flight+1;t+=1/60){const vy=b.vy;advanceFlight(b);if(glass===null&&b.vy*vy<0)glass=t;if(glass!==null)best=Math.min(best,Math.hypot(b.x-r.bank.to.x,b.y-r.bank.to.y));}
  assert(glass!==null&&glass<r.pass.flight,`it meets the glass first (${glass?.toFixed(2)} s)`);assert(best<.5,`then reaches his lead (${best.toFixed(2)} m)`);
  // a man who has gone where no ball off this glass can reach him: no re-aim (the plan he has stands, his re-check decides)
  assert.equal(glassReaim(p,ball,{...q2,x:47.5,y:-14},o.pass,o.bank,JAR_WALLS),null);
 }finally{lowerWalls();}
});

test('the self-pass is priced as a pass to himself beyond the man in front, wherever that man stands',()=>{
 raiseWalls(JAR_WALLS);
 try{
  const p={...man('0:p',0,20,6),pace:8,acceleration:6,vx:3},d=man('1:d',1,25,5,{role:'W',reading:6}),k=man('1:k',1,47,0,{role:'GK'});
  const players=[p,d,k],o=glassSelfPass(p,players,JAR_WALLS,laneRisk,passPricing(p,p,players,false,p));
  assert(o,'offered: the man in front 5 m off, 5 m inside the glass');assert.equal(o.target,p.id);assert(o.bank?.self);assert(Math.abs(o.aim.y)>W/2);
  assert(Number.isFinite(o.score));
  // the man in front square to him and near the glass: he can run at its way back; far inside, he cannot
  const near=man('1:d',1,25,8,{role:'W',reading:6}),wide=man('1:d',1,24,-2,{role:'W',reading:6});
  const a=glassSelfPass(p,[p,near,k],JAR_WALLS,laneRisk,passPricing(p,p,[p,near,k],false,p)),b=glassSelfPass({...p,y:8},[{...p,y:8},wide,k],JAR_WALLS,laneRisk,passPricing({...p,y:8},{...p,y:8},[{...p,y:8},wide,k],false,{...p,y:8}));
  assert(!a||!b||a.pass.risk>=b.pass.risk,'a man near the rebound\'s way makes it riskier');
  assert.equal(glassSelfPass(p,[p,k],JAR_WALLS,laneRisk,passPricing(p,p,[p,k],false,p)),null,'nobody in front: no');
 }finally{lowerWalls();}
});

// (20 Dec, the owner: "I also see them running towards where the ball is when it's aimed towards the glass")
test('a ball heading into the glass is read where it comes back: the chase and the receiver run on the shared forecast',()=>{
 const ball={x:20,y:W/2-4,z:0,vx:2,vy:9,vz:0,owner:null,mode:'pass'};
 // his team-mate stands where the ball comes back off the touchline glass, about a second after it meets it
 const q=man('0:q',0,23,W/2-6),p=man('0:p',0,14,0),d=man('1:d',1,34,-6),k=man('1:k',1,47,0,{role:'GK'}),players=[p,q,d,k];
 const read=()=>assignFlight(players,ball,0,new Set(),{intended:q.id,passer:p.id}).meetings[q.id];
 const without=read(),without2=receptionTarget(q,ball);
 raiseWalls(JAR_WALLS);
 let inJar,inJar2,samples;try{inJar=read();inJar2=glassReception(q,ball);samples=flightSamples(ball,2.6,.05);}finally{lowerWalls();}
 // where on the ball's real way each point is: coming back off the glass (moving away from it) or not
 const back=v=>samples.reduce((b,x)=>Math.hypot(x.x-v.x,x.y-v.y)<Math.hypot(b.x-v.x,b.y-v.y)?x:b).vy<0;
 assert(without.y>q.y+2.5&&without2.y>q.y+2.5,`on the straight line the ball has nowhere to go past the glass: he runs at it (${without.y.toFixed(1)}, ${without2.y.toFixed(1)})`);
 assert(back(inJar)&&back(inJar2),`in the Jar he meets it coming back off the glass (${inJar.y.toFixed(1)}, ${inJar2.y.toFixed(1)})`);
});
