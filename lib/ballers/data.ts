// Ballers reads and writes. Reads are plain table selects (RLS: the league is
// public, prep/ideas are the owner's); every write is one of the
// SECURITY DEFINER doors from the ballers_p1_* migrations. Nothing here
// talks to the old Cloudflare league worker.
import {supabase} from '../supabase';
import {boardApproach,boardFormation,boardSide,withOnLoss,type Approach,type StoredApproach} from './approach';
import type {Role} from '../../packages/football-engine/src/model';
import type {Archetype,Archive,Club,Competition,Formation,Idea,Match,MyClub,Player,Prep,Result,Round,Style,Temperament} from './league';
import {clock} from './league';
import type {ReplayChunk,ReplayHeader} from './replay';
import type {IdeaName,Marker} from './ideas';
import type {PrepOrder,StoredNote} from './subs';
import type {MatchSettings} from './match-settings';
import type {FrozenSwitch} from './switch-input';
import type {Voice} from './voice';
import {loadPlans,type Plan,type PlanPrep} from './plans';
import {withRules,type GrowthAfter,type GrowthRow,type GrowthRules} from './growth';
import {BROADCAST_MAX_SECONDS} from './league';
import type {GrowthTick} from './memory';
import type {RoundGrowth} from './tribuna';
import {rememberWhole,toldApart} from './names';

const CLUB_COLUMNS='id,space,name,code,color,crest,motto,anthem,chant,ai,manager,captain,created_at';

export interface LeagueData {clubs:Club[];players:Player[];
 /** Men with no club (a star on sale, a free man, one who has left the game): never in `players`, so no squad and no page meets
  * a man without a club unasked. lib/ballers/spells.ts `everyone` and `manOf` read both. Absent in a recording from before. */ away?:Player[];rounds:Round[];matches:Match[];results:Result[];competitions:Competition[];archive:Archive[]}
/** `plans`: the club's plans.
 * `prep` rows carry plan_id / plan_snapshot (null for a prep not linked to a plan). */
export interface MineData {club:MyClub|null;prep:PlanPrep[];ideas:Idea[];plans:Plan[]}

function must<T>(r:{data:T|null;error:{message:string}|null}):T{if(r.error)throw Error(r.error.message);return r.data as T;}
/** Rows written before "On losing it" existed read it as 'balanced'
 * (lib/ballers/approach.ts): past this file every approach is complete. */
function withApproach<T extends {approach:StoredApproach}>(row:T):T{return {...row,approach:withOnLoss(row.approach)};}
/** The club defaults are a current setup: a retired formation or option reads as what now plays
 * (approach.ts boardFormation/boardApproach). Preps stay as stored: they are what a round played. */
const myClub=(c:MyClub|null)=>c&&{...c,formation:boardFormation(c.formation),approach:boardApproach(withOnLoss(c.approach))};

/** Creates the round ahead if nobody has yet (signed-in callers only). */
/** The space's switched-on features, one read shared by every caller of one page load (the shell and
 * the grounds switch), kept a minute. Null when it couldn't be read: callers keep what they knew. */
const spaceReads=new Map<string,Promise<string[]|null>>();
export function spaceFeaturesShared(space:string):Promise<string[]|null>{
 const have=spaceReads.get(space);if(have)return have;
 const p=(async()=>{try{const r=await supabase().rpc('ballers_space_features',{p_space:space});return r.error||!Array.isArray(r.data)?null:r.data as string[];}catch{return null;}})();
 spaceReads.set(space,p);
 void p.then(()=>setTimeout(()=>{if(spaceReads.get(space)===p)spaceReads.delete(space);},60_000));
 return p;
}
/** Life on the pitch: each AI club's stable profile (ballers_clubs.archetype), by club id, for its manager's name and look
 * (lib/ballers/managers.ts). The column is readable only once migration 20261025180000 is applied; until then
 * the read is refused and this answers {} (the AI crest id stands in). Never throws. */
export async function loadClubArchetypes(space:string):Promise<Record<string,string>>{
 try{const r=await supabase().from('ballers_clubs').select('id,archetype').eq('space',space).eq('ai',true);
  if(r.error||!Array.isArray(r.data))return {};
  return Object.fromEntries((r.data as {id:string;archetype:string|null}[]).filter(x=>x.archetype).map(x=>[x.id,x.archetype as string]));}catch{return {};}
}
export async function ensureRound(space:string){return must(await supabase().rpc('ballers_ensure_round',{p_space:space})) as string;}

// A result's detail (the team stats and the per-player lines) is most of the league read (6 Nov: 212 of the results'
// 243 kB raw, two thirds of a season in) and never changes once the row exists (ballers_submit inserts it once, nothing
// updates it). So a tab reads it once: in full with its first league read, then only for results it hasn't seen, and
// every later read (the evening's timed reads, a plan saved, the tab coming back) carries the small rows alone. The
// results keep their shape (`stats`, `player_stats` on every row), so every screen reads them exactly as before.
const RESULT_COLUMNS='match_id,competition_id,round_id,home_club,away_club,home_goals,away_goals,duration,engine_build,live_from,visible_from';
/** What a result's detail is checked against: a match played again (the test space) reads its detail again. */
const DETAIL_KEY_COLUMNS='visible_from,engine_build,home_goals,away_goals';
type ResultRow=Omit<Result,'stats'|'player_stats'>;
interface ResultDetail {key:string;stats:Result['stats'];player_stats:unknown}
const detailKey=(r:Pick<Result,'visible_from'|'engine_build'|'home_goals'|'away_goals'>)=>`${Date.parse(r.visible_from)}|${r.engine_build}|${r.home_goals}-${r.away_goals}`;
/** By space, by match id; `all`: the whole space's detail has been read once. */
const details=new Map<string,{all:boolean;rows:Map<string,ResultDetail>}>();
type DetailRow={match_id:string;stats:Result['stats'];player_stats:unknown}&Pick<Result,'visible_from'|'engine_build'|'home_goals'|'away_goals'>;
function keepDetail(into:Map<string,ResultDetail>,rows:DetailRow[]){
 for(const r of rows)into.set(r.match_id,{key:detailKey(r),stats:r.stats,player_stats:r.player_stats});
}
const DETAIL_SELECT=`match_id,stats,player_stats,${DETAIL_KEY_COLUMNS}`;

