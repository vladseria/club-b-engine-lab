// Half-time on the pitch (deliverables/ballers-half-time/DESIGN.md): the walk off at the whistle and the walk back out
// for the second half. View code, never engine code, and nothing stored: like sub-moments.ts and calls.ts it is a pure
// function of the playhead, so every viewer (live, behind, a replay, a Discord stream of one) sees the same picture at
// the same moment, and nothing here knows anything the whistle frame and the second half's first frame don't (live,
// before that frame is released, the engine's own kickoff spots read from the whistle frame: half-view.ts).
//
// The engine's interval takes no match time: the last first-half frame, then a cut (same instant) to the second half's
// kickoff with everyone on his spot. Between the two the screens play this, in DISPLAY metres (the second half already
// turned round, displayFrame below), so the benches stay where they are while the teams swap ends:
//   ease   0 .. EASE_MS        each man runs on with the speed he had at the whistle, slowing to a stop
//   off    from a staggered start, at walking pace, to his team's half of the bench touchline (a loose group on
//          it, each man a spot of his own), then stands there shifting his weight
//   out    the last OUT_MS of the interval: from there to his second-half kickoff spot, arriving as the interval ends
// The ball stays where it went dead until the walk out, then sits on the centre spot.
// `length` is the interval as this viewer gets it: the live break (five real minutes) or a replay's short card; with a
// card shorter than ease + out the walk off is cut short (the card covers it) and the walk out is compressed.
import type {ReplayFrame} from './replay';

/** Engine pitch (metres): length, half-width. */
const L=48,HW=15;
export const EASE_MS=1200;
export const OUT_MS=20000;
/** Walking pace (m/s), each man his own within the range. */
const WALK=[1.15,1.55] as const;
/** The team talk's walk (life on): a footballer heading off at the break, brisk, not running (owner, 25 Oct: the walk to
 * the manager looked strangely slow); the time it saves goes to the talk. */
const TALK_WALK=[1.9,2.4] as const;
/** The ball across a long break (life on, the live break or its replay stretch): picked up, carried, passed to the
 * kick-off taker and put on the spot. Shorter intervals (a replay's card) just send it to the spot on an arc. */
const BALL_LIFE_FROM=60000;
/** The walk out of a long break with the team talk (life on): the away side comes out first and the home side follows,
 * each over this share of the walk out, so the two teams swapping ends do not walk through each other in the centre
 * circle (review 25 Oct: a three-second pile-up of unreadable numbers). */
const OUT_SHARE=.7;
/** ...and the home side, coming out second, walks along the bench touchline (OUT_LANE, display y) until past halfway
 * (OUT_PAST) before turning up to its spots, behind the away men already standing on theirs. */
const OUT_LANE=HW-.1,OUT_PAST=L/2+2.5,OUT_CLEAR=2.6;
/** The bench touchline is the near one (display y +15, sub-moments.ts BENCH). The group stands ON it, straddling the
 * line: the pitch's frame ends about 2 m past the touchline and a token is a good metre and a half across on a phone,
 * so a group past the line was cut in half by the frame (review 22 Oct, S7). */
const BENCH_Y=HW-.8;
/** Each team's stretch of the bench touchline (display x): the home bench left of halfway, the away bench right, long
 * enough that five tokens stand side by side on a phone's pitch rather than in a heap. */
const BENCH_X:[[number,number],[number,number]]=[[5.5,22],[26,42.5]];
/** Live, the cut frame (the real kickoff spots) arrives 15 s before the restart; the walk out heads for the guess until
 * then and moves onto the real spots over these seconds, from this far before the end (the same seconds for everyone). */
export const BLEND_FROM=14000,BLEND_MS=3000;

export interface Pose {x:number;y:number;a:number}
/** A frame in display metres: the second half turned 180 degrees round the centre spot (the sides swap ends). */
export function displayPose(p:Pose,second:boolean):Pose{return second?{x:L-p.x,y:-p.y,a:p.a+Math.PI}:p;}
export const framePoses=(f:ReplayFrame,second:boolean):Pose[]=>f.p.map(q=>displayPose({x:q[0]/100,y:q[1]/100,a:q[2]/1000},second));
export const frameBall=(f:ReplayFrame,second:boolean)=>{const d=displayPose({x:f.b[0]/100,y:f.b[1]/100,a:0},second);return {x:d.x,y:d.y,z:f.b[2]/100};};

