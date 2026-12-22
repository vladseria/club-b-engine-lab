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

/** The cards (the engine's power ids, = the catalogue's ids; CARDS-BUILD-BRIEF.md "the contract"). */
export const POWER_IDS = ['ten-out-of-ten', 'the-man-he-will-be', 'phantom-penalty', 'no-whistle', 'ghost-tackle', 'the-line',
  'fly-keeper', 'trojan-corner', 'shut-the-shop', 'the-tunnel', 'not-over'] as const;
export type PowerId = typeof POWER_IDS[number];
export const isPowerId = (v: unknown): v is PowerId => typeof v === 'string' && (POWER_IDS as readonly string[]).includes(v);

export const CARDS_CONFIG = {
  /** the pool a pick made now is dealt from (a pick keeps its pool's number: a later pool never changes a friendly's
   *  stored pick, the freeze checks it against its own pool) */ pool: 1,
  /** each pool's cards in deck order (the shuffle's starting order) */ pools: {'1': [...POWER_IDS]} as Record<string, readonly PowerId[]>,
  /** each side is dealt this many */ hand: 3,
  /** the cards never dealt in a mode, because they can't happen there: the Glass House has no corners */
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