export async function loadLeague(space:string):Promise<LeagueData>{
 const db=supabase();
 let cache=details.get(space);if(!cache){cache={all:false,rows:new Map()};details.set(space,cache);}
 const first=!cache.all;
 const [clubs,players,rounds,matches,results,competitions,archive,detail]=await Promise.all([
  db.from('ballers_clubs').select(CLUB_COLUMNS).eq('space',space).order('name'),
  db.from('ballers_players').select('*').eq('space',space).order('number'),
  db.from('ballers_rounds').select('*').eq('space',space).order('number'),
  db.from('ballers_matches').select('id,space,competition_id,round_id,kind,home_club,away_club,kickoff_at,status,live_from,postponed_to').eq('space',space).order('kickoff_at'),
  // Row security returns only results past full time: the table can never spoil a match.
  // In a fixed order (6 Nov): screens list a round's results as they come (Table), and an unordered read came back in
  // whichever order the database's plan of the moment gave (by full time on a warm connection, as stored on a fresh one).
  db.from('ballers_results').select(RESULT_COLUMNS).eq('space',space).order('visible_from').order('match_id'),
  db.from('ballers_competitions').select('id,space,season,name,status,ends_at,paused_at').eq('space',space).eq('kind','league').order('season'),
  db.from('ballers_season_archive').select('competition_id,season,name,champion_club,standings,finished_at').eq('space',space).order('season'),
  // the tab's first read: every result's detail beside the rest, so the first screen waits no longer than it did
  first?db.from('ballers_results').select(DETAIL_SELECT).eq('space',space):Promise.resolve(null),
 ]);
 const rows=must(results) as ResultRow[];
 if(detail){keepDetail(cache.rows,must(detail) as DetailRow[]);cache.all=true;}
 // results this tab hasn't read the detail of yet (normally only the evening's new ones), or that changed
 const missing=rows.filter(r=>cache.rows.get(r.match_id)?.key!==detailKey(r)).map(r=>r.match_id);
 for(let i=0;i<missing.length;i+=50)
  keepDetail(cache.rows,must(await db.from('ballers_results').select(DETAIL_SELECT).in('match_id',missing.slice(i,i+50))) as DetailRow[]);
 // a result never reaches a screen without its detail: one that is still missing fails the read, as a failed results read always did
 const full=rows.map(r=>{const d=cache.rows.get(r.match_id);if(!d||d.key!==detailKey(r))throw Error(`ballers: no detail for result ${r.match_id}`);
  // the row exactly as the one select used to give it (keys in its order)
  return {match_id:r.match_id,competition_id:r.competition_id,round_id:r.round_id,home_club:r.home_club,away_club:r.away_club,home_goals:r.home_goals,away_goals:r.away_goals,
   stats:d.stats,duration:r.duration,engine_build:r.engine_build,live_from:r.live_from,visible_from:r.visible_from,player_stats:d.player_stats};});
 const men=must(players) as (Player&{club_id:string|null})[];
 rememberWhole(men);
 return {clubs:must(clubs) as Club[],players:toldApart(men.filter((p):p is Player=>p.club_id!==null),p=>p.club_id),away:men.filter(p=>p.club_id===null).map(p=>({...p,club_id:''})),rounds:must(rounds) as Round[],matches:must(matches) as Match[],
  results:full,competitions:must(competitions) as Competition[],archive:must(archive) as Archive[]};
}

/** The draw night's light probe (components/ballers/next/season/draw-time.ts): does the league season after `season` exist in
 * the space yet? One row of one column; the page reads in full only once it does. */
export async function seasonDrawn(space:string,season:number):Promise<boolean>{
 const rows=must(await supabase().from('ballers_competitions').select('id').eq('space',space).eq('kind','league').eq('season',season+1).limit(1)) as {id:string}[];
 return rows.length>0;
}

/** The evening's light check (BallersShell): these matches as they stand now (status, start, new date) and whether each
 * has a readable result yet (row security: past full time). One small request. */
export interface TonightRow {id:string;status:Match['status'];live_from:string|null;postponed_to:string|null;result:boolean}
export async function loadTonight(ids:readonly string[]):Promise<TonightRow[]>{
 const rows=must(await supabase().from('ballers_matches').select('id,status,live_from,postponed_to,ballers_results(match_id)').in('id',[...ids])) as
  {id:string;status:Match['status'];live_from:string|null;postponed_to:string|null;ballers_results:unknown}[];
 return rows.map(r=>({id:r.id,status:r.status,live_from:r.live_from,postponed_to:r.postponed_to,
  result:Array.isArray(r.ballers_results)?r.ballers_results.length>0:!!r.ballers_results}));
}

// ---------- watching a match ----------
/** PostgREST returns bytea as "\x<hex>". */
function hexBytes(hex:string){const h=hex.startsWith('\\x')?hex.slice(2):hex,out=new Uint8Array(h.length/2);for(let i=0;i<out.length;i++)out[i]=parseInt(h.substr(i*2,2),16);return out;}
async function gunzipJson<T>(bytes:Uint8Array):Promise<T>{
 const stream=new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
 return JSON.parse(await new Response(stream).text()) as T;
}
/** A replay's header, two namesakes of one side told apart (names.ts): the line-ups, the commentary and the report all name from it. */
async function readHeader(data:Parameters<typeof gunzipJson>[0]):Promise<ReplayHeader>{const h=await gunzipJson<ReplayHeader>(data),players=toldApart(h.players,p=>p.side);return players===h.players?h:{...h,players};}
/** Every chunk the clock has released so far (after full time: all of them). */
export async function loadReplay(matchId:string):Promise<{header:ReplayHeader;chunks:ReplayChunk[]}|null>{
 const rows=must(await supabase().from('ballers_replay_chunks').select('idx,data').eq('match_id',matchId).order('idx')) as {idx:number;data:string}[];
 const head=rows.find(r=>r.idx===-1);if(!head)return null;
 const [header,...chunks]=await Promise.all([readHeader(hexBytes(head.data)),...rows.filter(r=>r.idx>=0).map(r=>gunzipJson<ReplayChunk>(hexBytes(r.data)))]);
 return {header,chunks};
}
/** Only the replay headers (one small row a match: formations, slots, length) of finished matches,
 * by match id: what a season of marks needs (lib/ballers/ratings-read.ts). Missing ones are left out.
 * (6 Nov) A header already being read for another caller is not read again: the roles cache
 * (components/ballers/ratings/Marks.tsx) and the Tribuna's (components/ballers/tribuna/cache.ts) ask for the same batch at
 * the same moment, and now share one read. Shared only while in flight (each caller keeps what it needs itself); a read
 * that fails fails every caller waiting on it, as one read failing them each would. */
