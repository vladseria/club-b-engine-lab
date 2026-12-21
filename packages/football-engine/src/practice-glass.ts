import {L,W} from './pitch.js';
import {clamp} from './model.js';
import type {Vec,MovingBall,MovingPlayer} from './movement.js';
import {steer} from './movement.js';
import type {Option,PracticePlayer} from './practice.js';
import {flightSamples,reachableFlightMeeting,PASS_DRAG,preferredArrival} from './practice-flight.js';
import type {Walls,SightInput} from './practice-walls.js';
import {WALLS} from './practice-walls.js';
import {groundPassRisk,groundControlChance,receptionTime,receiverLead,passPricing,priceGroundPass,firmArrival,RECEIVER_REACTION} from './practice-passing.js';
import type {GroundPass,PassPricing} from './practice-passing.js';
import type {ConnectionContext} from './practice-connections.js';
import {teammatePassObstruction} from './practice-lanes.js';
import {readKickHorizon} from './practice-possession.js';
import {readNoise} from './practice-perception.js';
import {strikePowerLimit} from './practice-striking.js';
import {WORLD} from './world.js';

/**
 * Inside the Jar, the men play the glass (MODES-SMARTER.md (a) and (b), the owner's yes, 19 Dec; priced, not rationed, the
 * owner, 20 Dec: "way too rare"). Only with glass on the touchlines (practice-walls.ts WALLS), and only ever as an option
 * in the man on the ball's OWN list: nothing is added to the off-ball job search or the marking.
 *  - the glass pass (glassPass): one option per team-mate at most, wherever a ball off the glass to him exists, priced by
 *    his straight pass's own terms (practice-passing.ts priceGroundPass) with the glass's facts: two legs, a slower and
 *    longer ball. So he plays it when it is the better ball, safer or a better outcome for the risk.
 *  - the self-pass (glassSelfPass): beside his take-on and his carries, a knock into the glass past the man in front of
 *    him, priced as a pass to himself where one short forecast says he meets it.
 *  - vision: he sees a glass angle on glassSight of his looks (never at reading 3, always from 8), steady from look to look.
 * Both are ground passes in every other way (the struck ball, its receiver's reception, the stats); the men read where
 * it comes back on the shared forecast (the ball step every forecast shares; the chase and the receiver's run since 20 Dec).
 */
const SELF_ARRIVE=4,STRONGEST=24;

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

const GROUND_MAX=WORLD.ball.pass.groundMax.v,MIN_ARRIVAL=WORLD.ball.pass.minArrival.v,WEIGHT_BAND=WORLD.ball.pass.weightBand.v,SOFT_MIN=WORLD.ball.pass.softMin.v,SOFT_BELOW=WORLD.ball.pass.softBelow.v;
const bound=(v:Vec):Vec=>({x:clamp(v.x,.8,L-.8),y:clamp(v.y,-(W/2-1),W/2-1)});
/** How reliably a man sees an angle off the glass: vision as a scale, not a cliff (the owner, 20 Dec). Never at reading 3
 * or less, then evenly up to every look at 8 and above: reading 4 one look in five, 5 two in five, 6 three in five, 7 four
 * in five. (The owner's pick of 20 Dec, after lab run 50563554851: the first curve, 4 never to 10 always, gave 7.0 glass
 * passes a match; this one 10.7, of the same quality, goals and CPU alike.) */
export const GLASS_SIGHT_FROM=3,GLASS_SIGHT_SPAN=5;
/** The same scale on another curve (the Jar's `sight` setting, practice-walls.ts SightInput: never at `from`, every look at
 * `to`), for the lab and the dev demo. */
export const glassSight=(reading:number,curve?:Readonly<SightInput>)=>curve?clamp((reading-curve.from)/(curve.to-curve.from),0,1):clamp((reading-GLASS_SIGHT_FROM)/GLASS_SIGHT_SPAN,0,1);
/** Whether he sees this angle at this look. His own read, smooth over the place and the moment (readNoise, keyed on the
 * angle: the team-mate, or his own knock), so an angle he sees stays seen for a while rather than flickering look to look;
 * over many looks he sees it glassSight of the time (on the match's curve, when the Jar has one). */
export function seesGlass(p:PracticePlayer,key:string,time:number):boolean{
 const s=glassSight(p.skills.reading,WALLS?.sight);if(s<=0)return false;if(s>=1)return true;
 return 1/(1+Math.exp(-1.702*readNoise(p,'glass',p,time,key)))<s;
}
/** The pricing of a pass to `toward` from the man's own, read once a decision (passPricing): only his read of when the
 * ball is away changes with where he strikes it. */
