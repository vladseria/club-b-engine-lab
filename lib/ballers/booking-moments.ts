// The referee's bookings on the match screen (22 Dec 2026; deliverables/ballers-referee-cards/DESIGN.md §4, CONTRACT.md):
// who is booked, who is off for a blue, for how long still, and what the pitch draws for it.
//
// View code, never engine code, and nothing stored: like the referee's calls (calls.ts) and the changes (sub-moments.ts)
// everything is a pure function of the replay and the playhead, so paused, sought either way, joined late or at 4x the same
// second gives the same picture, and nothing shows before its own moment. Only a replay whose header carries `bookings` has
// any of it: bookingMoments answers null for every other match and its screen is exactly as before.
//
// What really happens (football-engine practice.ts applyBlues): the man is taken off in one cut frame at the stoppage, so his
// disc is gone from the pitch at once, and he is put back at his bench's touchline in another, running on by himself from
// there. What is drawn here is what lies between: the referee's card at his disc, his walk to the bench, him waiting there
// with his own clock, and the few metres from that spot to where the engine has him come on.
import {frameAt, onPitch, type ReplayEvent, type ReplayFrame, type ReplayHeader} from './replay';
import type {PitchSub} from './sub-moments';

export type BookingWhy='hurt'|'break'|'hard'|'again';
/** Why he was booked, in the screen's words. */
export const WHY_WORDS:Record<BookingWhy,string>={hurt:'caused an injury',break:'stopped a break',hard:'came in hard',again:'fouled again'};

/** One booking: `blue`, the second yellow; `dead`, how long the ball stayed dead after it (ms; null while the kick is not held). */
export interface Booking {t:number;side:0|1;player:number;blue:boolean;why:BookingWhy;dead:number|null}
/** One blue served: `booked`, the man given it; `off`, the man who went off for it (another when a keeper was given it, or
 * when the booked man was changed first). Times in match ms; `up`/`back` null until they have happened. `by`: who came on when he was
 * due back (himself, or a substitute). `from`/`to`: where he stood as he was sent off, where the engine puts the man
 * coming on. `atBreak`: he left at the second half's start (the interval walked him off). `place`: 0 beside his manager, 1
 * the other side of him (a second man of the same side). */
export interface Blue {id:string;side:0|1;booked:number;off:number;left:number;up:number|null;back:number|null;by:number|null;goal:boolean;
 /** the goal his own foul's penalty became (ms): it does not bring him back. Null: there was none, or no goal could have */ own:number|null;
 from:{x:number;y:number};dead:number|null;backDead:number|null;atBreak:boolean;place:0|1}
/** A man carrying a yellow, on the pitch or off: from its booking until his blue is served. */
export interface YellowSpan {player:number;from:number;until:number}
export interface BookingMoments {/** a blue's length (s) */ seconds:number;list:Booking[];blues:Blue[];yellows:YellowSpan[];
 /** the half-time whistle and the second half's kick (ms): a blue's clock stands still between them */ half:number|null;kick:number|null}

/** How long the ball stays dead from t (ms), null when the kick is not held yet, 0 when it is in play at t. */
function deadFrom(frames:readonly ReplayFrame[],t:number):number|null{
 const i=frameAt(frames as ReplayFrame[],t);if(!frames[i]?.r)return 0;
 let j=i;while(frames[j+1]?.r)j++;
 return frames[j+1]?frames[j+1].t-t:null;
}

