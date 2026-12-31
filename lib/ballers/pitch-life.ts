// Life on the pitch (deliverables/ballers-pitch-life/DESIGN.md): what a watcher sees between the engine's frames when
// the ball is dead, and how the players and both managers react to the big moments. View code, never engine code, and
// nothing stored: like the referee's calls (calls.ts) and the substitutions (sub-moments.ts), everything is a pure
// function of the replay and the playhead (and the playback rate, which only stretches how long a reaction lasts and
// how long a goal's takeover hides the pitch). Paused, sought, live, in Highlights or a practice, the same second gives
// the same picture, and nothing shows before the moment that causes it. The one look ahead is the dead ball's own
// length (when the kick comes), exactly as the substitution walk already uses it.
//
// The hard rule: a drawn player or ball differs from the engine's only while the ball is dead, and is exactly the
// engine's again before the kick (BALL_MARGIN / PLAYER_MARGIN). Live play is never touched, so a long or aerial ball is
// always the engine's own flight.
//
// What the engine does (football-engine practice.ts startRestart): in the tick the ball goes out (or in), it is put on
// the restart spot and the players walk to their places (a goal: about 5 m/s back to their half, there 1-1.5 s before
// the kick). Step 0 (DESIGN.md 0): a goal leaves 5.6-8.2 s of dead ball, a throw-in 2.4-7.0 s, a goal kick 2.4-4.2 s,
// a corner 3.8-6.6 s.
import {netHit,netWay} from './goal-net';
import {frameAt, onPitch, sample, slotsOf, type ReplayEvent, type ReplayFrame, type ReplayHeader} from './replay';
import type {Incident} from './incidents';
import type {Call} from './calls';
import {subLane, subTiming, type SubMoment} from './sub-moments';
import {EASE_MS, OUT_MS, TALK_REST, intervalPicture, type IntervalInput} from './interval';
import {applyMoves, fitMove, type Move} from './pitch-life-moves';
import type {ScoutShown} from './pitch-life-scouts';

// ---------- the ground (engine metres; y 0 = the halfway spot's line, the near touchline +15) ----------
const L=48,HW=15,GOAL_HALF=2.5,NET=1.5,BAR=2;
/** The goal takeover on the watch screens (WatchGP / LiveGP GOAL_MS), in real ms: it hides the pitch that long. */
export const LIFE_TAKEOVER_MS=3000;
/** The goal's card on the clearer match display (a local trial, lib/ballers/match-display.ts; the owner, 12 Nov: "first
 * the players celebrate, then the full-screen overlay shows up later on"). In MATCH ms, so the same second gives the
 * same picture at every speed: `lead` from the goal until the ball is seen in the net (the celebration is marked from
 * then), `ms` how long the card covers the pitch, just before the kick-off. With a card, nothing waits for today's
 * takeover (there is none at the goal): the celebration is today's, all of it seen, and the marks that waited for the
 * takeover come as soon as the ball is in. Absent (every screen but that trial): today's takeover and timing, unchanged. */
export interface LifeCard {lead:number;ms:number}
/** The card lifts this long before the kick (the kick-off is seen); the celebration is seen for at least CARD_SEEN
 * after the ball is in before the card comes, and the card stays at least CARD_MIN when the dead ball is short (ms). */
export const CARD_TAIL=600,CARD_SEEN=1500,CARD_MIN=900;
/** When the card covers the pitch for a goal at `t` whose dead ball ends at `end` (match ms; `over`: no kick follows,
 * the match ends in this dead ball, and the card goes at the whistle). A dead ball too short for both a whole card and
 * CARD_SEEN of celebration shortens the card first, down to CARD_MIN, then the celebration. */
export function cardSpan(c:LifeCard,t:number,end:number,over=false):{from:number;to:number}{
 const to=over?end:end-CARD_TAIL,seen=t+c.lead+CARD_SEEN;
 const from=to-c.ms>=seen?to-c.ms:to-CARD_MIN>=seen?seen:to-Math.min(CARD_MIN,Math.max(0,to-t-c.lead));
 return {from:Math.max(t+c.lead,Math.min(from,to)),to};
}
/** The ball is back on its spot this long before the kick (ms); the players on theirs this long before. */
export const BALL_MARGIN=350,PLAYER_MARGIN=500;
/** Nobody is drawn faster than a hard jog (m/s), unless the engine itself has him faster. */
export const LIFE_VMAX=7.5;
/** A ball that came to rest this far from its spot is thrown back on an arc (an unseen ball boy); closer, carried back. */
const TOSS_FROM=3.5;
/** Where the boards stand behind the run-off (m past the goal line, past the touchline): inside the view's edge, so a
 * ball that ran out stays in sight. */
const BOARD_END=2.1,BOARD_SIDE=1.45;
/** The restart's taker fetches the ball where it lies if his own way to the spot passes this close to it (m), with a
 * detour no faster than a jog; it goes up into his hands over PICK_MS and is put on the spot PICK_MS before the kick. */
const PICK_FROM=8,PICK_MS=350,PICK_WALK=4.2,PICK_REACH=2.6;
/** The man fetching the ball out of the net walks there and back at about this pace (m/s, on top of where the
 * engine has him going). */
const FETCH_WALK=4.2;
/** The shortest dead balls (step 0), for a live feed whose kick is not held yet. */
const MIN_DEAD_GOAL=5600,MIN_DEAD=2400;
/** The pack: the scorer and the team-mates who jog back nearest him (m, on average over the walk back; at most two)
 * come together, everyone meeting the others part of the way (they gather round the group's own centre, PACK_R from
 * it), so nobody runs far out of his line; each runs in over a time fitting the gap (PACK_RUN m/s), as fast as a
 * sprint to celebrate allows (PACK_VMAX), and lets go no faster than a hard jog (LIFE_VMAX). */
const PACK_FROM=13,PACK_MAX=2,PACK_R=.5,PACK_RUN=3,PACK_VMAX=8.2;
/** The bench (display metres, the near touchline): each manager's spot and his technical area. */
export const BENCH_Y=16.15,BENCH_X:[number,number]=[14,34],AREA_HALF=3.2,AREA_Y:[number,number]=[15.35,16.95];
/** The players' tunnel (display metres): its mouth on the bench side at halfway, between the two technical areas, one
 * half to each side's dressing room (home: the higher x, the side the home team lines up on at the walk-out, so the two
 * files come out side by side without crossing; pitch-life-ceremony.ts). It runs on out of the view's edge (y 17),
 * where whoever goes in is out of sight. */
export const TUNNEL={x0:21,mid:24,x1:27,y0:15.3,y1:17.8,door:[25.5,22.5] as [number,number]};

const smooth=(k:number)=>{const c=Math.max(0,Math.min(1,k));return c*c*(3-2*c);};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const lerp=(a:number,b:number,k:number)=>a+(b-a)*k;
/** A stable 0-1 draw per (match, moment, salt): the same for every viewer. */
function draw(key:string,n:number,salt:number){let h=2166136261^salt;for(const c of `${key}|${n}`){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}h^=h>>>13;h=Math.imul(h,0x5bd1e995)>>>0;return ((h^h>>>15)>>>0)/4294967296;}
const IDENTITY=[0,1,2,3,4,5,6,7,8,9];
const sideOfPos=(pos:number)=>(pos<5?0:1) as 0|1;

type V2={x:number;y:number};type V3={x:number;y:number;z:number};

// ---------- the ball running on after it went out ----------
/** The ball's way from the last live frame until it lies still: its flight carried on, slowed by the grass, stopped by
 * the net (a goal) or the fence at the edge of the run-off. Points every DT ms from `t0`. */
interface RunOut {t0:number;pts:V3[];restAt:number;rest:V3}
const DT=20;
function runOut(p:V3,v:V3,goal:'lo'|'hi'|null,t0:number):RunOut{
 let {x,y,z}=p,vx=v.x,vy=v.y,vz=v.z,inNet=false;
 const pts:V3[]=[{x,y,z}],dt=DT/1000;
 for(let k=0;k<140;k++){
  if(z>.02||vz>0){vz-=9.81*dt;z+=vz*dt;if(z<=0){z=0;vz=Math.abs(vz)>1.4?-vz*.4:0;vx*=.8;vy*=.8;}}
  else{z=0;vz=0;const s=Math.hypot(vx,vy),dec=(inNet?16:6.5)*dt,f=s>dec?(s-dec)/s:0;vx*=f;vy*=f;}
  const px=x;x+=vx*dt;y+=vy*dt;
  if(goal){
   const dir=goal==='hi'?1:-1,line=goal==='hi'?L:0,back=line+dir*(NET-.3);
   // crossing the line: into the mouth, under the bar (a straight carry-on of a deflected ball can miss it by a little)
   if(!inNet&&(x-line)*dir>=0&&(px-line)*dir<0){inNet=true;y=clamp(y,-(GOAL_HALF-.3),GOAL_HALF-.3);z=Math.min(z,BAR-.25);}
   if(inNet){
    if((x-back)*dir>0){x=back;vx=-vx*.1;vy*=.35;vz=Math.min(vz,0)*.3;}
    if((x-line)*dir<.15){x=line+dir*.15;vx=Math.abs(vx)*dir*.1;}
    if(Math.abs(y)>GOAL_HALF-.3){y=Math.sign(y)*(GOAL_HALF-.3);vy=-vy*.15;}
    if(z>BAR-.25){z=BAR-.25;vz=Math.min(0,vz);}
    vx*=.92;vy*=.92;
   }
  }else{
   // the boards round the run-off: it knocks back off them a little
   if(x< -BOARD_END){x=-BOARD_END;vx=Math.abs(vx)*.25;vy*=.5;}if(x>L+BOARD_END){x=L+BOARD_END;vx=-Math.abs(vx)*.25;vy*=.5;}
   if(Math.abs(y)>HW+BOARD_SIDE){y=Math.sign(y)*(HW+BOARD_SIDE);vy=-vy*.25;vx*=.5;}
  }
  pts.push({x,y,z});
  if(z===0&&Math.hypot(vx,vy)<.12)break;
 }
 // a goal whose carried-on flight never reached the net (a ball almost still on the line): into the net, quickly
 const last=pts[pts.length-1];
 if(goal){const dir=goal==='hi'?1:-1,line=goal==='hi'?L:0;
  if((last.x-line)*dir<.1){const to={x:line+dir*.9,y:clamp(last.y,-(GOAL_HALF-.4),GOAL_HALF-.4),z:0};
   for(let k=1;k<=12;k++){const e=smooth(k/12);pts.push({x:lerp(last.x,to.x,e),y:lerp(last.y,to.y,e),z:lerp(last.z,0,e)});}}}
 return {t0,pts,restAt:t0+(pts.length-1)*DT,rest:pts[pts.length-1]};
}
function runAt(r:RunOut,t:number):V3{
 const k=(t-r.t0)/DT;if(k<=0)return r.pts[0];if(k>=r.pts.length-1)return r.rest;
 const i=Math.floor(k),f=k-i,a=r.pts[i],b=r.pts[i+1];return {x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f),z:lerp(a.z,b.z,f)};
}

