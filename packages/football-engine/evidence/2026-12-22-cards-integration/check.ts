// Cards, first set: the integration check (22 Dec 2026, branch cards-first-set; FINDINGS.md here). The app's compute path
// (lib/ballers/compute.ts) on real engine output with cards, and the demo replays the sealed world plays, compacted by it.
//  - natural(): a card as a real friendly freezes it, through computeMatch (the server's own call); the engine's raw result
//    of that same call is kept by ./capture.ts, so the compact is held against exactly what the engine produced.
//  - demo(): the engine builder's demo replay played again as it was (side 0, forced when its card has a score condition), its
//    raw result compacted by compact() with the card in the input, as the compute writes a real carded friendly.
// check() is the same for both: the header's picks; every `card` and `cardMoment` event carried (cd, cm, the man); each card's
// record on the last chunk only; the real whistle (`end.played`); timeline() reading them; the clock (Not Over: on to 17:00,
// every other match as before); the player lines exactly what they are without any card event; the card states and moments
// read by the pitch's marks; every chunk under the stored cap.
import {gzipSync} from 'node:zlib';
import {computeMatch, compact, engineTeam, sidePlans, sideOrders, sideSwitches, validateInput, type EngineResult, type FrozenInput} from '../../../../lib/ballers/compute';
import {engineMode} from '../../../../lib/ballers/modes';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {timeline, ms, type CompactMatch, type ReplayChunk, type ReplayEvent} from '../../../../lib/ballers/replay';
import {matchClock, shownClock} from '../../../../lib/ballers/match-clock';
import {UNMARKED, stateSpans} from '../../../../lib/ballers/player-states';
import {CARDS_WITH_AGES, type PowerId} from '../../../../lib/ballers/friendlies/cards';
import {runMatch} from '../../src/index';
import {captured} from './capture';

type Inputs = {arm: string; seed: number; input: FrozenInput}[];
type Ages = Record<string, number>[];
interface Cand {mode: 'plain' | 'jar' | 'survival'; arm: string; side: 0 | 1}
const CAP = 262144;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function inputFor(inputs: Inputs, c: Cand, power: PowerId, ages: Ages | null): FrozenInput {
  const src = inputs.find(t => t.arm === c.arm); if (!src) throw Error(`no demo input ${c.arm}`);
  const input = structuredClone(src.input) as FrozenInput & {mode?: string};
  if (c.mode === 'plain') delete input.mode; else input.mode = c.mode;
  const all = Object.assign({}, ...(ages ?? [])) as Record<string, number>;
  const age = ages && CARDS_WITH_AGES.includes(power) ? Object.fromEntries(input.sides[c.side].players.filter(p => all[p.id] !== undefined).map(p => [p.id, all[p.id]])) : null;
  input.cards = [{id: `c${c.side}`, side: c.side, power, ...(age && Object.keys(age).length ? {age} : {})}];
  return validateInput(input);
}

