// One goal cut out of a stored replay, small enough to hang on a wall (deliverables/ballers-on-walls/BUILD.md). Pure: no
// I/O. The server runs it (app/api/ballers/wall/goal) so a wall downloads about 2 KB instead of a minute of replay.
//
// What it keeps is what happened: the move from where the side won the ball (at least MIN_MS before the goal, at most
// MAX_MS), never across a camera cut and from the last dead ball at the earliest. Who touched the ball comes from the
// engine's own events, so a first-time shot starts where it was struck. Who scored is the game's own rule (creditGoal).
//
// Units: decimetres and milliseconds before the goal (negative). The pitch is turned so the goal scored in is at the top:
// x runs 0..PITCH_W left to right, y is the distance from that goal line.
import {creditGoal} from '../incidents';
import {CUT_VERSION, PITCH_L, PITCH_W, type GoalCut} from './shape';
import {onPitch, type ReplayChunk, type ReplayEvent, type ReplayFrame, type ReplayHeader} from '../replay';

const MIN_MS = 4000, MAX_MS = 12000;
/** How long the ball stands on its spot before a set piece is taken, so the eye finds it. */
const STAND_MS = 1200;

const steps = (v: number[]) => v.map((x, i) => i ? x - v[i - 1] : x);

/** The goal at `at`, reading as few replay minutes as it takes (one, or two when the move or the score crosses a minute).
 * A minute's index is only nearly its time: the second half starts its own count after the break, so a miss tries the
 * neighbours. */
export async function cutFrom(header: ReplayHeader, at: number, load: (idx: number) => Promise<ReplayChunk | null>): Promise<GoalCut | null> {
  const guess = Math.min(header.chunks - 1, Math.floor(at / (header.chunkSeconds * 1000)));
  let home: ReplayChunk | null = null;
  for (const i of [guess, guess + 1, guess - 1]) {
    if (i < 0 || i >= header.chunks) continue;
    const c = await load(i);
    if (c?.e.some(e => e.k === 'goal' && e.t === at)) { home = c; break; }
  }
  if (!home) return null;
  const held = [home];
  let cut = cutGoal(header, held, at);
  if (cut === 'need') {
    const before = await load(home.i - 1);
    if (before) held.push(before);
    cut = cutGoal(header, held, at);
  }
  return cut === 'need' ? null : cut;
}

/** Where the move begins: an index into `frames`, and whether the frames held stop before the answer is known. */
function begin(frames: readonly ReplayFrame[], end: number, side: 0 | 1): {from: number; short: boolean} {
  const t = frames[end].t;
  let i = end, won = false;
  while (i > 0) {
    const f = frames[i], g = frames[i - 1];
    // a camera cut is on the frame it lands on; the last dead ball is where a set piece begins
    if (f.c) return {from: i, short: false};
    if (f.r) {
      const dead = f.t;
      while (i > 0 && frames[i - 1].r && !frames[i].c && dead - frames[i - 1].t <= STAND_MS) i--;
      return {from: i, short: i === 0 && !frames[0].c};
    }
    if (t - g.t > MAX_MS) return {from: i, short: false};
    if (!won && g.ps !== side) won = true;
    if (won && t - f.t >= MIN_MS) return {from: i, short: false};
    i--;
  }
  return {from: 0, short: !frames[0].c};
}

const TOUCH = new Set(['pass', 'receive', 'shot', 'clearance', 'tackle', 'turnover', 'feint', 'beat', 'save', 'block']);

