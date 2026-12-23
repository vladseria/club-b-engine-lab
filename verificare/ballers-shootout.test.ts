// The penalty shootout in the stored replay and on the screen's clock (deliverables/ballers-penalty-shootout/CONTRACT.md): its
// chunks follow the match's, nothing in the match's own part gives it away, and what the screen says never runs ahead of the
// moment watched. No match is played: the shootouts are the engine's own module on made-up fives.
import {readFileSync} from 'node:fs';
import {describe, expect, test} from 'vitest';
import {practicePlayers} from '../packages/football-engine/src/practice';
import {playShootout, shootoutOrder} from '../packages/football-engine/src/practice-shootout';
import {shootoutChunks} from '../lib/ballers/compute';
import {fetchPlan, liveMoment, releaseAt, type HalfBreak} from '../lib/ballers/live';
import {heldTo, playedTo, timeline, type ReplayChunk, type ReplayHeader} from '../lib/ballers/replay';
import {penaltiesWord, shootoutNow, stakeWords} from '../lib/ballers/shootout';

const fixture = JSON.parse(readFileSync(new URL('../packages/football-engine/test/fixture.json', import.meta.url), 'utf8'));
const WHISTLE = 912;
function match(seed: number) {
  const men = practicePlayers(fixture).map((p, index) => ({...p, index, energy: 78}));
  const engine = playShootout({seed, from: WHISTLE, men: men as never, teams: ['Acasă', 'Oaspeți'], order: [shootoutOrder(men as never, 0), shootoutOrder(men as never, 1)]});
  const ids = men.map(m => m.id), pens = shootoutChunks(engine as never, [2, 2], 15, WHISTLE, id => ids.indexOf(id ?? ''), i => i);
  const header = {v: 2, duration: 900, chunkSeconds: 60, chunks: 15, interval: 300, players: [], teams: []} as unknown as ReplayHeader;
  const own: ReplayChunk[] = Array.from({length: 15}, (_, i) => ({v: 2, i, t0: i * 6e4, t1: (i + 1) * 6e4, f: [{t: i * 6e4 + 100, p: men.map(m => [100, 100, 0]), b: [0, 0, 0], o: -1, ps: 0, s: [2, 2]}], e: [{t: i * 6e4 + 100, k: 'pass', x: ''}],
    ...(i === 14 ? {end: {played: WHISTLE, fullTime: 900}, more: 1 as const} : {})} as ReplayChunk));
  return {engine, header, own, pens, all: [...own, ...pens]};
}
const long = Array.from({length: 60}, (_, i) => match(i * 7919 + 3)).sort((a, b) => b.engine.kicks.length - a.engine.kicks.length)[0];

describe('the stored shape', () => {
  test('its chunks follow the match’s, a minute each from the whistle, each saying only that another follows', () => {
    expect(long.engine.kicks.length).toBeGreaterThan(10);
    expect(long.pens.length).toBeGreaterThan(2);
    long.pens.forEach((c, j) => {
      expect(c.i).toBe(15 + j); expect(c.t0).toBe((WHISTLE + 60 * j) * 1000); expect(c.more).toBe(j < long.pens.length - 1 ? 1 : undefined);
      for (const x of [...c.f, ...c.e]) { expect(x.t).toBeGreaterThanOrEqual(c.t0); expect(x.t).toBeLessThanOrEqual(c.t1); }
      for (const f of c.f) expect(f.s).toEqual([2, 2]);
    });
    // what is coming is only in its own chunks: a kick's end is never in the chunk its walk starts in, unless it ends there
    const kicks = long.pens.flatMap(c => c.e).filter(e => e.k === 'penaltyKick');
    expect(kicks.map(k => k.pk?.r === 'goal')).toEqual(long.engine.kicks.map(k => k.result === 'goal'));
  });
  test('the match reads as it always did; the shootout stands apart', () => {
    const plain = timeline(long.header, long.own.map(({more, ...c}) => c)), tl = timeline(long.header, long.all);
    expect(plain.shootout).toBeUndefined();
    expect({header: tl.header, frames: tl.frames, events: tl.events}).toEqual(plain);
    expect(tl.header.duration).toBe(WHISTLE);
    expect(tl.shootout!.open).toBe(false); expect(playedTo(tl)).toBeCloseTo(long.engine.to, 2); expect(playedTo(plain)).toBe(WHISTLE);
  });
  test('nothing says a shootout is coming before the match’s last chunk, and its end is open until it is held', () => {
    expect(timeline(long.header, long.all.filter(c => c.i !== 14)).shootout).toBeUndefined();
    const some = timeline(long.header, long.all.filter(c => c.i < 16));
    expect(some.shootout!.open).toBe(true); expect(playedTo(some)).toBe(Infinity); expect(heldTo(some)).toBeLessThanOrEqual((WHISTLE + 60) * 1000);
    // a chunk missing in the middle: only what is held in a row
    expect(timeline(long.header, long.all.filter(c => c.i !== 16)).shootout!.events.at(-1)!.t).toBeLessThanOrEqual((WHISTLE + 60) * 1000);
    expect(timeline(long.header, long.own).shootout).toMatchObject({open: true, frames: []});
  });
});

