// Earthquake, the build's screen (22 Dec 2026; FINDINGS.md here): one task of tasks.json played as the server plays a
// friendly (lib/ballers/compute.ts computeMatch's exact engine input), with or without the card, read into one summary row.
// The card is side 0's, `{id: 'c0', side: 0, power: 'earthquake'}`, as the freeze writes it: it fires at its printed moment.
// The stretch read is from 10:00 on the clock the match shows (the second half's kick + 150 s) to the end, in both arms, so
// a card row and its `none` row read the same seconds of the same match; what only the card has (who is past his half, the
// safety net) is read from the quake.
import {runMatch} from '../../src/index';
import {L} from '../../src/pitch';
import {validateInput,engineTeam,sideOrders,sideSwitches,sidePlans,type FrozenInput} from '../../../../lib/ballers/compute';

export interface Task {arm: 'none' | 'card'; mode: 'plain' | 'jar' | 'survival'; pair: string; seed: number; input: FrozenInput; raw?: boolean}

const HALF = L / 2, TOL = .05;
type Pose = {x: number; y: number; vx: number; vy: number; duty: string};
type Frame = {time: number; cut?: boolean; lineup?: number[]; players: Pose[]; ball: {x: number; y: number; vx: number; vy: number; owner: string | null; mode: string}; restart: boolean; restartInfo?: {kind: string; side: 0 | 1; spot: {x: number; y: number}; taker: string; phase: string}};
type Ev = {time: number; kind: string; actor?: string; side?: 0 | 1; restartKind?: string; shot?: {origin: {x: number; y: number}}; pass?: {aim: {x: number; y: number}}; cardMoment?: {kind: string}};
type Split = {zones: Record<string, 0 | 1>; moves: {id: string; at: number; to: 0 | 1}[]; held?: {at: number; kind: string; waiting: string[]}[]};
type Result = {frames: Frame[]; events: Ev[]; players: {id: string; side: 0 | 1; role: string; name: string}[]; score: [number, number]; cards?: {status: string; from?: number; split?: Split}[]; played?: number};

export function play(t: Task) {
  const input = validateInput({...t.input, seed: t.seed, ...(t.mode === 'plain' ? {} : {mode: t.mode})});
  if (t.mode === 'plain') delete (input as {mode?: string}).mode;
  const teams = input.sides.map(engineTeam) as Parameters<typeof runMatch>[0]['fixture']['teams'];
  const mode = t.mode === 'plain' ? undefined : t.mode;
  const plans = input.sides.map(sidePlans);
  const playbooks = mode ? [] : plans.flatMap((p, side) => p.plans.length ? [{side: side as 0 | 1, plans: p.plans, adaptive: true}] : []);
  const subs = sideOrders(input, teams as never), sw = sideSwitches(input, teams as never);
  const cards = t.arm === 'card' ? [{id: 'c0', side: 0 as const, power: 'earthquake' as const}] : undefined;
  const c0 = process.cpuUsage(), w0 = Date.now();
  const run = runMatch({fixture: {teams, seed: input.seed, kickoff: input.kickoff}, durationSeconds: input.duration, policy: 'coordinated', substitutions: 'none', record: true,
    ...(playbooks.length ? {playbooks} : {}), ...(subs.orders.length ? {substitutionOrders: subs.orders} : {}), ...(sw.switches.length ? {tacticsSwitches: sw.switches} : {}),
    ...(input.injuries ? {injuries: input.injuries} : {}), ...(mode ? {mode} : {}), ...(cards ? {cards} : {})} as Parameters<typeof runMatch>[0]);
  const cpu = process.cpuUsage(c0), cpuS = +((cpu.user + cpu.system) / 1e6).toFixed(2), wallS = +((Date.now() - w0) / 1000).toFixed(2);
  const r = run.result as unknown as Result;
  const row = {arm: t.arm, mode: t.mode, pair: t.pair, seed: t.seed, build: run.engineBuild.slice(0, 12), cpuS, wallS, score: r.score, played: r.played ?? null, ...read(r)};
  return {row, ...(t.raw ? {raw: run.result} : {})};
}

