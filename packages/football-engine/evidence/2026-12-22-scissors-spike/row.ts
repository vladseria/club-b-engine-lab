// The Scissors spike (22 Dec 2026): one task of tasks.json played as the server plays a friendly (lib/ballers/compute.ts
// computeMatch, its exact engine input) plus the card key, read into one summary row. Arms: `none` (no card, the paired
// base), `stand` (rule A: each man keeps the half he stands in at the quake), `roles` (rule B: the keeper and the two most
// defensive keep home, the two most attacking go up), `roles-shoot` (B, and a man held in his home half may shoot from up
// to his line). The quake is the card's printed moment, 10:00 on the shown clock.
// Every number after the quake is read over the same stretch of the paired `none` match (its 10:00 found the same way).
import {runMatch} from '../../src/index';
import {L} from '../../src/pitch';
import {validateInput,engineTeam,sideOrders,sideSwitches,sidePlans,compact,type FrozenInput} from '../../../../lib/ballers/compute';

export interface Task {arm: 'none' | 'stand' | 'roles' | 'roles-shoot'; mode: 'plain' | 'jar' | 'survival'; pair: string; seed: number; input: FrozenInput; keep?: boolean; at?: number; raw?: boolean}

const HALF = L / 2;
type Frame = {time: number; cut?: boolean; lineup?: number[]; players: {x: number; y: number; vx: number; vy: number}[]; ball: {x: number; y: number; z: number; vx: number; vy: number; owner: string | null; mode: string}; restart: boolean; control?: {owner: string}};
type Ev = {time: number; kind: string; actor?: string; target?: string; side?: 0 | 1; text: string; restartKind?: string; shot?: {origin: {x: number; y: number}; aim: {x: number; y: number}}; pass?: {aim: {x: number; y: number}}; card?: unknown; cardMoment?: unknown; substitution?: unknown; incoming?: string; outgoing?: string};

export function play(t: Task) {
  const input = validateInput({...t.input, seed: t.seed, ...(t.mode === 'plain' ? {mode: undefined} : {mode: t.mode})});
  if (t.mode === 'plain') delete (input as {mode?: string}).mode;
  delete (input as {glass?: unknown}).glass; delete (input as {sight?: unknown}).sight;
  const teams = input.sides.map(engineTeam) as Parameters<typeof runMatch>[0]['fixture']['teams'];
  const mode = t.mode === 'plain' ? undefined : t.mode;
  const plans = input.sides.map(sidePlans);
  const playbooks = mode ? [] : plans.flatMap((p, side) => p.plans.length ? [{side: side as 0 | 1, plans: p.plans, adaptive: true}] : []);
  const subs = sideOrders(input, teams as never), sw = sideSwitches(input, teams as never);
  const cards = t.arm === 'none' ? undefined : [{id: 'scissors', side: 0 as const, power: 'the-scissors' as const, split: t.arm === 'stand' ? 'stand' : 'roles', ...(t.arm === 'roles-shoot' ? {longShots: true} : {}), ...(t.at !== undefined ? {notBefore: t.at} : {})}];
  const c0 = process.cpuUsage(), w0 = Date.now();
  const run = runMatch({fixture: {teams, seed: input.seed, kickoff: input.kickoff}, durationSeconds: input.duration, policy: 'coordinated', substitutions: 'none', record: true,
    ...(playbooks.length ? {playbooks} : {}), ...(subs.orders.length ? {substitutionOrders: subs.orders} : {}), ...(sw.switches.length ? {tacticsSwitches: sw.switches} : {}),
    ...(input.injuries ? {injuries: input.injuries} : {}), ...(mode ? {mode} : {}), ...(cards ? {cards} : {})} as Parameters<typeof runMatch>[0]);
  const cpu = process.cpuUsage(c0), cpuS = +((cpu.user + cpu.system) / 1e6).toFixed(2), wallS = +((Date.now() - w0) / 1000).toFixed(2);
  const r = run.result as unknown as {frames: Frame[]; events: Ev[]; players: {id: string; side: 0 | 1; role: string}[]; score: [number, number]; cards?: {from?: number; split?: {rule: string; counts: number[][]; zones: Record<string, 0 | 1>; moves: {id: string; at: number; to: 0 | 1}[]; held: number; heldKinds: string[]; walked: number}}[]; played?: number};
  const row = {arm: t.arm, mode: t.mode, pair: t.pair, seed: t.seed, build: run.engineBuild.slice(0, 12), cpuS, wallS, score: r.score, ...read(r)};
  const kept = t.keep ? {compact: compact(input, run.result as never), engineBuild: run.engineBuild} : undefined;
  return {row, kept, ...(t.raw ? {raw: run.result} : {})};
}

/** Everything the row says, from the quake (the card's `from`; for `none`, the shown 10:00 found from the second half's
 * kick) to the end. */
