import type {Role,Side,Skills} from './model.js';
import {L,W,GH} from './pitch.js';
import type {StateId} from './practice-states.js';
import type {SwitchTrigger} from './practice-switch.js';
import {switchDue} from './practice-switch.js';
import {forwardRank} from './practice-headcount.js';

/**
 * Cards in friendlies (22 Dec 2026: deliverables/ballers-friendlies/CARDS-ENGINE.md, from the 15 Dec spike,
 * evidence/2026-12-15-cards-reach/REACH.md; the owner's picks and notes in deliverables/ballers-friendlies/cards-catalogue/
 * HIS-PICKS-22DEC.md, which win over the older card texts). Opt-in, matches only: with no `cards` key (or an empty list)
 * none of this code runs and the match is byte-identical to one played before it existed. Cards play in every friendly
 * mode (a plain match, `mode: 'jar'`, `mode: 'survival'`).
 *
 * A card is `{id, side, power}`: the side that picked it, and which power. Everything else is PRINTED on the card and
 * lives here in POWERS: when it fires (the score it needs, not before which second on the clock the match shows, from the
 * second half only), where it may fire (live play, a stoppage, the half-time interval, each of their corners, full time),
 * how long its window lasts, and whose men it touches. The spike's `trigger` / `notBefore` stay as optional overrides of
 * the printed condition (tests, demos, the lab's forced runs).
 *
 * What a card does lives in practice.ts, behind `if(cardBook)`, each beside the piece of football it bends (the hooks are
 * listed in CARDS-ENGINE.md). This file is the book: the catalogue, validation, who fires when, the windows, and the pure
 * reads the hooks share (who the striker is, the offside line, the camp spots).
 *
 * What the result carries: `result.cards` (each card as it went: `times` for a card that fires more than once); a `card`
 * event when a window opens (`on: true`, its planned close) and when it closes before full time (`on: false`); the
 * `state` events of every man it puts in a state (practice-states.ts); and a `cardMoment` event for each visible thing
 * it does (CardMomentKind).
 * No dice: no power draws. A card that needs them gets its own stream (rng(seed ^ salt ^ CARD_SALT)), never one of the
 * match's own streams.
 */
export type PowerId='ten-out-of-ten'|'the-man-he-will-be'|'phantom-penalty'|'no-whistle'|'ghost-tackle'|'the-line'|'fly-keeper'|'trojan-corner'|'shut-the-shop'|'the-tunnel'|'not-over'|'earthquake';
/** The score the card needs, from its side's view. */
export type CardScore='any'|'losing'|'winning'|'not-losing'|'not-ahead';
/** Where it may fire: `live` at the first tick of live play where it holds (or a stoppage, whichever comes first);
 * `interval` at the half-time interval (the second half's kick-off is set); `corner` at each of their corners;
 * `full-time` as the clock reaches full time. */
export type CardMoment='live'|'interval'|'corner'|'full-time';
/** Whose men a window touches, and which of them. */
export type CardMen='striker'|'youngest-two'|'keeper'|'outfield'|'all'|'none';
export interface Power {
 /** The plain rule, as printed (English, the friendlies' UI language). */ text:string;
 score:CardScore;
 /** Not before this second on the clock the match shows. */ notBefore:number;
 /** From the second half only: never in the first half's last attack, whatever its clock says. */ secondHalf?:true;
 fires:CardMoment;
 /** The window, match seconds from the fire; 0 = an instant (one thing happens); null = to full time. */ seconds:number|null;
 /** Whose men: the side that played it, the other side, or both. */ hits:'own'|'their'|'both';
 /** Which of those men are in the window's state (if any). Fixed at the fire, except `outfield` / `all`, which take a
  * man who comes on during the window too. */ men:CardMen;
 state?:StateId;
 /** It fires again at every moment that matches (Trojan Corner: every one of their corners). */ repeats?:true;
}
export const MINUTE=60;
/**
 * The catalogue: each card's printed rule. The moments and lengths that were the builder's call (recorded in
 * CARDS-ENGINE.md "Choices") are marked (choice).
 */
