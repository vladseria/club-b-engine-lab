// Cards in friendlies, the first set (deliverables/ballers-friendlies/CARDS-BUILD-BRIEF.md; as built: CARDS-APP.md): the
// TypeScript twin of `private.ballers_friendly_cards_config()` and `private.ballers_friendly_deal()`
// (supabase/migrations/20261222120000_ballers_friendly_cards.sql), key for key and card for card. The server is the authority
// (its door takes a pick only from the side's own three, and its freeze checks the pick again); the client deals the same
// three from the same facts to show them, and the lab and the checks use it. A change is made in both places together
// (verificare/friendlies-cards-db.test.ts deals a few hundred friendlies through both on a local PostgreSQL).
//
// The deal needs no storage: one deck (the pool's cards a friendly's mode can play), shuffled by the friendly's id and the
// pool's number, the home side's three from the top, the away side's the next three. So the two hands never share a card,
// and the same friendly is dealt the same hands everywhere, before and after the lock.
//
// Like the rest of lib/ballers/friendlies/, nothing here imports lib/ballers/compute.ts or simulation.ts.

/** Every card this build knows (the engine's power ids, = the catalogue's ids; CARDS-BUILD-BRIEF.md "the contract"): the 11 of the
 *  first build and Earthquake (22 Dec, the owner: "The Scissors" renamed, its id `earthquake`). Knowing a card is not dealing it:
 *  what is dealt is CARDS_CONFIG's pool. */
export const POWER_IDS = ['ten-out-of-ten', 'the-man-he-will-be', 'phantom-penalty', 'no-whistle', 'ghost-tackle', 'the-line',
  'fly-keeper', 'trojan-corner', 'shut-the-shop', 'the-tunnel', 'not-over', 'earthquake'] as const;
export type PowerId = typeof POWER_IDS[number];
export const isPowerId = (v: unknown): v is PowerId => typeof v === 'string' && (POWER_IDS as readonly string[]).includes(v);

/** The first set to go live (the owner, 22 Dec): eight cards. Ghost Tackle, Trojan Corner, Fly Keeper and Shut the Shop are
 *  not dealt for now (their code stays). In deck order, the shuffle's starting order. */
const POOL_2: readonly PowerId[] = ['ten-out-of-ten', 'the-man-he-will-be', 'phantom-penalty', 'no-whistle', 'the-line', 'the-tunnel',
  'not-over', 'earthquake'];

export const CARDS_CONFIG = {
  /** the pool a pick made now is dealt from (a pick keeps its pool's number: a later pool never changes a friendly's
   *  stored pick, the freeze checks it against its own pool). (Release, 22 Dec) 2: pool 1, the first build's 11, was never
   *  live (its migration was never applied), so no pick of it exists to keep, and it is gone: a pick naming it is never played. */ pool: 2,
  /** each pool's cards in deck order (the shuffle's starting order) */ pools: {'2': POOL_2} as Record<string, readonly PowerId[]>,
  /** each side is dealt this many */ hand: 3,
  /** the cards never dealt in a mode, because they can't happen there: the Glass House has no corners (kept for the day Trojan
   *  Corner is in a pool again: pool 2 has no card a mode can't play, so every mode deals six of its eight) */
  never: {jar: ['trojan-corner']} as Record<string, readonly PowerId[]>,
  /** the most seconds a card adds to a match past its length and its last attack (Not Over: the owner's 2 minutes, 22 Dec): the
   *  submit takes a result that long only from an input that carries that card */ lengthens: {'not-over': 120} as Partial<Record<PowerId, number>>,
};

/** The most any card adds to a match (s): a screen that waits for a friendly's full time without its replay waits this much
 *  longer where cards are on. */
export const CARDS_LONGEST = Math.max(0, ...Object.values(CARDS_CONFIG.lengthens).map(Number));

/** One card in the frozen input (the engine's `cards` key; CARDS-BUILD-BRIEF.md): which card of the match (`c0` home, `c1`
 *  away), whose, and which. At most one a side. `age` (The Man He'll Be only, CARDS-INTEGRATION.md): its side's squad, squad id
 *  -> years, as the freeze reads them (private.ballers_fitness_ages); the engine takes its two youngest from it. */
