// A man's name as one match shows it (21 Dec 2026; the final review's I-2 and the human-eye pass's S9: short names come from
// one shared surname pool, so two men of a match often share one: "Ceaunu leaves" twice read as one man leaving twice).
// His short name, unless another man of the same match shares it: then his first initial and his short name ("C. Ceaunu"),
// and, when those clash too (or his name is a single word), his short name and his shirt number ("Ceaunu (9)"). Judged over
// everyone who may appear (both squads, the bench too), so a man's name never changes during the match or between its
// screens (the reveal, Your picks, the walk-out, the score's lines, the Report). Pure.

export interface Named {id: string; short: string; name: string; number?: number | string | null}

/** Men whose name is one thing though it is written in two words (a word game: "Teo Rema" cut in two says nothing): their short name IS the whole of it. The
 *  database says so in `short`; the league's loader tells it here, for the sentences that hold no more than a man's name (a stored record, a match's line). */
const WHOLE = new Set<string>();
export function rememberWhole(men: readonly Pick<Named, 'name' | 'short'>[]): void { for (const m of men) if (m.short === m.name && /\s/.test(m.name)) WHOLE.add(m.name); }
/** How a man is named the second time, from his whole name alone: his last word, or the whole of a name that can't be cut. */
export const surname = (name: string): string => { const n = name.trim(); return WHOLE.has(n) ? n : n.split(/\s+/).at(-1) ?? name; };

const initialOf = (m: Named) => {
  if (m.name === m.short) return null;
  const first = m.name.trim().split(/\s+/)[0] ?? '';
  return first && first.toLowerCase() !== m.short.trim().toLowerCase() ? `${first[0].toUpperCase()}. ${m.short}` : null;
};

/** Each man's shown name, by id. */
export function shownNames(men: readonly Named[]): Map<string, string> {
  const count = (k: (m: Named) => string | null) => { const n = new Map<string, number>(); for (const m of men) { const v = k(m); if (v) n.set(v, (n.get(v) ?? 0) + 1); } return n; };
  const shorts = count(m => m.short), initials = count(initialOf);
  const out = new Map<string, string>();
  for (const m of men) {
    if ((shorts.get(m.short) ?? 0) < 2) { out.set(m.id, m.short); continue; }
    const ini = initialOf(m);
    out.set(m.id, ini && (initials.get(ini) ?? 0) < 2 ? ini : `${m.short}${m.number != null && m.number !== '' ? ` (${m.number})` : ''}`);
  }
  return out;
}

/** The same men with their shown names as their short names (unchanged objects where nothing clashes). */
export function withShownNames<T extends Named>(men: readonly T[], shown: Map<string, string> = shownNames(men)): T[] {
  return men.map(m => { const s = shown.get(m.id); return s && s !== m.short ? {...m, short: s} : m; });
}

/** The same men, told apart inside each squad (`of`: which one a man is in): two men with one surname can meet in a club once men
 *  change clubs, and every list, line-up and line of the commentary names a man by his short name. Judged club by club, so nobody
 *  else's name changes; the same array where no squad holds namesakes (every squad before the transfers). */
export function toldApart<T extends Named>(men: readonly T[], of: (m: T) => string | number | null | undefined): T[] {
  const squads = new Map<string | number, T[]>();
  for (const m of men) { const k = of(m); if (k !== null && k !== undefined && k !== '') { const s = squads.get(k); if (s) s.push(m); else squads.set(k, [m]); } }
  const clash = [...squads.values()].filter(s => new Set(s.map(m => m.short)).size < s.length);
  if (!clash.length) return men as T[];
  return withShownNames(men, new Map(clash.flatMap(s => [...shownNames(s)])));
}
/** His surname without what told him apart from a namesake: his page prints his whole name anyway. */
export const surnameOf = (m: Pick<Named, 'short' | 'name'>) => m.name.endsWith(m.short) ? m.short : m.short.replace(/^\p{L}\. | \(\d+\)$/gu, '');
