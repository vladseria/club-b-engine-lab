// The injury stoppage on the pitch (Bebe's showcase, the owner's option B, 31 Oct 2026; deliverables/ballers-showcase/
// contracts/ENGINE.md §4). View code, never engine code, and nothing stored: like the substitutions (sub-moments.ts) and
// life on the pitch (pitch-life.ts) every piece is a pure function of the replay and the playhead, so paused, sought,
// live or in Highlights the same second gives the same picture for every viewer, and nothing shows before the moment
// that causes it.
//
// What the engine does (football-engine practice.ts, practice-injuries.ts): at the injury (`injury` event) the man goes
// down and lies where he fell; the referee stops play (`stoppage`) at once or after an attack, unless a dead ball of its
// own came first; at the stoppage the medics come on (`treatment`, one per hurt man) and the forced change is made
// (`substitution` with sb.k 'injury': the substitute takes his place and position in one cut frame); the ball stays dead
// at least INJURY_TREATMENT (15 s) and play restarts with a dropped ball (or the dead ball's own restart).
//
// What the screen draws:
//  1. from the injury: his marker down (a body lying on the grass, an LED-red cross over it), where the engine has him;
//  2. from the stoppage: two medics run on from his bench, kneel at his sides and treat him; he gets up and is helped
//     off to the nearest touchline (his own bench's unless the far one is clearly nearer), a medic at each shoulder,
//     and they fade out past the line;
//  3. the substitute jogs on from the bench touchline to where the match has him as the hurt man nears the line (the
//     fourth official's board up as he comes on), on his spot before the restart; a man nobody could replace is treated,
//     gets up and plays on, and the medics go back.
// Everything happens inside the window the engine guarantees (TREAT_WINDOW of the 15 s), so a live viewer whose feed
// does not hold the kick yet sees exactly what a replay viewer sees: the restart's real time never moves the picture.
import {frameAt, sample, type ReplayEvent, type ReplayFrame, type ReplayHeader} from './replay';
import {displayPose} from './interval';
import {OPEN_CLOCK, shownClock, type MatchClock} from './match-clock';
import type {SubBoard} from './sub-moments';
import {mgrX as benchX} from './pitch-life';

const IDENTITY=[0,1,2,3,4,5,6,7,8,9];
/** The part of the engine's 15 s treatment the picture uses (ms after the stoppage): the substitute is on his spot by
 * then, half a second before the earliest restart. */
export const TREAT_WINDOW=14500;
/** The referee's whistle and wave before the medics set off (ms); the treatment itself (ms, at most). */
const WAVE=600,TREAT=2400,TREAT_MIN=1200,FADE=600;
/** The medics' run on (m/s; at most), the helped walk off (m/s; at most), the substitute's jog (m/s). */
const MEDIC_V=5.5,MEDIC_VMAX=8,HELP_V=2,HELP_VMAX=3.2,SUB_V=6;
/** The substitute is waved on this long before the hurt man reaches the line (ms); his run takes at least SUB_MIN. */
const SUB_LEAD=1000,SUB_MIN=1400;
/** Touchline (engine y), how far past it the walk off ends, the pitch's ends the walk keeps inside (engine x). */
const TOUCH=15,PAST=1.1,X_MIN=3,X_MAX=45,MID=24;
/** He goes off by his own bench's touchline unless the far one is this much nearer (m). */
const BENCH_PREF=5;
/** The medics kneel this far either side of him (m, at least; KNEEL_TOK tokens on a screen whose markers are wider), and
 * walk this far off his shoulders (m; FLANK_TOK tokens). The others give him room while the medics work: everyone
 * within CLEAR_TOK tokens (CLEAR m at least) of him, and the ball, eased out over CLEAR_IN ms and back onto the engine's
 * places by the window's end (the ball is the engine's from then on, the players too: the hard rule of life on the
 * pitch). `tok`: a marker's width on this screen in metres (PitchRenderer.tokMetres; a wide desktop about 1.3-1.7, a
 * phone nearly 3). */
const KNEEL=.95,FLANK=.78,KNEEL_TOK=1.12,FLANK_TOK=1,CLEAR=2.2,CLEAR_TOK=1.9,CLEAR_IN=700,CLEAR_OUT=1100,TOK=1.3;
/** When the hurt man leaves by the bench touchline too, the substitute comes on this far along it (m): sub-moments' APART. */
const APART=4.5;
/** The fourth official's board for the change (ms). */
const BOARD_MS=3600;

