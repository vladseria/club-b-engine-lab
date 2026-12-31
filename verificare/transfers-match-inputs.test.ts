// Ten matches frozen by the transfers' own SQL (verificare/transfers/match-inputs.mjs: a star, a card, both, neither; the league, friendlies in two
// modes, Bebe's night), through the app's validator, played once each by the app's own compute, and read by everything that reads a finished match.
// Runs on the public lab only: it plays 10 matches. A trait or a card the engine learns later needs no change here.
import {describe,expect,it} from 'vitest';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {computeMatch,sideStars,validateInput,type FrozenInput} from '../lib/ballers/compute';
import {submission} from '../lib/ballers/simulation';
import {frozenSide} from '../lib/ballers/lab/team';
import {timeline} from '../lib/ballers/replay';
import {matchChances} from '../lib/ballers/chances';
import {buildIncidents,creditGoal} from '../lib/ballers/incidents';
import {boardLines,matchReport} from '../lib/ballers/commentary';
import {readPlayerStats,halfTimeScore} from '../lib/ballers/stats';
import {replayMarks,rolesFromLines} from '../lib/ballers/ratings-read';
import {buildReport} from '../lib/ballers/plan-report';
import {matchClock,shownClock} from '../lib/ballers/match-clock';
import {bookingMoments} from '../lib/ballers/booking-moments';
import {injuryMoments} from '../lib/ballers/injury-moments';
import {stateSpans} from '../lib/ballers/player-states';
import {cutGoal,goalTimes} from '../lib/ballers/wall/cut';

const kept=JSON.parse(readFileSync(path.join(__dirname,'fixtures/transfers-match-inputs.json'),'utf8')) as {kind:'league'|'friendly'|'bebe';what:string;input:FrozenInput}[];
const OUT=path.join(__dirname,'../packages/football-engine/evidence/_ci/results/app');

describe('practice in the browser',()=>{
 it('a star plays with his trait, everybody else exactly as before',()=>{
  const s=kept[0].input.sides[0],club=s.club as never,v={lineup:s.lineup,formation:s.formation,style:s.style as never,approach:s.approach,captain:s.captain};
  // the men without their traits: this side may have a star of its own, another one at every making of the inputs
  const men=s.players.map(({star:_,...p})=>p);
  const plain=frozenSide(club,men as never,v),nulls=frozenSide(club,men.map(p=>({...p,star:null})) as never,v),one=frozenSide(club,men.map((p,i)=>i===2?{...p,star:'t8'}:p) as never,v);
  expect(JSON.stringify(nulls)).toBe(JSON.stringify(plain));expect(JSON.stringify(plain)).not.toContain('star');
  expect(one.players.filter(p=>p.star).map(p=>[p.id,p.star])).toEqual([[s.players[2].id,'t8']]);
 });
});

