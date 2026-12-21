import type {DepartureRecord} from './practice-departures.js';

/**
 * Friendly modes (19 Dec 2026; deliverables/ballers-friendlies/BASICS.md "Friendly modes"): one optional input key,
 * `mode`, carried by the frozen input only when set. Without it nothing here runs and a match is byte-identical.
 *  - `jar`, Inside the Jar: glass on all four lines, the goal mouths open (practice-walls.ts JAR_WALLS). A ball that
 *    would go out comes back off the glass: no throw-ins, corners or goal kicks; play stops only for goals, fouls,
 *    injuries and half-time. Clearing into touch is no longer a safe choice (practice-possession.ts).
 *  - `survival`: whoever scores leaves the pitch for the rest of the match (practice-departures.ts): never a keeper,
 *    each side keeps at least one outfielder, no way back; an own goal sends nobody off (nobody on the scoring side
 *    scored it). The match runs to full time as normal.
 * One mode per match, five a side. A mode plays alone for now: not with cards or headcount windows (both change who is
 * on the pitch or what the men do in ways no lab has seen together), nor with coaching or drawn plans (practice tools).
 */
export type MatchMode='jar'|'survival';
export const MATCH_MODES:readonly MatchMode[]=['jar','survival'];
export function validateMode(value:unknown):MatchMode{
 if(!MATCH_MODES.includes(value as MatchMode))throw Error('Unknown match mode.');
 return value as MatchMode;
}
/** What the result says about the mode, present exactly when the input carried one. `rebounds`: balls back off the
 * glass (in flight and put over a line by play); `departures`: every leave asked, as it went. */
export type ModeRecord={kind:'jar';rebounds:number;/** The match second of every tick a ball came back off the glass (a frame is recorded at each). */at:number[]}|{kind:'survival';departures:DepartureRecord[]};