type V2={x:number;y:number};
const smooth=(k:number)=>{const c=Math.max(0,Math.min(1,k));return c*c*(3-2*c);};
/** A run's share of its way at k (0-1 of its time): up to speed over the first fifth, a steady run, slowing over the last
 * fifth (its top speed 1.25 times its average; smooth's would be 1.5). */
const glide=(k:number)=>{const c=Math.max(0,Math.min(1,k)),r=.2,v=1/(1-r);return c<r?v*c*c/(2*r):c>1-r?1-v*(1-c)*(1-c)/(2*r):v*(c-r/2);};
/** glide's top speed over its average (1 / (1 - r)): a run whose top speed must stay under a cap averages the cap over this. */
const GLIDE_TOP=1.25;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const lerp=(a:V2,b:V2,k:number):V2=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k});
const dist=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y);

/** One injury as the replay holds it. t = the injury (ms); stop = the stoppage he was treated at (the `treatment`
 * event), null if none came (the half's or full time's whistle first); on = the man who came on for him, null when he
 * played on; pos = the position (0-9) he stands at; kick = the restart after the stoppage (ms), null while live play has
 * not reached it; lie = where he lies at the stoppage (engine metres); ref = the referee stopped play for him;
 * up = with no stoppage, when he is no longer down: hurt in the attack that ends the first half, his case is settled at
 * the second half's kick-off with no treatment (engine applyInjuries(interval)): replaced at that cut, or, with no change
 * left, playing on from his own `state` event there; whichever of the cut and that event comes first. Null otherwise (a
 * stoppage came; or hurt in the last attack after full time, down to the whistle; or, live, before either has arrived). */
export interface InjuryMoment {t:number;side:0|1;hurt:number;pos:number;stop:number|null;on:number|null;kick:number|null;lie:V2|null;ref:boolean;up:number|null}

/** Every injury of a replay, in time order. One whose frame has not arrived (live) waits until it has. */
export function injuryMoments(frames:readonly ReplayFrame[],events:readonly ReplayEvent[]):InjuryMoment[]{
 const out:InjuryMoment[]=[];
 for(const e of events){
  if(e.k!=='injury'||e.a===undefined)continue;
  const f=frames[frameAt(frames as ReplayFrame[],e.t)];if(!f)continue;
  const pos=(f.l??IDENTITY).indexOf(e.a);if(pos<0)continue;
  const tr=events.find(x=>x.k==='treatment'&&x.a===e.a&&x.t>=e.t),stop=tr?.t??null;
  // no stoppage: up at the second half's kick-off (the cut at the whistle's instant) if he was hurt before it, or at his
  // own state event (he gets up and plays on), whichever first
  let up:number|null=null;
  if(stop===null){
   const half=events.find(x=>x.k==='half')?.t,st=events.find(x=>x.k==='state'&&x.a===e.a&&x.st?.i==='injured'&&!x.st.e&&x.t>=e.t)?.t;
   const cut=half!==undefined&&half>=e.t?half:undefined;
   up=cut===undefined?st??null:st===undefined?cut:Math.min(cut,st);
  }
  // the man who came on for him: at his stoppage, or (no stoppage) at the kick-off cut
  const sub=stop!==null?events.find(x=>x.k==='substitution'&&x.g===e.a&&x.t===stop):up!==null?events.find(x=>x.k==='substitution'&&x.g===e.a&&x.t>=e.t&&x.t<=up):undefined;
  let kick:number|null=null,lie:V2|null=null;
  if(stop!==null){
   let j=frameAt(frames as ReplayFrame[],stop);if(j<0)continue;
   lie=sample(frames as ReplayFrame[],stop).players[pos]??null;
   while(frames[j+1]?.r)j++;
   kick=frames[j].r&&frames[j+1]?frames[j+1].t:null;
  }
  out.push({t:e.t,side:(e.s??(e.a>=5&&e.a<10?1:0)) as 0|1,hurt:e.a,pos,stop,on:sub?.a??null,kick,lie,ref:stop!==null&&events.some(x=>x.k==='stoppage'&&x.t===stop),up});
 }
 return out;
}