const headersInFlight=new Map<string,Promise<ReplayHeader|undefined>>();
export async function loadReplayHeaders(matchIds:readonly string[]):Promise<Map<string,ReplayHeader>>{
 const want=[...new Set(matchIds)],fresh=want.filter(id=>!headersInFlight.has(id));
 if(fresh.length){
  const read=readReplayHeaders(fresh);
  for(const id of fresh){
   const p=read.then(m=>m.get(id));headersInFlight.set(id,p);
   const done=()=>{if(headersInFlight.get(id)===p)headersInFlight.delete(id);};p.then(done,done);
  }
 }
 const got=await Promise.all(want.map(id=>headersInFlight.get(id)!));
 const out=new Map<string,ReplayHeader>();
 want.forEach((id,k)=>{const h=got[k];if(h)out.set(id,h);});
 return out;
}
async function readReplayHeaders(matchIds:readonly string[]):Promise<Map<string,ReplayHeader>>{
 const out=new Map<string,ReplayHeader>();
 for(let i=0;i<matchIds.length;i+=40){
  const rows=must(await supabase().from('ballers_replay_chunks').select('match_id,data').in('match_id',matchIds.slice(i,i+40)).eq('idx',-1)) as {match_id:string;data:string}[];
  await Promise.all(rows.map(async r=>{out.set(r.match_id,await readHeader(hexBytes(r.data)));}));
 }
 return out;
}
/** Some of one replay's chunks (by index), for their events. */
export async function loadReplayChunks(matchId:string,idx:readonly number[]):Promise<ReplayChunk[]>{
 const rows=must(await supabase().from('ballers_replay_chunks').select('idx,data').eq('match_id',matchId).in('idx',[...idx]).order('idx')) as {idx:number;data:string}[];
 return Promise.all(rows.filter(r=>r.idx>=0).map(r=>gunzipJson<ReplayChunk>(hexBytes(r.data))));
}
/** The live read (ballers_live): the database clock, the match's slot, and
 * every released chunk not in `have`. `sample` feeds ServerClock. */
export interface LiveSlot {id:string;status:string;kickoff_at:string;live_from:string|null;postponed_to:string|null}
export interface LiveRead {sample:{sent:number;received:number;server:number};match:LiveSlot|null;header:ReplayHeader|null;chunks:ReplayChunk[]}
function b64Bytes(b64:string){const s=atob(b64),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out;}
export async function loadLive(matchId:string,have:number[]):Promise<LiveRead>{
 const sent=Date.now();
 const r=await supabase().rpc('ballers_live',{p_match:matchId,p_have:have});
 const received=Date.now();
 const v=must(r) as {now:string;match:LiveSlot|null;chunks:{idx:number;data:string}[]};
 const head=v.chunks.find(c=>c.idx===-1);
 const [header,...chunks]=await Promise.all([head?readHeader(b64Bytes(head.data)):Promise.resolve(null),
  ...v.chunks.filter(c=>c.idx>=0).map(c=>gunzipJson<ReplayChunk>(b64Bytes(c.data)))]);
 return {sample:{sent,received,server:Date.parse(v.now)},match:v.match,header,chunks:chunks as ReplayChunk[]};
}
export type IdeaMarker=Marker;
/** Unnamed markers for everyone; names (and the owner-only detail: pitch
 * links, why an attempt ended) only for the manager whose idea it was. */
export async function loadMatchIdeas(matchId:string,signedIn:boolean):Promise<{markers:IdeaMarker[];names:IdeaName[]}>{
 const db=supabase();
 const [markers,names]=await Promise.all([
  db.from('ballers_match_ideas').select('seq,side,t,ended_at,status,end_reason,progress,free,run').eq('match_id',matchId).order('seq'),
  signedIn?db.from('ballers_match_idea_names').select('seq,name,plan_key,detail').eq('match_id',matchId):Promise.resolve({data:[],error:null}),
 ]);
 return {markers:must(markers) as IdeaMarker[],names:must(names) as IdeaName[]};
}
/** The owner's substitution notes (row security: own club, after full time). */
export async function loadSubNotes(matchId:string):Promise<{side:0|1;notes:StoredNote[]}[]>{
 return must(await supabase().from('ballers_match_sub_notes').select('side,notes').eq('match_id',matchId)) as {side:0|1;notes:StoredNote[]}[];
}

const PREP_COLUMNS='club_id,round_id,lineup,bench,captain,formation,style,approach,ideas,accents,plans,origin,substitution_orders,idea_lineups,updated_at';
/** Game plan (migration ballers_game_plan_foundation): the prep's plan link and what it played. */
const PLAN_PREP_COLUMNS='plan_id,plan_snapshot';
/** The club's preps. `match_settings` arrives with migration
 * 20260928193034_ballers_match_settings; until that column exists the read
 * falls back to the old columns (every match on default settings), so a
 * client deployed first never breaks Match prep. */