// ---------- the moments ----------
/** A goal's dead ball: the pack (positions and their place round the scorer), when it lets go (H), and the man who
 * fetches the ball out of the net (walks in from walk0, picks it up at P, back out and punts at release, landing short
 * of the spot after F ms, then rolling onto it). */
/** A man of the pack (the scorer among them): his place round the group's centre and how long he takes to get there. */
interface PackMate {pos:number;dx:number;dy:number;run:number}
interface GoalLife {side:0|1;lead:number;pack:PackMate[];H:number;
 fetch:{pos:number;walk0:number;P:number;release:number;F:number;apex:number;from:V2;land:V2}|null;
 /** The celebration by the scorer's temperament (human moments, DESIGN.md §7); absent: the pack above. */ celeb?:Celeb;
 /** The conceding captain claps them on at this moment (ms; their heads are down until then). */ rally:number}
/** The temperaments (league.ts Temperament). */
export type Temper='cold'|'fuse'|'diva'|'ambitious'|'heart';
const TEMPERS:readonly string[]=['cold','fuse','diva','ambitious','heart'];
/** A celebration's look: the scorer's mark, who is lit (until `litTo`) and how high each man bounces (`amp` by position;
 * `base` for the rest of the scoring side). */
interface Celeb {kind:Temper|'pack';chip:ChipKind;lit:number[];litTo:number;amp:Record<number,number>;base:number;
 /** heart: he reached his manager (the manager opens his arms). */ bench:boolean}
export interface LifeDead {
 /** The last live frame (ms): the drawn ball leaves the engine's after it. */ from:number;
 /** The first and last dead frames (ms); `end` is assumed (the shortest dead ball) while the kick is not held. */ t0:number;end:number;
 /** The match ended in this dead ball (no kick follows: nothing has to be back in place). */ over:boolean;
 spot:V3;run:RunOut;goal:GoalLife|null;
 /** Any other restart: the ball back to its spot, thrown on an arc or carried low, from `at` for `ms`; or ('taker') picked
  * up at `at` by the man taking the restart (position `pos`) as he walks past it, and put on the spot at the end. */
 back:{kind:'toss'|'carry'|'taker';at:number;ms:number;apex:number;pos?:number;
  /** ('taker') the little detour he makes to the ball: towards it from `w0`, there at `at`, back on his own way by `w1`. */ w0?:number;w1?:number}|null;
 /** Positions whose man changes at this stoppage (the substitution walk owns them). */ subbed:number[];
 /** Men drawn off their engine places for a human moment (a celebration, a fuse squaring up after a foul). */ moves?:Move[];
 /** A fuse squaring up after the foul this restart is for (replay player indices). */ square?:{fuse:number;other:number;until:number};
}
export type ChipKind='joy'|'fist'|'head'|'protest'|'plan'|'roar'|'star'|'heart'|'clap'|'five'|'angry';
/** A reaction mark over one man (replay player index). `wait`: it starts once a goal's takeover has gone. */
export interface LifeChip {t:number;player:number;kind:ChipKind;ms:number;w:number;wait?:boolean;
 /** With the display's card (LifeCard): when a `wait` mark starts (match ms, at every speed) in place of the takeover's wait. */ at?:number;
 /** Shown even on the man with the ball (a keeper holding the shot he saved): his name sits below, the mark above. */ held?:boolean;
 /** Never shown from this moment on (a goal's kick-off: a mark that waited out a long takeover at speed is late). */ until?:number}
export type MgrPose='idle'|'cheer'|'head'|'cross'|'fist'|'out'|'point'|'wave'|'clap'|'board'|'pat'|'shake';
/** A change of plan passed on: from the manager (holding up his board) to his nearest man and on through the team,
 * man to man (replay player indices, in the order the word reaches them). `wait`: it was made at a goal's kick-off. */
export interface LifeRelay {t:number;side:0|1;order:number[];wait?:boolean;/** As LifeChip.at. */ at?:number}
/** A manager's reaction. `board`: timed by the fourth official's board of that substitution. */
export interface MgrEvent {t:number;side:0|1;pose:MgrPose;ms:number;pri:number;board?:SubMoment;
 /** Starts once a goal's takeover has gone (a change of plan made at the kick-off after a goal). */ wait?:boolean;
 /** As LifeChip.at. */ at?:number;
 /** Timed by the man going off reaching the touchline (sub-moments.ts subLane): a pat as he passes, or applause. `x`:
  * where the manager steps to for it (engine x this half), `dir` the way he reaches, `off` his walk along the
  * touchline to the manager (ms at 1x). */ exit?:{m:SubMoment;x:number;dir:1|-1;off:number}}
/** A dead ball where men stand waiting for the kick (every one, the two kick-off gathers included): from when each
 * position stands still until the kick (ms; Infinity = he never does), so a waiting man sways instead of standing as a
 * statue. */
export interface LifeCalm {from:number;end:number;still:number[]}
export interface LifeMoments {key:string;deads:LifeDead[];chips:LifeChip[];mgr:MgrEvent[];relays:LifeRelay[];calm:LifeCalm[];
 /** Changes whose two men meet half way on the substitute's line (a high five). */ fives:SubMoment[];
 /** Full time: when, and each side's last pose. */ final:{t:number;pose:[MgrPose,MgrPose]}|null;
 /** The ball's x smoothed (every TRACK ms, engine metres): the managers follow the play with it. */ track:number[];
 /** (a match whose sides shrink: Survival) the ten places life reads it in (LifeSlots). Absent: every other match. */ slots?:LifeSlots}
const TRACK=250;

interface Input {key:string;header:Pick<ReplayHeader,'players'|'duration'>;frames:readonly ReplayFrame[];events:readonly ReplayEvent[];
 incidents:readonly Incident[];calls:readonly Call[];subs:readonly SubMoment[];
 /** Each player's temperament (replay header order; league.ts Temperament), where known: the celebrations and a fuse
  * squaring up follow it. Unknown: the plain pack. */ temper?:readonly (string|null|undefined)[];
 /** The clearer match display's goal card (LifeCard); absent: today's takeover. */ card?:LifeCard}

// ---------- sides that shrink (Survival) ----------
/** (Survival, a friendly mode, 21 Dec: the owner wants the managers there in every mode) whoever scores leaves the pitch
 * for good, so from his goal's cut on the frames hold one position fewer, each named by `l` (replay.ts), and a position
 * no longer says whose place it is. Life reads every match in ten fixed places, each side's five lineup slots, the keeper
 * first (slot = side × 5 + lineup slot; a substitute in the slot of the man he replaced: replay.ts slotsOf), so a match
 * whose frames shrink is read through ten-place copies of them. A man stands in his own place; a place whose man has
 * left is empty (`l` -1) and holds where he last stood, which nothing reads: an empty place is never in a pack, never
 * fetches or takes, never gets a mark (LifeDead.subbed, and every list of men is filtered to those on the pitch). His
 * way off is the leave's own (leave-moments.ts, the colosseum's gate), untouched. What life draws is handed back in the
 * frame's own positions (pitchLife). Every other match's frames are ten places already, used as they are: its life is
 * exactly today's. `of`: replay player index → place. */
export interface LifeSlots {of:Map<number,number>;frames:ReplayFrame[]}
function lifeSlots(frames:readonly ReplayFrame[],header:Pick<ReplayHeader,'players'>,events:readonly ReplayEvent[]):LifeSlots|null{
 if(frames.every(f=>f.p.length===10))return null;
 const of=new Map<number,number>();
 for(const [i,s] of slotsOf(header,events)){const side=header.players[i]?.side;if((side===0||side===1)&&s>=0&&s<5)of.set(i,side*5+s);}
 const out:ReplayFrame[]=[];let held:[number,number,number][]|null=null;
 for(const f of frames){
  const ids=onPitch(f.l),p:([number,number,number]|undefined)[]=Array(10).fill(undefined),l:number[]=Array(10).fill(-1);
  ids.forEach((who,k)=>{const s=of.get(who);if(s!==undefined&&f.p[k]){p[s]=f.p[k];l[s]=who;}});
  // (an empty place holds where its man last stood; one never filled, the kick-off's spot on his side)
  const filled=p.map((q,s)=>q??held?.[s]??[s<5?1200:3600,0,0]) as [number,number,number][];held=filled;
  const d=f.d?.map(k=>of.get(ids[k])??-1).filter(s=>s>=0);
  out.push({t:f.t,p:filled,b:f.b,o:f.o,ps:f.ps,s:f.s,l,...(f.r?{r:f.r}:{}),...(f.c?{c:f.c}:{}),...(d?.length?{d}:{})});
 }
 return {of,frames:out};
}

