// Player match-states on the pitch (football-engine practice-states.ts; deliverables/ballers-showcase/contracts/ENGINE.md
// §10). View code, never engine code, and nothing stored: like the injury stoppage (injury-moments.ts) a pure function
// of the replay and the playhead, so paused, sought, live or in Highlights the same second gives the same picture for
// every viewer, and nothing shows before the event that starts it.
//
// The replay holds each state as the engine's `state` event (k 'state', a = the man, s = his side, st = {i: which,
// e: 1 when it ends}): it holds from that event until its end, or to full time. While it holds, the pitch (kit/pitch.ts
// `marks`) puts a small, calm mark by his marker. 'injured' (Bebe's showcase, a league match with fitness on: a hurt man
// with no change left plays on, from the moment he gets up after his treatment) keeps its own cross.
//
// (cards in friendlies, 22 Dec; deliverables/ballers-friendlies/CARDS-APP.md) The one shared "under a card" mark, the owner's
// idea from Trojan Corner ("a small status thing (similar to how we do the emojis) for when a player is under the influence
// of a card, and then the card is visible outside the screen as activated at that time - and that's perfect and reusable"):
//   - every other state is a card's (the engine's own ids for them), and draws the same mark, 'card', while it holds: the card
//     itself is lit under its club's name at the same time (components/ballers/next/cards/match.tsx);
//   - a card's visible moment (a `cardMoment` event on a man, `a`) draws it for MOMENT_MS: the mark of a moment, except a
//     ghost's, which draws the ghost (Ghost Tackle shows its ghost only when it strikes, his note).
//   - (22 Dec, CARDS-INTEGRATION.md) a state the card puts EVERY man on the pitch in draws nothing (UNMARKED: No Whistle's
//     `hard`, both sides): ten marks would say nothing about any one man and would hide the ones that do (No Whistle's
//     shaken men). The card lit under the club's name says it is in play.
// A replay without states or moments (every league match) builds none of this.
import type {ReplayEvent, ReplayState} from './replay';

const IDENTITY=[0,1,2,3,4,5,6,7,8,9];
export type StateKind=ReplayState['i'];
/** What the pitch draws by a man's marker (kit/kit.module.css `data-state`): the injured cross, the card mark, or a ghost. */
export type MarkKind='injured'|'card'|'ghost';
/** One state as the replay holds it: the man (player index), which state, from (ms), until (ms; null = full time). */
export interface StateSpan {player:number;id:StateKind;from:number;until:number|null}
/** A mark the pitch draws: the position (0-9) whose man is in a state now, and which mark. */
export interface StateMarkAt {pos:number;id:MarkKind}
/** How long a card's moment marks its man (ms): long enough to be seen, never a lasting badge. */
export const MOMENT_MS=4000;
/** The mark a state draws. */
export const markOf=(id:StateKind):MarkKind=>id==='injured'?'injured':id==='ghost'?'ghost':'card';
/** States that hold every man on the pitch (No Whistle's `hard`): never marked, see above. `t10` is a star's own (no card is on him): its mark, if it
 * gets one, is still to be drawn. `e1` to `e10` are earned traits (earned-moments.ts). */
export const UNMARKED:ReadonlySet<string>=new Set(['hard','t10','e1','e2','e3','e4','e5','e6','e7','e8','e9','e10']);
/** Which mark wins on one man: a moment's ghost, then the injured cross, then the card. */
const RANK:Record<MarkKind,number>={ghost:0,injured:1,card:2};

/** Every state of a replay, in time order; then (cards) each card's moment on a man, for MOMENT_MS. */
export function stateSpans(events:readonly ReplayEvent[]):StateSpan[]{
 const out:StateSpan[]=[];
 for(const e of events){
  if(e.k==='cardMoment'&&e.cm&&e.a!==undefined){out.push({player:e.a,id:e.cm.m==='ghost'?'ghost':`moment:${e.cm.m}`,from:e.t,until:e.t+MOMENT_MS});continue;}
  if(e.k!=='state'||!e.st||e.a===undefined||UNMARKED.has(e.st.i))continue;
  if(e.st.e){const open=out.find(s=>s.player===e.a&&s.id===e.st!.i&&s.until===null);if(open)open.until=e.t;continue;}
  out.push({player:e.a,id:e.st.i,from:e.t,until:null});
 }
 return out;
}
/** The marks at t (ms): every position whose man is in a state now, one mark each (RANK). `lineup`: the player index at
 * each position (the frame's), null before any substitution. Null when nobody is. */
export function stateMarks(spans:readonly StateSpan[],t:number,lineup:readonly number[]|null):StateMarkAt[]|null{
 let out:StateMarkAt[]|null=null;
 for(const s of spans){
  if(t<s.from||s.until!==null&&t>=s.until)continue;
  const pos=(lineup??IDENTITY).indexOf(s.player);if(pos<0)continue;
  const id=markOf(s.id),had=out?.findIndex(m=>m.pos===pos)??-1;
  if(had<0)(out??=[]).push({pos,id});else if(RANK[id]<RANK[out![had].id])out![had]={pos,id};
 }
 return out;
}