async function loadPrep(club:string):Promise<PlanPrep[]>{
 const db=supabase(),r=await db.from('ballers_prep').select(`${PREP_COLUMNS},match_settings,${PLAN_PREP_COLUMNS}`).eq('club_id',club);
 if(r.error&&/match_settings/.test(r.error.message))return (must(await db.from('ballers_prep').select(PREP_COLUMNS).eq('club_id',club)) as Prep[]).map(withApproach);
 return (must(r) as Prep[]).map(withApproach);
}

export async function loadMine(space:string):Promise<MineData>{
 const db=supabase(),club=myClub(must(await db.rpc('ballers_my_club',{p_space:space})) as MyClub|null);
 if(!club)return {club:null,prep:[],ideas:[],plans:[]};
 const [prep,ideas,plans]=await Promise.all([
  loadPrep(club.id),
  db.from('ballers_ideas').select('id,club_id,plan_key,name,plan,lineup,updated_at').eq('club_id',club.id).order('updated_at',{ascending:false}),
  loadPlans(club.id),
 ]);
 return {club,prep,ideas:must(ideas) as Idea[],plans};
}

// ---------- founding a club (identity -> captain -> plan -> squad -> review) ----------
/** The captain as the manager describes him: never ratings, only a position, a
 * profile and up to three tendency points (server config captain.tendencies). */
export interface CaptainChoice {position:Role;archetype:Archetype;tendencies:Record<string,number>;name:string;face:string}
/** A drawn player as the preview shows it (no row exists yet). */
export interface DraftPlayer {slot:number;name:string;short:string;number:number;face:string;roles:Role[];archetype:Archetype;temperament:Temperament;note:string;skills:Player['skills'];traits:Player['traits'];captain:boolean;swapped?:boolean}
export interface CreationPreview {faces:string[];players?:DraftPlayer[];offers?:Record<string,DraftPlayer[]>;captainSlot?:number}
/** The member's six cosmic faces, and once the captain is described, the nine and every slot's offers. */
export async function creationPreview(space:string,captain:CaptainChoice|null){
 return must(await supabase().rpc('ballers_creation_preview',{p_space:space,p_captain:captain})) as CreationPreview;
}
/** Confirm: the server re-draws everything from the member's seed; idempotent.
 * `faces` are the nine faces the member saw, in slot order: if one was claimed
 * by another club meanwhile the door refuses (faces_changed) instead of
 * quietly handing over different players. */
export async function createClub(space:string,identity:{name:string;code:string;color:string;crest:string;motto:string;anthem:string;chant:string},captain:CaptainChoice,plan:{formation:Formation;style:Style},swaps:Record<string,number>,faces:string[]){
 return myClub(must(await supabase().rpc('ballers_create_club',{p_space:space,p_identity:identity,p_captain:captain,p_plan:plan,p_swaps:swaps,p_faces:faces})) as MyClub)!;
}

// ---------- stage 0: orders (migration ballers_orders; lib/ballers/orders.ts) ----------
/** Orders are on: for your club, exactly what ballers_my_club says (the server already lets a club row
 * win over the space row); with no club (signed out, not founded), the space's own switch. */
