// Whom your man with t8 follows, on the side practice plays. No match is played, but the laptop's match guard takes this file for one that does
// (lab/team.ts leads to lib/ballers/compute.ts): it runs on the lab with the other app suites.
import {describe, expect, it} from 'vitest';
import {frozenSide} from '../lib/ballers/lab/team';

describe('whom he follows, in practice', () => {
  const men = ['gk', 'a', 'b', 'c', 'd'].map((id, i) => ({id, name: id, short: id, number: i + 1, roles: [i ? 'CB' : 'GK'], skills: {}, traits: {}, energy: 100, portrait: 'p0001', ...(id === 'a' ? {star: 't8'} : {})})) as never;
  const side = (mark?: string | null) => frozenSide({id: 'c', name: 'C', code: 'C', color: '#fff'}, men, {lineup: ['gk', 'a', 'b', 'c', 'd'], formation: '2-2', style: 'balanced' as never, approach: {} as never, captain: null, mark});
  it('is on the side when you named one, and the key is not there otherwise', () => {
    expect(side('x').mark).toBe('x'); expect('mark' in side()).toBe(false); expect(JSON.stringify(side(null))).toBe(JSON.stringify(side()));
  });
});