function read(r: {frames: Frame[]; events: Ev[]; players: {id: string; side: 0 | 1; role: string}[]; score: [number, number]; cards?: {from?: number; split?: {rule: string; counts: number[][]; zones: Record<string, 0 | 1>; moves: {id: string; at: number; to: 0 | 1}[]; held: number; heldKinds: string[]; walked: number}}[]}) {
  const half = r.events.find(e => e.kind === 'half'), kick2 = half ? r.events.find(e => e.time >= half.time && e.restartKind === 'kickoff' && e.kind !== 'restart') : undefined;
  const card = r.cards?.[0], from = card?.from ?? (kick2 ? kick2.time + 150 : NaN), end = r.frames.at(-1)!.time;
  const sideOf = new Map(r.players.map(p => [p.id, p.side])), roleOf = new Map(r.players.map(p => [p.id, p.role]));
  // each man's half: 0 the half his side defends, 1 the far half (a substitute inherits his man's; the moves apply in time)
  const zone = new Map<string, 0 | 1>(Object.entries(card?.split?.zones ?? {}));
  for (const e of r.events) if (e.kind === 'substitution' && e.time >= from && e.incoming && e.outgoing && zone.has(e.outgoing)) zone.set(e.incoming, zone.get(e.outgoing)!);
  const moves = card?.split?.moves ?? [];
  const homeX = (side: 0 | 1, x: number) => side === 0 ? x <= HALF : x >= HALF; // in the half the side defends
  const after = r.events.filter(e => e.time >= from - 1e-9);
  // roster index per frame position
  let lineup = r.players.slice(0, 10).map((_, i) => i);
  const frames: {f: Frame; ids: string[]}[] = [];
  for (const f of r.frames) {if (f.lineup) lineup = f.lineup; if (f.time >= from - 1e-9) frames.push({f, ids: lineup.map(i => r.players[i].id)});}
  // goals, shots, passes after the quake
  const goals = [0, 0], shots = [0, 0], longShots = [0, 0], homeShots = [0, 0];
  for (const e of after) {
    if (e.kind === 'goal' && e.side !== undefined) goals[e.side]++;
    if (e.kind === 'shot' && e.side !== undefined && e.shot) {
      shots[e.side]++; const gx = e.side === 0 ? L : 0, d = Math.hypot(gx - e.shot.origin.x, e.shot.origin.y);
      if (d > 18) longShots[e.side]++; if (homeX(e.side, e.shot.origin.x)) homeShots[e.side]++;
    }
  }
  const posAt = (id: string, t: number) => {let best: {x: number; y: number} | undefined; for (const {f, ids} of frames) {if (f.time > t + 1e-9) break; const k = ids.indexOf(id); if (k >= 0) best = f.players[k];} return best;};
  let passes = 0, across = 0, acrossKept = 0, keeperKicks = 0, keeperLong = 0, clearances = 0, turnovers = 0, outs = 0, restarts = 0, fouls = 0;
  const passEvents = after.filter(e => (e.kind === 'pass' || e.kind === 'clearance') && e.actor);
  for (let i = 0; i < after.length; i++) {
    const e = after[i];
    if (e.kind === 'turnover') turnovers++; if (e.kind === 'out') outs++; if (e.kind === 'restart') restarts++; if (e.kind === 'foul') fouls++;
    if (e.kind === 'clearance') clearances++;
    if ((e.kind === 'pass' || e.kind === 'clearance') && e.actor && e.pass) {
      if (e.kind === 'pass') passes++;
      const at = posAt(e.actor, e.time), side = sideOf.get(e.actor)!;
      if (roleOf.get(e.actor) === 'GK') {keeperKicks++; if (!homeX(side, e.pass.aim.x)) keeperLong++;}
      if (at && (at.x < HALF) !== (e.pass.aim.x < HALF)) {
        across++;
        // kept: the next receive/turnover/out after it is a receive by his side
        const next = after.slice(i + 1).find(n => ['receive', 'turnover', 'out', 'goal', 'foul', 'tackle', 'clearance', 'pass', 'shot'].includes(n.kind));
        if (next && next.kind === 'receive' && next.actor && sideOf.get(next.actor) === side) acrossKept++;
      }
    }
  }
  void passEvents;
  // the bodies: out of half (beyond 5 s after the quake or a move), men on the line, jitter at the line, dead balls
  let outOf = 0, outMax = 0, manFrames = 0, onLine = 0, flips = 0, deadS = 0, deadLong = 0, lineBallS = 0, lineBallLong = 0, ballFar = 0, quiet = 0, lastShot = from;
  let deadRun = 0, lineRun = 0;
  // a still ball (any owner, never at a restart) and an owner away from his ball
  let stillRun = 0, stillMax = 0, stills = 0, awayS = 0, awayRun = 0, awayMax = 0, lastB: {x: number; y: number} | null = null;
  // the longest restart (from the stoppage to the kick), and restarts over 15 s
  let restartRun = 0, restartMax = 0, longRestarts = 0;
  const lastV = new Map<string, {v: number; at: number}>(), lastFlip = new Map<string, number>();
  const shotTimes = after.filter(e => e.kind === 'shot').map(e => e.time);
  for (const st of [...shotTimes, end]) {quiet = Math.max(quiet, st - lastShot); lastShot = st;}
  let prevT = from;
  for (const {f, ids} of frames) {
    const dt = f.time - prevT; prevT = f.time;
    ids.forEach((id, k) => {
      const p = f.players[k], side = sideOf.get(id)!; manFrames++;
      if (Math.abs(p.x - HALF) < .75) onLine++;
      if (card?.split && zone.has(id) && f.time > from + 8) {
        const recent = moves.some(m => m.id === id && f.time < m.at + 8);
        const z = moves.filter(m => m.id === id && m.at <= f.time).at(-1)?.to ?? zone.get(id)!;
        const ok = z === 0 ? homeX(side, p.x) : !homeX(side, p.x);
        const over = Math.abs(p.x - HALF);
        if (!ok && !recent && over > .05) {outOf++; outMax = Math.max(outMax, over);}
      }
      if (Math.abs(p.x - HALF) < 1.5) {const v = Math.abs(p.vx) > .5 ? Math.sign(p.vx) : 0, was = lastV.get(id); if (was && v && v !== was.v && f.time - was.at < 1) {const lf = lastFlip.get(id); if (lf !== undefined && f.time - lf < 1.5) flips++; lastFlip.set(id, f.time);} if (v) lastV.set(id, {v, at: f.time});} else {lastV.delete(id); lastFlip.delete(id);}
    });
    const b = f.ball, speed = Math.hypot(b.vx, b.vy), loose = !b.owner && !f.restart && b.mode === 'loose';
    if (!f.restart && lastB && Math.hypot(b.x - lastB.x, b.y - lastB.y) < .05) {stillRun += dt; if (stillRun >= 5 && stillRun - dt < 5) stills++; stillMax = Math.max(stillMax, stillRun);} else stillRun = 0;
    lastB = {x: b.x, y: b.y};
    if (f.restart) {restartRun += dt; if (restartRun >= 15 && restartRun - dt < 15) longRestarts++; restartMax = Math.max(restartMax, restartRun);} else restartRun = 0;
    const own = !f.restart && b.owner ? ids.indexOf(b.owner) : -1;
    if (own >= 0 && Math.hypot(f.players[own].x - b.x, f.players[own].y - b.y) > 1.5) {awayS += dt; awayRun += dt; awayMax = Math.max(awayMax, awayRun);} else awayRun = 0;
    const near = Math.min(...f.players.map(p => Math.hypot(p.x - b.x, p.y - b.y)));
    if (loose && speed < .4 && near > 2) {deadS += dt; deadRun += dt; if (deadRun >= 3 && deadRun - dt < 3) deadLong++;} else deadRun = 0;
    if (loose && speed < 1 && Math.abs(b.x - HALF) < 1.5) {lineBallS += dt; lineRun += dt; if (lineRun >= 3 && lineRun - dt < 3) lineBallLong++;} else lineRun = 0;
    if (b.x > HALF) ballFar += dt;
  }
  // touches by men in each half after the quake (a man who never gets the ball)
  const touches = new Map<string, number>();
  for (const e of after) if (e.actor && ['pass', 'receive', 'shot', 'clearance', 'tackle', 'save'].includes(e.kind)) touches.set(e.actor, (touches.get(e.actor) ?? 0) + 1);
  const idle = [...zone.keys()].filter(id => roleOf.get(id) !== 'GK' && !touches.get(id) && frames.at(-1)!.ids.includes(id)).length;
  const span = end - from;
  return {from: +from.toFixed(2), span: +span.toFixed(1), split: card?.split ? {rule: card.split.rule, counts: card.split.counts, held: card.split.held, heldKinds: card.split.heldKinds, walked: card.split.walked} : undefined,
    goals, shots, longShots, homeShots, passes, across, acrossKept, keeperKicks, keeperLong, clearances, turnovers, outs, restarts, fouls,
    outOf, outMax: +outMax.toFixed(2), onLine: +(onLine / Math.max(1, frames.length)).toFixed(2), flipsPerMin: +(flips / Math.max(1e-9, span / 60)).toFixed(1),
    deadS: +deadS.toFixed(1), deadLong, stillMax: +stillMax.toFixed(1), stills, restartMax: +restartMax.toFixed(1), longRestarts, awayS: +awayS.toFixed(1), awayMax: +awayMax.toFixed(1), lineBallS: +lineBallS.toFixed(1), lineBallLong, quietMax: +quiet.toFixed(1), ballFarShare: +(ballFar / Math.max(1e-9, span)).toFixed(2), idle,
    total: r.score};
}
