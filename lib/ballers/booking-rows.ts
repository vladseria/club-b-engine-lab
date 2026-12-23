// The referee's cards: the rows a league match's submit stores (supabase/migrations/20261223120000_ballers_bookings.sql).
import type {CompactMatch} from './replay';

/** A yellow card as the submit door stores it (public.ballers_bookings; private.ballers_bookings_after_submit). */
export interface BookingRow {side:0|1;/** his squad id */ id:string;/** match second */ t:number;colour:'yellow'|'blue';reason:'hurt'|'break'|'hard'|'again';/** the man he fouled */ fouled?:string}
/** The replay's `booking` events as rows (CONTRACT.md §5: never from `blues`, which lack the plain yellows). */
export function bookingRows(c:{compact:CompactMatch}):BookingRow[]{
 const men=c.compact.header.players;
 return c.compact.chunks.flatMap(ch=>ch.e).flatMap(e=>{
  const man=e.k==='booking'&&e.bo&&e.a!==undefined?men[e.a]:undefined;if(!man||!e.bo)return [];
  const on=e.g===undefined?undefined:men[e.g];
  return [{side:man.side,id:man.id,t:e.t/1000,colour:e.bo.c==='b'?'blue' as const:'yellow' as const,reason:e.bo.r,...(on?{fouled:on.id}:{})}];
 });
}
