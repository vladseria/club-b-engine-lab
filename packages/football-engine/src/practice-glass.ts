import {L,W} from './pitch.js';
import {clamp} from './model.js';
import type {Vec} from './movement.js';
import type {Option,PracticePlayer} from './practice.js';
import {flightSamples,reachableFlightMeeting,PASS_DRAG} from './practice-flight.js';
import type {Walls} from './practice-walls.js';

/**
 * Inside the Jar, the men with vision play the glass (MODES-SMARTER.md (a) and (b); the owner's yes, 19 Dec). Only with
 * glass on the touchlines (practice-walls.ts WALLS), only for a man who reads the game (reading BANK_READING or more), and
 * only ever as an option in the man on the ball's OWN list: nothing is added to the off-ball job search or the marking.
 *  - the bank pass: one option per team-mate at most, offered when the straight ground pass to him is risky and the two
 *    of them are on the same flank near the glass. It is struck at his meeting point mirrored across the glass, so the
 *    ball meets the glass and comes back to him; every forecast reads the rebound already (the shared ball step).
 *  - the self-pass: beside his one take-on, a knock into the glass past the defender in front of him, to run onto it.
 *    Offered only when one short forecast of that ball says he wins the race to it against every opponent.
 * Both are ground passes in every other way (the struck ball, its receiver's reception, the stats).
 */
export const BANK_READING=8;
/** The straight pass to him must read at least this risky before the glass is worth a thought. */
const BANK_FROM_RISK=.35;
/** Near the glass: the passer or the receiver within this many metres of the touchline (same flank). */
const BANK_NEAR=8;
/** What the glass costs a bank pass beside the straight one (a harder pass, a slower ball), and how a risk point
 * difference between the two is worth in the straight pass's own scale. */
const BANK_COST=.06,BANK_RISK_WORTH=.8;
/** The self-pass: a defender this far in front (m), the glass this near his outside (m), the man's own lead in the race
 * to the rebound (s) before it is worth it, and its value. */
const SELF_NEAR=[2.5,5.5],SELF_GLASS=6,SELF_LEAD=.25,SELF_BASE=.12,SELF_PER=.5,SELF_ARRIVE=4,SELF_TURN=.3,SELF_TURN_PER=.02;
const STRONGEST=24;

const dist=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
const depth=(side:number,x:number)=>side===0?x:L-x;
/** Where on the glass at y = edge a ball from `from` must meet it to come back to `to`. The glass is no mirror: it keeps
 * `keep` of the speed square to it and `slide` along it, so the ball leaves flatter than it came (the point solves
 * keep x a x (to.x - x) = slide x b x (x - from.x), a and b their distances from the glass; a mirror when keep = slide). */
export function glassPoint(from:Vec,to:Vec,edge:number,walls:Readonly<Walls>):Vec{
 const a=Math.abs(edge-from.y),b=Math.abs(edge-to.y),ka=walls.keep*a,sb=walls.slide*b;
 return {x:(ka*to.x+sb*from.x)/((ka+sb)||1e-9),y:edge};
}
/** The point a pass off the glass is struck at: on the line through the glass point, as far beyond it as its man is. */
export const unfold=(from:Vec,via:Vec,to:Vec):Vec=>{const d1=dist(from,via)||1,d2=dist(via,to);return {x:via.x+(via.x-from.x)/d1*d2,y:via.y+(via.y-from.y)/d1*d2};};
/** The kick speed (m/s) that reaches `to` off the glass at `arrive` m/s, the ball slowing PASS_DRAG a second as every
 * ball does and losing to the glass what the glass takes (its keep and slide, by the angle it meets it). Its flight (s). */
export function bankSpeed(from:Vec,via:Vec,to:Vec,arrive:number,walls:Readonly<Walls>):{speed:number;flight:number;glass:number}{
 const d1=dist(from,via),d2=dist(via,to),a=PASS_DRAG;
 const ux=(via.x-from.x)/(d1||1),uy=(via.y-from.y)/(d1||1),k=Math.hypot(walls.slide*ux,walls.keep*uy);
 const v1=Math.sqrt(Math.max(0,arrive*arrive+2*a*d2))/Math.max(.2,k),u0=Math.min(STRONGEST,Math.sqrt(v1*v1+2*a*d1));
 const v1r=Math.sqrt(Math.max(0,u0*u0-2*a*d1)),v2=Math.sqrt(Math.max(0,(k*v1r)**2-2*a*d2));
 return {speed:u0,flight:(u0-v1r)/a+(k*v1r-v2)/a,glass:(u0-v1r)/a};
}
type Lane=(from:Vec,to:Vec,defenders:PracticePlayer[],speed?:number)=>number;