/** The goal at `at` (ms), cut from the chunks held. `need`: the minute before is needed too. null: no such goal. */
export function cutGoal(header: ReplayHeader, chunks: readonly ReplayChunk[], at: number): GoalCut | 'need' | null {
  const sorted = [...chunks].sort((a, b) => a.i - b.i);
  const frames = sorted.flatMap(c => c.f), events = sorted.flatMap(c => c.e);
  const gi = events.findIndex(e => e.k === 'goal' && e.t === at);
  if (gi < 0) return null;
  const goal = events[gi], side = (goal.s ?? 0) as 0 | 1;
  // the last frame of the move: the one after it is already the kick-off (or carries the new score)
  let end = -1;
  for (let i = 0; i < frames.length && frames[i].t <= at; i++) end = i;
  while (end > 0 && frames[end].r) end--;
  if (end < 1) return sorted[0]?.i > 0 ? 'need' : null;
  // (the frame that carries the new score may be in the next minute: the score before it, plus this one)
  const was = frames[end].s, score: [number, number] = [was[0] + (side ? 0 : 1), was[1] + (side ? 1 : 0)];
  const {from, short} = begin(frames, end, side);
  if (short && sorted[0].i > 0) return 'need';
  const credit = creditGoal(goal, events.slice(0, gi), header);
  if (!credit) return null;

  const cut = frames.slice(from, end + 1), t0 = cut[0].t;
  const on = onPitch(frames[end].l).slice(0, frames[end].p.length);
  const man = (i: number | undefined) => i === undefined ? -1 : on.indexOf(i);
  // the way the goal faces: the ball ended in it
  const up = frames[end].b[0] > 2400;
  const X = (y: number) => Math.round((up ? y + 1500 : 1500 - y) / 10), Y = (x: number) => Math.round((up ? 4800 - x : x) / 10);
  const place = (f: ReplayFrame, i: number): [number, number] => {
    const k = onPitch(f.l).indexOf(on[i]); const p = f.p[k < 0 ? i : k]; return [X(p[1]), Y(p[0])];
  };
  const ballAt = (t: number): [number, number] => {
    let i = 0; while (i < cut.length - 2 && cut[i + 1].t <= t) i++;
    const a = cut[i], b = cut[i + 1] ?? a, k = b.t === a.t ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    return [X(a.b[1] + (b.b[1] - a.b[1]) * k), Y(a.b[0] + (b.b[0] - a.b[0]) * k)];
  };
  const manAt = (t: number, i: number): [number, number] => {
    let n = 0; while (n < cut.length - 1 && cut[n + 1].t <= t) n++;
    const [ax, ay] = place(cut[n], i), [bx, by] = place(cut[n + 1] ?? cut[n], i);
    const span = (cut[n + 1]?.t ?? cut[n].t) - cut[n].t, k = span ? Math.max(0, Math.min(1, (t - cut[n].t) / span)) : 0;
    return [Math.round(ax + (bx - ax) * k), Math.round(ay + (by - ay) * k)];
  };

  const inMove = events.slice(0, gi).filter(e => e.t >= t0 && TOUCH.has(e.k) && e.s === side && man(e.a) >= 0);
  // the strike: his last shot before it went in; none (a cross turned in, an own goal): the last touch of the move
  const strike = [...inMove].reverse().find((e: ReplayEvent) => e.k === 'shot' && (credit.own || e.a === (credit.shooter ?? credit.player)));
  const lastTouch = strike ?? inMove[inMove.length - 1];
  // turned in with no event of its own (a ball off him on its way through): the moment it was closest to him
  let off: number | null = null;
  if (!strike && !credit.own && lastTouch?.a !== credit.player) {
    let near = 200;
    for (const f of cut) {
      if (frames[end].t - f.t > 3000) continue;
      const q = f.p[onPitch(f.l).indexOf(credit.player)], d = q ? Math.hypot(q[0] - f.b[0], q[1] - f.b[1]) : Infinity;
      if (d < near) { near = d; off = f.t; }
    }
  }
  const shotT = off ?? Math.max(t0, Math.min(frames[end].t, lastTouch?.t ?? t0));
  const touch: GoalCut['touch'] = [];
  for (const e of inMove) {
    if (e.t > shotT) break;
    const m = man(e.a), near = cut.some(f => Math.abs(f.t - e.t) <= 200 && f.o === e.a);
    // held: where the ball was. First time (no frame has it at his feet): the strike's own place, or where he stood
    const at2: [number, number] = e === strike && e.sh ? [X(e.sh.o[1]), Y(e.sh.o[0])] : near ? ballAt(e.t) : manAt(e.t, m);
    const l = touch[touch.length - 1];
    if (l && l[1] === m && e.t - at - l[0] < 80) { touch[touch.length - 1] = [e.t - at, m, ...at2]; continue; }
    touch.push([e.t - at, m, ...at2]);
  }
  if (off !== null) touch.push([off - at, man(credit.player), ...ballAt(off)]);
  const p: number[][] = [];
  for (let i = 0; i < on.length; i++) { const v = cut.map(f => place(f, i)); p.push(steps(v.map(q => q[0])), steps(v.map(q => q[1]))); }
  p.push(steps(cut.map(f => X(f.b[1]))), steps(cut.map(f => Y(f.b[0]))));
  const who = header.players[credit.player];
  return {
    v: CUT_VERSION, at, side, score, ...(credit.own ? {og: 1 as const} : {}),
    by: man(credit.player), name: who.short, shot: shotT - at,
    men: on.map(i => [header.players[i].side, header.players[i].number]), touch,
    t: steps(cut.map(f => f.t - at)), p,
  };
}

/** Every goal of a match in order, from its events alone: what the tray lists. */
export function goalTimes(chunks: readonly ReplayChunk[]): number[] {
  return chunks.flatMap(c => c.e).filter(e => e.k === 'goal').map(e => e.t).sort((a, b) => a - b);
}