/** Every booking and every blue of a replay, or null for a match without them. Live, called again as chunks arrive. */
export function bookingMoments(header:Pick<ReplayHeader,'players'|'bookings'>,frames:readonly ReplayFrame[],events:readonly ReplayEvent[]):BookingMoments|null{
 if(!header.bookings)return null;
 const half=events.find(e=>e.k==='half')?.t??null,kick=half===null?null:events.find(e=>e.t>=half&&e.rk==='kickoff'&&e.k!=='restart')?.t??null;
 const list:Booking[]=[],blues:Blue[]=[],yellows:YellowSpan[]=[],open=new Map<number,YellowSpan>(),given=new Map<string,YellowSpan|undefined>();
 for(const e of events){
  if(e.k==='booking'&&e.bo&&e.a!==undefined){
   const blue=e.bo.c==='b',side=(e.s??header.players[e.a]?.side??0) as 0|1;
   if(blue)given.set(`blue-${given.size}`,open.get(e.a));
   list.push({t:e.t,side,player:e.a,blue,why:e.bo.r,dead:deadFrom(frames,e.t)});
   if(blue)open.delete(e.a);else if(!open.has(e.a)){const y={player:e.a,from:e.t,until:Infinity};open.set(e.a,y);yellows.push(y);}
   continue;
  }
  if(e.k!=='blue'||!e.bl||e.a===undefined)continue;
  const side=(e.s??header.players[e.a]?.side??0) as 0|1;
  if(e.bl.m==='left'){
   // where he stood: the last frame before the cut that took him off
   let i=frameAt(frames as ReplayFrame[],e.t);while(i>0&&frames[i].t>=e.t)i--;
   const p=frames[i]?.p[onPitch(frames[i]?.l).indexOf(e.a)];
   blues.push({id:e.bl.i,side,booked:e.bl.f??e.a,off:e.a,left:e.t,up:null,back:null,by:null,goal:false,own:null,from:p?{x:p[0]/100,y:p[1]/100}:{x:24,y:0},
    dead:deadFrom(frames,e.t),backDead:null,atBreak:half!==null&&e.t>=half&&(kick===null||e.t<=kick),place:blues.some(b=>b.side===side&&b.back===null&&b.place===0)?1:0});
   continue;
  }
  const b=blues.find(x=>x.id===e.bl!.i);if(!b)continue;
  if(e.bl.m==='up')b.up=e.t;
  else if(e.bl.m==='back'){b.back=e.t;b.by=e.a;b.goal=e.bl.w==='goal';b.backDead=deadFrom(frames,e.t);
   const y=given.get(b.id);if(y)y.until=e.t;}
 }
 const givenAt=list.filter(b=>b.blue).map(b=>b.t);
 for(const b of blues)b.own=ownPenaltyGoal(blues,b,givenAt[+b.id.split('-')[1]],events);
 return {seconds:header.bookings.s,list,blues,yellows,half,kick};
}
/** What the referee does with the ball dead: none of it is play. */
const DEAD=new Set(['foul','booking','blue','treatment','injury','stoppage','state','substitution','switch','restart']);
/** The goal of the penalty the blue's own foul (at `given`) gave away, while its side is short (with as many men on each side no
 * goal brings anybody back): the engine's rule (practice-blue.ts), read from the events. The first play after the foul is the
 * other side's penalty, and nothing follows it before the goal but their keeper's hand on it: a rebound, a follow-up or a
 * corner is a later goal, which does bring him back. */
function ownPenaltyGoal(blues:Blue[],b:Blue,given:number|undefined,events:readonly ReplayEvent[]):number|null{
 if(given===undefined)return null;
 let kicked=false,saved=false;
 for(const e of events.slice(events.findIndex(x=>x.k==='booking'&&x.t===given&&x.bo?.c==='b'&&x.a===b.booked)+1)){
  if(!kicked){if(DEAD.has(e.k))continue;if(e.k!=='shot'||e.rk!=='penalty'||e.s===b.side)return null;kicked=true;continue;}
  if(e.k==='save'&&e.s===b.side&&!saved){saved=true;continue;}
  if(e.k!=='goal'||e.s===b.side)return null;
  const off=blues.filter(x=>x.left<=e.t&&(x.back===null||x.back>e.t)),n=(s:0|1)=>off.filter(x=>x.side===s).length;
  return off.includes(b)&&n(b.side)>n(b.side?0:1)?e.t:null;
 }
 return null;
}

/** The match clock a blue runs on (ms): it stands still from the half-time whistle to the second half's kick. */
function served(m:BookingMoments,from:number,t:number):number{
 const on=(x:number)=>m.half===null||x<=m.half?x:m.kick===null||x<m.kick?m.half:m.half+(x-m.kick);
 return on(t)-on(from);
}
/** Seconds of his blue left at t (ms), whole, as a clock counts down; 0: he is back at the next stop. */
export function blueLeft(m:BookingMoments,b:Blue,t:number):number{
 return b.up!==null&&t>=b.up?0:Math.max(0,Math.ceil(m.seconds-served(m,b.left,t)/1000-1e-6));
}
/** The men off at t, the one due back first at the head. */
export const offAt=(m:BookingMoments,t:number):Blue[]=>m.blues.filter(b=>b.left<=t&&(b.back===null||t<b.back)).sort((a,b)=>blueLeft(m,a,t)-blueLeft(m,b,t)||a.left-b.left);

