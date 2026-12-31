// Four matches frozen by the database with earned traits (verificare/transfers/earned-inputs.mjs), through the app's validator, played once each by the app's
// own compute, and read as a finished match is; and what a line now says of a goal, a man coming on and one going off hurt, on matches just computed.
// Runs on the public lab only: it plays four matches.
import {describe, expect, it} from 'vitest';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {computeMatch, sideEarned, sideStars, validateInput, type FrozenInput} from '../lib/ballers/compute';
import {submission} from '../lib/ballers/simulation';
import {timeline} from '../lib/ballers/replay';
import {readPlayerStats} from '../lib/ballers/stats';
import {earnedSpans} from '../lib/ballers/earned-moments';
import {ALWAYS} from '../packages/football-engine/src/practice-earned';
import {matchClock, shownTime} from '../lib/ballers/match-clock';

const kept = JSON.parse(readFileSync(path.join(__dirname, 'fixtures/transfers-earned-inputs.json'), 'utf8')) as {kind: 'league' | 'friendly'; what: string; input: FrozenInput}[];
const OUT = path.join(__dirname, '../packages/football-engine/evidence/_ci/results/app');

describe('four frozen matches', () => {
  it('hold what they should', () => {
    expect(kept.map(k => k.what)).toEqual(['several', 'star', 'card', 'scorer']); for (const k of kept) expect(k.input.sides.flatMap(s => s.players).filter(p => p.earned?.length).length).toBeGreaterThanOrEqual(4);
    expect(kept[1].input.sides.flatMap(s => s.players).filter(p => p.star)).toHaveLength(2); expect(kept[2].input.cards).toHaveLength(2); expect(kept[3].input.sides.every(s => s.scorer)).toBe(true);
  });
  for (const [n, k] of kept.entries()) it(`${n}: ${k.kind}, ${k.what}`, () => {
    const input = validateInput(k.input); expect(input).toEqual(k.input);
    const c = computeMatch(input, undefined, {league: k.kind === 'league'}), {header, chunks} = c.compact, body = submission(c, input) as any;
    if (existsSync(OUT)) writeFileSync(path.join(OUT, `earned-payload-${n}.json`), JSON.stringify(body));
    expect(c.dropped).toEqual([]); expect(header.players.filter(p => p.star).length).toBeLessThanOrEqual(sideStars(input).stars.length);
    // the header says the ones that come and go, never the points he always has
    const his = new Map(input.sides.flatMap(s => s.players).map(p => [p.id, (p.earned ?? []).filter(e => !ALWAYS.has(e.t as never))]));
    for (const p of header.players) expect(p.earned ?? [], p.id).toEqual(his.get(p.id) ?? []);
    const tl = timeline(header, chunks), spans = earnedSpans(tl.events), clk = matchClock(tl.header, tl.events), sec = (t: number) => { const x = shownTime(t / 1000, clk); return Math.max(1, Math.round(x.main + x.added)); };
    expect(spans.length).toBeGreaterThan(0); for (const s of spans) expect(his.get(header.players[s.player].id)).toContainEqual({t: s.trait, s: s.strength}); if (k.what === 'scorer') expect(spans.some(s => s.trait === 'e10' && s.from < 1000 && !s.shown)).toBe(true);
    // the lines: every goal at its second, the last of them the match's last goal, who came on and when, who went off hurt
    const lines = readPlayerStats(body.players)!, subs = tl.events.filter(e => e.k === 'substitution'), all = lines.flatMap(l => [...(l.gs ?? []), ...(l.os ?? [])]);
    expect(lines).toEqual(body.players); expect(JSON.stringify(body.players).length).toBeLessThan(16000); expect(all).toHaveLength(body.score[0] + body.score[1]);
    for (const l of lines) { expect(l.gs?.length ?? 0).toBe(l.g); expect(l.os?.length ?? 0).toBe(l.og); expect(l.on !== undefined).toBe(l.st === 0); }
    const last = lines.find(l => l.lg !== undefined); if (all.length) expect(last?.lg).toBe(Math.max(...all));
    const goals = tl.events.filter(e => e.k === 'goal').map(e => sec(e.t)).sort((x, y) => x - y); expect([...all].sort((x, y) => x - y)).toEqual(goals);
    for (const e of subs) { const on = lines.find(l => l.id === header.players[e.a!].id)!; expect(on.on).toBe(Math.round(shownTime(e.t / 1000, clk).main)); if (e.sb?.k === 'injury') expect(lines.find(l => l.id === header.players[e.g!].id)!.hu).toBe(sec(e.t)); }
    expect(lines.filter(l => l.hu !== undefined)).toHaveLength(subs.filter(e => e.sb?.k === 'injury').length);
    console.log(`MATCH ${n} ${k.what}: ${body.score.join('-')}, goals ${goals.join(' ')}, came on ${lines.filter(l => l.on !== undefined).map(l => l.on).join(' ')}, hurt off ${lines.filter(l => l.hu !== undefined).map(l => l.hu).join(' ') || '-'}; held: ${spans.map(s => `${s.trait}/${s.strength} P${s.player} ${Math.round(s.from / 1000)}-${s.until === null ? 'end' : Math.round(s.until / 1000)}`).join(', ')}`);
  }, 180_000);
});