export const POWERS:Record<PowerId,Power>={
 /** The owner (22 Dec): "Give him perfect 10 in everything if you're losing … not tire anymore too and it can last until
  * the end of the game (or 7:30 minutes max …). No need to make him shoot on sight though - just set all his skills
  * to 10." From 7:30 as printed; to full time, which from 7:30 is 7:30 at most. */
 'ten-out-of-ten':{text:'When you are losing, from 7:30: your striker gets a perfect 10 in every skill and stops tiring, to the final whistle.',
  score:'losing',notBefore:450,secondHalf:true,fires:'live',seconds:null,hits:'own',men:'striker',state:'perfect'},
 /** The owner: "a variation of that … keep it lower time but 2 players". Half-time as printed; 2:00 (choice). */
 'the-man-he-will-be':{text:'At half-time: your two youngest outfield players play as the men they could become, every skill at 10, for 2 minutes.',
  score:'any',notBefore:0,fires:'interval',seconds:2*MINUTE,hits:'own',men:'youngest-two',state:'prime'},
 /** The owner: "Let's put it from half-time". At any score (choice: the brief's reading; the older text said "when
  * you're losing"). Armed from the second half; it strikes the first time one of yours has the ball in their box. */
 'phantom-penalty':{text:'From half-time, the next time one of yours has the ball in their box: a penalty for a foul nobody saw. Once a match.',
  score:'any',notBefore:450,secondHalf:true,fires:'live',seconds:0,hits:'own',men:'none'},
 /** At any score from 7:30, 2:00, both sides (as printed). */
 'no-whistle':{text:'From 7:30, for 2 minutes: no fouls are called and everyone goes into every tackle as hard as he can. Nobody is hurt, only shaken.',
  score:'any',notBefore:450,secondHalf:true,fires:'live',seconds:2*MINUTE,hits:'both',men:'all',state:'hard'},
 /** At any score from 10:00, 1:00 (as printed). The ghosts are drawn only when one strikes (the owner). */
 'ghost-tackle':{text:'From 10:00, for 1 minute: each of their outfield players is taken out by a ghost the first time he sprints with the ball or runs in behind in your half.',
  score:'any',notBefore:600,fires:'live',seconds:MINUTE,hits:'their',men:'none'},
 /** When you are winning, from 10:00 (choice: the card's own moment, kept), 1:30. Offside for THEIR attackers only, and
  * your back line steps up (your side plays a high line while it is open; first lab screen without it: 0.3 calls a match). */
 'the-line':{text:'When you are winning, from 10:00, for 1 minute 30: offside is called against their attackers.',
  score:'winning',notBefore:600,fires:'live',seconds:90,hits:'their',men:'none'},
 /** When you are losing, from 12:00. (Tuning round, 22 Dec: 0:45, a deep midfielder while his side has the ball, and home
  * at full speed the moment it is lost; the first build's 1:00 as an attacking midfielder up front throughout sank its
  * holder, 36 goals into the empty goal against 8 in 42 windows.) */
 'fly-keeper':{text:'When you are losing, from 12:00, for 45 seconds: your keeper joins in as a fifth outfield player whenever you have the ball, and races home when you lose it.',
  score:'losing',notBefore:720,fires:'live',seconds:45,hits:'own',men:'keeper',state:'flying'},
 /** The owner: "make it happen at every one of their corners". From 2:00 (as printed). The window: their keeper up from
  * the corner until 20 s after the kick or the moment your side has the ball, whichever comes first (TROJAN_AFTER). */
 'trojan-corner':{text:'At every one of their corners from 2:00: a forged note sends all five of theirs forward, their keeper too. Clear it and their goal is empty.',
  score:'any',notBefore:120,fires:'corner',seconds:null,hits:'their',men:'keeper',state:'flying',repeats:true},
 /** From 13:00 unless you are losing, to the final whistle. No slow restarts by hand (the owner): only the men's distance. */
 'shut-the-shop':{text:'From 13:00, unless you are losing: your whole side camps in front of your goal and clears everything, to the final whistle.',
  score:'not-losing',notBefore:780,fires:'live',seconds:null,hits:'own',men:'outfield',state:'camped'},
 /** At half-time if you are not ahead: their best-rated man on the first half stays in the tunnel (the owner: "the one
  * that's the most highly rated at that point in that game's performance at half-time"). */
 'the-tunnel':{text:'At half-time, unless you are ahead: their best-rated player of the first half cannot come out for the second half.',
  score:'not-ahead',notBefore:0,fires:'interval',seconds:0,hits:'their',men:'none'},
 /** The owner: "Make it 2 minutes." If you are losing as the clock reaches full time, the match plays on 2:00 more, your
  * five thrown forward. */
 'not-over':{text:'If you are losing at 15:00, the match plays on for 2 more minutes with all of yours thrown forward.',
  score:'losing',notBefore:0,fires:'full-time',seconds:2*MINUTE,hits:'own',men:'all',state:'all-in'},
 /** The owner (22 Dec, on the Scissors spike; named Earthquake the same day): "Keep it under no score condition, just happens at
  * min 10 or something in that game, keep it until final. And not 'domnul foarfeca', let's just do an earthquake type of
  * thing." At 10:00 at any score, in live play (an earthquake doesn't wait for a throw-in) or at a stoppage that comes
  * first, to full time, both sides. The pitch splits along halfway (practice-split.ts): the keeper and the two most
  * defensive keep their half, the two most attacking go up, and nobody crosses it again. No state: the crack is the mark. */
 'earthquake':{text:'At 10:00 an earthquake splits the pitch along halfway: to the final whistle nobody crosses it. Your keeper and two stay home, two go up. Both sides.',
  score:'any',notBefore:600,secondHalf:true,fires:'live',seconds:null,hits:'both',men:'none'},
};
/** Each card's name as the friendlies print it (English), for the engine's Romanian event lines. */
export const CARD_NAMES:Record<PowerId,string>={'ten-out-of-ten':'Ten Out of Ten','the-man-he-will-be':'The Man He\'ll Be','phantom-penalty':'Phantom Penalty',
 'no-whistle':'No Whistle','ghost-tackle':'Ghost Tackle','the-line':'The Line','fly-keeper':'Fly Keeper','trojan-corner':'Trojan Corner',
 'shut-the-shop':'Shut the Shop','the-tunnel':'The Tunnel','not-over':'Not Over','earthquake':'Earthquake'};
