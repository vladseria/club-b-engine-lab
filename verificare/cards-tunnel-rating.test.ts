// The Tunnel (a friendly card): at half-time the engine picks the other side's best-rated man on the first half itself,
// with its twin of the app's match mark (packages/football-engine/src/practice-rating.ts). This holds the twin equal to
// the app on real first halves: three matches between real league sides (evidence/2026-10-03-defending-awareness
// sides.json), a plain one with first-half changes, a Glass House and a Survival one, played through computeMatch with
// each engine result caught on its way into compact(). The app reads the first half as a match that ended at the
// whistle: the compact's events and frames before the `half` event, matchPlayerStats to the whistle, markedLines and
// replayMarks with the half-time score and the first half's length. The twin reads the raw facts the engine holds at
// the whistle. Every man's mark (one decimal), unrounded total and role must be the same, and so must each side's
// best-rated outfielder on the pitch at the whistle; with no frames, the twin must read what the app reads of a replay
// without frames. Its numbers are the app's too. (Review M-1, 22 Dec) A fourth first half holds a card (Trojan Corner, with
// The Tunnel on the other side), so a `card` or `cardMoment` event among the touches is covered.
// It plays four matches (up to seven, see CARDED), so it runs on the lab only (_ci/app-tests.mjs SUITES):
//   node packages/football-engine/evidence/_ci/cloud.mjs --app-tests --ref <branch> --suites cards-tunnel-rating
import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {computeMatch,validateInput,type FrozenInput,type FrozenSide} from '../lib/ballers/compute';
import {FRAME_STEP,timeline} from '../lib/ballers/replay';
import {CLEAN_SHEET_SHARE,halfTimeScore,matchPlayerStats} from '../lib/ballers/stats';
import {GOAL_HALF_WIDTH} from '../lib/ballers/incidents';
import {matchClock} from '../lib/ballers/match-clock';
import {markedLines} from '../lib/ballers/match-lines';
import {replayMarks} from '../lib/ballers/ratings-read';
import * as ratings from '../lib/ballers/ratings';
import {RATING_TWIN,bestRated,marksAt,type RatingInput} from '../packages/football-engine/src/practice-rating';
import type {PracticeResult} from '../packages/football-engine/src/practice';

// every engine result computeMatch plays, as compact() is given it
const raws=vi.hoisted(()=>[] as unknown[]);
vi.mock('../packages/football-engine/src/index',async importOriginal=>{
 const m=await importOriginal<typeof import('../packages/football-engine/src/index')>();
 return {...m,runMatch:(...a:Parameters<typeof m.runMatch>)=>{const run=m.runMatch(...a);raws.push(run.result);return run;}};
});

const fx=JSON.parse(readFileSync(new URL('../packages/football-engine/evidence/2026-10-03-defending-awareness/inputs/sides.json',import.meta.url),'utf8'));
const side=(s:any,o:Partial<FrozenSide>={}):FrozenSide=>({club:s.club,formation:s.formation,style:s.style,approach:s.approach,captain:s.captain,lineup:s.lineup,
 bench:fx.players.filter((p:any)=>p.club_id===s.club.id&&!s.lineup.includes(p.id)).map((p:any)=>p.id),
 players:fx.players.filter((p:any)=>p.club_id===s.club.id).map((p:any)=>({id:p.id,name:p.name,short:p.short,number:p.number,roles:p.roles,skills:p.skills,
  traits:p.traits,energy:p.energy,archetype:p.archetype,temperament:p.temperament,note:p.note,portrait:p.portrait})),plans:[],...o});