/** A stable 0-1 draw per (key, man), so the walk is the same for every viewer of the match. */
function draw(key:string,i:number,salt:number){let h=2166136261^salt;for(const c of `${key}|${i}`){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}h^=h>>>13;h=Math.imul(h,0x5bd1e995)>>>0;return ((h^h>>>15)>>>0)/4294967296;}
const smooth=(k:number)=>k*k*(3-2*k);
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));

export interface IntervalInput {
 /** The match id (the walk's seed). */ key:string;
 /** Display poses at the whistle (first half) and a moment before it (for the speed each man had). */ whistle:Pose[];before:Pose[];beforeMs:number;
 /** Display poses in the second half's first frame (kickoff spots, the ends swapped). */ kickoff:Pose[];
 /** Live: the kickoff spots as guessed from the whistle frame before the cut frame was held (half-view.ts kickoffGuess),
  * present once the real ones are: the walk out moves from the guess onto them over BLEND_MS. */ guess?:Pose[];
 /** The side of the man at each position, at the whistle and in the second half (a change at the interval swaps who stands there). */ sides:(0|1)[];
 /** Display ball at the whistle and at the restart (the centre spot). */ ball:{x:number;y:number};restartBall:{x:number;y:number};
 /** The interval as this viewer gets it (ms). */ length:number;
 /** Life on the pitch (pitch-life.ts), switch on: each side's manager on the bench touchline (display metres, home then
  * away). The walk off then ends in a team talk round him (a half ring on the pitch side of him, never over him), and
  * from `rest` (ms; TALK_REST of the interval by default) they stand looser, resting. Absent: today's walk exactly. */
 talk?:{at:readonly [{x:number;y:number},{x:number;y:number}];rest?:number;
  /** The ring's radius (m): big enough that this screen's tokens neither heap up nor cover the kitten (TALK_R at least). */ r?:number};
 /** (internal) the walk out's look back at the walk off: whether the break it comes from is a long one. */ long?:boolean;
}
export interface IntervalPicture {players:Pose[];ball:{x:number;y:number;z:number};
 /** 0 = walking off or standing, 1 = walking out. */ phase:'off'|'out'}

/** Where each man ends his walk off: his team's stretch of the bench touchline, spots spread along it in a loose group. */
function benchSpot(key:string,i:number,side:0|1,rank:number,count:number):{x:number;y:number}{
 const [a,b]=BENCH_X[side],slot=(rank+.5)/count;
 return {x:a+(b-a)*slot+(draw(key,i,3)-.5)*1.2,y:BENCH_Y+draw(key,i,4)*.6};
}
/** The team talk (life on): the ring round the manager, its radius (m, wide enough that a phone's big tokens clear the
 * kitten), the angles it spans (left to right, on the pitch side), and the looser group they rest in afterwards. */
const TALK_R=3.6,TALK_REST_R=5.6,TALK_FROM=160,TALK_TO=20;
/** The talk lasts until this share of the interval: the live break's 2:39, inside the programme's clear stretch of pitch
 * between its two reels of cards (2:20-3:00), so the step back into the rest is seen (review 25 Oct). */
export const TALK_REST=.53;
/** Where the man in slot `k` of `n` (left to right) stands for the talk, and where he rests afterwards. */
function talkSpot(key:string,i:number,at:{x:number;y:number},k:number,n:number,rest:boolean,ring=TALK_R):{x:number;y:number}{
 // resting: no longer a tidy ring, a loose group a few steps further off, each man where he likes
 const R=Math.max(TALK_R,ring),deg=n>1?TALK_FROM-(TALK_FROM-TALK_TO)*k/(n-1):90,th=(deg+(rest?(draw(key,i,8)-.5)*40:0))*Math.PI/180,r=rest?R+(TALK_REST_R-TALK_R)+(draw(key,i,9)-.5)*2.4:R;
 return {x:at.x+Math.cos(th)*r,y:at.y-Math.sin(th)*r};
}
/** Standing at the bench, nobody is a statue: each man shifts his weight, a slow sway of his own (a few tens of
 * centimetres, a period of 7 to 13 s), a pure function of the break's second like everything here. */