/** How long the score's line says a man is back (ms at 1x). */
export const BACK_SAY_MS=6000;
/** What the score's line says at t: the men each side has on (home, away), and the shorter clock, or the return just made.
 * Null when both sides are whole and nobody has just come back. */
export interface ShortNow {men:[number,number];/** seconds to the first man back, 0 "at the next stop"; null: only the return is said */ left:number|null;
 /** the man that clock is for */ who:number|null;/** two men or more are off: the clock needs a name */ many:boolean;/** he has just come on */ back:number|null;/** a substitute, on in the place of the man who was off */ sub:boolean;/** the goal just scored was his own foul's penalty: he stays off */ stays:number|null}
export function shortNow(m:BookingMoments,t:number,rate=1):ShortNow|null{
 const off=offAt(m,t),span=BACK_SAY_MS*Math.max(1,rate);
 let back:number|null=null,sub=false;for(const b of m.blues)if(b.back!==null&&b.by!==null&&b.back<=t&&t<b.back+span){back=b.by;sub=b.by!==b.off;}
 if(!off.length&&back===null)return null;
 const stays=back===null?off.find(b=>b.own!==null&&b.own<=t&&t<b.own+span)?.off??null:null;
 const n=(s:0|1)=>5-off.filter(b=>b.side===s).length;
 return {men:[n(0),n(1)],left:off.length?blueLeft(m,off[0],t):null,who:off[0]?.off??null,many:off.length>1,back,sub,stays};
}

/** The positions at t whose man carries a yellow (a frame's own lineup). */
export function yellowMarks(m:BookingMoments,t:number,lineup:readonly number[]|null|undefined):number[]{
 const on=onPitch(lineup as number[]|null|undefined);
 return m.yellows.filter(y=>y.from<=t&&t<y.until).map(y=>on.indexOf(y.player)).filter(p=>p>=0);
}

/** How long the referee's card stands by the man (ms at 1x), and at least, when the ball is soon in play again. */
export const SHOW_MS=2400,SHOW_MIN_MS=1300,SHOW_IN_MS=160,SHOW_OUT_MS=260;
/** A card the referee holds up now: who for, which, and how much of it shows (0..1). */
export interface ShownBooking {player:number;blue:boolean;a:number}
export function shownBookings(m:BookingMoments,t:number,rate=1):ShownBooking[]{
 const r=Math.max(1,rate),out:ShownBooking[]=[];
 for(const b of m.list){
  const len=Math.min(SHOW_MS*r,Math.max(SHOW_MIN_MS,b.dead||(b.dead===null?SHOW_MS:0))),u=t-b.t;
  if(u<0||u>=len)continue;
  out.push({player:b.player,blue:b.blue,a:Math.min(1,(u+40)/(SHOW_IN_MS*r),(len-u)/SHOW_OUT_MS)});
 }
 return out;
}

/** Touchline (m), and how far past it he waits (the middle of the run-off). */
const TOUCH=15,PAST=1,L=48;
/** Where he waits, as drawn (display metres; the bench is the near touchline in both halves): outside his manager's area, or
 * inside it for a second man of the same side. The managers stand at 14 and 34 and never leave their areas (pitch-life.ts). */
export const WAIT_X:readonly [readonly [number,number],readonly [number,number]]=[[9.3,18.7],[38.7,29.3]];
const waitSpot=(b:Blue,bench:1|-1)=>{const x=WAIT_X[b.side][b.place];return {x:bench===1?x:L-x,y:bench*(TOUCH+PAST)};};
/** His walk: he stands for the referee's card, crosses to the touchline while the ball is dead (WALK_V m/s, faster when the kick
 * is near, never past RUN_V), then goes along the run-off to where he waits. */
const STAND_MS=1000,WALK_V=3.6,RUN_V=8.5,ALONG_V=4.2,KICK_MARGIN_MS=200,LIVE_DEAD_MS=2400,FADE_MS=350;
/** He comes on: from where he waited to where the engine has him, this long at most (ms). */
const ON_MS=1100,NEW_MS=3200;

const smooth=(k:number)=>k*k*(3-2*k),clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));