/** Changes from the first stoppage after `from` s, whatever the score (one order per score state). */
const early=(s:FrozenSide,from:number)=>(['drawing','losing','winning'] as const).map((state,k)=>({id:`early-${s.club.id.slice(0,8)}-${state}`,in:s.bench[k],trigger:{kind:'score' as const,state},notBefore:from}));
const int=side(fx.int),men=side(fx.men),mcb=side(fx.mcb,{formation:'2-2'});
const MATCHES:[string,FrozenInput][]=[
 ['plain, first-half changes (1-2-1 v 2-1-1)',{v:1,match:'tunnel-plain',seed:4111,kickoff:0,duration:900,sides:[{...int,substitutions:early(int,90)},{...men,substitutions:early(men,200)}]}],
 ['the Glass House (2-2 v 1-2-1)',{v:1,match:'tunnel-jar',seed:5222,kickoff:1,duration:900,mode:'jar',sides:[mcb,int]}],
 ['Survival (2-1-1 v 2-2)',{v:1,match:'tunnel-survival',seed:6333,kickoff:0,duration:900,mode:'survival',sides:[men,mcb]}],
];

/** One match's first half, read by the app and by the twin. */
function firstHalf(input:FrozenInput){
 const before=raws.length,c=computeMatch(validateInput(input)),raw=raws[before] as PracticeResult;
 expect(raws.length).toBe(before+1);
 // the app: the first half as a match that ended at the whistle (no break in it, the first half's length)
 const tl=timeline(c.compact.header,c.compact.chunks),half=tl.events.find(e=>e.k==='half')!,base=matchClock(tl.header,tl.events).base;
 const {interval:_,...rest}=tl.header,header={...rest,duration:half.t/1000,fullTime:base,length:base};
 const events=tl.events.filter(e=>e.t<half.t),frames=tl.frames.filter(f=>f.t<half.t),score=halfTimeScore(tl.events,tl.frames)!;
 const app=(fr:typeof frames)=>{const lines=markedLines(matchPlayerStats(header,events,fr,half.t/1000),header,events,score);return {lines,marks:replayMarks(header,events,lines,score)!};};
 // the twin: what the engine holds at the whistle (its roster so far, the score on the whistle's frame)
 const whistle=raw.events.find(e=>e.kind==='half')!.time,at=raw.frames.filter(f=>f.half===1).at(-1)!;
 const players=raw.players.slice(0,10+raw.events.filter(e=>e.kind==='substitution'&&e.time<whistle).length);
 const twin:RatingInput={events:raw.events,frames:raw.frames,players,formations:[input.sides[0].formation,input.sides[1].formation],score:[at.score[0],at.score[1]],length:input.duration/2};
 expect(twin.score).toEqual(score);
 // each side's outfielders on the pitch at the whistle
 const onPitch=(at.lineup??raw.players.slice(0,10).map((_,k)=>k)).map(k=>raw.players[k]).filter(p=>p.role!=='GK');
 return {raw,frames,app,twin,whistle,onPitch};
}
/** The twin's marks against the app's, man by man. */
function same(app:ReturnType<ReturnType<typeof firstHalf>['app']>,twin:ReturnType<typeof marksAt>){
 const rated=app.lines.filter(l=>l.rl);
 for(const l of rated){const t=twin.get(`${l.side}:${l.id}`);
  expect({id:l.id,mark:t?.mark??null,raw:t?.raw,role:t?.role}).toEqual({id:l.id,mark:l.mk??null,raw:app.marks.ratings.get(l.id)!.raw,role:l.rl});}
 expect(twin.size).toBe(rated.length);
 return rated.length;
}

/** (review M-1, 22 Dec) A first half with a card in it, as a friendly holds them: Trojan Corner (the only card that can fire
 * before half-time; its window closes in live play, a `card` event and `keeper-back` that can fall between a pass and its
 * reception) with The Tunnel on the other side. The candidates are tried in order until one's first half holds a card event
 * (a card match is the base match until its card fires, so the other side of the same seed is the cheap second try). */
const CARDED:FrozenInput[]=[4444,5555].flatMap(seed=>([0,1] as const).map(t=>({v:1 as const,match:`tunnel-cards-${seed}-${t}`,seed,kickoff:0 as const,duration:900,sides:[int,men] as [FrozenSide,FrozenSide],
 cards:([0,1] as const).map(s=>({id:`c${s}`,side:s,power:s===t?'trojan-corner' as const:'the-tunnel' as const}))})));