export const MAX_CARDS=1;// per side
/** Trojan Corner: their keeper goes back to being a keeper this long after the corner is kicked (or as soon as the ball
 * is yours). The card's "one corner, and 0:20 after it". */
export const TROJAN_AFTER=20;
/** Ghost Tackle: how long the ghost's man stays down (the card's four seconds), and what counts as a sprint with the ball
 * (his speed as a share of his top speed now) or a run in behind (a `run` job at this share of his top speed). */
export const GHOST_DOWN=4,GHOST_SPRINT=.8,GHOST_RUN=.7;
/** No Whistle: a challenge's hit is this much harder; a man who loses the ball to a tackle, or is fouled and played on,
 * lies NO_WHISTLE_DOWN s at least; a man knocked flat, or who would have been hurt, is only shaken, his legs heavy for
 * SHAKEN_SECONDS. (Lab: at x1.6 alone 6 men went down in 36 windows; floored only through body contact, 15 in 18.) */
export const NO_WHISTLE_HIT=2,NO_WHISTLE_DOWN=1.5,SHAKEN_SECONDS=10;
/** The Line: an attacker level with the line (within this, m) is onside. */
export const OFFSIDE_LEVEL=.3;
/** Shut the Shop: the camp's depth from the goal line (m, campSpots: the first build's line), and the zone (m from the
 * goal line) where they still go to the ball: inside it the press, the tackle and the block are theirs as ever, and the
 * camper nearest the man on the ball goes to him; outside it nobody leaves the camp. (Tuning round: the camp is a wall on
 * an arc CAMP_RADIUS m out from the goal's centre, at the box edge, facing the ball, shoulder to shoulder CAMP_GAP m apart:
 * it stands in the lanes the ball would take to goal. Before it, a straight line 5.5 m out conceded 22 against 15; with the
 * wall 16 against 11 in 36 windows. A second try, all but the two deepest pushing out while the card side has the ball,
 * conceded 20 against 11 and was taken out: whatever the wall's shape their shots double, from inside 16 m.) */