/** Everything the app reads of a carded match, held against the raw result. `fails` names what did not hold. */
export function check(input: FrozenInput, raw: EngineResult, cm: CompactMatch) {
  const fails: string[] = [], need = (ok: unknown, what: string) => { if (!ok) fails.push(what); };
  const h = cm.header, chunks = cm.chunks, last = chunks[chunks.length - 1], card = input.cards![0], rec = raw.cards?.[0];
  const fired = rec?.status === 'fired', ev = chunks.flatMap(c => c.e);
  const index = new Map(h.players.map(p => [`${p.side}:${p.id}`, p.i]));
  // the header names the pick (id, side, power: never the ages), and its length stays the nominal one (public at the line-ups)
  need(same(h.cards, input.cards!.map(c => ({id: c.id, side: c.side, power: c.power}))), 'header.cards');
  need(h.duration === input.duration, 'header.duration nominal');
  // every engine `card` event as `cd`, every `cardMoment` as `cm` with its man, in order, nothing else marked
  const rc = raw.events.filter(e => e.kind === 'card'), rm = raw.events.filter(e => e.kind === 'cardMoment');
  const cd = ev.filter(e => e.k === 'card'), mo = ev.filter(e => e.k === 'cardMoment');
  need(cd.length === rc.length && mo.length === rm.length, `events: card ${cd.length}/${rc.length}, cardMoment ${mo.length}/${rm.length}`);
  need(!fired || rc.length > 0, 'a fired card has a card event');
  rc.forEach((e, k) => { const o = cd[k], c = e.card!; if (!o) return;
    need(o.t === ms(e.time) && o.s === e.side && o.cd?.c === c.id && o.cd.p === c.power && (o.cd.on === 1) === c.on
      && o.cd.u === (c.on && typeof c.until === 'number' && Number.isFinite(c.until) ? ms(c.until) : undefined), `card event ${k} (${e.time})`); });
  rm.forEach((e, k) => { const o = mo[k], m = e.cardMoment!; if (!o) return;
    const who = m.player !== undefined ? index.get(m.player) : undefined;
    need(o.t === ms(e.time) && o.cm?.c === m.id && o.cm.p === m.power && o.cm.m === m.kind && (who === undefined || o.a === who), `moment ${k} ${m.kind} (${e.time})`); });
  need(ev.every(e => (e.cd !== undefined) === (e.k === 'card') && (e.cm !== undefined) === (e.k === 'cardMoment')), 'cd/cm only on their events');
  // (review M-5) a half-time card opens with its real close (set at the second half's kick), so its time left never jumps
  if (fired && card.power === 'the-man-he-will-be') need(cd.find(e => e.cd?.on)?.cd?.u === (typeof rec?.until === 'number' ? ms(rec.until) : -1), 'a half-time card opens with its close');
  // (Earthquake) the card opens once, to full time, and its one moment is the quake at the same second, on no man; who keeps
  // which half stays in the engine's result (the record's `split`), never in the replay: the men's places say it
  if (fired && card.power === 'earthquake') {
    const q = mo.filter(e => e.cm?.m === 'quake');
    need(cd.length === 1 && cd[0].cd?.on === 1 && cd[0].cd.u === undefined, 'the quake opens once, to full time');
    need(q.length === 1 && q[0].t === cd[0]?.t && q[0].a === undefined && ev.indexOf(q[0]) > ev.indexOf(cd[0]), 'one quake moment right after the card, on no man');
    need(!!rec?.split && !JSON.stringify(chunks).includes('"split"'), 'the halves in the result, not in the replay');
  }
  // each card's record, on the last chunk only, in ms
  const want = (raw.cards ?? []).map(c => ({id: c.id, side: c.side, power: c.power, status: c.status, ...(typeof c.from === 'number' ? {from: ms(c.from)} : {}),
    ...(typeof c.until === 'number' ? {until: ms(c.until)} : {}), ...(c.times?.length ? {times: c.times.map(ms)} : {})}));
  need(same(last.cards, want), 'last chunk records');
  need(chunks.slice(0, -1).every(c => c.cards === undefined), 'records on the last chunk only');
  // the real whistle in the last chunk's end (a last attack, Not Over), and timeline() reading it with the records
  const played = raw.played === undefined ? raw.duration : r3(raw.played);
  need(played === raw.duration || last.end?.played === played, 'end.played');
  const tl = timeline(h, chunks);
  need(same(tl.header.records, want), 'timeline records');
  need(tl.header.duration === played, `timeline duration ${tl.header.duration} v ${played}`);
  need(tl.events.filter(e => e.k === 'card' || e.k === 'cardMoment').length === rc.length + rm.length, 'timeline events');
  // the clock: Not Over in play runs on to 17:00 (then a last attack's added time); any other match ends at 15:00 as before
  const clk = matchClock(tl.header, tl.events), notOver = card.power === 'not-over' && fired;
  const end = shownClock(played, clk), fullAt = last.end?.fullTime ?? null;
  if (notOver) {
    need(clk.over === 120, `clock over ${clk.over}`);
    need(end.startsWith('17:0') || end.startsWith('16:5'), `whistle shown ${end}`);
    need(fullAt !== null && shownClock(fullAt + 60, clk) === '16:00', `a minute past 15:00 shown ${fullAt === null ? '?' : shownClock(fullAt + 60, clk)}`);
    need(played > (fullAt ?? Infinity) + 100, 'Not Over plays on past full time');
  } else {
    need(clk.over === undefined, `clock over ${clk.over}`);
    need(!/^1[67]:/.test(end), `whistle shown ${end}`);
  }
  // the player lines (and marks) exactly as they are with every card event, card state and moment taken out
  const bare = (c: ReplayChunk): ReplayChunk => ({...c, e: c.e.filter(e => e.k !== 'card' && e.k !== 'cardMoment' && !(e.k === 'state' && e.st && e.st.i !== 'injured'))});
  const lines = computedPlayerLines({compact: {header: h, chunks, score: cm.score}}, {marks: true});
  const lines0 = computedPlayerLines({compact: {header: h, chunks: chunks.map(bare), score: cm.score}}, {marks: true});
  need(lines !== null && same(lines, lines0), 'player lines unchanged by card events');
  // the pitch's marks: a span for every card state that begins, and for every moment on a man
  const spans = stateSpans(tl.events), rawStates = raw.events.filter(e => e.kind === 'state' && e.state && e.state.on && e.state.id !== 'injured');
  // (a state that holds every man on the pitch, No Whistle's `hard`, is never marked: player-states.ts UNMARKED)
  const markedStates = rawStates.filter(e => !UNMARKED.has(e.state!.id));
  const stateSpansN = spans.filter(s => s.id !== 'injured' && s.id !== 'ghost' && !String(s.id).startsWith('moment:')).length;
  need(stateSpansN === markedStates.filter(e => e.actor !== undefined && index.has(e.actor)).length, `state spans ${stateSpansN}/${markedStates.length}`);
  need(spans.filter(s => s.id === 'ghost' || String(s.id).startsWith('moment:')).length === mo.filter(e => e.a !== undefined).length, 'moment spans');
  // every chunk as stored (gzip) under the table's cap
  const sizes = chunks.map(c => gzipSync(JSON.stringify(c)).length), head = gzipSync(JSON.stringify(h)).length;
  need(Math.max(head, ...sizes) <= CAP, 'chunk over the cap');
  const kinds: Record<string, number> = {}; for (const e of mo) kinds[e.cm!.m] = (kinds[e.cm!.m] ?? 0) + 1;
  const states: Record<string, number> = {}; for (const e of rawStates) states[e.state!.id] = (states[e.state!.id] ?? 0) + 1;
  const subs = ev.filter(e => e.k === 'substitution').map(e => ({t: e.t, a: e.a, g: e.g, sb: e.sb?.k ?? null}));
  return {fails, facts: {status: rec?.status ?? null, from: rec?.from ?? null, until: rec?.until ?? null, times: rec?.times ?? null, played, fullTime: fullAt,
    whistle: end, score: cm.score, cardEvents: cd.length, moments: kinds, states, subs, lastChunkKB: +(sizes[sizes.length - 1] / 1024).toFixed(1),
    maxChunkKB: +(Math.max(...sizes) / 1024).toFixed(1), headerHasAge: JSON.stringify(h).includes('"age"'),
    ...(rec?.split ? {up: Object.values(rec.split.zones).filter(z => z === 1).length, moves: rec.split.moves.length, held: rec.split.held?.length ?? 0} : {})}};
}