/** Everything life draws, from the replay. Live, call it again as chunks arrive: what is already decided stays. */
export function lifeMoments(o:Input):LifeMoments{
 // (a match whose sides shrink is read in its ten places: LifeSlots; the substitutions' own lanes stay the frames')
 const sl=lifeSlots(o.frames,o.header,o.events);
 if(sl)return {...lifeMomentsIn({...o,frames:sl.frames},o.frames as ReplayFrame[]),slots:sl};
 return lifeMomentsIn(o,o.frames as ReplayFrame[]);
}
function lifeMomentsIn(o:Input,raw:ReplayFrame[]):LifeMoments{
 const frames=o.frames as ReplayFrame[],events=o.events;
 const goalAt=new Map<number,Incident>();for(const x of o.incidents)if(x.kind==='goal'||x.kind==='own_goal')goalAt.set(x.t,x);
 const halfs=events.filter(e=>e.k==='half').map(e=>e.t);
 const deads:LifeDead[]=[];
 for(let i=1;i<frames.length;i++){
  if(!frames[i].r)continue;
  let j=i;while(frames[j+1]?.r)j++;
  const i0=i;i=j;
  const last=frames[i0-1],first=frames[i0];
  if(last.r)continue;
  // the interval (the interval picture draws it) and anything cut inside its dead ball: left as it is
  if(halfs.some(h=>h>=last.t-500&&h<=frames[j].t+500))continue;
  if(frames.slice(i0+1,j+1).some(f=>f.c))continue;
  const held=!!frames[j+1],over=!held&&frames[j].t>=o.header.duration*1000-250;
  const goalInc=[...goalAt.values()].find(x=>x.t>last.t&&x.t<=first.t+50)??null;
  const end=held||over?frames[j].t:Math.max(frames[j].t,first.t+(goalInc?MIN_DEAD_GOAL:MIN_DEAD));
  const spot={x:first.b[0]/100,y:first.b[1]/100,z:0};
  // the flight it had: from the last two live frames
  const prev=frames[i0-2],p={x:last.b[0]/100,y:last.b[1]/100,z:last.b[2]/100};
  const dt=prev&&!last.c?(last.t-prev.t)/1000:0;
  const v=dt>0?{x:(last.b[0]-prev.b[0])/100/dt,y:(last.b[1]-prev.b[1])/100/dt,z:(last.b[2]-prev.b[2])/100/dt}:{x:0,y:0,z:0};
  const sp=Math.hypot(v.x,v.y);if(sp>30){v.x*=30/sp;v.y*=30/sp;}
  const goalEnd=goalInc?((goalInc.side??0)===0?'hi':'lo'):null;
  // (a goal: the stored shot's own flight into the net, on time; the two frames alone made a close one creep in)
  const hit=goalInc?netHit(raw,events,{t:goalInc.t,side:(goalInc.side??0) as 0|1}):null,way=hit?netWay(hit,DT):null;
  const run:RunOut=way?{t0:hit!.from,pts:way,restAt:hit!.from+(way.length-1)*DT,rest:way[way.length-1]}:runOut(p,v,goalEnd,last.t);
  const ids=(f:ReplayFrame)=>f.l??IDENTITY;
  // (an empty place, a man who left for good, is never drawn off his engine place: LifeSlots)
  const subbed=IDENTITY.filter(pos=>ids(last)[pos]!==ids(frames[j])[pos]||ids(last)[pos]<0||ids(frames[j])[pos]<0);
  const d:LifeDead={from:last.t,t0:first.t,end,over,spot,run,goal:null,back:null,subbed};
  const second=halfs.some(h=>first.t>h);
  if(goalInc)d.goal=goalLife(d,goalInc,frames,ids(first),o.key,o.temper,o.header.players,second,o.card);
  else if(!over){d.back=takerPick(d,frames,ids(first).indexOf(first.o))??backTo(d);
   // a fuse squaring up after the foul this free kick is for
   const c=held?o.calls.find(k=>k.by!==undefined&&Math.abs(k.from-first.t)<60):undefined;
   if(c)squareUp(d,frames,c,ids(first),ids(first).indexOf(first.o),o.temper);}
  deads.push(d);
 }
 const {chips,mgr,final,relays}=reactions(o,deads,raw);
 // the waiting: every dead ball whose kick is held, the opening kick-off's and the second half's included (from its
 // cut: the interval picture draws what comes before)
 const calm:LifeCalm[]=[];
 for(let i=0;i<frames.length;i++){
  if(!frames[i].r)continue;
  let j=i;while(frames[j+1]?.r)j++;
  let a=i;for(let k=i+1;k<=j;k++)if(frames[k].c)a=k;
  const end=frames[j].t,held=!!frames[j+1];i=j;
  if(!held||end-frames[a].t<1500)continue;
  const still=IDENTITY.map(p=>{let k=j;while(k>a&&Math.hypot(frames[k-1].p[p][0]-frames[j].p[p][0],frames[k-1].p[p][1]-frames[j].p[p][1])<12)k--;
   const s=frames[k].t;return end-s>=1500?s:Infinity;});
  calm.push({from:frames[a].t,end,still});
 }
 // the play, smoothed: a causal average, so what is decided at t never changes when later frames arrive
 const track:number[]=[];const n=frames.length?Math.floor(frames[frames.length-1].t/TRACK)+1:0;let ema=L/2;
 for(let k=0;k<n;k++){const f=frames[Math.max(0,frameAt(frames,k*TRACK))];ema+=(f.b[0]/100-ema)*.12;track.push(ema);}
 // the changes whose two men pass on one line and slap hands (life's way off, sub-moments.ts subLane: the bench
 // side of the pitch), the interval's own left out (its walk is the team talk's)
 const fives=o.subs.filter(m=>!halfs.some(h=>Math.abs(m.t-h)<100)&&subLane(m,raw,1,halfs.some(h=>m.t>h)?-1:1,mgrX(halfs.some(h=>m.t>h))).five);
 return {key:o.key,deads,chips,mgr,final,track,relays,calm,fives};
}
/** Where each manager stands this half, in the frame's own (engine) x: the bench stays on screen while the second half
 * is drawn turned. */
export const mgrX=(second:boolean):[number,number]=>second?[L-BENCH_X[0],L-BENCH_X[1]]:[BENCH_X[0],BENCH_X[1]];

/** Any other restart: when the ball goes back to its spot. */
function backTo(d:LifeDead):LifeDead['back']{
 const endB=d.end-BALL_MARGIN,dist=Math.hypot(d.run.rest.x-d.spot.x,d.run.rest.y-d.spot.y);
 if(dist<.2&&d.run.restAt<=endB)return null;
 const toss=dist>=TOSS_FROM,want=toss?clamp(dist/11,.55,1.1)*1000:clamp(dist/2.2,.5,1)*1000;
 let at=endB-want,ms=want;
 // a short dead ball: never before the ball has had a moment to run on
 const earliest=d.t0+300;if(at<earliest){at=earliest;ms=Math.max(250,endB-earliest);}
 return {kind:toss?'toss':'carry',at,ms,apex:toss?Math.min(3.2,.5+.22*dist):.55};
}

/** The restart's taker fetching the ball where it lies: at the moment his own way to the spot passes nearest it he
 * steps over to it (a detour that grows and shrinks round that moment), picks it up and carries it to the spot. */
function takerPick(d:LifeDead,frames:ReplayFrame[],pos:number):LifeDead['back']{
 if(pos<0||d.subbed.includes(pos))return null;
 const endB=d.end-BALL_MARGIN,endP=d.end-PLAYER_MARGIN,rest=d.run.rest;
 let best=-1,gap=Infinity,reach=-1;
 for(let t=Math.max(d.run.restAt,d.t0+300);t<=endB-900;t+=100){
  const q=sample(frames,t).players[pos],g=Math.hypot(q.x-rest.x,q.y-rest.y);
  if(g<gap){gap=g;best=t;}
  if(reach<0&&g<=PICK_REACH)reach=t;
 }
 if(best<0||gap>PICK_FROM)return null;
 // within reach as he goes by: he just bends down for it, no detour
 const reachOnly=reach>=0?{kind:'taker' as const,at:reach,ms:endB-reach,apex:1,pos}:null;
 const walk=Math.max(400,1.5*gap/PICK_WALK*1000),w0=Math.max(d.t0+200,best-walk),w1=Math.min(endP,best+walk);
 const b={kind:'taker' as const,at:best,ms:endB-best,apex:1,pos,w0,w1};
 // nobody faster than a jog: checked against the engine's own pace
 let prev:V2|null=null,prevE:V2|null=null;
 for(let t=w0;t<=w1;t+=25){
  const e=sample(frames,t).players[pos],now=takerPlace(b,rest,e,t);
  if(prev&&prevE&&Math.hypot(now.x-prev.x,now.y-prev.y)/.025>Math.max(LIFE_VMAX,Math.hypot(e.x-prevE.x,e.y-prevE.y)/.025+.3))return reachOnly;
  prev=now;prevE=e;
 }
 return b;
}
/** The taker's drawn place: his engine place, stepped over to the ball round the moment he picks it up. */
function takerPlace(b:{at:number;w0?:number;w1?:number},rest:V2,e:V2,t:number):V2{
 const w0=b.w0??b.at,w1=b.w1??b.at,w=t<=w0||t>=w1?0:t<b.at?smooth((t-w0)/Math.max(1,b.at-w0)):1-smooth((t-b.at)/Math.max(1,w1-b.at));
 return {x:lerp(e.x,rest.x,w),y:lerp(e.y,rest.y,w)};
}

/** A goal's dead ball: who celebrates together and who fetches the ball. */
function goalLife(d:LifeDead,g:Incident,frames:ReplayFrame[],lineup:number[],key:string,temper:Input['temper'],players:Input['header']['players'],second:boolean,card?:LifeCard):GoalLife|null{
 const side=(g.side??0) as 0|1,at=(t:number)=>sample(frames,t).players;
 const live=(pos:number)=>!d.subbed.includes(pos);
 const p0=at(d.t0);
 // the one the pack gathers round: the scorer; an own goal, the scoring side's outfielder nearest the ball
 let lead=g.kind==='goal'&&g.actors[0]!==undefined?lineup.indexOf(g.actors[0]):-1;
 const scored=lead>=0&&sideOfPos(lead)===side;
 if(!scored){const outs=IDENTITY.filter(p=>sideOfPos(p)===side&&p%5!==0&&live(p));
  lead=outs.sort((a,b)=>Math.hypot(p0[a].x-d.run.rest.x,p0[a].y-d.run.rest.y)-Math.hypot(p0[b].x-d.run.rest.x,p0[b].y-d.run.rest.y))[0]??-1;}
 if(lead<0||!live(lead))return null;
 const endP=d.end-PLAYER_MARGIN,span=d.over?d.end:endP;
 // team-mates (never the keeper) who are near him on the way back anyway, nearest first
 const near=(p:number)=>{let sum=0,n=0;for(let t=d.t0;t<=Math.min(span,d.t0+4500);t+=500){const q=at(t);sum+=Math.hypot(q[p].x-q[lead].x,q[p].y-q[lead].y);n++;}return n?sum/n:Infinity;};
 const mates=IDENTITY.filter(p=>p!==lead&&sideOfPos(p)===side&&p%5!==0&&live(p)).map(p=>({p,d:near(p)})).filter(m=>m.d<=PACK_FROM).sort((a,b)=>a.d-b.d).slice(0,PACK_MAX);
 // the conceding captain's clap (after the takeover, late enough that their heads have been down a while; with the
 // display's card, as it lifts just before the kick: the card closes the goal, the clap opens the restart)
 const other=(1-side) as 0|1,cap=IDENTITY.find(p=>sideOfPos(p)===other&&live(p)&&players[lineup[p]]?.captain);
 const rally=cap===undefined?d.end-1200:card?Math.max(d.t0+600,cardSpan(card,g.t,d.end,d.over).to):Math.max(d.t0+LIFE_TAKEOVER_MS+500,d.end-1900);
 const g2:GoalLife={side,lead,pack:[],H:-1,fetch:null,rally};
 // human moments: the scorer's temperament, and the man who set it up (a real goal, a kick to follow)
 const tp=scored?temper?.[lineup[lead]]:undefined,temp=tp&&TEMPERS.includes(tp)?tp as Temper:null;
 const assist=scored&&g.facts.assist!==undefined?lineup.indexOf(g.facts.assist):-1;
 const cel=!d.over&&(temp||assist>=0)?celebrate(d,frames,side,lead,temp,assist,mates.map(m=>m.p),second,key,live):null;
 if(cel){d.moves=cel.moves;g2.celeb=cel.celeb;g2.fetch=fetchFor(d,frames,side,key);return g2;}
 const turn=draw(key,d.t0,7)*Math.PI*2;
 const build=(ps:number[]):PackMate[]=>{const n=ps.length,cx=ps.reduce((a,p)=>a+p0[p].x,0)/n,cy=ps.reduce((a,p)=>a+p0[p].y,0)/n;
  return ps.map((p,k)=>({pos:p,dx:Math.cos(turn+k*Math.PI*2/n)*PACK_R*(n>2?1.5:1),dy:Math.sin(turn+k*Math.PI*2/n)*PACK_R*(n>2?1.5:1),run:clamp(Math.hypot(p0[p].x-cx,p0[p].y-cy)/PACK_RUN,1.2,3)*1000}));};
 let ids=mates.map(m=>m.p),pack:PackMate[]=[],H=-1;
 // the latest moment the pack can let go and everyone still reaches his own spot in time, at a jog; a pack that
 // cannot be made (a short dead ball) loses its farthest man until it can
 while(ids.length){
  pack=build([lead,...ids]);
  const from=d.t0+Math.max(...pack.map(m=>m.run));
  for(let h=span-900;h>=from;h-=200)if(packFits(frames,d,pack,h,span)){H=h;break;}
  if(H>=0)break;ids=ids.slice(0,-1);
 }
 if(H<0)pack=[];
 g2.pack=pack;g2.H=H;
 if(!d.over)g2.fetch=fetchFor(d,frames,side,key);
 return g2;
}

