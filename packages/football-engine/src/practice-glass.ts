import {L,W} from './pitch.js';
import {clamp} from './model.js';
import type {Vec} from './movement.js';
import type {Option,PracticePlayer} from './practice.js';
import {flightSamples,reachableFlightMeeting,PASS_DRAG,preferredArrival} from './practice-flight.js';
import type {Walls} from './practice-walls.js';
import {groundPassRisk,groundControlChance,receptionTime,receiverLead,passPricing,priceGroundPass,firmArrival,RECEIVER_REACTION} from './practice-passing.js';
import type {GroundPass,PassPricing} from './practice-passing.js';
import type {ConnectionContext} from './practice-connections.js';
import {teammatePassObstruction} from './practice-lanes.js';
import {readKickHorizon} from './practice-possession.js';
import {readNoise} from './practice-perception.js';
import {strikePowerLimit} from './practice-striking.js';
import {WORLD} from './world.js';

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
 * ball does and losing to the glass what the glass takes (its keep and slide, by the angle it meets it), up to `limit`
 * (his strongest pass). Its flight (s), the time to the glass, its speed leaving the glass and arriving (0: it dies on the
 * way). */
export function bankSpeed(from:Vec,via:Vec,to:Vec,arrive:number,walls:Readonly<Walls>,limit=STRONGEST):{speed:number;flight:number;glass:number;after:number;arrival:number}{
 const d1=dist(from,via),d2=dist(via,to),a=PASS_DRAG;
 const ux=(via.x-from.x)/(d1||1),uy=(via.y-from.y)/(d1||1),k=Math.hypot(walls.slide*ux,walls.keep*uy);
 const v1=Math.sqrt(Math.max(0,arrive*arrive+2*a*d2))/Math.max(.2,k),u0=Math.min(limit,Math.sqrt(v1*v1+2*a*d1));
 const v1r=Math.sqrt(Math.max(0,u0*u0-2*a*d1)),v2=Math.sqrt(Math.max(0,(k*v1r)**2-2*a*d2));
 return {speed:u0,flight:(u0-v1r)/a+(k*v1r-v2)/a,glass:(u0-v1r)/a,after:k*v1r,arrival:v1r>0?v2:0};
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

// ---- honest glass plays (the owner, 20 Dec: "way too rare"; priced, not rationed) ----------------------------------

const GROUND_MAX=WORLD.ball.pass.groundMax.v,MIN_ARRIVAL=WORLD.ball.pass.minArrival.v,WEIGHT_BAND=WORLD.ball.pass.weightBand.v,SOFT_MIN=WORLD.ball.pass.softMin.v,SOFT_BELOW=WORLD.ball.pass.softBelow.v;
const bound=(v:Vec):Vec=>({x:clamp(v.x,.8,L-.8),y:clamp(v.y,-(W/2-1),W/2-1)});
/** How reliably a man sees an angle off the glass: vision as a scale, not a cliff (the owner, 20 Dec). Never at reading 4
 * or less, then evenly up to every look at 10: reading 5 one look in six, 6 one in three, 7 one in two, 8 two in three,
 * 9 five in six. */
export const GLASS_SIGHT_FROM=4,GLASS_SIGHT_SPAN=6;
export const glassSight=(reading:number)=>clamp((reading-GLASS_SIGHT_FROM)/GLASS_SIGHT_SPAN,0,1);
/** Whether he sees this angle at this look. His own read, smooth over the place and the moment (readNoise, keyed on the
 * angle: the team-mate, or his own knock), so an angle he sees stays seen for a while rather than flickering look to look;
 * over many looks he sees it glassSight of the time. */
export function seesGlass(p:PracticePlayer,key:string,time:number):boolean{
 const s=glassSight(p.skills.reading);if(s<=0)return false;if(s>=1)return true;
 return 1/(1+Math.exp(-1.702*readNoise(p,'glass',p,time,key)))<s;
}
/** The pricing of a pass to `toward` from the man's own, read once a decision (passPricing): only his read of when the
 * ball is away changes with where he strikes it. */
export const pricingToward=(base:PassPricing,p:PracticePlayer,toward:Vec):PassPricing=>({...base,read:{...base.read,lead:readKickHorizon(p,toward,'pass')}});
/** A ball off the glass, read as he reads any lane (groundPassRisk, his read of each opponent's reach): the worse of its
 * two legs, the first to the glass, the second from it with everyone (its man too) moved on as far as the ball took to
 * get there. */
function glassRisk(p:PracticePlayer,via:Vec,to:Vec,q:PracticePlayer,opponents:PracticePlayer[],ball:{speed:number;glass:number;after:number},pricing:PassPricing):number{
 const read=pricing.read,first=groundPassRisk(p,via,opponents,ball.speed,undefined,read);
 const on=(read.lead??0)+ball.glass,moved=<T extends PracticePlayer>(m:T):T=>({...m,x:m.x+m.vx*on,y:m.y+m.vy*on});
 return Math.max(first,groundPassRisk(via,to,opponents.map(moved),ball.after,moved(q),{...read,lead:0}));
}
/** A team-mate in the way of either leg (teammatePassObstruction, the second leg from the glass). */
const glassObstruction=(p:PracticePlayer,q:PracticePlayer,via:Vec,to:Vec,players:PracticePlayer[],ball:{flight:number;glass:number})=>
 Math.max(teammatePassObstruction(p,q,via,players,ball.glass),teammatePassObstruction({...p,x:via.x,y:via.y},q,to,players,ball.flight-ball.glass));
const weightOf=(arrival:number,preferred:number):GroundPass['weight']=>arrival<preferred-WEIGHT_BAND?'soft':arrival>preferred+WEIGHT_BAND?'firm':'measured';

/** The glass pass to `q`, priced as honestly as his straight pass (`straight`, its plan): the same terms (practice-passing
 * priceGroundPass: where and how it arrives against what it risks), with the glass's own facts. Off the touchline glass
 * on the shorter way round the two of them (one option per team-mate), at the comfortable weight for its whole length,
 * met where its man will be when the slower ball gets there; its risk the worse of its two legs, its length both. Or null
 * when there is no such ball (the glass point off the pitch, a leg too short, too long a ball, or one that dies). */
export function glassPass(p:PracticePlayer,q:PracticePlayer,players:PracticePlayer[],straight:GroundPass,walls:Readonly<Walls>,laneRisk:Lane,pricing:PassPricing,lastFrom='',held=0,context?:ConnectionContext):Option|null{
 if(!walls.touch||p.role==='GK'||q.role==='GK'||q.id===p.id)return null;
 const edge=Math.abs(W/2-p.y)+Math.abs(W/2-q.y)<=Math.abs(W/2+p.y)+Math.abs(W/2+q.y)?W/2:-W/2;
 const strike=(to:Vec,arrive:number)=>{const via=glassPoint(p,to,edge,walls),d1=dist(p,via),d2=dist(via,to);return {to,via,d1,d2,ball:bankSpeed(p,via,to,arrive,walls,strikePower(p,unfold(p,via,to)))};};
 // its weight chosen as a straight pass's is (groundPassCandidates: soft, measured or firm for its whole length, by the
 // same cost), each met where its man will be when that ball gets there (as a straight pass leads him)
 const length=dist(p,glassPoint(p,straight.aim,edge,walls))+dist(glassPoint(p,straight.aim,edge,walls),straight.aim),preferred=preferredArrival(length);
 let best:{plan:GroundPass;s:ReturnType<typeof strike>;cost:number}|undefined;
 for(const arrive of [Math.max(SOFT_MIN,preferred-SOFT_BELOW),preferred,firmArrival(length)]){
  const s=strike(bound(receiverLead(q,strike(straight.aim,arrive).ball.flight)),arrive),{to,via,d1,d2,ball}=s;
  if(via.x<.8||via.x>L-.8||d1<2||d2<2||d1+d2>GROUND_MAX||ball.arrival<MIN_ARRIVAL)continue;
  const risk=glassRisk(p,via,to,q,pricing.defenders,ball,pricing);
  const controlRisk=1-groundControlChance(q,{vx:(to.x-via.x)/d2*ball.arrival,vy:(to.y-via.y)/d2*ball.arrival});
  const reachMargin=ball.flight-receptionTime(q,to)-RECEIVER_REACTION;
  const cost=risk*(.8-p.traits.risk*.2)+controlRisk*.85+Math.max(0,-reachMargin)*.18+Math.abs(ball.arrival-preferred)*.012+ball.flight*.012;
  if(!best||cost<best.cost)best={s,cost,plan:{aim:to,speed:ball.speed,flight:ball.flight,arrivalSpeed:ball.arrival,risk,controlRisk,reachMargin,weight:weightOf(ball.arrival,preferred)}};
 }
 if(!best)return null;
 const {plan,s:{to,via,d1,d2,ball}}=best;
 const priced=priceGroundPass(p,q,players,plan,false,undefined,pricing,laneRisk,lastFrom,held,context,d1+d2,glassObstruction(p,q,via,to,players,ball));
 const img=unfold(p,via,to);
 return {...priced,aim:img,reason:'Vede unghiul: joacă mingea prin sticlă, la coleg.',pass:{...plan,aim:img,meetingTime:plan.flight},bank:{to,via,speed:ball.speed}};
}
/** His strongest pass that way (practice-striking strikePowerLimit), cut to the ball's top speed. */
const strikePower=(p:PracticePlayer,aim:Vec):number=>Math.min(STRONGEST,strikePowerLimit(p,p,aim));

/** The self-pass, priced as honestly as any pass (priceGroundPass, its man himself): a knock into the glass on the outside
 * of the nearest man in front of him (within SELF_REACH m), to run onto beyond him (SELF_BEYOND m past him, SELF_OFF m off
 * the glass) at a ball he can run onto (SELF_ARRIVE m/s). One short forecast of that ball (the glass in it) says where and
 * when he meets it off the glass; its risk is its two legs read as any lane, with that man in them. It stands beside his
 * take-on and his carries, and the best of them is taken. Or null (nobody in front, no such ball, he cannot meet it). */
export const SELF_REACH=8,SELF_BEYOND=3,SELF_OFF=1.5;
export function glassSelfPass(p:PracticePlayer,players:PracticePlayer[],walls:Readonly<Walls>,laneRisk:Lane,base:PassPricing,context?:ConnectionContext):Option|null{
 if(!walls.touch||p.role==='GK')return null;
 const ahead=players.filter(d=>d.side!==p.side&&d.role!=='GK'&&depth(p.side,d.x)>depth(p.side,p.x)+1&&dist(d,p)<=SELF_REACH).sort((a,b)=>dist(a,p)-dist(b,p))[0];
 if(!ahead)return null;
 const edge=Math.sign(ahead.y||p.y||1)*W/2,s=p.side===0?1:-1;
 const to={x:clamp(ahead.x+s*SELF_BEYOND,1,L-1),y:Math.sign(edge)*(W/2-SELF_OFF)},via=glassPoint(p,to,edge,walls);
 if(depth(p.side,via.x)<depth(p.side,p.x)||depth(p.side,via.x)>depth(p.side,to.x))return null;
 const img=unfold(p,via,to),ball=bankSpeed(p,via,to,SELF_ARRIVE,walls,strikePower(p,img)),len=dist(p,img)||1;
 if(ball.arrival<MIN_ARRIVAL*.5)return null;
 const flying={x:p.x,y:p.y,z:0,vx:(img.x-p.x)/len*ball.speed,vy:(img.y-p.y)/len*ball.speed,vz:0,owner:null,mode:'pass' as const};
 // his own meeting is off the glass (he does not stop the ball he has just struck)
 const mine=reachableFlightMeeting(p,flying,0,flightSamples(flying,Math.min(2.4,ball.flight+.6)).filter(q=>q.time>=ball.glass));
 if(!mine)return null;
 const pricing=pricingToward(base,p,img),d1=dist(p,via),d2=dist(via,mine.aim);
 const risk=glassRisk(p,via,mine.aim,p,pricing.defenders,ball,pricing);
 const plan:GroundPass={aim:mine.aim,speed:ball.speed,flight:mine.time,arrivalSpeed:ball.arrival,risk,controlRisk:0,reachMargin:0,weight:'measured'};
 const priced=priceGroundPass(p,p,players,plan,false,undefined,pricing,laneRisk,'',0,context,d1+d2,glassObstruction(p,p,via,mine.aim,players,{flight:mine.time,glass:ball.glass}));
 return {...priced,kind:'pass',target:p.id,aim:img,reason:'O trimite în sticlă, pe lângă omul din fața lui, și pleacă după ea.',
  pass:{...plan,aim:img,meetingTime:mine.time},bank:{to:mine.aim,via,speed:ball.speed,self:true}};
}

// ---- the probe (measurement only; never set in a match the app plays) ----------------------------------------------

/** What the glass offered at one decision of the man on the ball, beside what he chose: every honest glass option, seen
 * or not by his vision, its score after the same adjustments as his other options (the side's approach, being caught). */
export interface GlassProbe {reading:number;chosen:Option;best:number;banks:{o:Option;seen:boolean}[];self:{o:Option;seen:boolean}|null}
export let GLASS_PROBE:null|((probe:GlassProbe)=>void)=null;
export function setGlassProbe(f:typeof GLASS_PROBE){GLASS_PROBE=f;}
/** The honest glass options at this decision (glassPass to each team-mate whose straight pass is in `available`, and
 * glassSelfPass), each with whether his vision shows it now (seesGlass). Pure: reads, never changes the match. */
export function glassAlternatives(p:PracticePlayer,players:PracticePlayer[],available:readonly Option[],walls:Readonly<Walls>,laneRisk:Lane,time:number,lastFrom:string,held:number,context:ConnectionContext):{banks:{o:Option;seen:boolean}[];self:{o:Option;seen:boolean}|null}{
 const banks:{o:Option;seen:boolean}[]=[],done=new Set<string>();let base:PassPricing|undefined;
 const pricing=(toward:Vec)=>base?pricingToward(base,p,toward):(base=passPricing(p,toward,players,false,p));
 for(const o of available){
  if(o.kind!=='pass'||o.bank||!o.pass||!o.target||o.target===p.id||done.has(o.target))continue;
  done.add(o.target);
  const q=players.find(m=>m.id===o.target);if(!q)continue;
  const bank=glassPass(p,q,players,o.pass,walls,laneRisk,pricing(q),lastFrom,held,context);
  if(bank)banks.push({o:bank,seen:seesGlass(p,q.id,time)});
 }
 const self=glassSelfPass(p,players,walls,laneRisk,base??passPricing(p,p,players,false,p),context);
 return {banks,self:self?{o:self,seen:seesGlass(p,'self',time)}:null};
}
