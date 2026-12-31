// Earned traits from the frozen input to the replay (deliverables/ballers-transfers/build/EARNED-ENGINE.md): what the engine is handed, what the
// header says, what an event says. It imports lib/ballers/compute.ts and plays two short matches, so it runs on the lab with the app's match suites.
import {describe, expect, it} from 'vitest';
import {computeMatch, sideEarned, type FrozenInput} from '../lib/ballers/compute';
import {earnedSpans} from '../lib/ballers/earned-moments';
import {timeline} from '../lib/ballers/replay';
import {PRESETS} from '../lib/ballers/league';

const S = {passing: 5, control: 5, finishing: 4, defending: 5, pace: 5, strength: 5, stamina: 6, reading: 6, aerial: 5, setPieces: 5, keeping: 1};
const T = {risk: .4, dribble: .4, runs: .4, comesShort: .4, engagement: .5, discipline: .7};
const side = (tag: string) => { const players = Array.from({length: 6}, (_, n) => ({id: `${tag}-${n}`, name: `${tag} ${n}`, short: `${tag}${n}`, number: n + 1, roles: [n ? n === 1 ? 'CB' : n === 4 ? 'ST' : 'W' : 'GK'], skills: {...S, ...(n ? {} : {keeping: 7})}, traits: T, energy: 100, archetype: 'x', temperament: 'x', note: 'x', portrait: 'p0010'}));
  return {club: {id: tag, name: tag, code: tag, color: '#FF3D7F'}, formation: '1-2-1', style: 'balanced', approach: PRESETS.balanced, captain: `${tag}-2`, lineup: players.slice(0, 5).map(p => p.id), bench: [`${tag}-5`], players, plans: []}; };
const input = () => ({v: 1, match: 'm', seed: 11, kickoff: 0, duration: 120, sides: [side('aa'), side('bb')]}) as unknown as FrozenInput;

describe('what the engine is handed', () => {
  it('nothing, when nobody has one or none that it knows', () => {
    expect(sideEarned(input())).toEqual({earned: undefined, dropped: []});
    const i = input(); i.sides[0].players[2].earned = [{t: 'e11', s: 1}, {t: 'e1', s: 4}]; i.sides[1].players[1].earned = []; i.sides[0].scorer = 'aa-4';
    expect(sideEarned(i)).toEqual({earned: undefined, dropped: ['earned:e11/1', 'earned:e1/4']});
  });
  it('each man\'s, and the top scorer only for a side with a use for him, in the squad or not', () => {
    const i = input(); i.sides[0].players[2].earned = [{t: 'e9', s: 2}, {t: 'e10', s: 1}]; i.sides[1].players[1].earned = [{t: 'e4', s: 3}]; i.sides[0].scorer = 'sold'; i.sides[1].scorer = 'bb-4';
    expect(sideEarned(i).earned).toEqual({men: [{side: 0, player: 'aa-2', traits: [{id: 'e9', strength: 2}, {id: 'e10', strength: 1}]}, {side: 1, player: 'bb-1', traits: [{id: 'e4', strength: 3}]}], scorer: [['sold'], null]});
    i.sides[0].scorer = ['aa-2', 'aa-4']; expect(sideEarned(i).earned?.scorer).toEqual([['aa-2', 'aa-4'], null]); i.sides[0].scorer = []; expect(sideEarned(i).earned?.scorer).toBeUndefined();
  });
});
describe('the replay', () => {
  it('without one is the same text; with one says the number and the strength, a quiet one nothing at all', () => {
    const plain = computeMatch(input()), i = input();
    expect(JSON.stringify(plain.compact)).not.toMatch(/"earned"/);
    i.sides[0].players[3].earned = [{t: 'e6', s: 2}, {t: 'e3', s: 1}]; i.sides[0].players[1].earned = [{t: 'e4', s: 1}]; i.sides[1].players[4].earned = [{t: 'e10', s: 3}]; i.sides[1].scorer = 'gone'; i.sides[1].players[5].earned = [{t: 'e1', s: 1}];
    const r = computeMatch(i), men = r.compact.header.players;
    expect(r.dropped).toEqual([]); expect(men.filter(p => p.earned).map(p => [p.id, p.earned])).toEqual([['aa-3', [{t: 'e6', s: 2}]], ['bb-4', [{t: 'e10', s: 3}]], ['bb-5', [{t: 'e1', s: 1}]]]);
    expect(JSON.stringify(r.compact.header)).not.toMatch(/gone|scorer|"e3"|"e4"/);
    const tl = timeline(r.compact.header, r.compact.chunks), spans = earnedSpans(tl.events);
    expect(spans.map(s => [men.find(p => p.i === s.player)?.id, s.trait, s.strength, s.from < 100, s.shown])).toEqual(expect.arrayContaining([['aa-3', 'e6', 2, true, true], ['bb-4', 'e10', 3, true, false]])); expect(spans.length).toBe(2);
  }, 180_000);
});