/** How each temperament celebrates (DESIGN.md §7), fitted to this dead ball: every run is shortened until it fits, never
 * given more time, and peaks after the goal's takeover lifts (at 1x), so the part a watcher sees is the celebration:
 *  - cold: a fist and a jog back; if a man set it up, a jog over to him first, a slap of hands;
 *  - fuse: goes wild (a loop round his way back, or straight at the man who set it up), the nearest piling on;
 *  - diva: off alone towards the corner flag of the goal he scored in, posing; the man who set it up chasing him;
 *  - heart: to his manager and the bench, the man who set it up and the nearest with him;
 *  - ambitious: no time for himself, first back on his spot, clapping them on for the next one;
 *  - unknown temperament, a man set it up: he runs to him and the nearest join them. */
function celebrate(d:LifeDead,frames:ReplayFrame[],side:0|1,lead:number,temper:Temper|null,assist:number,mates:readonly number[],second:boolean,key:string,live:(p:number)=>boolean):{moves:Move[];celeb:Celeb}|null{
 const t0=d.t0,lift=t0+LIFE_TAKEOVER_MS,span=d.end-PLAYER_MARGIN,p0=sample(frames,t0).players,hold=lift+600;
 const dist=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y),unit=(a:V2,b:V2)=>{const n=dist(a,b)||1;return {x:(a.x-b.x)/n,y:(a.y-b.y)/n};};
 const runFor=(m:number,v:number)=>clamp(1.5*m/v*1000,800,2600);
 /** How far apart two men stand celebrating (m): side by side, a token's width or so, never on top of each other. */
 const SIDE=.75,RING=1.5;
 const ast=assist>=0&&assist!==lead&&sideOfPos(assist)===side&&live(assist)?assist:-1;
 const moves:Move[]=[],lit=[lead],amp:Record<number,number>={};
 const add=(m:Move,holdTo=hold,fs?:number[])=>{const f=fitMove(frames,moves,m,t0,holdTo,fs);if(f)moves.push(f);return f;};
 const ring=(k:number,n:number,r:number)=>{const th=draw(key,t0,7)*Math.PI*2+k*Math.PI*2/Math.max(1,n);return {dx:Math.cos(th)*r,dy:Math.sin(th)*r};};
 // the scorer and the man who set it up run to each other and meet in the middle, shoulder to shoulder (side by side,
 // never on top of each other: review 25 Oct, the numbers hid)
 const toAssist=()=>{if(ast<0)return false;const u=unit(p0[lead],p0[ast]),gap=dist(p0[lead],p0[ast]);
  const s=add({pos:lead,a:t0+150,run:runFor(gap/2,7),R:0,span,f:1,to:{k:'mid',a:lead,b:ast,dx:u.x*SIDE,dy:u.y*SIDE},cap:PACK_VMAX});
  if(add({pos:ast,a:t0+150,run:runFor(gap/2,7),R:0,span,f:1,to:{k:'mid',a:lead,b:ast,dx:-u.x*SIDE,dy:-u.y*SIDE},cap:PACK_VMAX}))lit.push(ast);
  return !!s;};
 const pile=(ps:readonly number[],a:number,r:number)=>ps.filter(p=>p!==lead&&!moves.some(m=>m.pos===p)).forEach((p,k,all)=>{
  if(add({pos:p,a:a+k*150,run:runFor(dist(p0[p],p0[lead])+2,6.8),R:0,span,f:1,to:{k:'drawn',who:lead,...ring(k,all.length,r)}}))lit.push(p);});
 let chip:ChipKind='joy',base=.1,bench=false;
 switch(temper){
  case 'cold':chip='fist';base=.06;amp[lead]=0;toAssist();break;
  case 'fuse':chip='roar';
   if(!toAssist())add({pos:lead,a:t0+150,run:900,R:0,span,f:1,cap:PACK_VMAX,to:{k:'eng',who:lead,dx:0,dy:0,loop:{r:2.4,ms:2600,ph:draw(key,t0,8)*Math.PI*2,from:t0+150}}});
   pile(mates.slice(0,2),t0+550,RING);amp[lead]=.32;for(const p of lit)if(p!==lead)amp[p]=.24;break;
  case 'diva':{chip='star';base=.06;amp[lead]=.14;
   // off towards the corner flag of the goal he scored in, away from them all, and he stays out there on his own as he
   // makes his way back (a corner flag itself is too far to reach and get back from in a real goal's dead ball)
   const gx=side===0?L-1.6:1.6,cy=Math.sign(p0[lead].y||d.run.rest.y||1)*(HW-1.6),u=unit({x:gx,y:cy},p0[lead]),D=Math.min(7,dist(p0[lead],{x:gx,y:cy}));
   // (an easy drift out, so it adds little to the engine's own walk back and keeps fitting; still going as it lifts)
   add({pos:lead,a:t0+150,run:clamp(1.5*D/3.2*1000,1200,3500),R:0,span,f:1,cap:PACK_VMAX,to:{k:'eng',who:lead,dx:u.x*D,dy:u.y*D}},lift+700);
   // the man who set it up chases him, arriving late (not lit: the diva is alone in the light)
   if(ast>=0)add({pos:ast,a:t0+900,run:runFor(dist(p0[ast],p0[lead])+D,6.8),R:0,span,f:1,to:{k:'drawn',who:lead,dx:-u.x*RING,dy:-u.y*RING}});
   break;}
  case 'heart':{chip='heart';
   const b=second?{x:L-BENCH_X[side],y:-(HW-.9)}:{x:BENCH_X[side],y:HW-.9};
   const s=add({pos:lead,a:t0+150,run:runFor(dist(p0[lead],b),7.6),R:0,span,f:1,cap:PACK_VMAX,to:{k:'at',...b}},lift+700);
   bench=!!s&&s.f>=.3;
   pile([...(ast>=0?[ast]:[]),...mates].slice(0,2),t0+400,RING);for(const p of lit)amp[p]=.22;break;}
  case 'ambitious':{chip='clap';base=.06;amp[lead]=0;
   // no time for himself: first back on his spot, clapping them on for the next one (the ball out of the net and back
   // under his arm does not fit a real goal's dead ball: DESIGN.md §7.3)
   const end=sample(frames,span).players[lead];
   add({pos:lead,a:t0+300,run:clamp(1.5*Math.hypot(end.x-p0[lead].x,end.y-p0[lead].y)/7*1000,800,4200),R:0,span,f:1,cap:PACK_VMAX,to:{k:'at',x:end.x,y:end.y}},lift+700);
   break;}
  default:// temperament unknown, a man set it up
   if(!toAssist())return null;pile(mates.slice(0,1),t0+550,RING);for(const p of lit)amp[p]=.22;
 }
 const me=moves.find(m=>m.pos===lead),litTo=me?me.R:Math.min(span,lift+1500);
 return {moves,celeb:{kind:temper??'pack',chip,lit,litTo,amp,base,bench}};
}

/** A fuse squaring up after a foul (DESIGN.md §7): the fuse (the man fouled, else the one who gave it away) walks into
 * the other man's face and stands there, then a team-mate comes and walks him away; with nobody to fetch him he backs
 * off himself. Only with a fuse in it and a free kick long enough (a few a match), all of it inside the dead ball. */
function squareUp(d:LifeDead,frames:ReplayFrame[],c:Call,ids:number[],takerPos:number,temper:Input['temper']){
 if(!temper||c.by===undefined||c.on===undefined||d.end-d.t0<3500)return;
 const ok=(p:number)=>p>=0&&p!==takerPos&&!d.subbed.includes(p);
 // the man fouled if he is a fuse, else the one who gave it away (never the man about to take the kick, though the
 // other may be him)
 const fusePl=[c.on,c.by].find(q=>temper[q]==='fuse'&&ok(ids.indexOf(q)));if(fusePl===undefined)return;
 const otherPl=fusePl===c.on?c.by:c.on,fp=ids.indexOf(fusePl),op=ids.indexOf(otherPl);
 if(op<0||d.subbed.includes(op)||sideOfPos(fp)===sideOfPos(op))return;
 const p0=sample(frames,d.t0).players,gap=Math.hypot(p0[fp].x-p0[op].x,p0[fp].y-p0[op].y);if(gap>7)return;
 const span=d.end-PLAYER_MARGIN,n=gap||1,u={x:(p0[fp].x-p0[op].x)/n,y:(p0[fp].y-p0[op].y)/n};
 const a=d.t0+150,run=clamp(1.5*Math.max(0,gap-.95)/5*1000,500,1600),pull=a+run+1100;
 const face:Move={pos:fp,a,run,R:0,span,f:1,cap:6,to:{k:'eng',who:op,dx:u.x*.95,dy:u.y*.95},then:{at:pull,ms:800,to:{k:'eng',who:op,dx:u.x*3.4,dy:u.y*3.4}}};
 const mate=IDENTITY.filter(p=>p!==fp&&p!==op&&ok(p)&&p%5!==0&&sideOfPos(p)===sideOfPos(fp)).sort((x,y)=>Math.hypot(p0[x].x-p0[fp].x,p0[x].y-p0[fp].y)-Math.hypot(p0[y].x-p0[fp].x,p0[y].y-p0[fp].y))[0];
 const f1=fitMove(frames,[],face,d.t0,pull+800,[1,.85]);
 if(f1&&mate!==undefined&&Math.hypot(p0[mate].x-p0[fp].x,p0[mate].y-p0[fp].y)<14){
  const m:Move={pos:mate,a:d.t0+650,run:clamp(1.5*Math.hypot(p0[mate].x-p0[fp].x,p0[mate].y-p0[fp].y)/6.5*1000,600,1800),R:0,span,f:1,to:{k:'drawn',who:fp,dx:-u.y*.8+u.x*.3,dy:u.x*.8+u.y*.3}};
  const f2=fitMove(frames,[f1],m,d.t0,pull+200,[1,.8]);
  if(f2){d.moves=[f1,f2];d.square={fuse:fusePl,other:otherPl,until:pull+400};return;}
 }
 // nobody near enough to pull him away: he backs off by himself
 const alone=fitMove(frames,[],{...face,then:{at:pull,ms:900,to:{k:'eng',who:op,dx:u.x*2.6,dy:u.y*2.6}}},d.t0,pull+900,[1,.85]);
 if(alone){d.moves=[alone];d.square={fuse:fusePl,other:otherPl,until:pull+400};}
}