/** The bank pass to `q`, beside his straight ground pass (`straight`, already in the list), or null. */
export function bankPass(p:PracticePlayer,q:PracticePlayer,players:readonly PracticePlayer[],straight:Option|undefined,walls:Readonly<Walls>,laneRisk:Lane):Option|null{
 if(!walls.touch||p.role==='GK'||q.role==='GK'||p.skills.reading<BANK_READING||!straight?.pass||straight.kind!=='pass')return null;
 if(straight.pass.risk<BANK_FROM_RISK||Math.sign(p.y||1)!==Math.sign(q.y||1))return null;
 const edge=Math.sign(q.y||1)*W/2;
 if(W/2-Math.abs(p.y)>BANK_NEAR&&W/2-Math.abs(q.y)>BANK_NEAR)return null;
 const to=straight.pass.aim,via=glassPoint(p,to,edge,walls);
 // the glass point must lie between them along the pitch (a ball back along the line to him is no bank)
 if(via.x<.8||via.x>L-.8||dist(p,via)<2||dist(via,to)<2)return null;
 const {speed,flight}=bankSpeed(p,via,to,Math.max(4,straight.pass.arrivalSpeed),walls);
 const outfield=players.filter(d=>d.side!==p.side&&d.role!=='GK') as PracticePlayer[];
 // its risk: the worse of its two legs, each read as he reads a lane (the second at the slower ball off the glass)
 const risk=Math.max(laneRisk(p,via,outfield,speed),laneRisk(via,to,outfield,speed*.7));
 if(risk>=straight.pass.risk)return null;
 const img=unfold(p,via,to);
 return {...straight,aim:img,score:straight.score+(straight.pass.risk-risk)*BANK_RISK_WORTH-BANK_COST,
  reason:'Culoarul e închis: joacă mingea în sticlă, pe lângă omul din fața lui, pentru coleg.',
  pass:{...straight.pass,aim:img,speed,flight,risk,meetingTime:flight},bank:{to,via,speed}};
}

/** The self-pass past the defender in front of him: a knock into the glass on the defender's outside, to run onto the
 * rebound beyond him, or null. One short forecast of that ball (the glass in it), and a race: his meeting with it
 * against every opponent's. */
export function selfPass(p:PracticePlayer,players:readonly PracticePlayer[],walls:Readonly<Walls>):Option|null{
 if(!walls.touch||p.role==='GK'||p.skills.reading<BANK_READING)return null;
 const ahead=players.filter(d=>d.side!==p.side&&d.role!=='GK'&&depth(p.side,d.x)>depth(p.side,p.x)+1&&dist(d,p)>=SELF_NEAR[0]&&dist(d,p)<=SELF_NEAR[1])
  .sort((a,b)=>dist(a,p)-dist(b,p))[0];
 if(!ahead||W/2-Math.abs(ahead.y)>SELF_GLASS)return null;
 const edge=Math.sign(ahead.y||1)*W/2,s=p.side===0?1:-1;
 const to={x:clamp(ahead.x+s*3,1,L-1),y:Math.sign(edge)*(W/2-1.5)},via=glassPoint(p,to,edge,walls);
 if(depth(p.side,via.x)<depth(p.side,p.x)||depth(p.side,via.x)>depth(p.side,to.x))return null;
 const {speed,flight,glass}=bankSpeed(p,via,to,SELF_ARRIVE,walls),img=unfold(p,via,to),len=dist(p,img)||1;
 const ball={x:p.x,y:p.y,z:0,vx:(img.x-p.x)/len*speed,vy:(img.y-p.y)/len*speed,vz:0,owner:null,mode:'pass' as const};
 const samples=flightSamples(ball,Math.min(2.4,flight+.6));
 // his own meeting is off the glass (he does not stop the ball he has just struck); theirs anywhere on its way
 const mine=reachableFlightMeeting(p,ball,0,samples.filter(q=>q.time>=glass));
 if(!mine)return null;
 let theirs=Infinity;
 // a ball played past them: each has to turn to it first (SELF_TURN, longer for a poor reader)
 for(const d of players)if(d.side!==p.side){const m=reachableFlightMeeting(d,ball,SELF_TURN+(10-d.skills.reading)*SELF_TURN_PER,samples);if(m)theirs=Math.min(theirs,m.time);}
 const lead=theirs-mine.time;
 if(lead<SELF_LEAD)return null;
 return {kind:'pass',target:p.id,aim:img,score:SELF_BASE+clamp(lead,0,1)*SELF_PER+(p.traits.dribble-.5)*.1,
  reason:'O trimite în sticlă, pe lângă omul din fața lui, și pleacă după ea.',
  pass:{aim:img,speed,flight:mine.time,arrivalSpeed:SELF_ARRIVE,risk:clamp(.4-lead*.4,.05,.4),controlRisk:0,reachMargin:lead,weight:'measured',meetingTime:mine.time},
  bank:{to:mine.aim,via,speed,self:true}};
}