export const CAMP_DEPTH=5.5,CAMP_ZONE=14,CAMP_RADIUS=7.5,CAMP_GAP=1.6;
/** The Line (tuning round): while its window is open and the other side has the ball, the card side's outfielders hold a
 * line LINE_GAP m goal-side of the ball (never deeper than LINE_MIN m from their goal, never past halfway) instead of
 * following their men; the man given the press, and the one nearest the man on the ball, still go to it. Their attackers
 * keep making their runs (they don't know about the line), so the ones beyond it are offside. */
export const LINE_GAP=6,LINE_MIN=12;
/** Fly Keeper: the role he plays while his side has the ball (tuning round: a deep midfielder, nearer home); he goes up
 * only when his side has the ball in the other half, and never further than FLY_DEEPEST m from his own goal. */
export const FLY_ROLE:Role='DM',FLY_DEEPEST=30;
/** Phantom Penalty (tuning round): the card's kick is aimed this far inside the post (m), to the side its taker chose. */
export const SPOT_KICK_INSIDE=.4;
/** Phantom Penalty: the fouled man goes down a beat late (s on the floor). */
export const PHANTOM_DOWN=1.2;

export interface CardInput {id:string;side:Side;power:PowerId;
 /** Optional override of the printed condition (tests, demos, the lab's forced runs): the change of plan's words. */ trigger?:SwitchTrigger;
 /** Optional override of the printed not-before (a second on the clock the match shows). */ notBefore?:number;
 /** (The Man He'll Be, optional) the side's ages by squad id; without it the injuries key's ages are read. */ age?:Record<string,number>}
/** One card as it went: `from` when it (first) fired, `until` when its window closes (planned; it may be past full time:
 * the match ended first). `times`: every second it fired, for a card that fires more than once. Neither when it never
 * fired. */
export interface CardRecord {id:string;side:Side;power:PowerId;status:'waiting'|'fired';from?:number;until?:number;times?:number[];
 /** (Earthquake) who keeps which half: every man's at the quake (`zones`: 0 the half his side defends, 1 the far half), and
  * every later change (`moves`: a substitute taking his man's, a Survival kick-off re-forming a side). */ split?:SplitRecord}
export interface SplitRecord {zones:Record<string,0|1>;moves:{id:string;at:number;to:0|1}[];
 /** (the safety net, practice.ts splitRelease) a restart let go with men not yet set: when, which kind, whom it waited for. */ held?:{at:number;kind:string;waiting:string[]}[]}
/** What a `card` event carries: which card, and whether its window opens (with its planned close) or closes. */
export interface CardMark {id:string;power:PowerId;on:boolean;until?:number}
/**
 * One visible thing a card does (a `cardMoment` event; the event's actor is `player`, its target the other man):
 *  - `ghost`: a ghost takes `player` out (Ghost Tackle); he lies GHOST_DOWN s, the ball runs loose;
 *  - `phantom`: the referee gives a penalty for a foul nobody committed (Phantom Penalty); `player` is yours, the target
 *    the defender he blamed;
 *  - `offside`: `player` was caught offside (The Line), beside the engine's own `offside` event;
 *  - `tunnel`: `player` stays in the tunnel for the second half (The Tunnel); the target is the man who comes on (none
 *    when nobody could);
 *  - `keeper-up` / `keeper-back`: `player` (a keeper) leaves his goal to play outfield, and goes back to being a keeper
 *    (Fly Keeper, Trojan Corner);
 *  - `note`: the forged note at their corner (Trojan Corner), `player` their keeper;
 *  - `play-on`: a foul on `player` is not given (No Whistle), the target the man who made it;
 *  - `shaken`: `player` would have been hurt, or was knocked flat: only shaken (No Whistle);
 *  - `whistle`: the final whistle doesn't come (Not Over);
 *  - `no-effect` (review I-2, 22 Dec): the card fired and could do nothing, `player` the man it could not touch (The Tunnel:
 *    taking him would leave his side without an outfielder, Survival's floor, and nobody could come on);
 *  - `quake` (Earthquake, 22 Dec): the pitch splits along halfway, no `player` (both sides); from here every man keeps
 *    his half (the record's `split`), and men in the wrong half run to theirs.
 */