/** The pack's drawn places at t, given the engine's players then: each man towards his place round the group's centre. */
function packWeight(m:PackMate,t:number,t0:number,H:number,span:number){return t<t0?0:t<t0+m.run?smooth((t-t0)/m.run):t<H?1:t<span?1-smooth((t-H)/(span-H)):0;}
function packPlaces(eng:readonly V2[],pack:readonly PackMate[],t:number,t0:number,H:number,span:number):V2[]{
 const cx=pack.reduce((a,m)=>a+eng[m.pos].x,0)/pack.length,cy=pack.reduce((a,m)=>a+eng[m.pos].y,0)/pack.length;
 return pack.map(m=>{const w=packWeight(m,t,t0,H,span),e=eng[m.pos];return {x:lerp(e.x,cx+m.dx,w),y:lerp(e.y,cy+m.dy,w)};});
}
function packFits(frames:ReplayFrame[],d:LifeDead,pack:PackMate[],H:number,span:number){
 let prev:V2[]|null=null,prevE:V2[]|null=null;
 for(let t=d.t0;t<=span;t+=25){
  const eng=sample(frames,t).players,now=packPlaces(eng,pack,t,d.t0,H,span);
  if(prev&&prevE)for(let k=0;k<now.length;k++){const m=pack[k];
   const v=Math.hypot(now[k].x-prev[k].x,now[k].y-prev[k].y)/.025,ve=Math.hypot(eng[m.pos].x-prevE[m.pos].x,eng[m.pos].y-prevE[m.pos].y)/.025;
   if(v>Math.max(t<d.t0+m.run?PACK_VMAX:LIFE_VMAX,ve+.3))return false;
  }
  prev=now;prevE=eng;
 }
 return true;
}
/** The man who picks the ball out of the net and punts it upfield: the conceding side's nearest to it. */
function fetchFor(d:LifeDead,frames:ReplayFrame[],side:0|1,key:string):GoalLife['fetch']{
 const other=(1-side) as 0|1,endB=d.end-BALL_MARGIN,roll=450,rest=d.run.rest;
 const at=(t:number)=>sample(frames,t).players;
 const who=(t:number)=>{const q=at(t);return IDENTITY.filter(p=>sideOfPos(p)===other&&!d.subbed.includes(p)).sort((a,b)=>Math.hypot(q[a].x-rest.x,q[a].y-rest.y)-Math.hypot(q[b].x-rest.x,q[b].y-rest.y))[0];};
 // the punt: long enough to read, landing a couple of metres short of the spot
 let pos=who(endB-2000),from=at(endB-1800)[pos],dist=Math.hypot(from.x-d.spot.x,from.y-d.spot.y);
 const F=clamp(dist/16,.8,1.3)*1000,release=endB-roll-F;
 pos=who(release);from=at(release)[pos];dist=Math.hypot(from.x-d.spot.x,from.y-d.spot.y);
 // he picks it up once the takeover has gone (at 1x), never before the ball lies still, with time to walk back out
 // to where he punts from at a walk (a smoothstep's top speed is 1.5 times its average)
 const back=Math.hypot(rest.x-from.x,rest.y-from.y),backMs=Math.max(650,1.5*back/FETCH_WALK*1000)+100;
 const P=Math.min(release-backMs,Math.max(d.t0+3200,d.run.restAt+250));
 if(P<d.run.restAt||P<d.t0+600)return null;
 const there=at(P)[pos],walk=Math.hypot(there.x-rest.x,there.y-rest.y),W=clamp(1.5*walk/FETCH_WALK*1000,600,2400),walk0=Math.max(d.t0+300,P-W);
 if(walk>14||1.5*walk/((P-walk0)/1000)>LIFE_VMAX)return null;
 const k=Math.min(2.2,dist*.5),u=dist>0?{x:(from.x-d.spot.x)/dist,y:(from.y-d.spot.y)/dist}:{x:0,y:0};
 // the ball leaves his hands, held out in front of him (towards the pitch: deadBall's carry)
 const held={x:from.x+(from.x>L/2?-.35:.35),y:from.y};
 return {pos,walk0,P,release,F,apex:Math.min(6.5,.8+dist*.17+draw(key,d.t0,3)*.6),from:held,land:{x:d.spot.x+u.x*k,y:d.spot.y+u.y*k}};
}

// ---------- reactions ----------
const CHIP_MS=1800;
/** With the display's card (LifeCard): when what waited for today's takeover starts instead, for the goal at `t`: as
 * soon as the ball is seen in the net (nothing covers the pitch then; the card comes just before the kick). Without:
 * undefined (today's wait). */