export type BlueGhost=PitchSub['ghosts'][number];
/** The men off for a blue at t (ms), a disc each: standing for the card, walking off, or waiting at the bench. `bench`: +1 the
 * near touchline, -1 in a second half, whose picture is turned round. `still`: reduced motion, no walk (he fades where he
 * stood and is at the bench). `say`: his name and his clock, for the disc's label ("" while he walks). */
export function blueGhosts(m:BookingMoments,header:Pick<ReplayHeader,'players'>,t:number,rate=1,bench:1|-1=1,still=false):BlueGhost[]{
 const r=Math.max(1,rate),out:BlueGhost[]=[],held=shownBookings(m,t,rate);
 for(const b of offAt(m,t)){
  // (on his way he needs no name: the card, the call and the line under the pitch say it, and a plate would run over the men he
  // passes; a man serving another's blue has only the plate to say who he is)
  const left=blueLeft(m,b,t),name=header.players[b.off]?.short??'',way={say:b.off===b.booked?'':name,clock:'',lab:null,held:held.some(s=>s.player===b.off)},at=waitSpot(b,bench),u=t-b.left;
  const say=left>0?`${name} ${clockOf(left)}`:`${name}, next stop`;
  // the way the label leads: away from his manager
  const lab=((b.side===0)===(b.place===0)?'l':'r') as 'l'|'r';
  const wait=(a:number)=>out.push({player:b.off,x:at.x,y:at.y,alpha:a,blue:{say,clock:left>0?clockOf(left):'next stop',lab,held:false}});
  // the picture is turned at the break: from then on he is simply there
  if(b.atBreak||m.half!==null&&b.left<m.half&&t>=m.half){wait(1);continue;}
  const line={x:clamp(b.from.x,3,45),y:at.y},far=Math.hypot(line.x-b.from.x,line.y-b.from.y),room=(b.dead??LIVE_DEAD_MS)-KICK_MARGIN_MS;
  const stand=clamp(room-far/RUN_V*1000,0,STAND_MS*r),cross=Math.min(far/WALK_V*1000*r,room-stand);
  if(still||far/Math.max(1,cross)*1000>RUN_V*1.05*r){
   // (no walk: reduced motion, or a kick too soon for one)
   const stay=Math.max(SHOW_MIN_MS,Math.min(room,SHOW_MS))*(still?1:.5);
   if(u<stay)out.push({player:b.off,x:b.from.x,y:b.from.y,alpha:Math.min(1,(stay-u)/FADE_MS),blue:way});else wait(Math.min(1,(u-stay)/FADE_MS));
   continue;
  }
  if(u<stand+cross){const k=smooth(clamp((u-stand)/cross,0,1));
   out.push({player:b.off,x:b.from.x+(line.x-b.from.x)*k,y:b.from.y+(line.y-b.from.y)*k,alpha:1,blue:way});continue;}
  const along=Math.abs(at.x-line.x),k=along<.05?1:clamp((u-stand-cross)*ALONG_V*r/1000/along,0,1);
  if(k>=1)wait(1);else out.push({player:b.off,x:line.x+(at.x-line.x)*k,y:at.y,alpha:1,blue:way});
 }
 return out;
}
/** The men waiting at the bench while a picture of its own is on the pitch (the interval; full time, `fade` of them left): in
 * display metres, nobody's clock running. */
export function waitingGhosts(m:BookingMoments,header:Pick<ReplayHeader,'players'>,t:number,fade=1):BlueGhost[]{
 return fade<=0?[]:offAt(m,t).filter(b=>!b.atBreak).map(b=>{const at=waitSpot(b,1),left=blueLeft(m,b,t),name=header.players[b.off]?.short??'';
  return {player:b.off,x:at.x,y:at.y,alpha:fade,blue:{say:fade<1||!left?name:`${name} ${clockOf(left)}`,clock:fade<1||!left?'':clockOf(left),held:false,lab:((b.side===0)===(b.place===0)?'l':'r') as 'l'|'r'}};});
}

/** The substitutions' picture with the blues' in it: the men off, and whoever has just come back (lit and named as a man coming
 * on is; drawn from where he waited until he is where the engine has him). `lineup`: the frame's own. */