export type CardMomentKind='ghost'|'phantom'|'offside'|'tunnel'|'keeper-up'|'keeper-back'|'note'|'play-on'|'shaken'|'whistle'|'no-effect'|'quake';
export interface CardMomentMark {id:string;power:PowerId;kind:CardMomentKind;player?:string}

const ID=/^[A-Za-z0-9_.:@+-]{1,64}$/;
/** Throws on an invalid list; returns a normalized deep copy. */
export function validateCards(value:unknown):CardInput[]{
 if(!Array.isArray(value))throw Error('Cards must be a list.');
 const ids=new Set<string>(),perSide=[0,0];
 return value.map((raw):CardInput=>{
  if(!raw||typeof raw!=='object')throw Error('Invalid card.');
  const o=raw as Record<string,unknown>,t=o.trigger as Record<string,unknown>|undefined;
  if(typeof o.id!=='string'||!ID.test(o.id)||ids.has(o.id))throw Error('Each card needs a distinct id.');
  ids.add(o.id);
  if(o.side!==0&&o.side!==1)throw Error('A card needs side 0 or 1.');
  if(++perSide[o.side]>MAX_CARDS)throw Error(`At most ${MAX_CARDS} card per team.`);
  if(typeof o.power!=='string'||!Object.hasOwn(POWERS,o.power))throw Error('Unknown card power.');
  let trigger:SwitchTrigger|undefined;
  if(t!==undefined){
   if(!t||typeof t!=='object')throw Error('Invalid card trigger.');
   if(t.kind==='score'&&['losing','drawing','winning'].includes(t.state as string))trigger={kind:'score',state:t.state as 'losing'|'drawing'|'winning'};
   else if(t.kind==='margin'&&Number.isInteger(t.atLeast)&&(t.atLeast as number)>=1&&(t.atLeast as number)<=20&&['up','down'].includes(t.direction as string))trigger={kind:'margin',atLeast:t.atLeast as number,direction:t.direction as 'up'|'down'};
   else if(t.kind==='half')trigger={kind:'half'};
   else if(t.kind==='always')trigger={kind:'always'};
   else throw Error('Invalid card trigger.');
  }
  if(o.notBefore!==undefined&&(typeof o.notBefore!=='number'||!Number.isFinite(o.notBefore)||o.notBefore<0||o.notBefore>5400))throw Error('notBefore is a match second between 0 and 5400.');
  let age:Record<string,number>|undefined;
  if(o.age!==undefined){
   if(!o.age||typeof o.age!=='object'||Array.isArray(o.age)||Object.keys(o.age).length>30||!Object.entries(o.age).every(([k,v])=>ID.test(k)&&typeof v==='number'&&Number.isFinite(v)&&v>=10&&v<=60))throw Error('Card ages are squad id -> years.');
   age={...o.age as Record<string,number>};
  }
  return {id:o.id,side:o.side,power:o.power as PowerId,...(trigger?{trigger}:{}),...(o.notBefore!==undefined?{notBefore:o.notBefore as number}:{}),...(age?{age}:{})};
 });
}

/** Does a card's printed score hold for its side? */
export function scoreHolds(s:CardScore,diff:number):boolean{
 return s==='any'||(s==='losing'?diff<0:s==='winning'?diff>0:s==='not-losing'?diff>=0:diff<=0);
}

/** What `due` reads of the match now. `shown`: the clock the match shows; `secondHalf`: the half-time whistle has gone. */
export interface CardClock {time:number;shown:number;secondHalf:boolean;duration:number;score:readonly [number,number];players:readonly {id:string;side:Side;energy:number}[]}

type Man={id:string;side:Side;role:Role|string;number:number;skills:Skills};
/** An open window: the card, when it closes (Infinity: full time), the men it holds in its state (fixed at the fire
 * unless the power takes newcomers), and the men already begun. */
export interface CardWindow {card:CardInput;power:Power;from:number;until:number;men:Set<string>|null;begun:Set<string>;
 /** Trojan Corner: when the corner was kicked (its 20 s run from then). */ kicked?:number;
 /** A half-time card: its length runs from the second half's kick, which sets `until` (Infinity until then). */ fromKick?:true}