function afterCard(card:LifeCard|undefined,t:number):number|undefined{return card?t+card.lead:undefined;}
function reactions(o:Input,deads:LifeDead[],raw:ReplayFrame[]):{chips:LifeChip[];mgr:MgrEvent[];final:LifeMoments['final'];relays:LifeRelay[]}{
 const chips:LifeChip[]=[],mgr:MgrEvent[]=[],relays:LifeRelay[]=[],frames=o.frames as ReplayFrame[],events=o.events;
 const half=events.find(e=>e.k==='half')?.t??Infinity,goals=events.filter(e=>e.k==='goal').map(e=>e.t);
 const at=(t:number)=>sample(frames,t);
 const shotQ=(side:0|1,t:number)=>{for(let i=events.length-1;i>=0;i--){const e=events[i];if(e.t>t)continue;if(t-e.t>3500)break;if(e.k==='shot'&&e.s===side)return e.q;}return undefined;};
 let final:LifeMoments['final']=null;
 for(const x of o.incidents){
  const s=x.side;
  switch(x.kind){
   case 'goal':case 'own_goal':{
    if(s===null)break;
    const d=deads.find(q=>q.goal&&x.t>q.from&&x.t<=q.t0+50),g=d?.goal;
    const st=at(x.t),ids=st.lineup??IDENTITY;
    // the scorer's joy (an own goal: the one leading the pack), once the takeover has gone (the display's card: as soon
    // as the ball is seen in the net)
    const lead=g?ids[g.lead]:x.kind==='goal'?x.actors[0]:undefined,until=d&&!d.over?d.end:undefined;
    const after=afterCard(o.card,x.t),wa=after!==undefined?{at:after}:{};
    // (his temperament's mark: a fist, a roar, a star, a heart; DESIGN.md §7)
    if(lead!==undefined)chips.push({t:x.t,player:lead,kind:g?.celeb?.chip??'joy',ms:2400,w:100,wait:true,until,...wa});
    // the other side: the own goal's man, else the one nearest the scorer (not the man fetching the ball)
    if(x.kind==='own_goal'&&x.actors[0]!==undefined)chips.push({t:x.t,player:x.actors[0],kind:'head',ms:CHIP_MS,w:90,wait:true,until,...wa});
    else if(g){const lp=st.players[g.lead],fp=g.fetch?.pos;
     const near=IDENTITY.filter(p=>sideOfPos(p)!==s&&p!==fp&&ids[p]>=0).sort((a,b)=>Math.hypot(st.players[a].x-lp.x,st.players[a].y-lp.y)-Math.hypot(st.players[b].x-lp.x,st.players[b].y-lp.y))[0];
     if(near!==undefined)chips.push({t:x.t,player:ids[near],kind:'head',ms:CHIP_MS,w:80,wait:true,until,...wa});}
    mgr.push({t:x.t,side:s,pose:'cheer',ms:6500,pri:3});
    // a heart who ran all the way to his bench: his manager opens his arms to him (with the display's card, nothing
    // hides his run: the arms open as he arrives)
    const me=d?.moves?.find(m=>m.pos===g?.lead);
    if(g?.celeb?.bench)mgr.push({t:x.t,side:s,pose:'out',ms:2200,pri:4,wait:true,...(after!==undefined?{at:Math.max(after,me?me.a+me.run*.6:after)}:{})});
    mgr.push({t:x.t,side:(1-s) as 0|1,pose:'head',ms:3600,pri:3},{t:x.t+3600,side:(1-s) as 0|1,pose:'cross',ms:2600,pri:2});
    // and towards the kick-off the conceding captain claps to rally them, their heads up again (pitchLife), and their
    // manager claps with him
    if(d&&!d.over&&g){
     const cap=IDENTITY.find(p=>sideOfPos(p)!==s&&!d.subbed.includes(p)&&o.header.players[ids[p]]?.captain);
     if(cap!==undefined)chips.push({t:g.rally,player:ids[cap],kind:'clap',ms:1500,w:85,until:d.end});
     mgr.push({t:g.rally,side:(1-s) as 0|1,pose:'clap',ms:1500,pri:3});}
    else if(d&&!d.over)mgr.push({t:d.end-150,side:(1-s) as 0|1,pose:'clap',ms:1500,pri:3});
    break;
   }
   case 'save':{
    if(s===null||x.actors[0]===undefined)break;
    const q=shotQ((1-s) as 0|1,x.t);
    // a real chance saved: the engine rated the shot a good one (about 4-9 a match, step 0's four matches)
    if(!(q!==undefined&&q>=.6))break;
    chips.push({t:x.t+150,player:x.actors[0],kind:'fist',ms:CHIP_MS,w:50,held:true});
    mgr.push({t:x.t+100,side:s,pose:'fist',ms:1800,pri:1},{t:x.t+100,side:(1-s) as 0|1,pose:'head',ms:1500,pri:1});
    break;
   }
   case 'chance':case 'wide':{
    if(s===null||x.actors[0]===undefined)break;
    const q=shotQ(s,x.t);
    if(x.kind==='wide'&&!(q!==undefined&&q>=.3))break;
    chips.push({t:x.t+150,player:x.actors[0],kind:'head',ms:CHIP_MS,w:60});
    mgr.push({t:x.t+100,side:s,pose:'head',ms:2200,pri:1});
    break;
   }
   case 'foul':{
    // given away (a free kick or a penalty is called for it): the man protests while the referee's tag shows
    const by=x.actors[0];if(by===undefined)break;
    const c=o.calls.find(k=>k.by===by&&k.from>=x.t-300&&k.from<=x.t+900);if(!c)break;
    const fs=o.header.players[by]?.side;if(fs!==0&&fs!==1)break;
    // a fuse squaring up (squareUp): his face for as long as he is in the other man's
    const sq=deads.find(q=>q.square&&Math.abs(q.t0-c.from)<60)?.square;
    if(sq)chips.push({t:c.from+250,player:sq.fuse,kind:'angry',ms:Math.max(CHIP_MS,sq.until-c.from-250),w:45});
    if(sq?.fuse!==by)chips.push({t:c.from+250,player:by,kind:'protest',ms:CHIP_MS,w:40});
    mgr.push({t:c.from+200,side:fs,pose:'out',ms:2000,pri:1});
    break;
   }
   case 'switch':{
    // the change of plan: he holds up his board, and the word goes from him to his nearest man and on through the team
    // (nearest first, then each to the man nearest him; the keeper too). Made at a goal's kick-off, it waits out the
    // takeover. The plan's own name is never shown (the commentary names the style).
    if(s===null)break;
    // each hop picks the man nearest the last one where they stand when that hop starts (at 1x), so the chain follows
    // the team as it moves rather than where it stood at the change
    const wait=goals.some(g=>Math.abs(g-x.t)<60),ids=at(x.t).lineup??IDENTITY,second=x.t>=half;
    // (the display's card: nothing covers the goal, so it does not wait, at any speed)
    const gt=goals.find(g=>Math.abs(g-x.t)<60)??x.t,after=wait?afterCard(o.card,gt):undefined,wa=after!==undefined?{at:after}:{};
    const s0=(after??x.t+(wait?LIFE_TAKEOVER_MS:0))+RELAY_LEAD;
    const disp=(p:V2)=>second?{x:L-p.x,y:-p.y}:p;
    const left=IDENTITY.filter(p=>sideOfPos(p)===s&&ids[p]>=0),order:number[]=[];let prev=-1;
    for(let k=0;left.length;k++){const q=at(s0+k*RELAY_HOP).players,cur=prev<0?{x:BENCH_X[s],y:BENCH_Y}:disp(q[prev]);
     left.sort((a,b)=>{const pa=disp(q[a]),pb=disp(q[b]);return Math.hypot(pa.x-cur.x,pa.y-cur.y)-Math.hypot(pb.x-cur.x,pb.y-cur.y);});
     prev=left.shift()!;order.push(ids[prev]);}
    relays.push({t:x.t,side:s,order,...(wait?{wait:true}:{}),...wa});
    mgr.push({t:x.t,side:s,pose:'board',ms:4600,pri:2,...(wait?{wait:true}:{}),...wa});
    break;
   }
   case 'substitution':{if(s===null)break;const m=o.subs.find(q=>q.t===x.t&&q.side===s);if(!m)break;
    mgr.push({t:x.t,side:s,pose:'point',ms:0,pri:2,board:m});
    // the man going off (life's way off, sub-moments.ts subLane): a pat as he walks past his manager; applause, from
    // wherever he leaves, for a man who scored or made a goal today (a keeper: three saves). Not the interval's.
    if(Math.abs(m.t-half)<100)break;
    const second=x.t>=half,lane=subLane(m,raw,1,second?-1:1,mgrX(second));
    const before=o.incidents.filter(q=>q.t<x.t);
    const big=before.some(q=>q.kind==='goal'&&(q.actors[0]===m.off||q.facts.assist===m.off))||before.filter(q=>q.kind==='save'&&q.actors[0]===m.off).length>=3;
    const mx=mgrX(second)[s],dir=(Math.sign(lane.off.to-mx)||1) as 1|-1;
    if(lane.five&&lane.off.reach)mgr.push({t:x.t,side:s,pose:big?'clap':'pat',ms:2400,pri:3,exit:{m,x:lane.off.to,dir,off:lane.off.ms}});
    else if(big)mgr.push({t:x.t,side:s,pose:'clap',ms:1800,pri:3,exit:{m,x:mx,dir,off:0}});
    break;}
   case 'end':{const sc=x.score,p:[MgrPose,MgrPose]=sc[0]===sc[1]?['out','out']:sc[0]>sc[1]?['cheer','head']:['head','cheer'];final={t:x.t,pose:p};break;}
  }
 }
 chips.sort((a,b)=>a.t-b.t);mgr.sort((a,b)=>a.t-b.t);
 return {chips,mgr,final,relays};
}

// ---------- the picture at t ----------
export interface LifeChipShown {pos:number;kind:ChipKind;alpha:number;w:number;held?:boolean}
/** One hop of a change of plan on its way: from the manager (`from` -1) or a position to a position, `k` of the way
 * there (0-1), fading with `alpha`. */
export interface LifeRelaySeg {side:0|1;from:number;to:number;k:number;alpha:number}
export interface LifeManager {side:0|1;x:number;y:number;pose:MgrPose;
 /** The pose answers a chance, not a goal (managers.ts mannered: a still man lets it pass). */ small?:true;
 /** The way he reaches (a pat, a handshake): +1 towards higher display x. */ dir?:1|-1;
 /** Full time: fading as he goes down the tunnel (1 = there; absent = always there). */ alpha?:number;
 /** Arms that alternate (waving, clapping): which of the two frames. */ beat:0|1;
 /** A hop, 0 (standing) to 1 (top of the jump). */ lift:number}
/** What the pitch draws besides the engine's state: players/ball replace the engine's (engine metres, the frame's own
 * orientation: turnPitch turns them with everything else); hop scales a marker (1 = none); managers are in display
 * metres (screen-fixed: the bench stays on the near side in both halves). */
export interface LifePicture {players:{x:number;y:number}[]|null;ball:V3|null;hop:number[]|null;chips:LifeChipShown[];managers:[LifeManager,LifeManager];
 /** The ball is dead: a mark only has to keep off the ball itself (nobody is playing it). */ dead:boolean;
 /** Who has the ball as drawn (replay player index, -1 nobody), when it differs from the engine's: after a goal the
  * kick-off taker is not shown as having it (nor named) until the punt reaches him. Null = the engine's. */ owner:number|null;
 /** Positions lit while they celebrate (the pack). */ glow:number[];
 /** A change of plan passing through the team now. */ relay:LifeRelaySeg[]}
/** What the renderer is handed (components/ballers/kit/pitch.ts). */
export type PitchLife=Pick<LifePicture,'hop'|'chips'|'managers'|'dead'|'glow'|'relay'>&{
 /** Full time: each position's opacity as he goes down the tunnel (1 = there; absent = all there). */ fade?:number[]|null;
 /** Bebe's scouts (a showcase match only; pitch-life-scouts.ts). Absent: none are drawn. */ scouts?:readonly ScoutShown[]|null};

/** The waiting stretch the playhead is in, if any. */
function calmAt(m:LifeMoments,t:number):LifeCalm|null{
 let lo=0,hi=m.calm.length-1,i=-1;
 while(lo<=hi){const mid=(lo+hi)>>1;if(m.calm[mid].from<=t){i=mid;lo=mid+1;}else hi=mid-1;}
 const c=m.calm[i];return c&&t<c.end?c:null;
}
/** Whether life draws the ball after the goal at `t` (not one the interval follows at once: the engine's own then). */
export const lifeHasGoal=(m:LifeMoments,t:number)=>m.deads.some(d=>!!d.goal&&t>d.from&&t<=d.t0+50);
/** The dead ball the playhead is in (after its last live frame, up to its last dead frame), if any. */
function deadAt(m:LifeMoments,t:number):LifeDead|null{
 let lo=0,hi=m.deads.length-1,i=-1;
 while(lo<=hi){const mid=(lo+hi)>>1;if(m.deads[mid].from<t){i=mid;lo=mid+1;}else hi=mid-1;}
 const d=m.deads[i];return d&&t<=d.end?d:null;
}
const wait=(rate:number)=>LIFE_TAKEOVER_MS*clamp(rate,.5,8);
/** A change of plan's relay: it starts this long after he raises his board, each hop takes RELAY_HOP, the lines stay
 * RELAY_HOLD after the last man has it, then fade; each man's mark shows RELAY_CHIP (ms). */
const RELAY_LEAD=700,RELAY_HOP=380,RELAY_HOLD=900,RELAY_FADE=450,RELAY_CHIP=1500;
const stretch=(rate:number)=>clamp(rate,1,2);

type LifeState={players:{x:number;y:number}[];ball:V3;lineup:number[]|null;owner?:number};
/** Life at t (ms). `st`: the engine's sampled state at t (replay sample()); `second`: the frame is drawn turned. A match
 * whose sides shrink (LifeSlots) is read in its ten places and handed back in the frame's own positions: a man who has
 * left is in neither, every other man is drawn exactly where life has him. */