export function withBlues(sub:PitchSub|null,m:BookingMoments,header:Pick<ReplayHeader,'players'>,t:number,rate:number,bench:1|-1,lineup:readonly number[]|null|undefined,still=false):PitchSub|null{
 const ghosts=blueGhosts(m,header,t,rate,bench,still),r=Math.max(1,rate),fresh:number[]=[],arrive:PitchSub['arrive']=[];
 for(const b of m.blues){
  if(b.back===null||b.by===null||t<b.back||t>=b.back+NEW_MS*r)continue;
  const pos=onPitch(lineup as number[]|null|undefined).indexOf(b.by);if(pos<0)continue;
  if(!sub?.fresh.includes(pos))fresh.push(pos);
  const walk=Math.min(ON_MS*r,(b.backDead??LIVE_DEAD_MS)-KICK_MARGIN_MS);
  if(!still&&walk>200&&t<b.back+walk&&!sub?.arrive.some(a=>a.pos===pos)){const at=waitSpot(b,bench);arrive.push({pos,x:at.x,y:at.y,k:smooth((t-b.back)/walk)});}
 }
 if(!ghosts.length&&!fresh.length)return sub;
 const s=sub??{hold:[],ghosts:[],arrive:[],fresh:[],board:null};
 return {...s,ghosts:[...s.ghosts,...ghosts],arrive:[...s.arrive,...arrive],fresh:[...s.fresh,...fresh]};
}

/** "1:24". */
export const clockOf=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;

/** The Report's rows, up to t (ms): only those with anything in them (a match without bookings has none). */
export function bookingRows(events:readonly ReplayEvent[],t=Infinity):[string,number,number][]{
 const n=(f:(e:ReplayEvent)=>boolean)=>[0,1].map(s=>events.filter(e=>e.k==='booking'&&e.t<=t&&e.s===s&&f(e)).length) as [number,number];
 return ([['Booked',...n(()=>true)],['Blue cards',...n(e=>e.bo?.c==='b')]] as [string,number,number][]).filter(r=>r[1]+r[2]>0);
}
/** Each man's bookings up to t, for his row: when he was booked, when he went off for a blue and came back. */
export interface ManBookings {yellow:number|null;/** given a blue */ blue:number|null;off:number|null;back:number|null;/** he is off now */ away:boolean;/** he was still off at the final whistle */ over:boolean;/** a substitute came on in his place: he is off for good */ gone:boolean;/** the man he served it for */ for:number|null}
export function manBookings(events:readonly ReplayEvent[]):Map<number,ManBookings>{
 const out=new Map<number,ManBookings>(),of=(i:number)=>{let x=out.get(i);if(!x)out.set(i,x={yellow:null,blue:null,off:null,back:null,away:false,over:false,gone:false,for:null});return x;};
 const who=new Map<string,number>();
 for(const e of events){
  if(e.k==='end')for(const x of out.values())x.over=x.away;
  if(e.a===undefined)continue;
  if(e.k==='booking'&&e.bo){const x=of(e.a);if(e.bo.c==='b')x.blue=e.t;else{x.yellow=e.t;}}
  else if(e.k==='blue'&&e.bl?.m==='left'){const x=of(e.a);x.off=e.t;x.back=null;x.away=true;x.for=e.bl.f??null;who.set(e.bl.i,e.a);}
  else if(e.k==='blue'&&e.bl?.m==='back'){const i=who.get(e.bl.i);if(i===undefined)continue;const x=of(i);x.away=false;if(e.a===i)x.back=e.t;else x.gone=true;}
 }
 return out;
}
/** His row's words: "Booked 4:23"; "Blue card 6:37, off now"; "Blue card 6:37, back 9:07". `at`: the clock's words. */
export function bookingWords(x:ManBookings|undefined,at:(t:number)=>string,name:(i:number)=>string):string{
 if(!x)return '';
 const how=x.gone?', and stayed off':x.over?', off to the end':x.away?', off now':x.back!==null?`, back ${at(x.back)}`:'';
 // booked again after a blue (his slate was clean): the newest is said
 if(x.off!==null&&x.for!==null)return `Off ${at(x.off)} for ${name(x.for)}’s blue card${how}`;
 const blue=x.blue!==null?`Blue card ${at(x.blue)}${how}`:'';
 const yellow=x.yellow!==null&&(x.blue===null||x.yellow>x.blue)?`${blue?'booked':'Booked'} ${at(x.yellow)}`:'';
 return [blue,yellow].filter(Boolean).join(' · ');
}