function idle(key:string,i:number,t:number):{x:number;y:number}{
 const p=7000+draw(key,i,6)*6000,ph=draw(key,i,7)*Math.PI*2,k=2*Math.PI*t/p;
 return {x:Math.sin(k+ph)*.32,y:Math.sin(k*.5+ph*1.7)*.12};
}

/** The picture `u` ms into the interval. */
export function intervalPicture(o:IntervalInput,u:number):IntervalPicture{
 const out=Math.min(OUT_MS,o.length*.6),outFrom=o.length-out,t=clamp(u,0,o.length);
 // life on, a replay's short card: no time for a team talk and back (it started the walk to the talk, then turned
 // round half way, owner 25 Oct), so everyone eases to a stop and walks straight onto his second-half spot over it
 if(o.talk&&!(o.long??o.length>=BALL_LIFE_FROM))return cardPicture(o,t);
 const ranks=o.sides.map((s,i)=>o.sides.slice(0,i).filter(x=>x===s).length),counts=[0,1].map(s=>o.sides.filter(x=>x===s).length);
 // the team talk (life on): each side's men take the ring's slots left to right in the order they stand at the whistle,
 // so nobody crosses another on the way; the rest begins at the interval's own share (kept through the walk out's
 // look back at where they were)
 const talk=o.talk?{...o.talk,rest:o.talk.rest??o.length*TALK_REST}:null;
 const slots=talk?o.whistle.map((w,i)=>o.whistle.map((q,j)=>({j,x:q.x})).filter(q=>o.sides[q.j]===o.sides[i]).sort((a,b)=>a.x-b.x||a.j-b.j).findIndex(q=>q.j===i)):null;
 // the ball's carrier (life on, a long break): the man nearest where it lay at the whistle picks it up on his way
 const stopOf=(w:Pose,i:number)=>{const b=o.before[i]??w,dt=Math.max(1,o.beforeMs)/1000,vx=(w.x-b.x)/dt,vy=(w.y-b.y)/dt,tau=EASE_MS/3000,f=tau*(1-Math.exp(-EASE_MS/1000/tau));
  return {x:clamp(w.x+vx*f,-1,L+1),y:clamp(w.y+vy*f,-HW-1,HW+1)};};
 const carrier=talk&&(o.long??o.length>=BALL_LIFE_FROM)?o.whistle.map((w,i)=>({i,d:Math.hypot(stopOf(w,i).x-o.ball.x,stopOf(w,i).y-o.ball.y)})).sort((a,b)=>a.d-b.d)[0]?.i??-1:-1;
 let held:{x:number;y:number;z:number}|null=null;
 const off=o.whistle.map((w,i)=>{
  const b=o.before[i]??w,dt=Math.max(1,o.beforeMs)/1000,vx=(w.x-b.x)/dt,vy=(w.y-b.y)/dt;
  // ease: on with the whistle's speed, slowing to a stop in EASE_MS (distance v * tau * (1 - e^-t/tau))
  const tau=EASE_MS/3000,e=Math.min(t,EASE_MS)/1000,k=tau*(1-Math.exp(-e/tau));
  const stop={x:clamp(w.x+vx*tau*(1-Math.exp(-EASE_MS/1000/tau)),-1,L+1),y:clamp(w.y+vy*tau*(1-Math.exp(-EASE_MS/1000/tau)),-HW-1,HW+1)};
  if(t<=EASE_MS)return {x:w.x+vx*k,y:w.y+vy*k,a:Math.hypot(vx,vy)>.3?Math.atan2(vy,vx):w.a};
  const WK=talk?TALK_WALK:WALK,spot=talk&&slots?talkSpot(o.key,i,talk.at[o.sides[i]],slots[i],counts[o.sides[i]],false,talk.r):benchSpot(o.key,i,o.sides[i],ranks[i],counts[o.sides[i]]),pace=WK[0]+(WK[1]-WK[0])*draw(o.key,i,1);
  const start=EASE_MS+draw(o.key,i,2)*2500,dx=spot.x-stop.x,dy=spot.y-stop.y,d=Math.hypot(dx,dy),walked=Math.max(0,(t-start)/1000)*pace;
  // the carrier: to the ball first, then with it under his arm to the talk
  if(i===carrier){const d1=Math.hypot(o.ball.x-stop.x,o.ball.y-stop.y),bx=spot.x-o.ball.x,by=spot.y-o.ball.y,d2=Math.hypot(bx,by);
   if(walked<d1){const f=walked/Math.max(1e-6,d1);return {x:stop.x+(o.ball.x-stop.x)*f,y:stop.y+(o.ball.y-stop.y)*f,a:Math.atan2(o.ball.y-stop.y,o.ball.x-stop.x)};}
   if(walked<d1+d2){const f=(walked-d1)/Math.max(1e-6,d2),x=o.ball.x+bx*f,y=o.ball.y+by*f;held={x,y,z:.9};return {x,y,a:Math.atan2(by,bx)};}}
  if(walked<=0)return {x:stop.x,y:stop.y,a:Math.atan2(dy,dx)};
  // at the bench, facing the pitch, swaying a little (eased in over his first two seconds there)
  if(walked>=d){const s=idle(o.key,i,t),k=smooth(clamp((walked-d)/pace/2,0,1));
   if(talk&&slots){
    // listening (a quieter sway, facing him), then, from the rest, a few steps back into a looser group
    const at=talk.at[o.sides[i]],r=smooth(clamp((t-talk.rest)/3000,0,1)),back=talkSpot(o.key,i,at,slots[i],counts[o.sides[i]],true,talk.r),q=.4+1.4*r;
    const x=spot.x+(back.x-spot.x)*r+s.x*k*q,y=spot.y+(back.y-spot.y)*r+s.y*k*q;
    // the carrier puts the ball down at his feet, on the pitch side of him
    if(i===carrier){const ux=x-at.x,uy=y-at.y,n=Math.hypot(ux,uy)||1;held={x:x+ux/n*.5,y:y+uy/n*.5,z:0};}
    return {x,y,a:Math.atan2(at.y-y,at.x-x)};}
   return {x:spot.x+s.x*k,y:spot.y+s.y*k,a:-Math.PI/2+(draw(o.key,i,5)-.5)*1.4};}
  const f=walked/d;return {x:stop.x+dx*f,y:stop.y+dy*f,a:Math.atan2(dy,dx)};
 });
 if(t<outFrom||out<=0)return {players:off,ball:held??{x:o.ball.x,y:o.ball.y,z:0},phase:'off'};
 // out: from wherever the walk off got to (on a short card, part way) to the kickoff spot, eased, arriving at the end
 const from=intervalPicture({...o,length:Number.POSITIVE_INFINITY,long:o.long??o.length>=BALL_LIFE_FROM,...(talk?{talk}:{})},outFrom).players;
 const kOf=outK(o,!!talk,outFrom,out),place=outPlace(o,!!talk,from,outFrom,out);
 // live: the guessed spots until the real ones are held, then onto them over the blend's seconds (a function of t, so
 // every viewer holding the cut frame by then draws the same; the guess is the engine's own answer, so there is
 // usually nothing to move)
 const w=o.guess?smooth(clamp((t-(o.length-BLEND_FROM))/BLEND_MS,0,1)):1;
 const target=o.guess&&w<1?o.kickoff.map((q,i)=>{const g=o.guess![i]??q;return {x:g.x+(q.x-g.x)*w,y:g.y+(q.y-g.y)*w,a:q.a};}):o.kickoff;
 const players=target.map((q,i)=>{const f=from[i]??q,k=kOf(i,t),p=place(i,t);
  return {x:p.x,y:p.y,a:k<.97?Math.atan2(q.y-f.y,q.x-f.x):q.a};});
 return {players,ball:talk?outBall(o,talk,from,out,outFrom,t,carrier,place):{x:o.restartBall.x,y:o.restartBall.y,z:0},phase:'out'};
}
/** Where the man at position i is on his walk out at t: from where the walk off left him to his kick-off spot (live: the
 * guessed spot until the real one is held, then onto it over the blend). With the team talk on a long break the home
 * side, coming out second, keeps to the bench touchline until it is past halfway (OUT_LANE). */
