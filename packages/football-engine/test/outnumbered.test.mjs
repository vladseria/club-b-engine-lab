import test from 'node:test';
import assert from 'node:assert/strict';
import {defendOutOfPossession} from '../dist/practice-defending.js';

// (Outnumbered defence, 21 Dec: evidence/2026-12-21-outnumbered/OUTNUMBERED.md) a side with a man over never presses the
// man on the ball with nobody behind the presser: the free man covers him rather than doubling a man a team-mate marks.
// The owner's moment from the Survival demo match (6:28): three attackers, four defenders, the free man (9) covering 14
// diagonally while 21 marks him. Without a man over the plan is what it was.
const man=(id,side,role,x,y,vx=0,vy=0)=>({id,side,role,x,y,vx,vy,angle:side===0?0:Math.PI,number:Number(id.split(':')[1])||1,lane:0,pace:7,basePace:7,acceleration:5,energy:100,duty:'hold',job:'',name:id,short:id,
 skills:{pace:6,strength:6,stamina:6,passing:6,control:6,reading:6,finishing:6,defending:6,aerial:6,keeping:role==='GK'?6:1,setPieces:5},
 traits:{risk:.5,dribble:.5,runs:.5,comesShort:.5,engagement:.5,discipline:.8,frustration:.5,audacity:.5}});
const tactics={formation:'1-2-1',line:'standard',press:'balanced',width:'standard',progression:'mixed',setPiece:'mixed',commit:2,marking:'balanced'};
const plan=(extra=[])=>{
 const G=[man('0:12',0,'GK',9.9,1.0),man('0:3',0,'CB',22.5,-.6,.6,.4),man('0:5',0,'W',22.9,9.7,.5,-.9),man('0:14',0,'ST',43.1,-8.2,3.4,-.6),...extra];
 const R=[man('1:1',1,'GK',45.8,0),man('1:11',1,'W',21.4,10.2,-2.4,1.5),man('1:21',1,'CB',42.4,-5.7,2.7,-.3),man('1:7',1,'W',25.7,5.1,.9,-.6),man('1:9',1,'CB',42.8,-8.3,4,-2)];
 const players=[...G,...R],carrier=G[1],ball={x:carrier.x+.3,y:carrier.y,z:0,vx:carrier.vx,vy:carrier.vy,vz:0,owner:carrier.id,mode:'control'};
 const men={'1:7':{target:'0:3',since:385},'1:11':{target:'0:5',since:385},'1:21':{target:'0:14',since:385},'1:9':{target:'#balance',since:385}};
 const memory={side:1,attacking:0,men,calls:Object.fromEntries(Object.entries(men).map(([id,m])=>[id,[{target:m.target,at:385}]])),solvedAt:388,dupAt:388,focus:'0:3',who:'1:11,1:21,1:7,1:9',exposed:{'0:14':384},drop:{man:'0:14',by:'1:9'}};
 return defendOutOfPossession({players,defending:1,attacking:0,tactics,time:388.1,ball,carrier,available:R.filter(p=>p.role!=='GK'),busy:new Set(),fixed:new Map(),view:(_d,a)=>a,memory});
};
test('a man over covers the man on the ball rather than doubling a marked man (only a side with more men on the pitch)',()=>{
 const over=plan(),job=id=>over.jobs.find(j=>j.player===id);
 assert.equal(over.presser,'1:7');
 assert.equal(job('1:9').purpose,'cover','the free man covers the presser');assert.equal(job('1:9').target,'0:3');
 assert.equal(job('1:21').purpose,'mark');assert.equal(job('1:21').target,'0:14');
 assert(!over.jobs.some(j=>j.player!=='1:21'&&j.target==='0:14'),'nobody else on 14');
 // level numbers (a fourth attacker on the pitch, far up his own half): the plan is as it was, the balance's diagonal cover
 const level=plan([man('0:8',0,'W',6,-10)]),j9=level.jobs.find(j=>j.player==='1:9');
 assert.equal(j9.purpose,'balance');assert.equal(j9.target,'0:14','level: the balance covers 14 diagonally, as before');
 assert(!level.jobs.some(j=>j.purpose==='cover'),'level: nobody chose the cover, nobody is made it');
});