/** The replay as the demo keeps it (the friendly modes' demo shape: lib/ballers/live-demo/serve.ts reads it). */
function kept(cm: CompactMatch, engineBuild: string, meta: Record<string, unknown>) {
  const header = {...cm.header, engineBuild}, stats = cm.stats.map((st, i) => ({...st, ...(cm.styles ? cm.styles[i] : {})}));
  const players = computedPlayerLines({compact: {header, chunks: cm.chunks, score: cm.score}}, {marks: true});
  return {...meta, header, chunks: cm.chunks, score: cm.score, stats, players, subNotes: cm.substitutionNotes ?? []};
}

/** A natural unit: its candidates in order until the card fires (each one's row kept). */
export function natural(u: {id: string; power: PowerId; candidates: Cand[]}, inputs: Inputs, ages: Ages) {
  const rows: Record<string, unknown>[] = [];
  for (const c of u.candidates) {
    const input = inputFor(inputs, c, u.power, ages), t0 = Date.now();
    captured.result = null;
    const r = computeMatch(input), raw = captured.result as EngineResult | null;
    if (!raw) throw Error('the capture missed the engine result');
    const {fails, facts} = check(input, raw, r.compact);
    const seed = inputs.find(t => t.arm === c.arm)!.seed;
    rows.push({unit: u.id, kind: 'natural', power: u.power, mode: c.mode, arm: c.arm, seed, side: c.side, ages: Object.keys(input.cards![0].age ?? {}).length,
      ok: fails.length === 0, fails, ...facts, dropped: r.dropped, build: r.engineBuild.slice(0, 12), wallS: +((Date.now() - t0) / 1000).toFixed(1)});
    if (facts.status === 'fired') return {rows, run: kept(r.compact, r.engineBuild, {kind: 'natural', power: u.power, mode: c.mode, arm: c.arm, seed, side: c.side})};
  }
  return {rows, run: null};
}