/** The stoppage's timetable (ms after the stoppage) and its places (engine metres). */
interface Plan {O:[V2,V2];K:[V2,V2];L:V2;E:V2;P:V2;a:number;h:number;off:number;subStart:number;subRun:number;end:number;W:number}
function plan(m:InjuryMoment,frames:readonly ReplayFrame[],bench:1|-1,mgrX:readonly [number,number],tok:number):Plan{
 const L=m.lie!,stop=m.stop!,W=Math.max(4000,Math.min(TREAT_WINDOW,m.kick!==null?m.kick-stop-500:TREAT_WINDOW));
 // the medics come from his bench: between his manager and halfway, in the run-off; side by side
 const ox=mgrX[m.side]+(MID-mgrX[m.side])*.35,oy=bench*(TOUCH+1.2);
 const O:[V2,V2]=[{x:ox-.5,y:oy},{x:ox+.5,y:oy}];
 // they kneel either side of him, a little on their own side
 // (where they kneel follows the screen's token size; the timetable is the same for every screen: the commentary that
 // follows it, changeAt, must be the same second for everyone)
 const ky=clamp(L.y+.3*Math.sign(oy-L.y||bench),-14.6,14.6),kneelAt=(kn:number):[V2,V2]=>[{x:clamp(L.x-kn,.4,47.6),y:ky},{x:clamp(L.x+kn,.4,47.6),y:ky}];
 const K=kneelAt(Math.max(KNEEL,KNEEL_TOK*tok)),K0=kneelAt(KNEEL);
 // the way off: his bench's touchline, a little towards the bench, unless the far one is clearly nearer
 const yb=bench*(TOUCH+PAST),yf=-yb,toBench=Math.abs(L.y-yb)<=Math.abs(L.y-yf)+BENCH_PREF;
 const E={x:clamp(toBench?L.x+(ox-L.x)*.3:L.x,X_MIN,X_MAX),y:toBench?yb:yf};
 // the substitute comes on by the bench touchline: where he leaves, a few metres along when that is the same line
 const P={x:toBench?clamp(E.x+(E.x<=MID?APART:-APART),X_MIN,X_MAX):clamp(L.x,X_MIN,X_MAX),y:yb};
 const target=m.on!==null?sample(frames as ReplayFrame[],stop+W).players[m.pos]??L:L;
 const d1=Math.max(dist(O[0],K0[0]),dist(O[1],K0[1])),d2=dist(L,E),d3=dist(P,target);
 let run=d1/MEDIC_V*1000,treat=TREAT,walk=d2/HELP_V*1000;
 const subRun=Math.max(SUB_MIN,d3/SUB_V*1000);
 const need=()=>m.on===null?WAVE+run+treat:WAVE+run+treat+walk-SUB_LEAD+subRun;
 // too long for the window: quicker medics, a shorter treatment, a brisker walk (each down to its floor, in proportion)
 if(need()>W){
  // (the floors keep each run's TOP speed under its cap on every screen: glide runs GLIDE_TOP times its average at its
  // fastest, and the medics run to the kneel a screen's token size sets, a phone's (about 3 tokens) the widest; 1 Nov,
  // the rebuilt demo's first knock, far from the bench, drew them at 10 m/s)
  const KW=kneelAt(KNEEL_TOK*3),dTop=Math.max(d1,dist(O[0],KW[0]),dist(O[1],KW[1]));
  const floors=[dTop/MEDIC_VMAX*1000*GLIDE_TOP,TREAT_MIN,m.on===null?walk:d2/HELP_VMAX*1000*GLIDE_TOP],cur=[run,treat,walk];
  const room=cur.reduce((s,v,i)=>s+v-floors[i],0),f=room>0?Math.min(1,(need()-W)/room):0;
  [run,treat,walk]=cur.map((v,i)=>v-(v-floors[i])*f);
 }
 const a=WAVE+run,h=a+treat,off=h+walk;
 // the substitute: waved on as the hurt man nears the line, on his spot by the window's end (earlier if it must be)
 let subStart=off-SUB_LEAD;
 if(subStart+subRun>W)subStart=Math.max(h+400,W-subRun);
 const end=m.on===null?h+Math.max(dist(K0[0],O[0]),dist(K0[1],O[1]))/MEDIC_V*1000+FADE:Math.max(off+FADE,subStart+subRun);
 return {O,K,L,E,P,a,h,off,subStart,subRun,end,W};
}

