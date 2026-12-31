// One match of tasks.mjs through the app's own computeMatch: 15 minutes, a league match's injuries and bookings, everyone at energy 100.
import {computeMatch,type FrozenInput} from '../../../../lib/ballers/compute';
import {shotChance} from '../../../../lib/ballers/chances';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import DATA from './sides.json';
function side(code:string,s:0|1){const x=(DATA as any)[code];
 const man=(p:any,i:number,bench:boolean)=>{const id=`${code}${bench?'b':''}${i}`;return {id,name:id,short:id,number:bench?i+6:i+1,roles:p.roles,skills:{...p.skills},traits:{...p.traits},energy:100,archetype:'x',temperament:'x',note:'x',portrait:'p0001'};};
 const five=x.five.map((p:any,i:number)=>man(p,i,false)),bench=x.bench.map((p:any,i:number)=>man(p,i,true));
 return {club:{id:code,name:code,code:code.slice(0,3).padEnd(3,'X'),color:s?'#d33f6a':'#3fd38a'},formation:x.formation,style:x.style,approach:{...x.approach},captain:five[1].id,lineup:five.map((p:any)=>p.id),bench:bench.map((p:any)=>p.id),players:[...five,...bench],plans:[]};}
export function play(t:any){const codes=t.side===0?[t.us,t.them]:[t.them,t.us];
 const r=computeMatch({v:1,match:`side-${t.us}-${t.them}-${t.k}`,seed:t.seed,kickoff:t.kickoff,duration:900,sides:[side(codes[0],0),side(codes[1],1)],injuries:{on:true,salt:Math.imul(t.seed,1597334677)>>>0,scale:.47,strength:.15},fitness:{v:1},bookings:{v:1}} as unknown as FrozenInput);
 if(r.dropped.length)throw Error('dropped '+r.dropped.join(' '));
 const c=r.compact,men=c.header.players,ev:any[]=c.chunks.flatMap(x=>x.e),xg=[0,0],yellow=[0,0],blue=[0,0],who:string[]=[];
 for(const e of ev){const s=e.s??men.find(p=>p.i===e.a)?.side;if(s===undefined)continue;if(e.k==='shot')xg[s]+=shotChance(e)??0;if(e.k==='booking'){yellow[s]++;const m=men.find(p=>p.i===e.a);if(m)who.push(m.id);}if(e.k==='blue')blue[s]++;}
 const u=t.side as 0|1,h=1-u;return {us:t.us,them:t.them,k:t.k,side:u,build:r.engineBuild.slice(0,8),gf:c.score[u],ga:c.score[h],xf:Math.round(100*xg[u])/100,xa:Math.round(100*xg[h])/100,sf:c.stats[u].shots,sa:c.stats[h].shots,poss:Math.round(100*c.stats[u].possession)/100,yf:yellow[u],ya:yellow[h],bf:blue[u],ba:blue[h],booked:who.filter(x=>x.startsWith(t.us)),
  // our starters: [place, goals, assists, shots, key passes, dribbles, tackles, interceptions]
  men:(computedPlayerLines(r)??[]).filter(l=>l.side===u&&l.id.startsWith(t.us)&&!l.id.includes('b')).map((l:any)=>[Number(l.id.slice(t.us.length)),l.g??0,l.a??0,l.sh??0,l.kp??0,l.dr??0,l.tk??0,l.it??0]),
  goals:ev.filter(e=>e.k==='goal'&&e.s===u).map(e=>men.find(p=>p.i===e.a)?.id??'?')};}
