// Ballers live broadcast: the shared clock and the chunk schedule. Pure (no
// I/O), so the arithmetic that decides what a watcher sees is unit-tested.
//
// The clock is the DATABASE's: every live read returns now() with it. A
// watcher estimates the offset between its own clock and the server's from
// the request's round trip (NTP-style midpoint; the lowest-latency sample
// wins), so two browsers with skewed clocks still show the same second.
//   t (s) = (server_now - live_from) / 1000
// Chunk i is readable from live_from + 60 i - 15 s (P2 row security), so a
// watcher at the live edge always holds ~15 s of match ahead of the playhead;
// nothing past the playhead is ever SHOWN (score, events, lines, markers).
import {CHUNK_SECONDS,type ReplayEvent} from './replay';

/** Chunks (and the lineups header) open this long before their start. */
export const RELEASE_LEAD_S=15;

// ---------- the server clock ----------
export interface ClockSample {sent:number;received:number;server:number}
/** server - local, assuming the server stamped the read halfway through. */
export const sampleOffset=(s:ClockSample)=>s.server-(s.sent+s.received)/2;
/** Keeps the tightest samples (smallest round trip): the least uncertainty. */
export class ServerClock{
 private samples:(ClockSample&{rtt:number})[]=[];
 constructor(private keep=8){}
 add(s:ClockSample){
  if(!(s.received>=s.sent)||!Number.isFinite(s.server))return;
  this.samples.push({...s,rtt:s.received-s.sent});
  if(this.samples.length>this.keep)this.samples.shift();
 }
 get ready(){return this.samples.length>0;}
 /** server - local in ms (0 until a sample arrives). */
 get offset(){
  if(!this.samples.length)return 0;
  const best=this.samples.reduce((a,b)=>b.rtt<a.rtt?b:a);
  return sampleOffset(best);
 }
 /** Half the best round trip: how far off the estimate can be. */
 get uncertainty(){return this.samples.length?Math.min(...this.samples.map(s=>s.rtt))/2:Infinity;}
 now(local=Date.now()){return local+this.offset;}
}

// ---------- where the broadcast is ----------
export type LivePhase='waiting'|'pre'|'live'|'final';
/** Seconds since kickoff on the shared clock (unclamped; negative before). */
export const liveSeconds=(serverNow:number,liveFrom:number)=>(serverNow-liveFrom)/1000;

// ---------- half-time (deliverables/ballers-half-time/DESIGN.md 2.1) ----------
// A match with a half-time holds the live clock for the break (header.interval, BREAK_SECONDS) from the whistle (the
// `half` event, which arrives in the chunk released at 6:45 live, well before 7:30). Live second s shows match second
// s before the whistle, the interval (u = s - whistle) during the break, and s - break after it. The break is shared:
// everyone at the same server second is at the same moment of it.
/** at: the whistle (match s); length: the break (s). `at` null = the match has a break whose whistle is not held yet. */
export interface HalfBreak {at:number|null;length:number;
 /** The second half's kick (match s), once held: the shown clock runs from it (match-clock.ts). */ kick?:number|null;
 /** The match length (the clock's full time): with the whistle not held yet, nothing past half of it is shown. */ full:number}
/** The break of a replay: from its header (interval, the match length) and the `half` event if held. Null = none. */
export function halfBreak(header:{interval?:number;duration:number;fullTime?:number;length?:number}|null|undefined,events:readonly Pick<ReplayEvent,'k'|'t'|'rk'>[]):HalfBreak|null{
 if(!header?.interval)return null;
 const e=events.find(x=>x.k==='half'),kick=e?events.find(x=>x.t>=e.t&&x.rk==='kickoff'&&x.k!=='restart'):undefined;
 return {at:e?e.t/1000:null,length:header.interval,full:header.length??header.fullTime??header.duration,...(kick?{kick:kick.t/1000}:{})};
}
export interface LiveMoment {
 /** Match seconds shown. */ t:number;
 /** Seconds into the half-time break, while it lasts; null otherwise. */ u:number|null;
 /** Live seconds the broadcast lasts (the match, plus the break). */ end:number}
/** Where a live second (unclamped) is on the match clock. Without a break: t = s. With one whose whistle is not held
 * yet: t never passes half the match (a missing chunk can only make the second half late, never early). */
