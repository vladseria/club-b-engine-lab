// (Inside the Jar, a friendly mode) Where the ball meets the glass, for the watch screen's glint: a short, soft streak of light
// along the glass at the point it was struck (components/ballers/kit/pitch.ts glintsAt), so a viewer feels a ball played off
// it (the human-eye pass, 20 Dec: "seen, but never felt").
//
// Read from the replay alone, nothing stored: its `glass` events where it has them (each rebound, said at the tick after it:
// the frame at or before it is the rebound's own, kept for it), else (a Jar replay from before those events) from its frames:
// every rebound tick is a kept frame with the ball on the glass, its path turning there. Measured on the laptop's Jar replay:
// the frames give exactly the engine's 49 rebounds (ball within GLASS_NEAR of a glass line, outside the goal mouths, moving
// into it at GLASS_SPEED or faster, then out of it). A pure function of the playhead: paused, sought, at 4x or live, the same
// time gives the same picture.
import {frameAt, type ReplayEvent, type ReplayFrame} from './replay';

/** One meeting with the glass: when (ms), where on it (engine metres, in the middle of the glass), and which way it runs there (`x` a
 * touchline, along the pitch; `y` an end line). `bank` (The Glass House, 20 Dec): the glass met by a pass played off it on purpose
 * (a bank pass to a team-mate, or to himself past his man): its glint is longer and brighter, so a glass pass reads on the discs. */
export interface GlassTouch {t:number;x:number;y:number;along:'x'|'y';bank?:boolean}
/** A pass played off the glass on purpose meets it within this long of being struck (ms, match time). */
const BANK_REACH_MS=2600;
/** How long a glint lasts at 1x (match ms; a faster replay holds it longer in match time, as long on the screen). */
export const GLINT_MS=480;
const L=48,TOUCH=15,MOUTH=2.6,GLASS_NEAR=.1,GLASS_SPEED=1.5;

const onGlass=(x:number,y:number):GlassTouch['along']|null=>Math.abs(y)>=TOUCH-.5?'x':(x<=.5||x>=L-.5)&&Math.abs(y)>MOUTH?'y':null;
/** The point on the glass, in the middle of its thickness (kit/draw.ts GLASS.T: the glass stands from the line outwards), where
 * the glint lights the glass itself rather than its already bright inner face. */
const MID=.25;
const atLine=(x:number,y:number,along:'x'|'y')=>along==='x'?{x,y:Math.sign(y)*(TOUCH+MID)}:{x:x<L/2?-MID:L+MID,y};

/** Every meeting with the glass in a Jar replay, in time order (none in any other replay). */
export function glassTouches(frames:readonly ReplayFrame[],events:readonly Pick<ReplayEvent,'k'|'t'|'bk'>[]):GlassTouch[]{
 if(!frames.length)return [];
 const out:GlassTouch[]=[],ev=events.filter(e=>e.k==='glass');
 if(ev.length){
  // the bank passes (a pass event with `bk`): the next meeting with the glass after each, within reach, is its own
  const banks=(events as readonly Pick<ReplayEvent,'k'|'t'|'bk'>[]).filter(e=>e.k==='pass'&&!!e.bk).map(e=>e.t);
  let bi=0;
  for(const e of ev){const f=frames[Math.max(0,frameAt(frames as ReplayFrame[],e.t))];if(!f)continue;const x=f.b[0]/100,y=f.b[1]/100,along=onGlass(x,y);
   while(bi<banks.length&&banks[bi]<e.t-BANK_REACH_MS)bi++;
   const bank=bi<banks.length&&banks[bi]<=e.t;if(bank)bi++;
   if(along)out.push({t:f.t,...atLine(x,y,along),along,...(bank?{bank:true}:{})});}
  return out;
 }
 for(let i=1;i<frames.length-1;i++){
  const a=frames[i-1],f=frames[i],n=frames[i+1],x=f.b[0]/100,y=f.b[1]/100;
  const along=Math.abs(y)>=TOUCH-GLASS_NEAR?'x':(x<=GLASS_NEAR||x>=L-GLASS_NEAR)&&Math.abs(y)>MOUTH?'y':null;if(!along)continue;
  const k=along==='x'?1:0,v1=f.b[k]-a.b[k],v2=n.b[k]-f.b[k],dt=(f.t-a.t)/1000;
  if(v1*v2<0&&dt>0&&Math.abs(v1)/100/dt>=GLASS_SPEED)out.push({t:f.t,...atLine(x,y,along),along});
 }
 return out;
}

/** The glints at t (ms): each touch within its glint, its brightness rising quickly and falling slowly; `second`: the second
 * half's picture is turned round (half-view.ts turnPitch), so the point is too. */
export function glintsAt(touches:readonly GlassTouch[],t:number,rate=1,second=false):{x:number;y:number;along:'x'|'y';a:number;bank?:boolean}[]{
 const r=Math.max(1,rate),out:{x:number;y:number;along:'x'|'y';a:number;bank?:boolean}[]=[];
 for(const q of touches){if(q.t>t)break;const span=(q.bank?GLINT_MS*BANK_GLINT:GLINT_MS)*r;if(t>=q.t+span)continue;
  const k=(t-q.t)/span,a=k<.12?k/.12:Math.pow(1-(k-.12)/.88,1.6);
  out.push({x:second?L-q.x:q.x,y:second?-q.y:q.y,along:q.along,a:+a.toFixed(3),...(q.bank?{bank:true}:{})});}
 return out;
}
/** A bank pass's glint lasts this many times an ordinary one's. */
const BANK_GLINT=1.8;
/** (The Glass House) the passes each side played off the glass on purpose that met it (the Report's numbers: "Glass passes"):
 * the ball's next touch after the pass is the glass, within reach. (21 Dec, the lab's demo matches: most passes struck for the
 * glass are met by the receiver on the first leg, 1 of 10, 1 of 8 and 2 of 13 met the glass; those are straight passes on the
 * screen, so they are not counted as glass passes.) */
const TOUCHES=new Set(['glass','receive','turnover','tackle','shot','goal','save','out','clearance','pass','foul','offside','interception']);
export function glassPasses(events:readonly Pick<ReplayEvent,'k'|'bk'|'s'|'t'>[]):[number,number]{
 const n:[number,number]=[0,0],ev=[...events].sort((a,b)=>a.t-b.t);
 ev.forEach((e,i)=>{
  if(e.k!=='pass'||!e.bk||(e.s!==0&&e.s!==1))return;
  const next=ev.slice(i+1).find(x=>x.t>e.t&&TOUCHES.has(x.k));
  if(next?.k==='glass'&&next.t-e.t<=BANK_REACH_MS)n[e.s]++;
 });
 return n;
}