function outPlace(o:IntervalInput,talk:boolean,from:Pose[],outFrom:number,out:number){
 const kOf=outK(o,talk,outFrom,out),apart=talk&&o.length>=BALL_LIFE_FROM,end=o.length;
 // where each turns up the pitch: spread along the lane (the man whose spot is nearest the touchline first), so they
 // do not all funnel through one point
 const home=o.sides.map((_,i)=>i).filter(i=>o.sides[i]===0).sort((a,b)=>o.kickoff[b].y-o.kickoff[a].y||a-b),lane=o.sides.map((_,i)=>Math.max(0,home.indexOf(i)));
 const base=(i:number,tt:number)=>{const k=kOf(i,tt),w=o.guess?smooth(clamp((tt-(end-BLEND_FROM))/BLEND_MS,0,1)):1;
  const q0=o.kickoff[i],g=o.guess?.[i]??q0,q=o.guess&&w<1?{x:g.x+(q0.x-g.x)*w,y:g.y+(q0.y-g.y)*w}:q0,f=from[i]??q0;
  if(!(apart&&o.sides[i]===0))return {x:f.x+(q.x-f.x)*k,y:f.y+(q.y-f.y)*k};
  // the home side: along the bench touchline past halfway first, then up to his spot (one walk, eased as a whole)
  const r=lane[i],W={x:Math.max(f.x,Math.min(q.x,OUT_PAST+r*1.5)),y:OUT_LANE+(r%2)*.7},a=Math.hypot(W.x-f.x,W.y-f.y),b=Math.hypot(q.x-W.x,q.y-W.y),s=k*(a+b);
  if(s<=a){const u=a>0?s/a:1;return {x:f.x+(W.x-f.x)*u,y:f.y+(W.y-f.y)*u};}
  const u=b>0?(s-a)/b:1;return {x:W.x+(q.x-W.x)*u,y:W.y+(q.y-W.y)*u};};
 if(!apart)return base;
 // and steps round any away man in his way (a man standing on his spot by the touchline, or still walking to it)
 const away=o.sides.map((_,i)=>i).filter(i=>o.sides[i]!==0);
 return (i:number,tt:number)=>{const p=base(i,tt);if(o.sides[i]!==0)return p;
  // (never off his own spot at the end, however close the two kick-off spots)
  const last=1-smooth(clamp((kOf(i,tt)-.88)/.12,0,1));if(last<=0)return p;
  for(const j of away){const q=base(j,tt),dx=p.x-q.x,dy=p.y-q.y,d=Math.hypot(dx,dy);
   if(d<OUT_CLEAR){const n=d>1e-6?d:1,ux=d>1e-6?dx/n:0,uy=d>1e-6?dy/n:1,push=(OUT_CLEAR-d)*smooth(clamp(1.5-d/OUT_CLEAR,0,1))*last;p.x+=ux*push;p.y+=uy*push;}}
  return p;};
}
/** The short card with life on: the stop at the whistle, then one walk (up to speed and down again, a fifth of it each)
 * from there onto each man's second-half spot, arriving as the card ends; the ball sent to the spot on an arc. */
