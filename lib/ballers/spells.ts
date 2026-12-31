// Which club a man played for (deliverables/ballers-transfers/build/MOVE.md). `club_id` on his row is where he is NOW: a page
// that tells of a match, a season or a founding asks here instead. A man who never changed clubs has no `spells`, and every
// answer is then his `club_id`, exactly as before the transfers.
import type {Player,Result} from './league';
import {readPlayerStats} from './stats';

/** A stretch at one club (ballers_players.spells, written by private.ballers_move_men), oldest first. `until` null: still there.
 * Between one spell's end and the next's start, or after the last one's end, he had no club. */
export interface Spell {club:string;number:number;from:string;until:string|null;
 /** That club ordered him from Bebe: the order is spent for good, whoever he plays for. */ order?:{slot:number;gem:boolean}}
type Man=Pick<Player,'id'|'club_id'>&{spells?:readonly Spell[]|null;created_at?:string};
type Fixture=Pick<Result,'home_club'|'away_club'>;

/** What is asked of the league here, no more: with LeagueData itself, the engine's guard would watch every page's reads too. */
interface Men {players:Player[];away?:Player[]}
/** Everybody the league read holds, men with no club included (a retired man keeps his name in old matches). A squad, a list
 * of men to pick from or a board of today's clubs reads `players` alone. */
export const everyone=(l:Men|null|undefined):readonly Player[]=>!l?[]:l.away?.length?[...l.players,...l.away]:l.players;
/** Any man by id, with a club or without. */
export const manOf=(l:Men|null|undefined,id:string|null|undefined):Player|undefined=>
 id?l?.players.find(p=>p.id===id)??l?.away?.find(p=>p.id===id):undefined;

/** The club he was at at a moment; null when he had none. */
export function clubAt(p:Man,at:string|number):string|null{
 const s=p.spells;if(!s?.length)return p.club_id||null;
 const t=typeof at==='number'?at:Date.parse(at),first=s[0];
 // before his first spell: his first club, unless he was somebody before he had one (a star on sale)
 if(t<Date.parse(first.from))return !p.created_at||Date.parse(p.created_at)>=Date.parse(first.from)?first.club:null;
 const x=[...s].reverse().find(y=>Date.parse(y.from)<=t)!;
 return x.until===null||Date.parse(x.until)>t?x.club:null;
}
/** The first club he ever had: the one he may have founded. */
export const firstClub=(p:Man):string|null=>p.spells?.length?p.spells[0].club:p.club_id||null;
/** Was he in the squad this club was founded with? */
export const founderOf=(p:Man&{founder?:boolean},club:string)=>!!p.founder&&firstClub(p)===club;

/** The club a man played for in a match, from the match's own record (each line says its side); null when he has no line. */
export function playedFor(r:Fixture&{player_stats?:unknown},id:string):string|null{
 const l=readPlayerStats(r.player_stats)?.find(x=>x.id===id);
 return l?l.side===0?r.home_club:r.away_club:null;
}
/** The club that match counts for in his history: the one he played it for, else the one he was at then. */
export const clubIn=(p:Man,r:Fixture&{player_stats?:unknown;live_from?:string}):string|null=>
 !p.spells?.length?p.club_id||null:playedFor(r,p.id)??clubAt(p,r.live_from??'');
/** The matches of his history: those of the club he was at at the time, in the order given. */
export const hisResults=<R extends Fixture&{player_stats?:unknown;live_from?:string}>(p:Man,results:readonly R[]):R[]=>
 results.filter(r=>{const c=clubIn(p,r);return !!c&&(r.home_club===c||r.away_club===c);});

/** The orders a club spent on men who play elsewhere now (its own are on their rows: `order_slot`). */
export const ordersSpent=(men:readonly Pick<Player,'id'|'club_id'|'roles'|'spells'>[],club:string):{slot:number;gem:boolean;keeper:boolean}[]=>
 men.flatMap(p=>p.club_id===club?[]:(p.spells??[]).filter(s=>s.club===club&&s.order).slice(0,1).map(s=>({slot:s.order!.slot,gem:s.order!.gem,keeper:p.roles[0]==='GK'})));