describe('on the air', () => {
  const brk: HalfBreak = {at: 455, length: 300, full: 900}, liveFrom = 1e12;
  test('the clock runs on past the whistle, and each chunk opens 15 s before its minute', () => {
    expect(liveMoment(WHISTLE + 300 + 40, Infinity, brk)).toMatchObject({t: WHISTLE + 40, u: null});
    expect(releaseAt(liveFrom, 16, brk, {first: 15, from: WHISTLE})).toBe(liveFrom + (WHISTLE + 60 + 300 - 15) * 1000);
    expect(releaseAt(liveFrom, 14, brk, {first: 15, from: WHISTLE})).toBe(releaseAt(liveFrom, 14, brk));
  });
  test('the watcher reads on while more follows, and stops at the end', () => {
    const have = new Set([-1, ...Array.from({length: 15}, (_, i) => i)]), pens = {first: 15, from: WHISTLE}, opens = releaseAt(liveFrom, 15, brk, pens);
    expect(fetchPlan({serverNow: opens - 5000, liveFrom, have, chunks: 16, brk, pens})).toEqual({due: [], nextAt: opens});
    expect(fetchPlan({serverNow: opens + 10, liveFrom, have, chunks: 16, brk, pens}).due).toEqual([15]);
    expect(fetchPlan({serverNow: opens + 10, liveFrom, have, chunks: 15, brk})).toEqual({due: [], nextAt: null});
    expect(fetchPlan({serverNow: opens + 9e5, liveFrom, have: new Set([...have, 15]), chunks: 16, brk, pens})).toEqual({due: [], nextAt: null});
  });
});

describe('what the screen says', () => {
  const sh = timeline(long.header, long.all).shootout!;
  test('each circle comes with its kick’s end, never before', () => {
    expect(shootoutNow(sh, WHISTLE * 1000)).toBeNull(); expect(shootoutNow(null, 1e9)).toBeNull();
    expect(shootoutNow(sh, WHISTLE * 1000 + 1)).toMatchObject({rows: [[], []], score: [0, 0], slots: 5, up: null, winner: null});
    for (const k of long.engine.kicks) {
      const before = shootoutNow(sh, k.end * 1000 - 2)!, after = shootoutNow(sh, k.end * 1000 + 2)!;
      expect(before.rows[0].length + before.rows[1].length).toBe(k.n - 1); expect(after.rows[0].length + after.rows[1].length).toBe(k.n);
      expect(before.up).toMatchObject({s: k.side}); expect(before.up?.win).toBe(k.stake?.in); expect(before.up?.lose).toBe(k.stake?.out);
      expect(before.said).toBeNull(); expect(after.said).toBeTruthy(); expect(after.score).toEqual(k.score);
      expect(before.winner).toBeNull(); expect(before.slots).toBe(Math.max(5, k.round));
    }
    const end = shootoutNow(sh, Infinity)!;
    expect(end.winner).toBe(long.engine.winner); expect(end.score).toEqual(long.engine.score);
  });
  test('its words', () => {
    expect(penaltiesWord([2, 4])).toBe('2–4 on penalties');
    expect(stakeWords({a: 1, s: 0, win: 0}, ['F.C. Bebe Power', 'Y'])).toBe('Score and F.C. Bebe Power win');
    expect(stakeWords({a: 1, s: 0, lose: 1}, ['X', 'Y'])).toBe('Miss and Y win'); expect(stakeWords({a: 1, s: 0}, ['X', 'Y'])).toBeNull();
  });
});
