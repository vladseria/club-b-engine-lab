// Earthquake, a trace (22 Dec 2026; FINDINGS.md here): plays one screen task (row.ts, raw) or one of the engine tests' two
// Earthquake scenes and reads, from the raw result, every stretch a man is past his half (more than 5 cm, from 8 s after
// the quake, outside a walk's 8 s) and every stretch an outfielder stands still in live play for 8 s or more: who, his
// role and half, where he is against the line, where the ball is, and the decisions he made meanwhile (result.choices).
import {runMatch} from '../../src/index';
import {play, type Task} from './row';

const HALF = 24;
type Raw = {frames: {time: number; lineup?: number[]; players: {x: number; y: number; vx: number; vy: number; duty: string}[]; ball: {x: number; y: number; owner: string | null}; restart: boolean}[];
  players: {id: string; side: 0 | 1; role: string; name: string}[]; choices: {time: number; player: number; kind: string; reason: string; assignment?: {purpose: string; aim: {x: number; y: number}}}[];
  cards: {power: string; from?: number; split?: {zones: Record<string, 0 | 1>; moves: {id: string; at: number; to: 0 | 1}[]}}[]; events: {time: number; kind: string; text: string}[]};

/** The engine tests' scenes (test/cards.test.mjs): the plain one, and Earthquake with Fly Keeper in Survival. */
export function scene(name: 'eq' | 'eq-fly', fixture: unknown): Raw {
  const f = {...structuredClone(fixture) as {seed: number}, seed: 13009};
  const cards = name === 'eq' ? [{id: 'q', side: 1, power: 'earthquake', notBefore: 60}] : [{id: 'q', side: 0, power: 'earthquake', notBefore: 30}, {id: 'o', side: 1, power: 'fly-keeper', trigger: {kind: 'always'}, notBefore: 30}];
  return runMatch({fixture: f, durationSeconds: name === 'eq' ? 150 : 240, ...(name === 'eq-fly' ? {mode: 'survival'} : {}), cards} as never).result as unknown as Raw;
}
export function task(t: Task): Raw {return play({...t, raw: true}).raw as unknown as Raw;}

export function dig(r: Raw) {
  const rec = r.cards.find(c => c.power === 'earthquake')!, sp = rec.split!, from = rec.from!;
  const zoneAt = (id: string, t: number) => sp.moves.filter(m => m.id === id && m.at <= t + 1e-9).at(-1)?.to ?? sp.zones[id];
  let lineup = r.frames[0].lineup;
  const runs: Record<string, unknown>[] = [], open = new Map<string, {kind: string; at: number; last: number; max: number; xs: number[]; balls: number[]; duties: Set<string>}>();
  const shut = (key: string, t: number) => {const o = open.get(key); if (!o) return; open.delete(key); const [kind, id] = key.split('|');
    if (kind === 'still' && o.last - o.at < 8) return;
    const ri = r.players.findIndex(p => p.id === id), p = r.players[ri];
    runs.push({kind, id, name: p.name, role: p.role, side: p.side, zone: zoneAt(id, o.at), at: +o.at.toFixed(1), to: +o.last.toFixed(1), max: +o.max.toFixed(3),
      x: [+Math.min(...o.xs).toFixed(2), +Math.max(...o.xs).toFixed(2)], ballX: [+Math.min(...o.balls).toFixed(1), +Math.max(...o.balls).toFixed(1)], duties: [...o.duties],
      choices: r.choices.filter(c => c.player === ri && c.time >= o.at - 3 && c.time <= o.last).slice(0, 12).map(c => [+c.time.toFixed(1), c.kind, c.reason.slice(0, 90), c.assignment?.purpose ?? null, c.assignment ? [+c.assignment.aim.x.toFixed(1), +c.assignment.aim.y.toFixed(1)] : null]),
      events: r.events.filter(e => e.time >= o.at - 2 && e.time <= o.last + .5 && e.kind !== 'state').slice(0, 10).map(e => [+e.time.toFixed(1), e.kind, e.text.slice(0, 80)])});
    void t;};
  for (const f of r.frames) {
    if (f.lineup) lineup = f.lineup; if (f.time < from) continue;
    f.players.forEach((q, k) => {
      const p = r.players[lineup ? lineup[k] : k], z = zoneAt(p.id, f.time);
      const past = z === 0 ? (p.side === 0 ? q.x - HALF : HALF - q.x) : (p.side === 0 ? HALF - q.x : q.x - HALF);
      const walking = sp.moves.some(m => m.id === p.id && f.time < m.at + 8);
      const kOver = `over|${p.id}`, kStill = `still|${p.id}`;
      if (f.time >= from + 8 && !walking && past > .05) {const o = open.get(kOver) ?? {kind: 'over', at: f.time, last: f.time, max: 0, xs: [], balls: [], duties: new Set<string>()}; o.last = f.time; o.max = Math.max(o.max, past); o.xs.push(q.x); o.balls.push(f.ball.x); o.duties.add(q.duty); open.set(kOver, o);}
      else shut(kOver, f.time);
      if (!f.restart && p.role !== 'GK' && q.duty !== 'down' && Math.hypot(q.vx, q.vy) < .15) {const o = open.get(kStill) ?? {kind: 'still', at: f.time, last: f.time, max: 0, xs: [], balls: [], duties: new Set<string>()}; o.last = f.time; o.max = Math.max(o.max, Math.abs(q.x - HALF)); o.xs.push(q.x); o.balls.push(f.ball.x); o.duties.add(q.duty); open.set(kStill, o);}
      else shut(kStill, f.time);
    });
  }
  for (const k of [...open.keys()]) shut(k, Infinity);
  // a still ball in live play for 5 s or more: who has it, where, and his decisions
  let st: {at: number; last: number; owner: string | null; x: number; y: number} | null = null, prev: {x: number; y: number} | null = null;
  const stills: unknown[] = [];
  const end = () => {if (st && st.last - st.at >= 5) {const ri = r.players.findIndex(p => p.id === st!.owner);
    stills.push({at: +st.at.toFixed(1), to: +st.last.toFixed(1), owner: st.owner, ownerRole: ri >= 0 ? r.players[ri].role : null, ownerZone: st.owner ? zoneAt(st.owner, st.at) : null, ball: [+st.x.toFixed(2), +st.y.toFixed(2)],
      choices: ri >= 0 ? r.choices.filter(c => c.player === ri && c.time >= st!.at - 2 && c.time <= st!.last).slice(0, 12).map(c => [+c.time.toFixed(1), c.kind, c.reason.slice(0, 90)]) : [],
      events: r.events.filter(e => e.time >= st!.at - 2 && e.time <= st!.last + .5 && e.kind !== 'state').slice(0, 10).map(e => [+e.time.toFixed(1), e.kind, e.text.slice(0, 80)])});} st = null;};
  for (const f of r.frames) {if (f.time < from) continue; const b = f.ball;
    if (!f.restart && prev && Math.hypot(b.x - prev.x, b.y - prev.y) < .05) {if (!st) st = {at: f.time, last: f.time, owner: b.owner, x: b.x, y: b.y}; st.last = f.time;} else end(); prev = {x: b.x, y: b.y};}
  end();
  return {from, runs, stills};
}