export function liveMoment(s:number,duration:number,brk:HalfBreak|null=null):LiveMoment{
 if(!brk)return {t:Math.max(0,Math.min(duration,s)),u:null,end:duration};
 const end=duration+brk.length;
 if(brk.at===null)return {t:Math.max(0,Math.min(brk.full/2,s)),u:null,end};
 if(s<brk.at)return {t:Math.max(0,s),u:null,end};
 if(s<brk.at+brk.length)return {t:brk.at,u:s-brk.at,end};
 return {t:Math.min(duration,s-brk.length),u:null,end};
}
/** 'waiting' = no slot yet (the referee isn't ready); 'pre' = before kickoff. */
export function livePhase(serverNow:number,liveFrom:number|null,duration:number,brk:HalfBreak|null=null):LivePhase{
 if(liveFrom===null)return 'waiting';
 const s=liveSeconds(serverNow,liveFrom);
 return s<0?'pre':s>=liveMoment(s,duration,brk).end?'final':'live';
}
/** The live edge: the furthest match second anyone may see right now. */
export const liveEdge=(serverNow:number,liveFrom:number,duration:number,brk:HalfBreak|null=null)=>liveMoment(liveSeconds(serverNow,liveFrom),duration,brk).t;
/** Seconds into the half-time break at the live edge, or null (no break, or not in it). */
export const liveBreak=(serverNow:number,liveFrom:number,duration:number,brk:HalfBreak|null)=>liveMoment(liveSeconds(serverNow,liveFrom),duration,brk).u;

// ---------- the watcher's playhead ----------
/** Live = glued to the edge; behind = a private replay (From kickoff, or after
 * seeking back) that can run at up to 4x but never past the edge. */
export type WatchMode='live'|'behind';
export interface Playhead {mode:WatchMode;t:number;playing:boolean;rate:number}
export const CATCHUP_RATES=[1,2,4] as const;
/** Never past the live edge, never before kickoff. */
export const capToEdge=(t:number,edge:number)=>Math.max(0,Math.min(edge,t));
/** A late joiner's choice. Live jumps to the edge; From kickoff starts a
 * private replay at 0:00. */
export function lateJoin(choice:'live'|'kickoff',edge:number):Playhead{
 return choice==='live'?{mode:'live',t:edge,playing:true,rate:1}:{mode:'behind',t:0,playing:true,rate:1};
}
/** Advance a playhead by dt seconds of wall time. A private replay that
 * reaches the edge rejoins the live broadcast (it cannot overtake it). */
export function advance(p:Playhead,dt:number,edge:number):Playhead{
 if(p.mode==='live')return {...p,t:edge,playing:true,rate:1};
 if(!p.playing)return {...p,t:capToEdge(p.t,edge)};
 const t=p.t+dt*p.rate;
 if(t>=edge)return {mode:'live',t:edge,playing:true,rate:1};
 return {...p,t:Math.max(0,t)};
}
/** Seek (timeline, -10 s): capped at the edge; a seek to the edge IS live. */
export function seekTo(p:Playhead,t:number,edge:number):Playhead{
 const c=capToEdge(t,edge);
 if(c>=edge-.25)return {mode:'live',t:edge,playing:true,rate:1};
 return {mode:'behind',t:c,playing:p.mode==='live'?true:p.playing,rate:p.mode==='live'?1:p.rate};
}
/** Joining later than this after kickoff offers the Live / From kickoff choice. */
export const LATE_JOIN_S=20;

// ---------- chunk scheduling ----------
/** (the penalty shootout) its chunks: the first one's index and the whistle (match s) they are counted from. */
export interface PenaltyChunks {first:number;from:number}
/** Where chunk idx starts on the live clock (s). With a half-time (lib/ballers/compute.ts): the chunk after the one
 * that ends at the whistle starts at the whistle plus the break, and every later one a break later. A break whose
 * whistle is not held yet holds back every chunk after the one holding the midpoint (the read comes back for them). */