export const pricingToward=(base:PassPricing,p:PracticePlayer,toward:Vec):PassPricing=>({...base,read:{...base.read,lead:readKickHorizon(p,toward,'pass')}});
/** A ball off the glass, read as he reads any lane (groundPassRisk, his read of each opponent's reach): the worse of its
 * two legs. The first to the glass. The second from it, with the time the ball took to get there spent: every opponent
 * has watched it struck and run at the way it will come back (towards the nearest point of the second leg, as far as he
 * gets from how he was moving, by the lane read's own reach; the second leg's own read then charges his reaction once, as
 * for any pass), and its man has gone on as he was going. A ball off the glass gives them that time (run 2, 20 Dec: priced without it, glass passes read as safe as the
 * straight ones and their side kept 75% of them, against 91% of ground passes; run 3: with every opponent at full speed
 * from the strike, the second leg read 0.79 risky on average against the straight pass's 0.29, and no self-pass was ever
 * worth it). With no man (q null) the second
 * leg has no receiver's end (a self-pass, met where the forecast says, behind the ball). */
function glassRisk(p:PracticePlayer,via:Vec,to:Vec,q:PracticePlayer|null,opponents:PracticePlayer[],ball:{speed:number;glass:number;after:number},pricing:PassPricing):{risk:number;legs:[number,number]}{
 const read=pricing.read,first=groundPassRisk(p,via,opponents,ball.speed,undefined,read);
 const on=(read.lead??0)+ball.glass,dx=to.x-via.x,dy=to.y-via.y,len2=dx*dx+dy*dy||1;
 const chasing=<T extends PracticePlayer>(m:T):T=>{
  const u=clamp(((m.x-via.x)*dx+(m.y-via.y)*dy)/len2,0,1),c={x:via.x+dx*u,y:via.y+dy*u},d=dist(m,c);
  if(d<1e-6)return m;
  // as far as he gets in that time from how he is moving, by the lane read's own reach (groundPassRisk: what he carries
  // that way, then accelerating to his pace); going on at the speed he has reached
  const ux=(c.x-m.x)/d,uy=(c.y-m.y)/d,towards=clamp(m.vx*ux+m.vy*uy,-m.pace,m.pace),speeding=Math.min(on,(m.pace-towards)/m.acceleration);
  const reach=Math.max(0,towards*speeding+.5*m.acceleration*speeding*speeding+m.pace*(on-speeding)),run=Math.min(d,reach),speed=Math.max(0,Math.min(m.pace,towards+m.acceleration*on));
  return {...m,x:m.x+ux*run,y:m.y+uy*run,vx:ux*speed,vy:uy*speed};
 };
 const moved=<T extends PracticePlayer>(m:T):T=>({...m,x:m.x+m.vx*on,y:m.y+m.vy*on});
 const second=groundPassRisk(via,to,opponents.map(chasing),ball.after,q?moved(q):undefined,{...read,lead:0});
 return {risk:Math.max(first,second),legs:[first,second]};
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
  const risk=glassRisk(p,via,to,q,pricing.defenders,ball,pricing).risk;
  const controlRisk=1-groundControlChance(q,{vx:(to.x-via.x)/d2*ball.arrival,vy:(to.y-via.y)/d2*ball.arrival});
  const reachMargin=ball.flight-receptionTime(q,to)-RECEIVER_REACTION;
  const cost=risk*(.8-p.traits.risk*.2)+controlRisk*.85+Math.max(0,-reachMargin)*.18+Math.abs(ball.arrival-preferred)*.012+ball.flight*.012;
  if(!best||cost<best.cost)best={s,cost,plan:{aim:to,speed:ball.speed,flight:ball.flight,arrivalSpeed:ball.arrival,risk,controlRisk,reachMargin,weight:weightOf(ball.arrival,preferred)}};
 }
 if(!best)return null;
 const {plan,s:{to,via,d1,d2,ball}}=best;
 const priced=priceGroundPass(p,q,players,plan,false,undefined,pricing,laneRisk,lastFrom,held,context,d1+d2,glassObstruction(p,q,via,to,players,ball));
 const img=unfold(p,via,to);
 return {...priced,aim:img,reason:'Vede unghiul: joacă mingea prin sticlă, la coleg.',pass:{...plan,aim:img,meetingTime:plan.flight},bank:{to,via,speed:ball.speed,glass:ball.glass}};
}
/** His strongest pass that way (practice-striking strikePowerLimit), cut to the ball's top speed. */
const strikePower=(p:PracticePlayer,aim:Vec):number=>Math.min(STRONGEST,strikePowerLimit(p,p,aim));

/** (21 Dec, the glass pass; GLASS-PASS.md) While he sets a glass pass his team-mate keeps moving, so it is re-aimed every
 * tick at where that man will be, as a straight pass is (practice.ts, the prepared pass's refresh, groundPass): off the
 * same glass, at the weight he chose (its arrival speed), struck from the ball, met where the man's lead says on the flight
 * of the ball as it would now be struck. Or null when no such ball exists any more (the glass point off the pitch, a leg too
 * short, too long a ball, or one that dies): the plan he has stands, and his release re-check decides. Its risk is the
 * one he priced at the decision (the release re-check reads the lane again). Before, the refresh re-planned it as a straight
 * ground pass to the man's feet: a glass pass he had set was struck straight at him with the glass pass's label. */