/** What the pitch draws (components/ballers/kit/pitch.ts), in engine metres:
 *  - at: positions shown as the hurt man (relabelled to him), at x/y (null: where the engine has that position), down =
 *    lying (otherwise up and hurt: walking off, or playing on);
 *  - ghosts: the hurt man once his position belongs to the substitute, walking off and fading (hurt);
 *  - arrive: the substitute on his way on, drawn at lerp(x/y, his real place, k), as pitchSub's arrive;
 *  - fresh: positions whose newcomer is lit (the green ring and his name);
 *  - medics: where each medic is, whether he kneels, his opacity;
 *  - board: the fourth official's board for the change, as he comes on;
 *  - push / ball: how far (m) each other position and the ball are drawn off the engine's place, giving him room. */
export interface PitchHurt {
 at:{pos:number;player:number;x:number|null;y:number|null;down:boolean}[];
 ghosts:{player:number;x:number;y:number;alpha:number}[];
 arrive:{pos:number;x:number;y:number;k:number}[];
 fresh:number[];
 medics:{x:number;y:number;kneel:boolean;alpha:number}[];
 board:SubBoard|null;
 push:{pos:number;dx:number;dy:number}[];ball:{dx:number;dy:number}|null;
 /** The ball lies aside: nobody is shown having it. */ loose?:boolean;
}

/** The injury picture at t (ms), or null when none is playing. `bench`: the bench touchline in engine y (+1; -1 in the
 * second half of a match with a half-time, as pitchSub); `mgrX`: each side's manager this half (engine x, pitch-life
 * mgrX), whose bench the medics come from; `lineup`: the player index at each position now (the frame's). */
