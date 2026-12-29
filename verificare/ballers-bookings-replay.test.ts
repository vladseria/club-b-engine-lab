// The referee's cards in the stored replay (deliverables/ballers-referee-cards/CONTRACT.md): the frozen key checked and passed,
// and what compact() writes for a yellow, a blue, his time up and his return. Synthetic engine results: no match is played.
import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {compact,sideOrders,engineTeam,validateInput,type FrozenInput} from '../lib/ballers/compute';
import {submission} from '../lib/ballers/simulation';
import {noteLine,orderPhrase,triggerOf,whenOf,WHEN_OPTIONS} from '../lib/ballers/subs';

const input=()=>structuredClone((JSON.parse(readFileSync('packages/football-engine/evidence/2026-12-22-penalties/watch/inputs.json','utf8')) as {input:FrozenInput}[])[0].input);
const frame=(time:number,men:number[],cut=false)=>({time,...(cut?{cut:true}:{}),lineup:men,players:men.map(()=>({x:10,y:1,angle:0})),ball:{x:20,y:0,z:0,owner:null},score:[0,0],restart:false,side:0});
const all=[0,1,2,3,4,5,6,7,8,9];

function result(i:FrozenInput,blues=true){
 const id=(side:0|1,slot:number)=>`${side}:${i.sides[side].lineup[slot]}`,sub=`1:${i.sides[1].bench[1]}`,man=id(1,4),victim=id(0,3);
 return {man,victim,sub,r:{duration:900,played:900,players:[...i.sides.flatMap((s,side)=>s.lineup.map(p=>({id:`${side}:${p}`,side,role:'CM'}))),{id:sub,side:1,role:'CM'}],
  frames:[frame(0,all),frame(100,all.slice(0,9),true),frame(200,all.slice(0,9)),frame(230,[...all.slice(0,9),10],true),frame(900,[...all.slice(0,9),10])],
  events:[{time:100,kind:'foul',text:'f',actor:man,target:victim,side:1},
   {time:100,kind:'booking',text:'b',actor:man,target:victim,side:1,booking:{colour:'blue',reason:'again',reasons:['again'],nth:2}},
   {time:100,kind:'blue',text:'l',actor:man,side:1,blue:{id:'blue-0',is:'left',seconds:120}},
   {time:220,kind:'blue',text:'u',actor:man,side:1,blue:{id:'blue-0',is:'up'}},
   {time:230,kind:'substitution',text:'s',actor:sub,target:man,side:1,substitution:{order:'o',trigger:{kind:'booked',player:man.slice(2)},energy:70.4,score:[0,0]}},
   {time:230,kind:'blue',text:'r',actor:sub,target:man,side:1,blue:{id:'blue-0',is:'back',how:'time'}}],
  stats:[{},{}],score:[0,0],...(blues?{blues:[{id:'blue-0',side:1,player:man,given:100,left:100,up:220,back:230,how:'time',in:sub}]}:{})}};
}

it('the key: plain matches only, exactly {v: 1}; without it nothing is added',()=>{
 expect(validateInput({...input(),bookings:{v:1}}).bookings).toEqual({v:1});
 // (29 Dec) a played card may be in the same match; a mode still not
 expect(validateInput({...input(),bookings:{v:1},cards:[{id:'c0',side:0,power:'not-over'}]} as never).cards).toHaveLength(1);
 for(const extra of [{bookings:{v:2}},{bookings:{v:1,lab:{seconds:5}}},{bookings:{v:1},mode:'jar'},{bookings:null}])expect(()=>validateInput({...input(),...extra})).toThrow('invalid_input');
 const i=input(),{r}=result(i,false),plain=compact(i,{...r,events:[]} as never);
 expect(plain.header).not.toHaveProperty('bookings');expect(plain.chunks.at(-1)).not.toHaveProperty('blues');
});

it('a yellow or blue, his leaving, his time, his return with a substitute: as CONTRACT.md says',()=>{
 const i={...input(),bookings:{v:1 as const}},{r,man,victim,sub}=result(i),c=compact(i,r as never),at=(id:string)=>c.header.players.find(p=>`${p.side}:${p.id}`===id)!.i;
 expect(c.header.bookings).toEqual({s:120});
 const e=c.chunks.flatMap(x=>x.e),b=e.filter(x=>x.k==='blue');
 expect(e.find(x=>x.k==='booking')).toMatchObject({t:100000,a:at(man),g:at(victim),s:1,bo:{c:'b',r:'again',n:2}});
 expect(b.map(x=>x.bl)).toEqual([{i:'blue-0',m:'left'},{i:'blue-0',m:'up'},{i:'blue-0',m:'back',w:'time'}]);
 expect(b[2]).toMatchObject({a:at(sub),g:at(man)});
 expect(e.find(x=>x.k==='substitution')!.sb).toEqual({k:'booked',e:70});
 expect(c.chunks.at(-1)!.blues).toEqual([{i:'blue-0',s:1,p:at(man),at:100000,off:100000,up:220000,back:230000,w:'time',r:at(sub)}]);
 expect(c.chunks.slice(0,-1).every(x=>!('blues' in x))).toBe(true);
 expect(c.chunks.flatMap(x=>x.f).find(f=>f.t===100000)!.l).toHaveLength(9);
});

it('"if he is booked": frozen orders reach the engine, are worded, and are not in the older prep\'s list',()=>{
 const i=input(),s=i.sides[0],off=s.lineup[4],on=s.bench.find(id=>!s.players.find(p=>p.id===id)!.roles.includes('GK'))!,name=(id:string)=>id===off?'Ana':'Dan';
 const o={id:'x',in:on,out:off,trigger:triggerOf('booked',off,0)};s.substitutions=[o];
 const {orders,dropped}=sideOrders(i,i.sides.map(engineTeam) as never);
 expect(dropped).toEqual([]);expect(orders.find(x=>x.side===0)).toMatchObject({out:off,trigger:{kind:'booked',player:off}});
 expect(whenOf(o.trigger)).toBe('booked');expect(orderPhrase(o,name)).toBe('Dan on for Ana if Ana is booked.');
 expect(WHEN_OPTIONS.some(w=>w.value==='booked')).toBe(false);
 const note=(detail:string)=>noteLine({order:'x',side:0,status:'waiting',in:on,out:off,detail,trigger:o.trigger} as never,name).text;
 expect(note('Condiția nu a fost îndeplinită la nicio oprire a jocului.')).toContain('Ana was never booked');
 expect(note('Jucătorul care trebuie schimbat este afară după cartonașul albastru.')).toContain('Ana was still off after his blue card');
});

it('the submit payload: a row for every yellow of a match frozen with bookings; without the key, not a byte more',()=>{
 const i={...input(),bookings:{v:1 as const}},{r}=result(i),computed={compact:compact(i,r as never),engineBuild:'x',dropped:[]} as never;
 expect(submission(computed,i as never).bookings).toEqual([{side:1,id:i.sides[1].lineup[4],t:100,colour:'blue',reason:'again',fouled:i.sides[0].lineup[3]}]);
 const plain=input();expect(submission({compact:compact(plain,{...result(plain,false).r,events:[]} as never),engineBuild:'x',dropped:[]} as never,plain as never)).not.toHaveProperty('bookings');
});