describe('ten frozen matches',()=>{
 it('hold what they should',()=>{
  expect(kept.map(k=>k.kind).sort()).toEqual(['bebe','friendly','friendly','league','league','league','league','league','league','league']);
  for(const w of ['neither','stars','cards','both'])expect(kept.some(k=>k.what===w),w).toBe(true);
 });
 for(const [n,k] of kept.entries())it(`${n}: ${k.kind}, ${k.what}`,()=>{
  const input=validateInput(k.input);expect(input).toEqual(k.input);
  const c=computeMatch(input,undefined,{league:k.kind==='league'}),{header,chunks}=c.compact;
  // only a trait no build knows is left out, and said; nothing else of the match is
  expect(sideStars(input).stars.length).toBe(input.sides.flatMap(s=>s.players).filter(p=>p.star&&p.star!=='t99').length);
  expect(c.dropped.filter(d=>!d.startsWith('star:'))).toEqual([]);expect(c.dropped.includes('star:t99')).toBe(JSON.stringify(input).includes('"t99"'));
  // the header names the cards, and who has a trait, by its number (one no build knows is nowhere)
  expect(header.cards).toEqual(input.cards?.map(({id,side,power})=>({id,side,power})));expect(JSON.stringify(header)).not.toContain('t99');
  expect(header.players.filter(p=>p.star).map(p=>[p.id,p.star]).sort()).toEqual(sideStars(input).stars.filter(s=>header.players.some(p=>p.id===s.player)).map(s=>[s.player,s.trait]).sort());
  const body=submission(c,input) as any;
  if(existsSync(OUT))writeFileSync(path.join(OUT,`payload-${n}.json`),JSON.stringify(body));
  // the submit doors: the length each takes, a line a man, and what they store
  const more=(input.cards??[]).some(x=>x.power==='not-over')?120:0;
  expect(body.played??900).toBeLessThanOrEqual(960+more);expect(body.chunks).toHaveLength(15);expect(JSON.stringify(body.players).length).toBeLessThan(16000);
  const tl=timeline(header,chunks),score=c.compact.score as [number,number],lines=readPlayerStats(body.players)!;
  expect(lines.length).toBeGreaterThanOrEqual(10);expect(lines.some(l=>typeof l.mk==='number')).toBe(true);
  for(const l of lines)expect(l.m!).toBeLessThanOrEqual((body.played??900)+1);
  // he who never gets tired has no entry: nothing to rest from
  const tireless=input.sides.flatMap(s=>s.players).filter(p=>p.star==='t11').map(p=>p.id);
  if(input.fitness){expect(c.energy!.length).toBeGreaterThan(5);for(const e of c.energy!)expect(tireless).not.toContain(e.id);}
  if(input.bookings)expect(Array.isArray(body.bookings)).toBe(true);
  // the marks, the lines, the report, the discs
  expect(replayMarks(header as never,tl.events,lines,score)!.ratings.size).toBeGreaterThanOrEqual(10);void rolesFromLines(header as never,lines);
  const inc=buildIncidents({header:tl.header,events:tl.events,frames:tl.frames,ideas:[]}),said=boardLines(inc,input.match,tl.header);
  expect(said.length).toBeGreaterThan(10);for(const l of said)expect(l.text).not.toMatch(/undefined|NaN|\{\w+\}/);
  const report=matchReport(inc,input.match,tl.header,[5,5]);expect(report.headline).toBeTruthy();expect(JSON.stringify(report)).not.toMatch(/undefined|NaN|\{\w+\}/);
  const clk=matchClock(tl.header,tl.events);for(const l of said)expect(shownClock(l.at/1000,clk)).toMatch(/^\d+:\d\d( \+\d:\d\d)?$/);
  // good chances: hidden in a match with a card (and in a mode), as in friendlies; nowhere a wrong number instead
  const chances=matchChances(tl.events,tl.header,c.engineBuild);
  if(input.cards?.length||header.mode)expect(chances).toBe(null);
  const own=buildReport({header:tl.header,frames:tl.frames,events:tl.events,side:0,markers:[],names:[],snapshot:null,build:c.engineBuild});
  expect(own.chances).toEqual(chances);expect(own.goals).toHaveLength(score[0]+score[1]);
  if(input.bookings)expect(bookingMoments(tl.header,tl.frames,tl.events)).toBeTruthy();
  expect(()=>{injuryMoments(tl.frames,tl.events);stateSpans(tl.events);}).not.toThrow();expect(halfTimeScore(tl.events,tl.frames)).toHaveLength(2);
  // a goal on somebody's wall or card: every one can be cut, those past fifteen minutes too
  const goals=goalTimes(chunks);expect(goals).toHaveLength(score[0]+score[1]);
  for(const t of goals){const cut=cutGoal(tl.header,chunks,t);expect(cut,`goal at ${t}`).toBeTruthy();expect(cut).not.toBe('need');}
  for(const g of tl.events.filter(e=>e.k==='goal'))expect(creditGoal(g,tl.events.filter(e=>e.t<g.t),tl.header)).toBeTruthy();
  // what each match was, for whoever reads the run
  console.log(`MATCH ${n} ${k.kind} ${k.what}: ${score.join('-')}, ${body.played??900} s, cards ${JSON.stringify(chunks.at(-1)!.cards?.map(x=>[x.power,x.status,x.from,x.until])??[])}, yellows ${body.bookings?.length??'-'}, injuries ${body.injuries?.length??0}, energies ${c.energy?.length??'-'}, goals past 15:00 ${goals.filter(t=>t>900000).length}`);
 },180_000);
});