export const ordersOn=(club:MyClub|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('orders'):!!space?.includes('orders');
type SkillKey=keyof Player['skills'];
/** What the manager describes: every skill, bought with points (migration 20261007150000); the name and face only matter when he signs. */
export interface OrderChoice {role:Role;skills:Record<SkillKey,number>;temperament:Temperament;gem:boolean;name?:string;face?:string;
 /** Stage 1: his age (18-34), sent only while growth is on; the budget follows it. */ age?:number}
/** The player an order builds, exactly as he would be signed (no row exists yet). */
export interface OrderPlayer {slot:number;name:string|null;short:string;number:number;face:string;roles:Role[];archetype:Archetype;temperament:Temperament;note:string;skills:Player['skills'];traits:Player['traits'];gem:boolean}
/** The six faces and a suggested name; with an order, the player too. `room`: budget left
 * for one more strength. `nameTaken`: that surname is already in the clubhouse. */
export interface OrderPreview {faces:string[];name:string|null;nameTaken?:boolean;spent?:number;player?:OrderPlayer}
export const orderBody=(o:OrderChoice)=>({role:o.role,skills:o.skills,temperament:o.temperament,gem:o.gem,
 ...(typeof o.age==='number'?{age:o.age}:{}),
 ...(o.name!==undefined&&o.name.trim()?{name:o.name}:{}),...(o.face?{face:o.face}:{})});
export async function orderPreview(space:string,slot:number,order:OrderChoice|null){
 return must(await supabase().rpc('ballers_order_preview',{p_space:space,p_slot:slot,p_order:order?orderBody(order):null})) as OrderPreview;
}
/** Sign him: the server builds him again from the description and saves him. Idempotent per slot. */
export async function placeOrder(space:string,slot:number,order:OrderChoice&{name:string;face:string}){
 return must(await supabase().rpc('ballers_place_order',{p_space:space,p_slot:slot,p_order:orderBody(order)})) as Player;
}
// ---------- stage 1: growth and age (migration ballers_growth; lib/ballers/growth.ts) ----------
/** Growth is on: for your club, what ballers_my_club says (club row wins); with no club, the space's switch. */
export const growthOn=(club:MyClub|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('growth'):!!space?.includes('growth');
// ---------- match ratings (lib/ballers/ratings.ts; deliverables/ballers-players/RATINGS-FORMULAS.md) ----------
/** Marks are on: the space's `ratings` row. For your club, what ballers_my_club says (it already
 * folds the space row in, and a club row would win); with no club, the space's switch.
 * Off, every screen is today's exactly. */
export const ratingsOn=(club:MyClub|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('ratings'):!!space?.includes('ratings');
/** Development only: `?ratings=1` turns the marks on for this tab on localhost (`?ratings=0` off).
 * The production build drops it (NODE_ENV is replaced at build time). */
export function readRatingsSwitch():boolean{
 if(process.env.NODE_ENV==='production')return false;
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return false;
  const q=new URLSearchParams(window.location.search).get('ratings');
  if(q==='1')sessionStorage.setItem('ballers:ratings','1');else if(q==='0')sessionStorage.removeItem('ballers:ratings');
  return sessionStorage.getItem('ballers:ratings')==='1';}catch{return false;}
}
// ---------- Tribuna, the round's paper (lib/ballers/tribuna.ts; deliverables/ballers-tribuna/DESIGN.md) ----------
/** The round's newspaper is on: the space's `tribuna` row (your club's list when you have one, which folds the
 * space row in and lets a club row win). Off, every screen is today's exactly. */
export const tribunaOn=(club:MyClub|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('tribuna'):!!space?.includes('tribuna');
/** Development only: `?tribuna=1` turns the paper on for this tab on localhost (`?tribuna=0` off). */
export function readTribunaSwitch():boolean{
 if(process.env.NODE_ENV==='production')return false;
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return false;
  const q=new URLSearchParams(window.location.search).get('tribuna');
  if(q==='1')sessionStorage.setItem('ballers:tribuna','1');else if(q==='0')sessionStorage.removeItem('ballers:tribuna');
  return sessionStorage.getItem('ballers:tribuna')==='1';}catch{return false;}
}
// ---------- fitness: tiredness between matches, league injuries (deliverables/ballers-fitness/DESIGN.md §1, §2.4, §6) ----------
/** Fitness is on: for your club, what ballers_my_club says (a club row wins over the space row); with no club, the
 * space's switch. Off, every screen is today's exactly: the provider isn't mounted and nothing is read. */
export const fitnessOn=(club:MyClub|null|undefined,space:readonly string[]|undefined)=>club?!!club.features?.includes('fitness'):!!space?.includes('fitness');
/** One active injury in the read door: league or showcase, counted in days (`until` = the day he is back). */
export interface FitnessInjury {player:string;club:string;kind:'league'|'showcase';match:string;cause:'tackle'|'fatigue';
 /** Who tackled him (the replay's display name), when a tackle did it. */ by:string|null;
 /** The engine's severity (1-6) and the days it means. */ matches:number;days:number;from:string;until:string;
 /** (injury types, 25 Nov) a league row's stored type (public.ballers_injuries.type, lib/ballers/injury-types.ts); the
  * door sends it only when there is one, so a row without (older, Bebe's) reads T0. */ type?:string|null}
/** public.ballers_fitness(p_space): the space's folded state as of `at`. `players`: men with a counted load (clubs with
 * fitness on); everyone else starts fresh. `injured`: visible, not over yet. With `on` false nothing else comes. */
export interface FitnessRead {on:boolean;at:string;players:{id:string;club:string;d:number;at:string}[];injured:FitnessInjury[]}
/** The read door, once per space and page load (the shell's), kept a minute like the space's switches. Null when it
 * can't be read (the door not applied yet, offline): the screens then show no mark rather than a wrong one. */
const fitnessReads=new Map<string,Promise<FitnessRead|null>>();
export function loadFitness(space:string,fresh=false):Promise<FitnessRead|null>{
 const have=fitnessReads.get(space);if(have&&!fresh)return have;
 const p=(async()=>{try{const r=await supabase().rpc('ballers_fitness',{p_space:space});
  const d=r.data as FitnessRead|null;
  return r.error||!d||typeof d!=='object'||typeof d.on!=='boolean'?null:{on:d.on,at:d.at,players:Array.isArray(d.players)?d.players:[],injured:Array.isArray(d.injured)?d.injured:[]};}catch{return null;}})();
 fitnessReads.set(space,p);
 void p.then(()=>setTimeout(()=>{if(fitnessReads.get(space)===p)fitnessReads.delete(space);},60_000));
 return p;
}
/** One league injury as the Tribuna reads it (public.ballers_injuries, readable from full time). */
export interface LeagueInjury {playerId:string;clubId:string;cause:'tackle'|'fatigue';by:string|null;byId:string|null;
 /** A hard tackle (it floored him, or a foul). */ hard:boolean;days:number;
 /** His energy as he was hurt (the column `energy`, one decimal; null when the engine gave none). A tiredness injury's
  * caption says how tired he was from it when the replay carries no `ij.e` (older replays). */ energy?:number|null;
 /** (injury types, 25 Nov) the type picked when the match was computed (the column `type`; null on rows written before,
  * and for T0): the paper names it (lib/ballers/injury-types.ts). */ type?:string|null;
 /** The league matches he misses (the column `matches`; the season's findings count them). */ matches?:number}
/** Some matches' league injuries, by match id (a match with none is simply absent). Only the rows of the result as it
 * stands: a row whose `from_at` is not the match's live kickoff (`liveFrom`, to the second) was left behind by an earlier
 * run of the match, and the fitness fold ignores it too (lib/ballers/fitness.ts eventsOf). Null when the table can't be
 * read (offline, or before the fitness migration): the paper then tells no injury rather than a wrong one. */
export async function loadInjuries(matches:readonly {id:string;liveFrom:string}[],{parallel=false}:{parallel?:boolean}={}):Promise<Map<string,LeagueInjury[]>|null>{
 const out=new Map<string,LeagueInjury[]>(),kick=new Map(matches.map(m=>[m.id,Math.floor(Date.parse(m.liveFrom)/1000)]));
 const ids=matches.map(m=>m.id);
 type Row={match_id:string;player_id:string;club_id:string;cause:string;by_name:string|null;by_id:string|null;hard:boolean|null;days:number;energy:number|string|null;from_at:string;type?:unknown;matches?:unknown};
 // every column (injury types, 25 Nov): `type` is read when the table has it, so this read answers the same before and
 // after its migration (naming a column the table lacks fails the whole read, and the paper would lose every injury)
 const chunk=async(i:number)=>{const r=await supabase().from('ballers_injuries').select('*').in('match_id',ids.slice(i,i+40));
  return r.error||!Array.isArray(r.data)?null:r.data as Row[];};
 const keep=(rows:Row[])=>{for(const x of rows){
  if(Math.floor(Date.parse(x.from_at)/1000)!==kick.get(x.match_id))continue;
  if(!out.has(x.match_id))out.set(x.match_id,[]);
  // numeric(4, 1): a number, or a string should the API ever send numerics as text
  const energy=x.energy===null||x.energy===undefined?null:Number(x.energy),n=Number(x.matches);
  out.get(x.match_id)!.push({playerId:x.player_id,clubId:x.club_id,cause:x.cause==='fatigue'?'fatigue':'tackle',by:x.by_name,byId:x.by_id,hard:x.hard===true,days:x.days,
   energy:Number.isFinite(energy)?energy:null,...(typeof x.type==='string'?{type:x.type}:{}),...(Number.isFinite(n)?{matches:n}:{})});
 }};
 try{
  const starts:number[]=[];for(let i=0;i<ids.length;i+=40)starts.push(i);
  // (`parallel`: every chunk at once, for a reader that needs them all, the season's findings; otherwise one after another)
  if(parallel){const all=await Promise.all(starts.map(chunk));if(all.some(x=>!x))return null;for(const x of all)keep(x!);}
  else for(const i of starts){const x=await chunk(i);if(!x)return null;keep(x);}
  return out;
 }catch{return null;}
}
/** Development only: `?fitness=demo` shows every fitness screen against made-up shapes and injuries
 * (components/ballers/fitness/demo.ts: nothing is read or written for it), `?fitness=1` turns the switch on for the tab
 * with the real read, `?fitness=0` off. Remembered for the tab; localhost only; the production build drops it. */
export function readFitnessSwitch():{on:boolean;demo:boolean}{
 if(process.env.NODE_ENV==='production')return {on:false,demo:false};
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return {on:false,demo:false};
  const q=new URLSearchParams(window.location.search).get('fitness'),key='ballers:fitness';
  if(q==='demo'||q==='1')sessionStorage.setItem(key,q);else if(q==='0')sessionStorage.removeItem(key);
  const v=sessionStorage.getItem(key);
  return {on:v==='demo'||v==='1',demo:v==='demo'};}catch{return {on:false,demo:false};}
}
// ---------- practice counts (migration 20261023210000_ballers_practice_counts; the Tribuna's "Antrenamentul etapei") ----------
/** One finished practice batch: how many kick-offs ran against `opponent`. Fire-and-forget: it never throws, never
 * waits on anything the practice screen needs, and a refusal (or the door not applied yet) is silent. */
export function logPractice(space:string,opponent:string,games:number):void{
 try{void Promise.resolve(supabase().rpc('ballers_practice_log',{p_space:space,p_opponent:opponent,p_games:games})).catch(()=>{});}catch{/* no client: nothing kept */}
}
/** A published round's practice: each league match's [home, away] practice kick-offs against the opponent faced
 * (ballers_practice_round answers only once the round is out). Null when it can't be read (the door not applied
 * yet, offline): the paper then prints no practice line. */
export async function loadPracticeRound(round:string):Promise<Map<string,[number,number]>|null>{
 try{const r=await supabase().rpc('ballers_practice_round',{p_round:round});
  if(r.error||!Array.isArray(r.data))return null;
  return new Map((r.data as {match_id:string;home:number;away:number}[]).map(x=>[x.match_id,[x.home,x.away]]));}catch{return null;}
}
/** Development only: `?practice=1` makes the paper read made-up practice counts on localhost, so the line can be
 * seen before the migration is applied and a round is played (`?practice=0` off). Never stored, never sent. */
export function readPracticeDemo():boolean{
 if(process.env.NODE_ENV==='production')return false;
 try{if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))return false;
  const q=new URLSearchParams(window.location.search).get('practice');
  if(q==='1')sessionStorage.setItem('ballers:practice-demo','1');else if(q==='0')sessionStorage.removeItem('ballers:practice-demo');
  return sessionStorage.getItem('ballers:practice-demo')==='1';}catch{return false;}
}
/** The rules the screens need (phases, head skills, fade, order ages and budgets, the two step curves). Null when unreadable. */
export async function loadGrowthRules(space:string):Promise<GrowthRules|null>{
 try{const r=await supabase().rpc('ballers_growth_rules',{p_space:space});return r.error||!r.data?null:withRules(r.data);}catch{return null;}
}
/** Your own players' focus, progress and hint ([] when growth is off for your club). Null when unreadable. */
export async function loadGrowthMine(space:string):Promise<GrowthRow[]|null>{
 try{const r=await supabase().rpc('ballers_growth_mine',{p_space:space});return r.error||!Array.isArray(r.data)?null:r.data as GrowthRow[];}catch{return null;}
}
/** What grew after a club's last round (public; null before the first growth round). */
export async function loadGrowthAfter(space:string,club:string){
 return must(await supabase().rpc('ballers_growth_after',{p_space:space,p_club:club})) as GrowthAfter|null;
}
/** How one player grew, round by round: every skill that ticked (ballers_growth_story, migration 20261022160000). Null when it can't be read (the door not applied
 * yet, offline): the Memory tab then shows no growth moments rather than guessing them. */