export function chunkLiveStart(idx:number,brk:HalfBreak|null=null,pens:PenaltyChunks|null=null):number{
 if(pens&&idx>=pens.first)return pens.from+(idx-pens.first)*CHUNK_SECONDS+(brk?.length??0);
 const nominal=Math.max(0,idx)*CHUNK_SECONDS;
 if(!brk)return nominal;
 const at=brk.at??brk.full/2,hc=Math.floor(at/CHUNK_SECONDS),split=at>hc*CHUNK_SECONDS;
 if(idx<=hc&&!(idx===hc&&!split))return nominal;
 if(brk.at===null)return Number.POSITIVE_INFINITY;
 return (split&&idx===hc+1?at:nominal)+brk.length;
}
/** When chunk idx (-1 = the header) becomes readable (the database's own rule: live_from + its live start - 15 s). */
export const releaseAt=(liveFrom:number,idx:number,brk:HalfBreak|null=null,pens:PenaltyChunks|null=null)=>liveFrom+chunkLiveStart(idx,brk,pens)*1000-RELEASE_LEAD_S*1000;
/** The highest chunk index the clock has released (-2: not even the header). */
export function releasedThrough(serverNow:number,liveFrom:number,chunks:number,brk:HalfBreak|null=null,pens:PenaltyChunks|null=null){
 if(serverNow<releaseAt(liveFrom,-1))return -2;
 if(brk||pens){let i=0;while(i+1<chunks&&releaseAt(liveFrom,i+1,brk,pens)<=serverNow)i++;return i;}
 const i=Math.floor(((serverNow-liveFrom)/1000+RELEASE_LEAD_S)/CHUNK_SECONDS);
 return Math.min(chunks-1,Math.max(0,i));
}
export interface FetchPlan {
 /** Released chunks this watcher does not hold yet (fetch now). */ due:number[];
 /** Server time of the next scheduled read, or null when everything is held. */ nextAt:number|null;
}
/** What to fetch and when to come back. `chunks` is unknown (null) until the
 * header arrives. Between releases the watcher still re-reads every
 * `heartbeat` ms, so a moved kickoff ("Kickoff delayed") is noticed. */
export function fetchPlan(o:{serverNow:number;liveFrom:number|null;have:Set<number>;chunks:number|null;heartbeat?:number;jitter?:number;brk?:HalfBreak|null;
 /** (the penalty shootout) the match goes on in chunks past its header's count; `chunks` then counts those known of too. */ pens?:PenaltyChunks|null}):FetchPlan{
 const beat=o.heartbeat??20000,jitter=o.jitter??0,brk=o.brk??null,pens=o.pens??null;
 if(o.liveFrom===null)return {due:[],nextAt:o.serverNow+beat};
 const through=releasedThrough(o.serverNow,o.liveFrom,o.chunks??Infinity,brk,pens);
 const due:number[]=[];
 if(through>=-1&&!o.have.has(-1))due.push(-1);
 // Without the header the count is unknown: every released index is still due
 // (the read returns whatever exists; there are never more than 15).
 for(let i=0;i<=through;i++){if(!o.have.has(i))due.push(i);}
 const next=through+1;
 const all=o.chunks!==null&&next>=o.chunks&&o.have.has(-1)&&due.length===0;
 if(all)return {due,nextAt:null};
 const release=next<(o.chunks??Infinity)?releaseAt(o.liveFrom,next,brk,pens)+jitter:Infinity;
 return {due,nextAt:Math.min(release,o.serverNow+beat)};
}
/** Seconds of match already held beyond t (buffer); 0 when starving. */
export function bufferAhead(t:number,heldThrough:number){return Math.max(0,heldThrough-t);}

// ---------- the announcement board ----------
/** One line per moment: events closer than GAP_MS together are one moment and
 * the board shows its most important line so far. Never looks past t. */
const PRIORITY:Record<string,number>={goal:10,end:9,half:9,start:9,save:8,block:7,shot:6,foul:5,offside:5,beat:4,tackle:3,turnover:2,feint:2,clearance:1};
export const BOARD_KINDS=new Set(Object.keys(PRIORITY));
const GAP_MS=2500;
export interface Moment {at:number;best:ReplayEvent;events:ReplayEvent[]}
/** Moments from events up to and including t (ms). */
export function momentsUntil(events:ReplayEvent[],tMs:number):Moment[]{
 const out:Moment[]=[];
 for(const e of events){
  if(e.t>tMs)break;
  if(!BOARD_KINDS.has(e.k))continue;
  const last=out.at(-1);
  if(last&&e.t-last.at<GAP_MS){last.events.push(e);last.at=e.t;if((PRIORITY[e.k]??0)>=(PRIORITY[last.best.k]??0))last.best=e;continue;}
  out.push({at:e.t,best:e,events:[e]});
 }
 return out;
}
