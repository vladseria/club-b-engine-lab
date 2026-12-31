// When an earned trait holds in a match, for the screen (deliverables/ballers-transfers/build/EARNED-ENGINE.md). View code, never engine code, and
// nothing stored: a pure function of the replay, so every viewer sees the same at the same match second, and nothing shows before the event
// that begins it. The drawing is not here.
//
// The replay holds each one as the engine's `state` event (k 'state', a = the man, s = his side, st = {i: 'e1' to 'e10', n: its strength,
// e: 1 when it ends}): it holds from that event until its end, until he goes off, or to full time.
import type {ReplayEvent} from './replay';

export interface EarnedSpan {id: string; player: number; side: 0 | 1; trait: string; strength: 1 | 2 | 3;
 /** match ms; `until` null: still holding at the end of what is known (live), or at full time */ from: number; until: number | null;
 /** Draw it (the ring for as long as it lasts, the word for WORD_MS)? Not e10 when it is there from kick-off. */ shown: boolean}
/** How long the word stays beside him (match ms at 1x). */
export const WORD_MS = 4000;
/** "From kick-off": it began in the first second. */
const KICK_OFF = 1000;
const EARNED = /^e([1-9]|10)$/;

/** Every time one held, in the order they began. */
export function earnedSpans(events: readonly ReplayEvent[]): EarnedSpan[] {
 const out: EarnedSpan[] = [], open = new Map<string, EarnedSpan>();
 for (const e of events) {
  if (e.k !== 'state' || !e.st || e.a === undefined || e.s === undefined || !EARNED.test(e.st.i)) continue;
  const key = `${e.a}:${e.st.i}`;
  if (e.st.e) { const s = open.get(key); if (s) { s.until = e.t; open.delete(key); } continue; }
  const span: EarnedSpan = {id: `${key}:${e.t}`, player: e.a, side: e.s, trait: e.st.i, strength: e.st.n ?? 1, from: e.t, until: null, shown: !(e.st.i === 'e10' && e.t < KICK_OFF)};
  out.push(span); open.set(key, span);
 }
 return out;
}
/** What to draw at t (ms): those holding then, and whether the word is still up. Several may hold for one man at once: the newest first,
 * so whoever draws one ring and one word takes the first of a man. `rate`: a faster playback holds the word longer in match time, as the calls do. */
export function earnedAt(spans: readonly EarnedSpan[], t: number, rate = 1): {span: EarnedSpan; word: boolean}[] {
 const long = WORD_MS * Math.max(1, Math.min(2, rate));
 return spans.filter(s => s.shown && t >= s.from && (s.until === null || t < s.until)).map(span => ({span, word: t < span.from + long})).reverse();
}