export async function loadGrowthStory(player:string):Promise<GrowthTick[]|null>{
 try{const r=await supabase().rpc('ballers_growth_story',{p_player:player});return r.error||!Array.isArray(r.data)?null:r.data as GrowthTick[];}catch{return null;}
}
/** One round's own growth, for the Tribuna (ballers_round_growth, migration 20261102220000; lib/ballers/tribuna.ts
 * RoundGrowth). Null when it can't be read (the door not applied yet, offline, a closed space): the paper then tells no
 * growth for that round and times its wait by the browser's clock. */
export async function loadRoundGrowth(round:string):Promise<RoundGrowth|null>{
 try{const r=await supabase().rpc('ballers_round_growth',{p_round:round});
  // the door not there yet (PostgREST: no such function): no growth anywhere, said as an answer, never as a failure
  if(r.error&&(r.error.code==='PGRST202'||/could not find the function/i.test(r.error.message??'')))return {on:false,at:new Date().toISOString(),appliedAt:null,players:[],missing:true};
  const d=r.data as {on?:unknown;at?:unknown;appliedAt?:unknown;players?:unknown}|null;
  if(r.error||!d||typeof d!=='object'||typeof d.on!=='boolean'||typeof d.at!=='string'||!Array.isArray(d.players))return null;
  const pair=(v:unknown):v is [number,number]=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n));
  const players=(d.players as {player?:unknown;skills?:unknown}[]).flatMap(p=>typeof p?.player==='string'&&p.skills&&typeof p.skills==='object'
   ?[{player:p.player,skills:Object.fromEntries(Object.entries(p.skills as Record<string,unknown>).filter((e):e is [string,[number,number]]=>pair(e[1])))}]:[]);
  const men=(v:unknown)=>(Array.isArray(v)?v as {player?:unknown;skills?:unknown}[]:[]).flatMap(p=>typeof p?.player==='string'&&p.skills&&typeof p.skills==='object'
   ?[{player:p.player,skills:Object.fromEntries(Object.entries(p.skills as Record<string,unknown>).filter((e):e is [string,[number,number]]=>pair(e[1])))}]:[]);
  // Bebe's nights between the previous round's last full time and this round's (absent from a door older than 2 Nov's: none)
  return {on:d.on,at:d.at,appliedAt:typeof d.appliedAt==='string'?d.appliedAt:null,players,bebe:men((d as {bebe?:unknown}).bebe)};}catch{return null;}
}
/** Moves one of your players' focus (null clears it); every skill keeps its progress (20261115120000). */
export async function setGrowthFocus(player:string,skill:SkillKey|null){
 return must(await supabase().rpc('ballers_set_focus',{p_player:player,p_skill:skill})) as GrowthRow;
}