/** The cards of one match: those waiting, the windows open, and every card as it went (`records`). */
export class Cards {
 readonly records:CardRecord[];
 private open:CardWindow[]=[];
 /** Ghost Tackle: the men a ghost has already taken (one each). */ readonly ghosted=new Set<string>();
 constructor(readonly cards:readonly CardInput[]){this.records=cards.map(c=>({id:c.id,side:c.side,power:c.power,status:'waiting'}));}
 /** Is card `i` due at this moment? Its printed rule, or the input's override (the change of plan's evaluator). A
  * card that fired is never due again unless it repeats. */
 due(i:number,at:CardMoment,c:CardClock):boolean{
  const card=this.cards[i],power=POWERS[card.power],record=this.records[i];
  if(power.fires!==at||record.status==='fired'&&!power.repeats)return false;
  if(power.secondHalf&&!c.secondHalf&&card.notBefore===undefined)return false;
  const notBefore=card.notBefore??power.notBefore;
  if(card.trigger)return switchDue({side:card.side,trigger:card.trigger,notBefore},c.time,c.duration,c.score,c.players as never,c.shown);
  return notBefore<=c.shown+1e-9&&scoreHolds(power.score,c.score[card.side]-c.score[card.side===0?1:0]);
 }
 /** Every card due at this moment, in list order. */
 dueAt(at:CardMoment,c:CardClock,filter:(card:CardInput)=>boolean=()=>true):number[]{
  const out:number[]=[];this.cards.forEach((card,i)=>{if(filter(card)&&this.due(i,at,c))out.push(i);});return out;
 }
 /** Card `i` fires now: its record, and its window when it has one (`men`: who it holds, null for newcomers too). */
 fire(i:number,time:number,men:Set<string>|null,until?:number):CardWindow|null{
  const card=this.cards[i],power=POWERS[card.power],record=this.records[i];
  const close=until??(power.seconds===null?Infinity:time+power.seconds);
  if(record.status==='fired')(record.times??=[record.from!]).push(time);
  else Object.assign(record,{status:'fired',from:time,...(Number.isFinite(close)?{until:close}:{})});
  if(power.repeats&&record.times===undefined)record.times=[time];
  if(power.seconds===0&&until===undefined)return null;
  const w:CardWindow={card,power,from:time,until:close,men,begun:new Set()};this.open.push(w);return w;
 }
 /** The open windows (a look). */
 get windows():readonly CardWindow[]{return this.open;}
 /** The open window of this power, if any (one per power: one card per side, and only Trojan Corner repeats). */
 window(power:PowerId,side?:Side):CardWindow|undefined{return this.open.find(w=>w.card.power===power&&(side===undefined||w.card.side===side));}
 /** A window closes now (before its planned close or at it). */
 close(w:CardWindow,time:number):void{
  this.open=this.open.filter(x=>x!==w);
  const r=this.records[this.cards.indexOf(w.card)];if(r&&!w.power.repeats&&r.until!==undefined&&time<r.until)r.until=time;
 }
 /** The windows whose planned close has come. */
 closing(time:number):CardWindow[]{return this.open.filter(w=>time>=w.until-1e-9);}
 /** Once a tick: every man an open window holds who is on the pitch and not yet in its state is handed to `begin`. */
 begin<P extends {id:string;side:Side;role:string}>(players:readonly P[],begin:(p:P,w:CardWindow)=>void):void{
  for(const w of this.open){
   if(!w.power.state)continue;
   for(const p of players){
    if(w.begun.has(p.id))continue;
    const hit=w.men?w.men.has(p.id):sides(w).includes(p.side)&&(w.power.men==='all'||p.role!=='GK');
    if(hit){w.begun.add(p.id);begin(p,w);}
   }
  }
 }
}
/** The sides a window touches. */
export function sides(w:{card:CardInput;power:Power}):Side[]{
 const other:Side=w.card.side===0?1:0;
 return w.power.hits==='own'?[w.card.side]:w.power.hits==='their'?[other]:[0,1];
}

// ---- the pure reads the hooks share ----------------------------------------------------------------------------
const depthOf=(side:Side,x:number)=>side===0?x:L-x;
/** Ten Out of Ten: "your striker (your most forward player)": the outfielder on the pitch with the most forward role
 * (forwardRank), then the furthest forward now, then the slot. */