const carded=(e:PracticeResult['events'][number])=>e.kind==='card'||e.kind==='cardMoment';

describe('The Tunnel: the engine marks the first half as the app does',()=>{
 it('carries the app\'s numbers',()=>{
  const {FRAME_STEP:f,GOAL_HALF_WIDTH:g,CLEAN_SHEET_SHARE:c,...rest}=RATING_TWIN;
  expect([f,g,c]).toEqual([FRAME_STEP,GOAL_HALF_WIDTH,CLEAN_SHEET_SHARE]);
  for(const [k,v] of Object.entries(rest))expect(v,k).toEqual((ratings as Record<string,unknown>)[k]);
 });
 const covered={subs:0,glass:0,departures:0,cards:0};
 /** Every man's mark and each side's best-rated outfielder, with frames and without; what the first half held, counted. */
 const holds=(h:ReturnType<typeof firstHalf>)=>{
  const main=h.app(h.frames);
  expect(same(main,marksAt(h.twin,h.whistle))).toBeGreaterThanOrEqual(10);
  const order=new Map(h.twin.players.map((p,k)=>[p.id,k])),{marks}=main;
  for(const s of [0,1] as const){
   const eligible=h.onPitch.filter(p=>p.side===s).map(p=>p.id),r=(id:string)=>marks.ratings.get(id.slice(2));
   const want=eligible.filter(id=>typeof r(id)?.mark==='number').sort((a,b)=>r(b)!.mark!-r(a)!.mark!||r(b)!.raw-r(a)!.raw||order.get(a)!-order.get(b)!)[0];
   // (nobody marked: the twin falls back on the engine's own count, which the app has no reading of)
   if(want!==undefined)expect(bestRated(h.twin,h.whistle,s,eligible)).toBe(want);
  }
  // no frames (a run with record:false): what the app reads of a replay without frames
  same(h.app([]),marksAt({...h.twin,frames:[]},h.whistle));
  const first=h.raw.events.filter(e=>e.time<h.whistle);
  covered.subs+=first.filter(e=>e.kind==='substitution').length;
  covered.glass+=first.filter(e=>e.kind==='glass').length;
  covered.departures+=first.filter(e=>e.kind==='headcount'&&(e.headcount as {forGood?:boolean}|undefined)?.forGood&&!(e.headcount as {on?:boolean}).on).length;
  covered.cards+=first.filter(carded).length;
 };
 for(const [name,input] of MATCHES)it(`${name}: every man's mark, and each side's best-rated outfielder`,()=>holds(firstHalf(input)),300000);
 it('a first half with a card in it (Trojan Corner, The Tunnel on the other side): every man\'s mark, and each side\'s best-rated outfielder',()=>{
  let h:ReturnType<typeof firstHalf>|null=null;
  for(const input of CARDED){const x=firstHalf(input);if(x.raw.events.some(e=>carded(e)&&e.time<x.whistle)){h=x;break;}}
  expect(h,'no candidate\'s first half held a card').not.toBeNull();
  console.log('[tunnel-rating] carded first half:',h!.raw.events.filter(e=>carded(e)&&e.time<h!.whistle).map(e=>`${e.time.toFixed(1)} ${e.kind} ${e.cardMoment?.kind??(e.card?.on?'on':'off')}`).join(', '));
  holds(h!);
 },600000);
 it('the matches hold what they are here for: first-half changes, rebounds off the glass, a scorer leaving for good, a card',()=>{
  console.log('[tunnel-rating] first halves:',covered);
  expect(covered.subs).toBeGreaterThan(0);
  expect(covered.glass).toBeGreaterThan(0);
  expect(covered.departures).toBeGreaterThan(0);
  expect(covered.cards).toBeGreaterThan(0);
 });
});