export function pitchLife(m:LifeMoments,t:number,rate:number,st:LifeState,second:boolean):LifePicture{
 const sl=m.slots;if(!sl)return lifeAt(m,t,rate,st,second);
 const ids=onPitch(st.lineup),place=ids.map(i=>sl.of.get(i)??-1),ten=sample(sl.frames,t).players.map(p=>({x:p.x,y:p.y})),line:number[]=Array(10).fill(-1);
 place.forEach((s,k)=>{if(s>=0&&st.players[k]){ten[s]={x:st.players[k].x,y:st.players[k].y};line[s]=ids[k];}});
 const q=lifeAt(m,t,rate,{players:ten,ball:st.ball,lineup:line,...(st.owner!==undefined?{owner:st.owner}:{})},second);
 const pos=(s:number)=>s<0?-1:place.indexOf(s);
 return {...q,players:q.players?place.map((s,k)=>s>=0?q.players![s]:{x:st.players[k].x,y:st.players[k].y}):null,hop:q.hop?place.map(s=>s>=0?q.hop![s]:1):null,
  chips:q.chips.map(c=>({...c,pos:pos(c.pos)})).filter(c=>c.pos>=0),glow:q.glow.map(pos).filter(p=>p>=0),
  relay:q.relay.filter(r=>pos(r.to)>=0&&(r.from<0||pos(r.from)>=0)).map(r=>({...r,from:r.from<0?-1:pos(r.from),to:pos(r.to)}))};
}
function lifeAt(m:LifeMoments,t:number,rate:number,st:LifeState,second:boolean):LifePicture{
 const d=deadAt(m,t);
 let players:{x:number;y:number}[]|null=null,ball:V3|null=null,hop:number[]|null=null,owner:number|null=null;const glow:number[]=[];
 if(d){
  ball=deadBall(d,t,st.players);
  const g=d.goal,tb=d.back;
  // the taker's step over to the ball
  if(tb?.kind==='taker'&&tb.pos!==undefined&&tb.w0!==undefined&&tb.w1!==undefined&&t>tb.w0&&t<tb.w1){
   players=st.players.map(p=>({x:p.x,y:p.y}));players[tb.pos]=takerPlace(tb,d.run.rest,st.players[tb.pos],t);}
  if(g){
   const span=d.over?d.end:d.end-PLAYER_MARGIN;
   const out=st.players.map(p=>({x:p.x,y:p.y}));
   if(g.H>=0)packPlaces(st.players,g.pack,t,d.t0,g.H,span).forEach((q,k)=>{out[g.pack[k].pos]=q;});
   // the celebration by temperament, the scorer running to the man who set it up (human moments)
   if(d.moves)applyMoves(d.moves,t,st.players).forEach((q,pos)=>{out[pos]=q;});
   const f=g.fetch;
   if(f){const e=st.players[f.pos],w=fetchWeight(f,t);if(w>0)out[f.pos]={x:lerp(e.x,d.run.rest.x,w),y:lerp(e.y,d.run.rest.y,w)};}
   players=out;
   // the scoring side jumps (a scale pulse): the pack, lit, until it lets go; the others a little less, until they are
   // back on their spots (a celebration: each man as high as his temperament, a cold scorer not at all)
   const cel=g.celeb,until=cel?Math.max(cel.litTo+600,Math.min(span,d.t0+5200)):Math.max(g.H>=0?g.H+600:0,Math.min(span,d.t0+5200)),inPack=cel?cel.lit:[g.lead,...g.pack.map(q=>q.pos)];
   if(t>=d.t0&&t<until){const k=Math.abs(Math.sin(Math.PI*(t-d.t0)/450))*Math.min(1,(until-t)/600)*smooth((t-d.t0)/300);
    hop=Array(10).fill(1);for(let pos=0;pos<10;pos++){if(sideOfPos(pos)!==g.side||pos%5===0||d.subbed.includes(pos))continue;
     hop[pos]=1+(cel?cel.amp[pos]??(inPack.includes(pos)?.22:cel.base):inPack.includes(pos)?.22:.1)*k;}
    if(t<(cel?cel.litTo+300:g.H>=0?g.H+300:d.t0+2600))glow.push(...inPack);}
   // the side that conceded: heads down (a little smaller) until their captain claps them on
   if(!d.over&&t>=d.t0&&t<g.rally+500){const k=smooth((t-d.t0)/400)*(1-smooth((t-g.rally)/500));
    hop??=Array(10).fill(1);for(let pos=0;pos<10;pos++)if(sideOfPos(pos)!==g.side&&!d.subbed.includes(pos))hop[pos]=1-.1*k;}
   // the ball is in the net or in the keeper's hands: nobody is shown having it until the punt reaches the taker
   const arrive=d.over?Infinity:f?f.release+f.F:d.end-BALL_MARGIN;
   if(t<arrive)owner=-1;
  }
  else if(d.moves){// a fuse squaring up after a foul, and the team-mate walking him away
   const out=players??st.players.map(p=>({x:p.x,y:p.y}));applyMoves(d.moves,t,st.players).forEach((q,pos)=>{out[pos]=q;});players=out;}
 }
 // the marks showing now (the renderer drops the labelled man's and any near the ball, and keeps three)
 const ids=st.lineup??IDENTITY,chips:LifeChipShown[]=[];
 // waiting for the kick, nobody stands as a statue: a man standing still shifts his weight a little (never the taker,
 // never a man the celebration, the fetch or the pick-up is moving), easing to nothing just before the kick
 const c=calmAt(m,t);
 if(c){const taker=st.owner!==undefined&&st.owner>=0?ids.indexOf(st.owner):-1,moved=players?players.map((p,k)=>p.x!==st.players[k].x||p.y!==st.players[k].y):null;
  const out=players??st.players.map(p=>({x:p.x,y:p.y}));let any=false;
  for(let p=0;p<10;p++){const s=c.still[p];if(p===taker||moved?.[p]||!(t>s))continue;
   const w=smooth((t-s)/700)*(1-smooth((t-(c.end-PLAYER_MARGIN-500))/500));if(w<=0)continue;
   const per=4500+draw(m.key,c.from+p,21)*3500,ph=draw(m.key,c.from+p,22)*Math.PI*2,k=2*Math.PI*t/per;
   out[p]={x:out[p].x+Math.sin(k+ph)*.16*w,y:out[p].y+Math.sin(k*.6+ph*1.3)*.07*w};any=true;}
  if(any)players=out;}
 for(const c of m.chips){
  if(c.t>t)break;
  const from=c.at??(c.wait?c.t+wait(rate):c.t),len=Math.min(c.ms*stretch(rate),(c.until??Infinity)-from);
  if(t<from||t>=from+len)continue;
  const pos=ids.indexOf(c.player);if(pos<0)continue;
  const k=t-from,alpha=k<70?.5:k>len-260?Math.max(0,(len-k)/260):1;
  chips.push({pos,kind:c.kind,alpha,w:c.w,...(c.held?{held:true}:{})});
 }
 // a change of plan on its way: one hop after another, each man lighting up as the word reaches him
 const relay:LifeRelaySeg[]=[];
 for(const r of m.relays){
  const s0=(r.at??r.t+(r.wait?wait(rate):0))+RELAY_LEAD,n=r.order.length,end=s0+n*RELAY_HOP+RELAY_HOLD;
  if(t<s0||t>=end+RELAY_FADE)continue;
  const alpha=t<end?1:1-(t-end)/RELAY_FADE;
  r.order.forEach((p,k)=>{const b=s0+k*RELAY_HOP;if(t<b)return;const to=ids.indexOf(p);if(to<0)return;
   const from=k===0?-1:ids.indexOf(r.order[k-1]);
   relay.push({side:r.side,from,to,k:Math.min(1,(t-b)/RELAY_HOP),alpha});
   const lit=b+RELAY_HOP;if(t>=lit&&t<lit+RELAY_CHIP)chips.push({pos:to,kind:'plan',alpha:t-lit<70?.5:t>lit+RELAY_CHIP-260?Math.max(0,(lit+RELAY_CHIP-t)/260):1,w:70});});
 }
 // a substitution's two men slapping hands as they pass on one line (shown over the newcomer, his name below it)
 for(const fm of m.fives){const tm=subTiming(fm,rate);if(!tm.walk||t<fm.t)continue;const a=tm.start+tm.walk*.38,b=tm.start+tm.walk*.78;if(t<a||t>=b)continue;
  // (a match read in its ten places: the newcomer's place, LifeSlots; else the change's own position)
  const fp=m.slots?m.slots.of.get(fm.on)??-1:fm.pos;if(fp<0)continue;
  chips.push({pos:fp,kind:'five',alpha:t-a<70?.5:t>b-200?Math.max(0,(b-t)/200):1,w:75,held:true});}
 return {players,ball,hop,chips,managers:[manager(m,0,t,rate,second),manager(m,1,t,rate,second)],dead:!!d,owner,glow,relay};
}

function fetchWeight(f:NonNullable<GoalLife['fetch']>,t:number){
 if(t<f.walk0||t>=f.release-100)return 0;
 if(t<f.P)return smooth((t-f.walk0)/(f.P-f.walk0));
 return 1-smooth((t-f.P)/(f.release-100-f.P));
}

/** The drawn ball in a dead ball. */
function deadBall(d:LifeDead,t:number,eng:readonly V2[]):V3{
 const endB=d.end-BALL_MARGIN,g=d.goal,f=g?.fetch;
 if(f){
  if(t>=endB)return d.spot;
  if(t>=f.release+f.F){const k=1-Math.pow(1-(t-f.release-f.F)/(endB-f.release-f.F),2);return {x:lerp(f.land.x,d.spot.x,k),y:lerp(f.land.y,d.spot.y,k),z:0};}
  if(t>=f.release){const k=(t-f.release)/f.F;return {x:lerp(f.from.x,f.land.x,k),y:lerp(f.from.y,f.land.y,k),z:1+(f.apex-1)*4*k*(1-k)-k*1};}
  if(t>=f.P){// in his hands, held out in front of him (towards the pitch)
   const e=eng[f.pos],w=fetchWeight(f,t),x=lerp(e.x,d.run.rest.x,w),y=lerp(e.y,d.run.rest.y,w),dir=x>L/2?-1:1;return {x:x+dir*.35,y,z:1};}
  return runAt(d.run,t);
 }
 if(g){// a goal with no fetch (the match ended, or no time): in the net, or straight back on an arc
  if(d.over)return runAt(d.run,t);
  const ms=clamp(Math.hypot(d.run.rest.x-d.spot.x,d.run.rest.y-d.spot.y)/16,.8,1.3)*1000,at=Math.max(d.t0+300,endB-ms);
  return arc(runAt(d.run,at),d.spot,t,at,endB-at,4,runAt(d.run,t));
 }
 const b=d.back;
 if(!b)return t>=endB?d.spot:runAt(d.run,t);
 if(b.kind==='taker'&&b.pos!==undefined){
  // up into his hands, carried, put down on the spot
  if(t>=endB)return d.spot;
  if(t<b.at)return runAt(d.run,t);
  const e=takerPlace(b,d.run.rest,eng[b.pos],t),held={x:e.x,y:e.y,z:b.apex};
  if(t<b.at+PICK_MS){const k=smooth((t-b.at)/PICK_MS);return {x:lerp(d.run.rest.x,held.x,k),y:lerp(d.run.rest.y,held.y,k),z:lerp(0,held.z,k)};}
  if(t<endB-PICK_MS)return held;
  const k=smooth((t-(endB-PICK_MS))/PICK_MS);return {x:lerp(held.x,d.spot.x,k),y:lerp(held.y,d.spot.y,k),z:lerp(held.z,0,k)};
 }
 if(t>=b.at+b.ms)return d.spot;
 const now=runAt(d.run,t);if(t<b.at)return now;
 return arc(runAt(d.run,b.at),d.spot,t,b.at,b.ms,b.apex,now,b.kind==='carry');
}
function arc(a:V3,to:V3,t:number,at:number,ms:number,apex:number,before:V3,carry=false):V3{
 if(t<at)return before;
 const k=Math.min(1,(t-at)/ms),e=carry?smooth(k):k;
 return {x:lerp(a.x,to.x,e),y:lerp(a.y,to.y,e),z:lerp(a.z,0,k)+apex*4*k*(1-k)};
}