export function strikerOf<P extends Man&{x:number}>(men:readonly P[],side:Side):P|undefined{
 return men.filter(p=>p.side===side&&p.role!=='GK').sort((a,b)=>forwardRank(b.role)-forwardRank(a.role)||depthOf(side,b.x)-depthOf(side,a.x)||a.number-b.number)[0];
}
/** The Man He'll Be: the two youngest outfielders on the pitch (ages by squad id). Without an age for a man he is read
 * after those with one; without any age, the two with the lowest skill total (the most to gain), then the slot. */
export function youngestTwo<P extends Man>(men:readonly P[],side:Side,age:(id:string)=>number|undefined):P[]{
 const total=(p:P)=>(Object.values(p.skills) as number[]).reduce((s,v)=>s+v,0);
 return men.filter(p=>p.side===side&&p.role!=='GK').map(p=>({p,a:age(p.id.slice(2))}))
  .sort((x,y)=>(x.a??Infinity)-(y.a??Infinity)||total(x.p)-total(y.p)||x.p.number-y.p.number).slice(0,2).map(x=>x.p);
}
/** The Line: the attackers of `side` caught offside as the ball is played from `ball` (the law: in the other half, nearer
 * their goal line than both the ball and the second-last defender, level being onside). */
export function offsideMen(players:readonly {id:string;side:Side;x:number}[],side:Side,ball:{x:number}):string[]{
 const back=players.filter(q=>q.side!==side).map(q=>depthOf(side,q.x)).sort((a,b)=>b-a);
 const line=Math.max(back[1]??back[0]??L,depthOf(side,ball.x),L/2);
 return players.filter(q=>q.side===side&&depthOf(side,q.x)>line+OFFSIDE_LEVEL).map(q=>q.id);
}
/** Shut the Shop (the tuning round's wall): each camper's spot on an arc CAMP_RADIUS m from his goal's centre (nearer
 * when the ball is nearer), centred on the line from the goal to the ball, CAMP_GAP m apart, in the order they stand
 * round the goal (so nobody crosses a team-mate to reach his). Never behind the goal line. */
export function campArc(men:readonly {id:string;x:number;y:number}[],side:Side,ball:{x:number;y:number}):Map<string,{x:number;y:number}>{
 const gx=side===0?0:L,out=side===0?1:-1;
 let ux=(ball.x-gx)*out,uy=ball.y;const d=Math.hypot(ux,uy)||1;ux/=d;uy/=d;
 // a ball by the goal line: the wall faces out at a quarter turn at most
 if(ux<.3){ux=.3;uy=(uy<0?-1:1)*Math.sqrt(1-.09);}
 const R=Math.max(3,Math.min(CAMP_RADIUS,d-1.5)),n=men.length,step=CAMP_GAP/R,base=Math.atan2(uy,ux);
 const angle=(p:{x:number;y:number})=>Math.atan2(p.y,(p.x-gx)*out);
 const order=men.slice().sort((a,b)=>angle(a)-angle(b)||a.id.localeCompare(b.id));
 return new Map(order.map((p,i)=>{const a=base+(i-(n-1)/2)*step;
  return [p.id,{x:gx+out*Math.max(.8,Math.cos(a)*R),y:Math.max(-(W/2-1),Math.min(W/2-1,Math.sin(a)*R))}];}));
}
/** Shut the Shop (the first build): each camper's spot, shoulder to shoulder across the goal CAMP_DEPTH m out, in the
 * order they stand across the pitch (so nobody crosses a team-mate to reach his). */
export function campSpots(men:readonly {id:string;y:number}[],side:Side):Map<string,{x:number;y:number}>{
 const n=men.length,span=Math.min(W/2-1.5,GH+.8*n),x=side===0?CAMP_DEPTH:L-CAMP_DEPTH;
 const order=men.slice().sort((a,b)=>a.y-b.y||a.id.localeCompare(b.id));
 return new Map(order.map((p,i)=>[p.id,{x,y:n===1?0:-span+2*span*i/(n-1)}]));
}
/** Fly Keeper and Trojan Corner: the role a keeper plays while he is up front (a free central attacking role in every
 * five-a-side shape: practice-headcount.ts EXTRA_SLOTS gives 1-2-1 an AM too). */
export const KEEPER_UP_ROLE:Role='AM';