export function glassReaim(p:PracticePlayer,from:Vec,q:PracticePlayer,plan:GroundPass,bank:NonNullable<Option['bank']>,walls:Readonly<Walls>):{aim:Vec;pass:GroundPass;bank:NonNullable<Option['bank']>}|null{
 const edge=Math.sign(bank.via.y||1)*W/2,arrive=plan.arrivalSpeed;
 const strike=(to:Vec)=>{const via=glassPoint(from,to,edge,walls);return {to,via,d1:dist(from,via),d2:dist(via,to),ball:bankSpeed(from,via,to,arrive,walls,strikePower(p,unfold(from,via,to)))};};
 const {to,via,d1,d2,ball}=strike(bound(receiverLead(q,strike(bank.to).ball.flight)));
 if(via.x<.8||via.x>L-.8||d1<2||d2<2||d1+d2>GROUND_MAX||ball.arrival<MIN_ARRIVAL)return null;
 const img=unfold(from,via,to);
 return {aim:img,pass:{...plan,aim:img,speed:ball.speed,flight:ball.flight,arrivalSpeed:ball.arrival,meetingTime:ball.flight},bank:{...bank,to,via,speed:ball.speed,glass:ball.glass}};
}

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
 const read=glassRisk(p,via,mine.aim,null,pricing.defenders,ball,pricing),risk=read.risk;
 const plan:GroundPass={aim:mine.aim,speed:ball.speed,flight:mine.time,arrivalSpeed:ball.arrival,risk,controlRisk:0,reachMargin:0,weight:'measured'};
 const priced=priceGroundPass(p,p,players,plan,false,undefined,pricing,laneRisk,'',0,context,d1+d2,glassObstruction(p,p,via,mine.aim,players,{flight:mine.time,glass:ball.glass}));
 return {...priced,kind:'pass',target:p.id,aim:img,reason:'O trimite în sticlă, pe lângă omul din fața lui, și pleacă după ea.',
  pass:{...plan,aim:img,meetingTime:mine.time},bank:{to:mine.aim,via,speed:ball.speed,self:true,glass:ball.glass,legs:read.legs}};
}

/** (Inside the Jar, 20 Dec) receptionTarget on the shared forecast: the first point of the ball's real way (the glass in
 * it, flightSamples) that a man running at it from now gets within 0.65 m of in time, the nearest miss otherwise, at the
 * same leads (every 0.15 s to 2.55 s) and by the same running preview. On the straight line a ball heading into the glass
 * had no point past the line, so its man ran at the glass. */
export function glassReception(p:MovingPlayer,ball:MovingBall):Vec{
 const samples=flightSamples(ball,2.6,.05);
 let best={x:ball.x,y:ball.y},bestGap=Infinity;
 for(let i=3;i*.05<=2.55+1e-9;i+=3){
  const lead=i*.05,s=samples.find(q=>Math.abs(q.time-lead)<.026);if(!s)continue;
  const aim={x:s.x,y:s.y};if(aim.x<.3||aim.x>L-.3||Math.abs(aim.y)>W/2-.3)continue;
  const preview={...p};
  for(let t=0;t<lead;t+=.05)steer(preview,aim,Math.min(.05,lead-t),p.pace);
  const gap=dist(preview,aim);
  if(gap<bestGap){best=aim;bestGap=gap;}
  if(gap<.65)break;
 }
 return best;
}

// ---- the probe (measurement only; never set in a match the app plays) ----------------------------------------------

/** What the glass offered at one decision of the man on the ball, beside what he chose: every honest glass option, seen
 * or not by his vision, its score after the same adjustments as his other options (the side's approach, being caught). */
export interface GlassProbe {reading:number;chosen:Option;best:number;available:readonly Option[];banks:{o:Option;seen:boolean}[];self:{o:Option;seen:boolean}|null}
export let GLASS_PROBE:null|((probe:GlassProbe)=>void)=null;
/** (20 Dec, the owner: "I also see them running towards where the ball is when it's aimed towards the glass") Where each
 * man steered at a tick while nobody had the ball (from where he stood, before moving), beside that tick's ball. */
export interface SteerRecord {id:string;side:number;role:string;x:number;y:number;vx:number;vy:number;pace:number;acceleration:number;aim:Vec;kind:string;intended:boolean}
export let STEER_PROBE:null|((tick:{time:number;ball:MovingBall;men:SteerRecord[]})=>void)=null;
export function setSteerProbe(f:typeof STEER_PROBE){STEER_PROBE=f;}
/** (20 Dec; a lab experiment only, never set in a match the app plays) added to every self-pass's value, so the men play
 * the ones they have and the lab sees what really becomes of them against what they were priced at. 0: nothing. */
export let SELF_PUSH=0;
export function setSelfPush(v:number){SELF_PUSH=v;}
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