/** `players` / `ball`: the engine's places now (the sampled frame, engine metres), which the room round him is made from. */
export function injuryPicture(moments:readonly InjuryMoment[],frames:readonly ReplayFrame[],header:ReplayHeader,colors:readonly string[],t:number,
 bench:1|-1,mgrX:readonly [number,number],lineup:readonly number[]|null,clock:MatchClock=OPEN_CLOCK,tok=TOK,
 players:readonly V2[]=[],ball:V2|null=null):PitchHurt|null{
 let out:PitchHurt|null=null;const make=()=>out??={at:[],ghosts:[],arrive:[],fresh:[],medics:[],board:null,push:[],ball:null};
 const tk=Math.max(.5,tok),flank=Math.max(FLANK,FLANK_TOK*tk),R=Math.max(CLEAR,CLEAR_TOK*tk);
 for(const m of moments){
  if(m.t>t)break;
  // down, where the engine has him: until the stoppage; when none came, until the second half's kick-off settles his
  // case (up), or for good (the final whistle first)
  if(m.stop===null||t<m.stop){if((m.stop!==null||m.up===null||t<m.up)&&(lineup??IDENTITY)[m.pos]===m.hurt)make().at.push({pos:m.pos,player:m.hurt,x:null,y:null,down:true});continue;}
  if(!m.lie)continue;
  const p=plan(m,frames,bench,mgrX,tk),u=t-m.stop;if(u>=p.end&&u>=p.W)continue;
  const o=make();
  // the medics: the wave, the run on, the treatment, at his shoulders on the way off (or back to the bench), fading past the line
  const G=u<p.h?p.L:lerp(p.L,p.E,glide((u-p.h)/Math.max(1,p.off-p.h)));
  const dir={x:p.E.x-p.L.x,y:p.E.y-p.L.y},n=Math.hypot(dir.x,dir.y)||1,perp={x:-dir.y/n,y:dir.x/n};
  // each medic takes the shoulder on his own side of the way off (the side he knelt on), so they never cross through
  // him as he gets up, whichever touchline he walks to
  const s0=Math.sign((p.K[0].x-p.L.x)*perp.x+(p.K[0].y-p.L.y)*perp.y)||-1;
  for(const k of [0,1] as const){
   if(u<WAVE)break;
   if(u<p.a){const e=glide((u-WAVE)/Math.max(1,p.a-WAVE)),q=lerp(p.O[k],p.K[k],e);o.medics.push({...q,kneel:false,alpha:Math.min(1,(u-WAVE)/250)});continue;}
   if(u<p.h){o.medics.push({...p.K[k],kneel:true,alpha:1});continue;}
   if(m.on===null){const back=Math.max(dist(p.K[k],p.O[k])/MEDIC_V*1000,1),e=(u-p.h)/back,q=lerp(p.K[k],p.O[k],glide(e));
    o.medics.push({...q,kneel:false,alpha:e<1?1:Math.max(0,1-(u-p.h-back)/FADE)});continue;}
   const side=k===0?s0:-s0,beside={x:G.x+perp.x*flank*side,y:G.y+perp.y*flank*side},blend=smooth((u-p.h)/300);
   const q=lerp(p.K[k],beside,blend),past=u>=p.off?Math.min(1,(u-p.off)/FADE):0;
   o.medics.push({x:q.x+dir.x/n*.6*past,y:q.y+dir.y/n*.6*past,kneel:false,alpha:1-past});
  }
  // room round him while the medics work and as he goes: everyone else (and the ball) within R of where he is now is
  // drawn out to R, easing in from the stoppage and back onto the engine's places by the window's end
  const room=Math.min(smooth(u/CLEAR_IN),1-smooth((u-(p.W-CLEAR_OUT-500))/CLEAR_OUT));
  if(room>0){const c=m.on===null?p.L:G,away=(q:V2)=>{const dx=q.x-c.x,dy=q.y-c.y,d=Math.hypot(dx,dy);if(d>=R)return null;
    const ux=d>1e-3?dx/d:-Math.sign(p.O[0].x-c.x||1),uy=d>1e-3?dy/d:0;return {dx:ux*(R-d)*room,dy:uy*(R-d)*room};};
   players.forEach((q,i)=>{if(i===m.pos)return;const a=away(q);if(a)o.push.push({pos:i,...a});});
   // the ball lying at his feet goes to his far side (the medics kneel either side of him, coming from the bench), and
   // nobody is shown having it until it is put back on its spot (the restart's taker loses his ring and name meanwhile)
   if(ball&&u<p.W&&dist(ball,p.L)<R){const fy=Math.sign(p.L.y-p.O[0].y)||1,to={x:p.L.x,y:clamp(p.L.y+fy*(R+.3*tk),-14.6,14.6)};
    o.ball={dx:(to.x-ball.x)*room,dy:(to.y-ball.y)*room};if(room>.5)o.loose=true;}}
  // a man nobody could replace: treated where he lies, then up, hurt, where the match has him
  if(u>=p.end)continue;
  if(m.on===null){o.at.push({pos:m.pos,player:m.hurt,x:null,y:null,down:u<p.h});continue;}
  // the hurt man: lying, treated, up and helped off; his position goes to the substitute when he is waved on
  const past=u>=p.off?Math.min(1,(u-p.off)/FADE):0,at={x:G.x+dir.x/n*.6*past,y:G.y+dir.y/n*.6*past};
  if(u<p.subStart)o.at.push({pos:m.pos,player:m.hurt,x:at.x,y:at.y,down:u<p.h});
  else if(past<1)o.ghosts.push({player:m.hurt,x:at.x,y:at.y,alpha:1-past});
  // the substitute: from the bench touchline to where the match has him
  if(u>=p.subStart){
   const k=glide((u-p.subStart)/p.subRun);
   if(k<1)o.arrive.push({pos:m.pos,x:p.P.x,y:p.P.y,k});
   o.fresh.push(m.pos);
   if(u<p.subStart+BOARD_MS&&m.on!==null){const pl=(i:number)=>header.players[i];
    o.board={key:`hurt${m.stop}`,at:m.stop+p.subStart,label:shownClock((m.stop+p.subStart)/1000,clock),along:p.P.x<MID-9?'lo':p.P.x>MID+9?'hi':'mid',
     rows:[{color:colors[m.side],code:header.teams[m.side].code,off:{no:pl(m.hurt)?.number??0,name:pl(m.hurt)?.short??''},on:{no:pl(m.on)?.number??0,name:pl(m.on)?.short??''}}]};}
  }
 }
 return out;
}

/** The picture as the second half is drawn: turned round the centre spot (half-view.ts turnPitch's rule); the board's
 * end flips with it. */