/** A demo unit: the engine builder's demo match again, through compact(); `expect` its index.json record. */
export function demo(u: {id: string; power: PowerId; mode: Cand['mode']; arm: string; side: 0 | 1; forced: boolean;
  expect: {fired: number; until: number | null; times?: number[]; played: number; score: [number, number]; moments: [number, string][]}}, inputs: Inputs) {
  const c: Cand = {mode: u.mode, arm: u.arm, side: u.side}, input = inputFor(inputs, c, u.power, null), t0 = Date.now();
  // exactly computeMatch's engine call (lib/ballers/compute.ts; as the engine builder's demo.ts made these), the card forced
  const teams = input.sides.map(engineTeam) as Parameters<typeof runMatch>[0]['fixture']['teams'];
  const mode = engineMode(input.mode), plans = input.sides.map(sidePlans), subs = sideOrders(input, teams as never), sw = sideSwitches(input, teams as never);
  const playbooks = mode ? [] : plans.flatMap((p, side) => p.plans.length ? [{side, plans: p.plans, adaptive: true}] : []);
  const call = {fixture: {teams, seed: input.seed, kickoff: input.kickoff}, durationSeconds: input.duration, policy: 'coordinated', substitutions: 'none', record: true,
    ...(playbooks.length ? {playbooks} : {}), ...(subs.orders.length ? {substitutionOrders: subs.orders} : {}), ...(sw.switches.length ? {tacticsSwitches: sw.switches} : {}),
    ...(input.injuries ? {injuries: input.injuries} : {}), ...(mode ? {mode} : {}),
    cards: [{id: input.cards![0].id, side: u.side, power: u.power, ...(u.forced ? {trigger: {kind: 'always'}} : {})}]} as unknown as Parameters<typeof runMatch>[0];
  const run = runMatch(call), raw = run.result as unknown as EngineResult, cm = compact(input, raw);
  const {fails, facts} = check(input, raw, cm);
  // the same match as the engine builder's file: its card's moments, its whistle and its score
  const x = u.expect, r1 = (n: number | null | undefined) => n == null ? null : Math.round(n * 10) / 10;
  const moments = raw.events.filter(e => e.kind === 'cardMoment').map(e => [r1(e.time), e.cardMoment!.kind]);
  const sameMatch = r1(facts.from as number) === x.fired && r1(facts.until as number | null) === x.until && r1(facts.played) === x.played && same(facts.score, x.score) && same(moments, x.moments)
    && (!x.times || same((facts.times as number[] | null)?.map(r1), x.times));
  if (!sameMatch) fails.push(`not the engine demo's match: fired ${r1(facts.from as number)} v ${x.fired}, played ${r1(facts.played)} v ${x.played}, score ${JSON.stringify(facts.score)} v ${JSON.stringify(x.score)}, moments ${moments.length} v ${x.moments.length}`);
  const seed = inputs.find(t => t.arm === u.arm)!.seed;
  const row = {unit: u.id, kind: 'demo', power: u.power, mode: u.mode, arm: u.arm, seed, side: u.side, forced: u.forced, ok: fails.length === 0, fails, sameMatch, ...facts,
    build: run.engineBuild.slice(0, 12), wallS: +((Date.now() - t0) / 1000).toFixed(1)};
  return {rows: [row], run: kept(cm, run.engineBuild, {kind: 'demo', power: u.power, mode: u.mode, arm: u.arm, seed, side: u.side, forced: u.forced})};
}