/** Every player's skills as frozen at a match's lock (ballers_match_paper), by player id, from full time on.
 * Null when it can't be read (the door not there yet, offline): callers fall back to today's skills. */
export async function loadMatchPaper(matchId:string):Promise<Record<string,Player['skills']>|null>{
 try{const r=await supabase().rpc('ballers_match_paper',{p_match:matchId});return r.error||!r.data||typeof r.data!=='object'?null:r.data as Record<string,Player['skills']>;}catch{return null;}
}
/** The most matches one ballers_match_papers read takes (the door reads no more than its first 120). */
export const MATCH_PAPERS_MAX=120;
/** Set once this tab learns ballers_match_papers isn't there: its later reads go match by match without asking again. */
let matchPapersMissing=false;
/** Many matches' papers in one read (ballers_match_papers, migration 20261106120000): by match id, each exactly what
 * loadMatchPaper reads for it; a match the answer leaves out, or whose paper isn't an object, is left out here too (the
 * caller reads it as failed, as loadMatchPaper's null). At most MATCH_PAPERS_MAX ids a call. 'missing': the door isn't
 * there yet (the migration not applied), remembered for the tab: the caller reads match by match instead. Null when the
 * read failed for any other reason. */
export async function loadMatchPapers(matchIds:readonly string[]):Promise<Map<string,Record<string,Player['skills']>>|'missing'|null>{
 if(matchPapersMissing)return 'missing';
 try{
  const r=await supabase().rpc('ballers_match_papers',{p_matches:matchIds.slice(0,MATCH_PAPERS_MAX)});
  if(r.error&&(r.error.code==='PGRST202'||r.error.code==='42883'||/could not find the function/i.test(r.error.message??''))){matchPapersMissing=true;return 'missing';}
  if(r.error||!r.data||typeof r.data!=='object'||Array.isArray(r.data))return null;
  const data=r.data as Record<string,unknown>,out=new Map<string,Record<string,Player['skills']>>();
  for(const id of matchIds){const v=data[id];if(v&&typeof v==='object')out.set(id,v as Record<string,Player['skills']>);}
  return out;
 }catch{return null;}
}

/** Renames one of the club's newcomers (the original nine keep their names). */
export async function renamePlayer(player:string,name:string){return must(await supabase().rpc('ballers_rename_player',{p_player:player,p_name:name})) as Player;}

/** Uploads a 512x512 PNG crest into the member's own folder of the public
 * `ballers-crests` bucket and returns the value the club's crest field takes.
 * Every upload has a new name and nothing replaces a file (no UPDATE policy),
 * so it is cached for a year. */
export async function uploadCrest(png:Blob){
 const db=supabase(),{data}=await db.auth.getUser();
 if(!data.user)throw Error('profile_required');
 const name=`${data.user.id}/crest-${Date.now().toString(36)}.png`;
 const r=await db.storage.from('ballers-crests').upload(name,png,{contentType:'image/png',cacheControl:'31536000',upsert:false});
 if(r.error){console.warn('ballers crest upload',r.error);throw Error('crest_upload');}
 return `ballers-crests/${name}`;
}

/** The crest changes any time; the name and code only while identity_open
 * (the door refuses otherwise: identity_locked). */
export type ClubPatch=Partial<{name:string;code:string;crest:string;color:string;motto:string;anthem:string;chant:string;captain:string;formation:Formation;style:Style;approach:Approach;lineup:string[]}>;
export async function updateClub(space:string,patch:ClubPatch){return myClub(must(await supabase().rpc('ballers_update_club',{p_space:space,p_patch:patch})) as MyClub)!;}
/** The club's commentary lines (lib/ballers/voice.ts): the whole voice at once; `{}` clears it. */
export async function setVoice(space:string,voice:Voice){return myClub(must(await supabase().rpc('ballers_set_voice',{p_space:space,p_voice:voice})) as MyClub)!;}