function cardPicture(o:IntervalInput,t:number):IntervalPicture{
 const len=o.length,go=Math.min(EASE_MS,len*.25),span=Math.max(1,len-go),k=trap((t-go)/span);
 const tau=EASE_MS/3000,stopK=(e:number)=>tau*(1-Math.exp(-Math.min(e,go)/1000/tau));
 const w=o.guess?smooth(clamp((t-(len-BLEND_FROM))/BLEND_MS,0,1)):1;
 const players=o.whistle.map((p,i)=>{const b=o.before[i]??p,dt=Math.max(1,o.beforeMs)/1000,vx=(p.x-b.x)/dt,vy=(p.y-b.y)/dt;
  const at=(e:number)=>({x:clamp(p.x+vx*stopK(e),-1,L+1),y:clamp(p.y+vy*stopK(e),-HW-1,HW+1)}),s=at(go);
  const q0=o.kickoff[i],g=o.guess?.[i]??q0,q=o.guess&&w<1?{x:g.x+(q0.x-g.x)*w,y:g.y+(q0.y-g.y)*w,a:q0.a}:q0;
  if(t<=go){const a=at(t);return {x:a.x,y:a.y,a:Math.hypot(vx,vy)>.3?Math.atan2(vy,vx):p.a};}
  return {x:s.x+(q.x-s.x)*k,y:s.y+(q.y-s.y)*k,a:k<.97?Math.atan2(q.y-s.y,q.x-s.x):q.a};});
 const R=o.restartBall,bk=smooth(clamp((t-go)/span,0,1)),d=Math.hypot(R.x-o.ball.x,R.y-o.ball.y);
 return {players,ball:{x:o.ball.x+(R.x-o.ball.x)*bk,y:o.ball.y+(R.y-o.ball.y)*bk,z:Math.min(3,.2*d)*4*bk*(1-bk)},phase:t<go?'off':'out'};
}
/** An even walk: up to speed over the first fifth, down from it over the last (0-1 of the way, from 0-1 of the time). */
const trap=(k:number)=>{const c=clamp(k,0,1),r=.2;return c<r?c*c/(2*r*(1-r)):c<1-r?(c-r/2)/(1-r):1-(1-c)*(1-c)/(2*r*(1-r));};
/** How far along his walk out the man at position i is at t (0-1, eased): everyone together, or (a long break with the
 * team talk) the away side first and the home side after it (OUT_SHARE). */
