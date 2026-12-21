// The friendly modes' demo matches (21 Dec 2026): one input of inputs.json played exactly as the server plays a match
// (lib/ballers/compute.ts validateInput + computeMatch), kept as the demo stores it: the replay in the stored shape (header,
// chunks), the score, the stats with the style tallies, each man's line with his mark (lib/ballers/match-lines.ts), as
// lib/ballers/live-demo/modes.ts keeps a computed run. Plus a summary row for choosing which seed the demo shows: goals,
// Survival's departures (scorers who leave), The Glass House's bank passes.
import {computeMatch, validateInput, type FrozenInput} from '../../../../lib/ballers/compute';
import {computedPlayerLines} from '../../../../lib/ballers/match-lines';
import {glassPasses} from '../../../../lib/ballers/glass-moments';
import {leftForGood} from '../../../../lib/ballers/replay';

export interface Task {arm: string; mode: 'jar' | 'survival' | 'draft'; seed: number; input: FrozenInput}

export function play(t: Task) {
  const input = validateInput(t.input), t0 = Date.now();
  const r = computeMatch(input);
  const header = {...r.compact.header, engineBuild: r.engineBuild}, chunks = r.compact.chunks, score = r.compact.score;
  const stats = r.compact.stats.map((st, i) => ({...st, ...(r.compact.styles ? r.compact.styles[i] : {})}));
  const players = computedPlayerLines({compact: {header, chunks, score}}, {marks: true});
  const events = chunks.flatMap(c => c.e);
  const name = (i: number | undefined) => i === undefined ? '?' : header.players.find(p => p.i === i)?.short ?? String(i);
  const row = {arm: t.arm, mode: t.mode, seed: t.seed, build: r.engineBuild.slice(0, 12), score, dropped: r.dropped, wallS: +((Date.now() - t0) / 1000).toFixed(1),
    goals: events.filter(e => e.k === 'goal').map(e => `${Math.round(e.t / 1000)}s ${name(e.a)}`),
    ...(t.mode === 'survival' ? {leaves: events.filter(e => leftForGood(e)).map(e => `${Math.round(e.t / 1000)}s ${name(e.a)}`)} : {}),
    ...(t.mode === 'jar' ? {glassPasses: glassPasses(events), glassTouches: events.filter(e => e.k === 'glass').length} : {})};
  // (21 Dec, a friendly's Your match) the change notes per side, as the server stores them from the submission's sub_notes
  return {row, run: {arm: t.arm, mode: t.mode, seed: t.seed, header, chunks, score, stats, players, subNotes: r.compact.substitutionNotes ?? []}};
}