export interface FrozenCard {id: string; side: 0 | 1; power: PowerId; age?: Record<string, number>}
/** The cards whose engine rule reads the side's ages (the freeze adds `age` to these only). */
export const CARDS_WITH_AGES: readonly PowerId[] = ['the-man-he-will-be'];
/** The frozen input's `cards`, checked as the compute takes them (lib/ballers/compute.ts validateInput): at most one a side, ids
 *  distinct, each a card this build knows; `age` only on a card that reads it, at most 30 men, 10-60. Throws 'invalid_input'.
 *  (Review I-1, 22 Dec) An `age` entry for a man no longer in his side is dropped, never refused: the freeze writes the ages of
 *  the side as frozen, and a same-night league injury's carry (ballers_friendly_carry, _carry_draft) takes a hurt man out of the
 *  side after it without touching the card. The engine reads ages only for men on the pitch, so his entry was never needed.
 *  `players`: each side's squad ids now. Returns the list unchanged when nothing was dropped. */
export function frozenCards(value: unknown, players: readonly [readonly string[], readonly string[]]): FrozenCard[] {
  const bad = () => { throw Error('invalid_input'); };
  if (!Array.isArray(value) || value.length > 2) bad();
  const cards = value as FrozenCard[];
  for (const c of cards) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[A-Za-z0-9_.:-]{1,64}$/.test(c.id) || (c.side !== 0 && c.side !== 1) || !isPowerId(c.power)) bad();
    if (c.age === undefined) continue;
    if (!CARDS_WITH_AGES.includes(c.power) || !c.age || typeof c.age !== 'object' || Array.isArray(c.age) || Object.keys(c.age).length > 30
      || !Object.values(c.age).every(a => typeof a === 'number' && Number.isFinite(a) && a >= 10 && a <= 60)) bad();
  }
  if (new Set(cards.map(c => c.side)).size !== cards.length || new Set(cards.map(c => c.id)).size !== cards.length) bad();
  const gone = (c: FrozenCard) => !!c.age && Object.keys(c.age).some(k => !players[c.side].includes(k));
  if (!cards.some(gone)) return cards;
  return cards.map(c => {
    if (!gone(c)) return c;
    const age = Object.fromEntries(Object.entries(c.age!).filter(([k]) => players[c.side].includes(k)));
    const {age: _, ...rest} = c; void _;
    return Object.keys(age).length ? {...rest, age} : rest;
  });
}
/** A side's pick as its prep stores it (`prep.card`): the card, and the pool it was dealt from. */
export interface StoredCard {power: PowerId; pool: number}

/** FNV-1a, 32 bits, over the text's UTF-8 bytes (the SQL twin: private.ballers_friendly_card_hash). */
export function cardHash(text: string): number {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h;
}

/** The two hands of a friendly: [home's three, away's three], in the order they are dealt. Null when the pool is unknown or too
 *  small for two hands. `mode`: the friendly's (null a plain friendly; Picking teams plays as a plain match). */
export function dealOf(friendly: string, mode: string | null | undefined, pool: number = CARDS_CONFIG.pool): [PowerId[], PowerId[]] | null {
  const never = CARDS_CONFIG.never[mode ?? ''] ?? [];
  const deck = (CARDS_CONFIG.pools[String(pool)] ?? []).filter(id => !never.includes(id));
  const n = CARDS_CONFIG.hand;
  if (deck.length < 2 * n) return null;
  const id = friendly.toLowerCase();
  for (let i = deck.length - 1; i >= 1; i--) {
    const j = cardHash(`${id}:${pool}:${i}`) % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [deck.slice(0, n), deck.slice(n, 2 * n)];
}
/** One side's three (0 home, 1 away). */
export const handOf = (friendly: string, mode: string | null | undefined, side: 0 | 1, pool: number = CARDS_CONFIG.pool): PowerId[] =>
  dealOf(friendly, mode, pool)?.[side] ?? [];

/** A prep's stored pick, read strictly (anything else: none). */
export function storedCard(v: unknown): StoredCard | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return isPowerId(o.power) && Number.isInteger(o.pool) ? {power: o.power, pool: o.pool as number} : null;
}