function outK(o:IntervalInput,talk:boolean,outFrom:number,out:number){
 const apart=talk&&o.length>=BALL_LIFE_FROM,span=apart?out*OUT_SHARE:out;
 return (i:number,t:number)=>smooth(clamp((t-outFrom-(apart&&o.sides[i]===0?out-span:0))/span,0,1));
}

/** The ball during the walk out (life on), never teleporting to the spot: on a long break the carrier passes it to the
 * kick-off taker (or keeps it, if he is the taker), who takes it out at his feet and puts it on the spot as the break
 * ends; on a short one it is sent to the spot on an arc. Exactly the restart ball at the end. */
function outBall(o:IntervalInput,talk:NonNullable<IntervalInput['talk']>,from:Pose[],out:number,outFrom:number,t:number,carrier:number,at:(i:number,t:number)=>{x:number;y:number}):{x:number;y:number;z:number}{
 const R=o.restartBall,end=o.length;
 // where the ball lies as the walk out starts: at the carrier's feet, or (short break) where it went dead
 const start=carrier>=0?(()=>{const p=at(carrier,outFrom),m=talk.at[o.sides[carrier]],ux=p.x-m.x,uy=p.y-m.y,n=Math.hypot(ux,uy)||1;return {x:p.x+ux/n*.5,y:p.y+uy/n*.5};})():o.ball;
 if(carrier<0){// a short break: kicked to the spot on an arc over the walk out
  const k=smooth(clamp((t-outFrom)/out,0,1)),d=Math.hypot(R.x-start.x,R.y-start.y);
  return {x:start.x+(R.x-start.x)*k,y:start.y+(R.y-start.y)*k,z:Math.min(3,.2*d)*4*k*(1-k)};}
 // the kick-off taker: the man whose kick-off spot is nearest the centre
 const taker=o.kickoff.map((q,i)=>({i,d:Math.hypot(q.x-R.x,q.y-R.y)})).sort((a,b)=>a.d-b.d)[0].i;
 const feet=(i:number,tt:number)=>{const p=at(i,tt),ux=R.x-p.x,uy=R.y-p.y,n=Math.hypot(ux,uy)||1,r=Math.min(.45,n);return {x:p.x+ux/n*r,y:p.y+uy/n*r,z:0};};
 const place=end-1600,set=end-200;
 if(t>=set)return {x:R.x,y:R.y,z:0};
 if(t>=place){const b=feet(taker,place),k=smooth((t-place)/(set-place));return {x:b.x+(R.x-b.x)*k,y:b.y+(R.y-b.y)*k,z:0};}
 if(taker===carrier)return t<outFrom+1200?{x:start.x+(feet(taker,outFrom+1200).x-start.x)*smooth((t-outFrom)/1200),y:start.y+(feet(taker,outFrom+1200).y-start.y)*smooth((t-outFrom)/1200),z:0}:feet(taker,t);
 // the pass: along the ground from the carrier's feet to where the taker will be
 const pass=outFrom+1500;if(t<pass)return {x:start.x,y:start.y,z:0};
 const meet0=feet(taker,pass),dist=Math.hypot(meet0.x-start.x,meet0.y-start.y),F=clamp(dist/11,.8,1.8)*1000,meet=feet(taker,pass+F);
 if(t<pass+F){const k=(t-pass)/F,e=1-(1-k)*(1-k);return {x:start.x+(meet.x-start.x)*e,y:start.y+(meet.y-start.y)*e,z:Math.min(.6,.04*dist)*4*k*(1-k)};}
 return feet(taker,t);
}