/** Everything the row says (see the head of the file). */
function read(r: Result) {
  const half = r.events.find(e => e.kind === 'half'), kick2 = half ? r.events.find(e => e.time >= half.time && e.restartKind === 'kickoff' && e.kind !== 'restart') : undefined;
  const t10 = kick2 ? kick2.time + 150 : NaN, card = r.cards?.[0], split = card?.split, quake = card?.status === 'fired' ? card.from! : NaN;
  const end = r.frames.at(-1)!.time, players = r.players, byIdx = (i: number) => players[i];
  const side = new Map(players.map(p => [p.id, p.side])), role = new Map(players.map(p => [p.id, p.role]));
  const zoneAt = (id: string, t: number) => split?.moves.filter(m => m.id === id && m.at <= t + 1e-9).at(-1)?.to ?? split?.zones[id];
  const homeX = (s: 0 | 1, x: number) => s === 0 ? x <= HALF : x >= HALF;
  // goals and shots in the last five minutes (from 10:00), long shots (over 18 m) and shots from the shooter's own half
  const after = r.events.filter(e => e.time >= t10 - 1e-9);
  const goals = [0, 0], shots = [0, 0], longShots = [0, 0], homeShots = [0, 0];
  for (const e of after) {
    if (e.kind === 'goal' && e.side !== undefined) goals[e.side]++;
    if (e.kind === 'shot' && e.side !== undefined && e.shot) {
      shots[e.side]++; const d = Math.hypot((e.side === 0 ? L : 0) - e.shot.origin.x, e.shot.origin.y);
      if (d > 18) longShots[e.side]++; if (homeX(e.side, e.shot.origin.x)) homeShots[e.side]++;
    }
  }
  let keeperKicks = 0, keeperLong = 0, passes = 0;
  for (const e of after) if ((e.kind === 'pass' || e.kind === 'clearance') && e.actor && e.pass) {
    if (e.kind === 'pass') passes++;
    if (role.get(e.actor) === 'GK') {keeperKicks++; if (!homeX(side.get(e.actor)!, e.pass.aim.x)) keeperLong++;}
  }
  // frames from 10:00, with each frame's men
  let lineup = r.frames[0].lineup ?? players.map((_, i) => i);
  const frames: {f: Frame; ids: string[]}[] = [];
  for (const f of r.frames) {if (f.lineup) lineup = f.lineup; if (f.time >= t10 - 1e-9) frames.push({f, ids: f.players.map((_, k) => byIdx(lineup[k]).id)});}
  // the longest restart (stoppage to kick), the restarts over 12 s, and for each long one what it waited on at 8 s in
  const restarts: {kind: string; at: number; s: number; readyAfter: number | null; at8?: unknown}[] = [];
  let cur: {kind: string; key: string; at: number; last: number; ready: number | null; at8?: unknown} | null = null;
  const close = () => {if (cur) restarts.push({kind: cur.kind, at: +cur.at.toFixed(1), s: +(cur.last - cur.at + .1).toFixed(1), readyAfter: cur.ready === null ? null : +(cur.ready - cur.at).toFixed(1), ...(cur.at8 ? {at8: cur.at8} : {})}); cur = null;};
  // a still ball in live play, an outfielder standing still in live play (not lying down), a dead ball (loose, slow, nobody near)
  let stillRun = 0, stillMax = 0, deadS = 0, prevB: {x: number; y: number} | null = null, prevT = t10;
  const manRun = new Map<string, number>(); let frozenMax = 0, frozenWho = '', frozen10 = 0;
  // past his half (from 8 s after the quake; a man whose half changed is given 8 s to walk), beyond the tolerance, and how far
  let over = 0, overMax = 0, overWho = '';
  // the scramble at the quake: how many men stood in the wrong half as it hit, and how long until every man was in his own
  let wrongAtQuake: number | null = null, scramble: number | null = null;
  for (const {f, ids} of frames) {
    const dt = f.time - prevT; prevT = f.time;
    if (f.restart && f.restartInfo) {
      const ri = f.restartInfo, key = `${ri.kind}:${ri.side}:${ri.spot.x.toFixed(2)}:${ri.spot.y.toFixed(2)}`;
      if (!cur || cur.key !== key) {close(); cur = {kind: ri.kind, key, at: f.time, last: f.time, ready: null};}
      cur.last = f.time; if (ri.phase === 'ready' && cur.ready === null) cur.ready = f.time;
      if (!cur.at8 && f.time >= cur.at + 8 && f.time - cur.at < 8.2) {
        const tk = ids.indexOf(ri.taker), tp = tk >= 0 ? f.players[tk] : null;
        const near = ids.map((id, k) => ({id, p: f.players[k]})).filter(({id, p}) => side.get(id) !== ri.side && Math.hypot(p.x - ri.spot.x, p.y - ri.spot.y) < 5.2).map(({id, p}) => ({id, d: +Math.hypot(p.x - ri.spot.x, p.y - ri.spot.y).toFixed(2), x: +p.x.toFixed(2), z: zoneAt(id, f.time) ?? null, duty: p.duty}));
        const line = ids.map((id, k) => ({id, p: f.players[k]})).filter(({p}) => Math.abs(p.x - HALF) < .6).map(({id, p}) => ({id, side: side.get(id), x: +p.x.toFixed(2), duty: p.duty}));
        cur.at8 = {phase: ri.phase, side: ri.side, spot: [+ri.spot.x.toFixed(2), +ri.spot.y.toFixed(2)], taker: ri.taker, takerZone: zoneAt(ri.taker, f.time) ?? null,
          takerAt: tp ? [+tp.x.toFixed(2), +tp.y.toFixed(2), +Math.hypot(tp.vx, tp.vy).toFixed(2)] : null, near, line};
      }
    } else close();
    const b = f.ball;
    if (!f.restart && prevB && Math.hypot(b.x - prevB.x, b.y - prevB.y) < .05) {stillRun += dt; stillMax = Math.max(stillMax, stillRun);} else stillRun = 0;
    prevB = {x: b.x, y: b.y};
    if (!f.restart && !b.owner && b.mode === 'loose' && Math.hypot(b.vx, b.vy) < .4 && Math.min(...f.players.map(p => Math.hypot(p.x - b.x, p.y - b.y))) > 2) deadS += dt;
    if (split && f.time >= quake - 1e-9 && scramble === null) {
      const out = ids.filter((id, k) => {const z = split.zones[id]; if (z === undefined) return false; const x = f.players[k].x; return (z === 0) === (side.get(id) === 0) ? x - HALF > TOL : HALF - x > TOL;}).length;
      if (wrongAtQuake === null) wrongAtQuake = out;
      if (out === 0) scramble = +(f.time - quake).toFixed(1);
    }
    ids.forEach((id, k) => {
      const p = f.players[k];
      if (!f.restart && role.get(id) !== 'GK' && p.duty !== 'down' && Math.hypot(p.vx, p.vy) < .15) {const n = (manRun.get(id) ?? 0) + dt; manRun.set(id, n); if (n > frozenMax) {frozenMax = n; frozenWho = id;} if (n >= 10 && n - dt < 10) frozen10++;}
      else manRun.set(id, 0);
      if (split && f.time >= quake + 8) {
        const z = zoneAt(id, f.time); if (z === undefined || split.moves.some(m => m.id === id && f.time < m.at + 8)) return;
        const past = z === 0 ? (side.get(id) === 0 ? p.x - HALF : HALF - p.x) : (side.get(id) === 0 ? HALF - p.x : p.x - HALF);
        if (past > 1e-6) {if (past > TOL) over++; if (past > overMax) {overMax = past; overWho = id;}}
      }
    });
  }
  close();
  const long = restarts.filter(x => x.s > 12);
  const quakeAt = r.events.find(e => e.kind === 'cardMoment' && e.cardMoment?.kind === 'quake')?.time ?? null;
  return {t10: +t10.toFixed(2), quake: Number.isFinite(quake) ? +quake.toFixed(2) : null, quakeMoment: quakeAt === null ? null : +quakeAt.toFixed(2), span: +(end - t10).toFixed(1),
    goals, shots, longShots, homeShots, passes, keeperKicks, keeperLong,
    restarts: restarts.length, restartMax: Math.max(0, ...restarts.map(x => x.s)), restartMean: restarts.length ? +(restarts.reduce((s, x) => s + x.s, 0) / restarts.length).toFixed(2) : 0,
    longRestarts: long, stillMax: +stillMax.toFixed(1), deadS: +deadS.toFixed(1), frozenMax: +frozenMax.toFixed(1), frozenWho, frozen10,
    ...(split ? {over, overMax: +overMax.toFixed(3), overWho, held: split.held ?? [], moves: split.moves.length, upCount: Object.values(split.zones).filter(z => z === 1).length, wrongAtQuake, scramble} : {})};
}