/** One manager at t (display metres). He never jumps (owner, 25 Oct: "the coach is teleporting"): the poses change at
 * once, but every step he takes (forward to point or wave them on, along his area to meet a man coming off) eases in
 * and back out within its own event, whatever else wins the pose meanwhile. */
function manager(m:LifeMoments,side:0|1,t:number,rate:number,second:boolean):LifeManager{
 const base=BENCH_X[side];
 const x0=trackX(m,side,t,second);
 let x=x0,y=BENCH_Y,pose:MgrPose='idle',beat:0|1=0,lift=0,dir:1|-1|0=0;
 let best:MgrEvent|null=null,from=0,until=0,fwd=0,step=0,stepDir:1|-1|0=0;
 for(const e of m.mgr){
  if(e.t>t)break;if(e.side!==side)continue;
  let a=e.t,b=e.t+e.ms*stretch(rate);
  if(e.board){const tm=subTiming(e.board,rate);a=tm.board;b=tm.boardTo;}
  else if(e.exit){const tm=subTiming(e.exit.m,rate);a=tm.start+tm.walk+(e.pose==='pat'?e.exit.off*Math.max(1,rate)-900:-200);b=a+e.ms*stretch(rate);}
  else if(e.at!==undefined){b=e.at+(b-a);a=e.at;}
  else if(e.wait){a+=wait(rate);b+=wait(rate);}
  if(t<a||t>=b)continue;
  const u=t-a,env=(ramp:number)=>smooth(u/ramp)*(1-smooth((u-(b-a-ramp))/ramp));
  if(e.pose==='point'||e.pose==='wave')fwd=Math.max(fwd,env(Math.min(400,(b-a)/2)));
  if(e.exit){const gx=second?L-e.exit.x:e.exit.x,d=(second?-e.exit.dir:e.exit.dir) as 1|-1,to=clamp(gx-d*.9,base-AREA_HALF+.6,base+AREA_HALF-.6);
   const w=env(Math.min(800,(b-a)/2)),s=clamp(to-x0,-1.4,1.4)*w;if(Math.abs(s)>=Math.abs(step)){step=s;stepDir=d;}}
  if(!best||e.pri>best.pri||(e.pri===best.pri&&a>=from)){best=e;from=a;until=b;}
 }
 x+=step;y-=.45*fwd;
 if(m.final&&t>=m.final.t){pose=m.final.pose[side];}
 else if(best){pose=best.pose;
  const u=t-from;
  // (down from the hop before the cheer ends, never dropped in a frame)
  if(pose==='cheer')lift=Math.abs(Math.sin(Math.PI*u/420))*(1-smooth((t-(until-350))/350));
  if(pose==='wave'||pose==='clap'||pose==='pat')beat=(Math.floor(u/(pose==='clap'?180:pose==='pat'?260:360))%2) as 0|1;
  if(best.exit)dir=stepDir||((second?-best.exit.dir:best.exit.dir) as 1|-1);
 }
 return {side,x,y,pose,beat,lift,...(dir?{dir}:{}),...(best?.pri===1&&pose==='head'?{small:true as const}:{})};
}
/** Where he stands following the play at t (display x): a little along his area towards the ball, smoothed. */
function trackX(m:LifeMoments,side:0|1,t:number,second:boolean){
 const base=BENCH_X[side],k=t/TRACK,i=Math.floor(k),tr=m.track,v=tr.length?(i>=tr.length-1?tr[tr.length-1]:lerp(tr[Math.max(0,i)],tr[Math.max(0,i)+1],k-i)):L/2;
 const bx=second?L-v:v;return base+clamp((bx-base)*.1,-1.6,1.6);
}
/** Both managers' places following the play at t (display x): the interval's and full time's pictures start from them
 * (and the interval ends on the kick-off's), so the whistle and the kick-off never move a manager in a frame. */
export const mgrTrack=(m:LifeMoments,t:number,second:boolean):[number,number]=>[trackX(m,0,t,second),trackX(m,1,t,second)];
export const lifeHalfX=(m:LifeMoments,half:number)=>({from:mgrTrack(m,half-1,false),to:mgrTrack(m,half,true)});

/** Life while the interval picture plays (the walk off and out): the managers stand at their spots, nothing else. */
export const lifeIdle=():PitchLife=>({hop:null,chips:[],dead:true,glow:[],relay:[],managers:[0,1].map(side=>({side,x:BENCH_X[side],y:BENCH_Y,pose:'idle',beat:0,lift:0})) as [LifeManager,LifeManager]});
/** The half-time team talk: where each manager stands for it (display metres; interval.ts IntervalInput.talk). */
export const LIFE_TALK={at:[{x:BENCH_X[0],y:BENCH_Y},{x:BENCH_X[1],y:BENCH_Y}]} as const;
/** The talk's gestures, a loop drawn per match and moment. */
const TALK_POSES:MgrPose[]=['point','out','point','wave','out','clap','point'];
/** The managers during the interval `u` ms in (of `length`): clapping the men in as they gather round him, then the talk
 * (pointing, arms out, waving them on, a clap), arms crossed when they rest, a clap as they go back out. */
export function lifeInterval(key:string,u:number,length:number,at?:{from:readonly [number,number];to:readonly [number,number]},stay?:readonly HalfStay[]):PitchLife{
 const out=Math.min(OUT_MS,length*.6),outFrom=length-out,rest=length*TALK_REST,talkFrom=EASE_MS+6000;
 const managers=[0,1].map(side=>{
  let pose:MgrPose='idle',beat:0|1=0,dir:1|-1|0=0;
  // a man staying behind at the break (his change): a pat for him as the others go out, then the clap
  const st=stay?.find(q=>q.side===side);
  if(st&&u>=outFrom&&u<outFrom+HALF_PAT){pose='pat';beat=(Math.floor((u-outFrom)/260)%2) as 0|1;dir=st.x<BENCH_X[side]?-1:1;}
  else if(u>=outFrom){if(u<outFrom+2500){pose='clap';beat=(Math.floor((u-outFrom)/180)%2) as 0|1;}}
  else if(u>=rest){if(u<rest+12000)pose='cross';}
  else if(u>=talkFrom){const seg=Math.floor((u-talkFrom)/1800);pose=TALK_POSES[Math.floor(draw(key,seg*2+side,11)*TALK_POSES.length)];
   if(pose==='clap'||pose==='wave')beat=(Math.floor((u-talkFrom)/(pose==='clap'?180:360))%2) as 0|1;}
  else if(u>=EASE_MS+1500){pose='clap';beat=(Math.floor(u/180)%2) as 0|1;}
  // from where he stood at the whistle to his spot, and out to where he stands at the kick-off (lifeHalfX)
  const base=BENCH_X[side],e=Math.min(1500,length/4),x=at?u<e?lerp(at.from[side],base,smooth(u/e)):u>length-e?lerp(base,at.to[side],smooth((u-(length-e))/e)):base:base;
  return {side,x,y:BENCH_Y,pose,beat,lift:0,...(dir?{dir}:{})};
 }) as [LifeManager,LifeManager];
 return {hop:null,chips:[],dead:true,glow:[],relay:[],managers};
}
/** The break's changes (the team talk on a long break): the man coming off stays behind by his manager as the others go
 * out (a pat from him, then he fades), and the man coming on walks out from the same spot in his place. Display metres. */
export interface HalfStay {side:0|1;player:number;x:number;y:number}
const HALF_PAT=1600,HALF_FADE=[1400,3200] as const;
/** Who stays behind at the break, and where (where the walk out starts from), or none on a short card. */
export function halfStays(subs:readonly SubMoment[],half:number,o:IntervalInput):HalfStay[]{
 if(o.length<60000)return [];
 const hs=subs.filter(m=>Math.abs(m.t-half)<100);if(!hs.length)return [];
 const at=intervalPicture(o,o.length-Math.min(OUT_MS,o.length*.6)).players;
 return hs.flatMap(m=>{const p=at[m.pos];return p?[{side:m.side,player:m.off,x:p.x,y:p.y}]:[];});
}
/** The ghosts of those staying behind, `u` ms into the break (for the renderer's substitution layer). */
export function halfGhosts(stay:readonly HalfStay[],u:number,length:number):{player:number;x:number;y:number;alpha:number}[]{
 const outFrom=length-Math.min(OUT_MS,length*.6),k=u-outFrom;
 if(!stay.length||k<0||k>=HALF_FADE[1])return [];
 return stay.map(q=>({player:q.player,x:q.x,y:q.y,alpha:1-smooth((k-HALF_FADE[0])/(HALF_FADE[1]-HALF_FADE[0]))}));
}
/** The renderer's part of a picture. */
export const lifeOfPicture=(p:LifePicture):PitchLife=>({hop:p.hop,chips:p.chips,managers:p.managers,dead:p.dead,glow:p.glow,relay:p.relay});

/** The technical areas (display metres), for the renderer. */
export const benchAreas=()=>BENCH_X.map(x=>({x0:x-AREA_HALF,x1:x+AREA_HALF,y0:AREA_Y[0],y1:AREA_Y[1]}));
/** The tunnel's two halves (display metres; home, away), for the renderer. */
export const tunnelHalves=()=>[{x0:TUNNEL.mid,x1:TUNNEL.x1,y0:TUNNEL.y0,y1:TUNNEL.y1},{x0:TUNNEL.x0,x1:TUNNEL.mid,y0:TUNNEL.y0,y1:TUNNEL.y1}];

// ---------- the switch ----------
/** Development only: `?life=1` turns life on for this tab on localhost (`?life=0` off). The production build drops it. */
export function readLifeSwitch():boolean{
 if(process.env.NODE_ENV==='production')return false;
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return false;
  const q=new URLSearchParams(window.location.search).get('life');
  if(q==='1')sessionStorage.setItem('ballers:life','1');else if(q==='0')sessionStorage.removeItem('ballers:life');
  return sessionStorage.getItem('ballers:life')==='1';}catch{return false;}
}
/** Development only: `?temper=fuse` (cold, fuse, diva, ambitious, heart) gives every man that temperament on localhost,
 * so each celebration can be watched on any match; anything else, or a production build: null (their own). */
export function readTemperOverride():Temper|null{
 if(process.env.NODE_ENV==='production')return null;
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return null;
  const q=new URLSearchParams(window.location.search).get('temper');return q&&TEMPERS.includes(q)?q as Temper:null;}catch{return null;}
}
/** Life on the pitch is on: the space's `pitch_life` row (your club's list folds it in when you have one). */
export const lifeOn=(club:{features?:string[]}|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('pitch_life'):!!space?.includes('pitch_life');