export async function savePrep(round:string,v:{lineup:string[];captain:string;formation:Formation;style:Style;approach:Approach;ideas:string[];accents:Record<string,number>;/** Omitted = keep what's stored (the Lab saves a prep without touching them). */ subs?:PrepOrder[];ideaLineups?:Record<string,Record<string,string>>;
 /** Omitted = keep what's stored (sent only when the manager changed them). */ settings?:MatchSettings}){
 return withApproach(must(await supabase().rpc('ballers_save_prep',{p_round:round,p_lineup:v.lineup,p_captain:v.captain,p_formation:v.formation,p_style:v.style,p_approach:v.approach,p_ideas:v.ideas,p_accents:v.accents,
  p_substitutions:v.subs??null,p_idea_lineups:v.ideaLineups??null,...(v.settings?{p_match_settings:v.settings}:{})})) as Prep);
}

/** The Lab bridge: ideas to upsert, the plan keys the member deleted, plus
 * the next round's prep. An idea that is not posted is never deleted. */
export interface LabLibraryEntry {plan:{id:string;name?:string};lineup:string[];enabled:boolean}
/** An idea's id as the club stores it (the SQL check is the same). */
export const IDEA_ID=/^[A-Za-z0-9_:.-]{1,64}$/;
export async function labSave(space:string,library:LabLibraryEntry[],prep:{lineup:string[];formation:Formation;style:Style;approach:Approach;ideas:string[]}|null,deleteKeys:string[]=[]){
 if(library.some(e=>!IDEA_ID.test(e.plan.id)))throw new Error('idea_id');
 return must(await supabase().rpc('ballers_lab_save',{p_space:space,p_library:library,p_prep:prep,p_delete_keys:deleteKeys})) as {ideas:number;prep:'saved'|'locked'|'skipped';round:string|null};
}

// ---------- P6: practice sides and club styles ----------
/** Another club's general tactics for a practice match, from the PAST only:
 * any club, AI or member, as it lined up in its most recent revealed league
 * match. Never its ideas, never a round's prep. */
export interface PracticeSide {formation:Formation;style:Style;approach:Approach;lineup:string[];captain:string|null;
 /** 'last_match' = its most recent revealed league match (AI or member); 'ai' = an AI club with none yet: its fixed tactics; 'generic' = a member club with none yet. */ source?:'last_match'|'ai'|'generic';
 /** That match's substitution orders, change of plan and match settings, as frozen (migration
  * 20261024150000_ballers_practice_side_full; each only when it had one, never for 'ai' or 'generic'). */
 substitutions?:PrepOrder[];switch?:FrozenSwitch;settings?:MatchSettings}
/** Their side as practice and rehearsals play it: the stored side with a retired formation or option
 * read as what it plays now (approach.ts boardSide; 2-1-1 -> 1-2-1, 1/2 forward -> 3, Regroup -> Balanced),
 * the same mapping their next official match gets at freeze; their change of plan's target likewise. */
export async function practiceSide(space:string,club:string):Promise<PracticeSide>{
 const side=await practiceSideStored(space,club),sw=side.switch;
 return boardSide({...side,approach:withOnLoss(side.approach),
  ...(sw?{switch:{...sw,to:{...sw.to,approach:boardApproach(sw.to.approach),...(sw.to.formation?{formation:boardFormation(sw.to.formation)}:{})}}}:{})});
}
/** The same side exactly as stored: its approach may lack "On losing it"
 * (an input frozen before the field). Scouting reads this to tell an adjusted
 * approach from a preset without mistaking the missing field for a change. */
export type StoredPracticeSide=Omit<PracticeSide,'approach'>&{approach:StoredApproach};
export async function practiceSideStored(space:string,club:string){return must(await supabase().rpc('ballers_practice_side',{p_space:space,p_club:club})) as StoredPracticeSide;}
/** A saved named style (club-level, at most 12). */
export interface SavedStyle {id:string;name:string;settings:Approach;preset:Style;updated_at:string}
const savedStyle=(row:SavedStyle):SavedStyle=>({...row,settings:withOnLoss(row.settings)});
export async function loadStyles(clubId:string){return (must(await supabase().from('ballers_styles').select('id,name,settings,preset,updated_at').eq('club_id',clubId).order('name')) as SavedStyle[]).map(savedStyle);}

// ---------- the arcade cabinet's badge ----------
/** What the hall's Ballers cabinet says: LIVE while a match of the space is
 * on the air, "Kickoff 20:00" from a round's lock to its kickoff, "Locks in …"
 * in the last 24 h before the next round locks, nothing otherwise. A few tiny
 * reads; never a score. */
export async function cabinetTag(space:string,now=Date.now()):Promise<string|null>{
 const db=supabase(),BROADCAST_MS=BROADCAST_MAX_SECONDS*1000,DAY_MS=24*3600*1000;
 const [live,round,league,walkout]=await Promise.all([
  db.from('ballers_matches').select('id').eq('space',space).lte('live_from',new Date(now).toISOString()).gt('live_from',new Date(now-BROADCAST_MS).toISOString()).limit(1),
  db.from('ballers_rounds').select('locks_at').eq('space',space).eq('status','open').gt('locks_at',new Date(now).toISOString()).order('locks_at').limit(1),
  db.from('ballers_competitions').select('paused_at').eq('space',space).eq('kind','league').eq('status','open').limit(1),
  db.from('ballers_rounds').select('kickoff_at').eq('space',space).lte('locks_at',new Date(now).toISOString()).gt('kickoff_at',new Date(now).toISOString()).order('kickoff_at').limit(1),
 ]);
 if(live.data?.length)return 'LIVE';
 // A paused league promises no lock: say so instead of counting down.
 if((league.data?.[0] as {paused_at:string|null}|undefined)?.paused_at)return 'PAUSED';
 // Locked, not kicked off: the walk-out is on, so say when the match starts.
 const kickoff=(walkout.data?.[0] as {kickoff_at:string}|undefined)?.kickoff_at;
 if(kickoff)return `Kickoff ${clock(kickoff)}`;
 const locks=round.data?.[0]?Date.parse((round.data[0] as {locks_at:string}).locks_at):NaN;
 const left=locks-now;
 if(!(left>0&&left<=DAY_MS))return null;
 return left<3600000?`Locks in ${Math.max(1,Math.ceil(left/60000))}m`:`Locks in ${Math.floor(left/3600000)}h`;
}

