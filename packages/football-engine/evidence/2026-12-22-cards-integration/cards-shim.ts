// (Earthquake, 22 Dec 2026; evidence/2026-12-22-scissors/FINDINGS.md) The app's card list as compute.ts reads it, with one
// card more: `earthquake`, the engine's new power. The app's own list (lib/ballers/friendlies/cards.ts POWER_IDS, with its
// card face, its picture and the deal's SQL twin) gains it on the app's branch (cards-release); until then check.mjs points
// compute.ts's import of it here, so the check runs the compute path as it will be. Everything else is the app's own:
// frozenCards still validates every other field of every card. Once the app knows the card this is a plain pass-through.
import {frozenCards as appFrozenCards, type FrozenCard} from '../../../../lib/ballers/friendlies/cards';
export * from '../../../../lib/ballers/friendlies/cards';

export function frozenCards(value: unknown, players: readonly [readonly string[], readonly string[]]): FrozenCard[] {
  if (!Array.isArray(value) || !value.some(c => c && typeof c === 'object' && (c as {power?: unknown}).power === 'earthquake')) return appFrozenCards(value, players);
  const quake = value.map(c => !!c && typeof c === 'object' && (c as {power?: unknown}).power === 'earthquake');
  // validated as the app validates any card (id, side, no ages), then given its own power back
  const checked = appFrozenCards(value.map((c, i) => quake[i] ? {...c, power: 'no-whistle'} : c), players);
  return checked.map((c, i) => quake[i] ? {...c, power: 'earthquake' as FrozenCard['power']} : c);
}