export function turnHurt(h:PitchHurt|null,second:boolean):PitchHurt|null{
 if(!h||!second)return h;
 const at=<T extends {x:number;y:number}>(p:T):T=>{const d=displayPose({x:p.x,y:p.y,a:0},true);return {...p,x:d.x,y:d.y};};
 return {...h,at:h.at.map(a=>a.x===null||a.y===null?a:{...a,...at({x:a.x,y:a.y})}),ghosts:h.ghosts.map(at),arrive:h.arrive.map(at),medics:h.medics.map(at),
  board:h.board?{...h.board,along:h.board.along==='lo'?'hi':h.board.along==='hi'?'lo':'mid'}:null,
  // an offset turns with the picture: both axes flip
  push:h.push.map(q=>({...q,dx:-q.dx,dy:-q.dy})),ball:h.ball?{dx:-h.ball.dx,dy:-h.ball.dy}:null};
}

/** When each forced change is seen (ms): the substitute waved on, `${t}:${on}` of the engine's change at the stoppage ->
 * the moment, the same for every viewer and screen. The commentary's change line goes there (the showcase watch). */
export function changeAt(moments:readonly InjuryMoment[],frames:readonly ReplayFrame[],events:readonly ReplayEvent[]):Map<string,number>{
 const half=events.find(e=>e.k==='half')?.t??Infinity,out=new Map<string,number>();
 for(const m of moments){if(m.stop===null||m.on===null||!m.lie)continue;const second=m.stop>=half;
  out.set(`${m.stop}:${m.on}`,m.stop+plan(m,frames,second?-1:1,benchX(second),TOK).subStart);}
 return out;
}
/** When each man nobody could replace gets up and plays on (ms; keyed by his injury, `${t}:${hurt}`): after his
 * treatment, or, hurt as the first half ended (no treatment), at the second half's kick-off (up). His side had made its
 * three changes (owner, 1 Nov: the forced change is one of them) or nobody was left on the bench. The commentary's "he
 * plays on" line goes there; the same second for every viewer (the timetable is screen-independent). */
export function upAt(moments:readonly InjuryMoment[],frames:readonly ReplayFrame[],events:readonly ReplayEvent[]):Map<string,number>{
 const half=events.find(e=>e.k==='half')?.t??Infinity,out=new Map<string,number>();
 for(const m of moments){if(m.on!==null)continue;
  if(m.stop===null){if(m.up!==null)out.set(`${m.t}:${m.hurt}`,m.up);continue;}
  if(!m.lie)continue;const second=m.stop>=half;
  out.set(`${m.t}:${m.hurt}`,m.stop+plan(m,frames,second?-1:1,benchX(second),TOK).h);}
 return out;
}
/** Whether a hurt man plays on (owner, 1 Nov: the forced change is one of the side's `cap` changes; with none left he is
 * treated and stays on, and so with nobody left on the bench). The replay says so at his treatment: no forced change for
 * him at that instant. Before it has arrived (live), or with no treatment (hurt in the attack that ends the first half),
 * the engine's rule says so: his side's changes before the knock (`t`, ms) plus its earlier hurt men still waiting
 * (`waiting`: each takes a change first, at the same stoppage) reach `cap`, or leave nobody on the bench. */
export function playsOn(h:ReplayHeader,events:readonly ReplayEvent[],side:0|1,player:number,t:number,waiting:number,cap:number):boolean{
 const tr=events.find(e=>e.k==='treatment'&&e.a===player&&e.t>=t);
 if(tr)return !events.some(e=>e.k==='substitution'&&e.t===tr.t&&e.g===player);
 if(events.some(e=>e.k==='substitution'&&e.t>=t&&e.g===player))return false;
 const made=events.filter(e=>e.k==='substitution'&&e.t<t&&e.a!==undefined&&h.players[e.a]?.side===side).length;
 const bench=h.players.filter(p=>p.side===side&&p.slot<0).length;
 return made+waiting>=cap||bench-made-waiting<=0;
}
/** The forced changes this picture walks on itself (pitchSub leaves them alone): `${t}:${on}` of each. */
export const hurtChanges=(moments:readonly InjuryMoment[])=>new Set(moments.flatMap(m=>m.stop!==null&&m.on!==null&&m.lie?[`${m.stop}:${m.on}`]:[]));
