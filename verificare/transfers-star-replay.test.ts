// What a replay says of a star (deliverables/ballers-transfers/build/MARKS.md): his trait's number in the header, and whom the marker takes in
// the minute he takes him; nothing at all without one. On stub engine results, no match is played, but it imports lib/ballers/compute.ts, which
// can play one, so the laptop guard sends it to the lab with the app's match suites.
import {describe, expect, it} from 'vitest';
import {compact, type EngineResult, type FrozenInput} from '../lib/ballers/compute';

const S = {passing: 5, control: 5, finishing: 4, defending: 5, pace: 5, strength: 5, stamina: 6, reading: 6, aerial: 5, setPieces: 5, keeping: 1};
const side = (tag: string) => { const players = Array.from({length: 6}, (_, n) => ({id: `${tag}-${n}`, name: `${tag} ${n}`, short: `${tag}${n}`, number: n + 1, roles: n ? ['CM'] : ['GK'], skills: S, traits: {}, energy: 100, archetype: 'x', temperament: 'x', note: 'x', portrait: 'p0010'}));
  return {club: {id: tag, name: tag, code: tag, color: '#FF3D7F'}, formation: '1-2-1', style: 'balanced', approach: {}, captain: `${tag}-2`, lineup: players.slice(0, 5).map(p => p.id), bench: [`${tag}-5`], players, plans: []}; };
const input = {v: 1, match: 'm', seed: 1, kickoff: 0, duration: 120, sides: [side('aa'), side('bb')]} as unknown as FrozenInput;
const result = (stars?: EngineResult['stars']): EngineResult => { const ids = input.sides.flatMap((s, k) => s.lineup.map(id => ({id: `${k}:${id}`, side: k as 0 | 1, role: 'CM'})));
  return {duration: 120, players: ids, score: [0, 0], stats: [{} as never, {} as never], events: [{time: 0, kind: 'start', text: ''}, {time: 50, kind: 'pass', text: '', actor: '0:aa-1', target: '0:aa-2'}, {time: 120, kind: 'end', text: ''}],
    frames: Array.from({length: 601}, (_, n) => ({time: n / 5, players: ids.map(() => ({x: 24, y: 0, angle: 0})), ball: {x: 24, y: 0, z: 0, owner: null}, score: [0, 0] as [number, number], restart: false, side: 0 as const})), ...(stars ? {stars} : {})}; };

describe('the replay', () => {
  it('without a star is the same text as before the key existed', () => {
    const c = compact(input, result());
    expect(JSON.stringify(compact(input, result([])))).toBe(JSON.stringify(c)); expect(JSON.stringify(c)).not.toMatch(/"star"|client/);
  });
  it('says who has one, by its number, a man on the bench too; and whom the marker takes only from when he takes him', () => {
    const c = compact(input, result([{side: 1, player: 'bb-5', trait: 't3'}, {side: 0, player: 'aa-1', trait: 't8', clients: [{player: '1:bb-3', from: 0}, {player: '1:bb-4', from: 70.05}]}]));
    expect(c.header.players.filter(p => p.star).map(p => [p.id, p.star])).toEqual([['aa-1', 't8'], ['bb-5', 't3']]);
    expect(JSON.stringify(c.header)).not.toMatch(/client/); // (the header is public before kick-off)
    expect(c.chunks.map(k => k.e.filter(e => e.k === 'client'))).toEqual([[{t: 0, k: 'client', x: '', a: 1, g: 8, s: 0}], [{t: 70050, k: 'client', x: '', a: 1, g: 9, s: 0}]]);
    // nothing else of it moved
    const plain = compact(input, result()), bare = structuredClone(c); for (const p of bare.header.players) delete p.star; for (const k of bare.chunks) k.e = k.e.filter(e => e.k !== 'client'); expect(JSON.stringify(bare)).toBe(JSON.stringify(plain));
    for (const k of c.chunks) expect(k.e.map(e => e.t)).toEqual([...k.e.map(e => e.t)].sort((a, b) => a - b));
  });
});
