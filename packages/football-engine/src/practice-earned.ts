import type {Role,Side,Skills,Team} from './model.js';

/**
 * Earned traits (31 Dec 2026). Only numbers here (e1 to e10, each at a strength of 1 to 3): this file reaches every browser, so what
 * they are called and who has one stay out of it, comments included.
 *
 * An earned trait makes the man himself better and nobody else worse: points on his own skills, his own legs quicker, his own breath
 * longer. A man may have several, and a star (practice-star.ts) may have some beside his own.
 *
 * Two sorts:
 *  - ALWAYS (e3, e4, e7): points on his skills from before kick-off, in the squad the match is made from (`withAlways`, index.ts), so
 *    everything that reads a skill reads the same number;
 *  - FOR A WHILE (the others): a state (practice-states.ts) that begins and ends with what happens in the match (`Earned.due`), each a
 *    `state` event at its own second.
 *
 * Opt-in: the match input's `earned` key, matches only. Absent, none of this runs and the match is byte-identical. No random numbers.
 *
 * No imports but types and nothing of a browser: pages use the same functions (lib/ballers/earned.ts), so they show what is played.
 */
export type EarnedId='e1'|'e2'|'e3'|'e4'|'e5'|'e6'|'e7'|'e8'|'e9'|'e10';
export type Strength=1|2|3;
export const EARNED:readonly EarnedId[]=['e1','e2','e3','e4','e5','e6','e7','e8','e9','e10'];
/** Points he always has. */
export const ALWAYS:ReadonlySet<EarnedId>=new Set<EarnedId>(['e3','e4','e7']);
export interface EarnedTrait {id:EarnedId;strength:Strength}
export interface EarnedMan {side:Side;player:string;traits:EarnedTrait[]}
/** `scorer` (read by e10 only): each side's best scorers by id, best first, in the squad or not (hurt, sold: then never on the pitch). A
 * man with e10 waits for the first who isn't himself, so two are enough. One id alone is taken as a list of one; null, empty or absent,
 * there is nobody, and e10 never begins. */
export interface EarnedInput {men:EarnedMan[];scorer?:[Scorers,Scorers]}
export type Scorers=string|readonly string[]|null;

/** Every size, by strength (1, 2, 3). Minutes are match minutes. */
export const E={
 /** from the bench, to the end: doesn't tire, quicker, better on the ball */
 e1:{faster:[1,1.05,1.1],control:[0,0,2]},
 /** the last minutes: quicker, doesn't tire */
 e2:{minutes:[3,5,7],faster:1.25},
 e3:{reading:[2,3,4],passing:[1,2,3]},
 e4:{defending:[2,3,4]},
 /** a keeper, for minutes after a goal against: reacts `react` s sooner, reaches `reach` m further, throws himself `dive` times as hard */
 e5:{minutes:[2,3,4],react:.06,reach:.3,dive:1.3},
 /** a starter, the first minutes: his push off the mark (his top speed is his own), doesn't tire */
 e6:{minutes:[3,4,5],quicker:1.25},
 e7:{points:[2,3,4]},
 /** behind, until level: also quicker, and doesn't tire */
 e8:{points:[1,2,3],faster:1.1},
 /** two behind, until level: the same */
 e9:{points:[2,3,4],faster:1.1},
 /** his side's best scorer besides himself isn't on the pitch */
 e10:{points:[2,4,6]},
};

// ---- the points --------------------------------------------------------------------------------------------------------
type Skill=keyof Skills;
/** A position's skills in order: the first four are the ones that matter most there. */
export const SKILL_ORDER:Record<Role,readonly Skill[]>={
 CB:['defending','aerial','strength','reading','pace','passing','stamina','control','setPieces','finishing'],
 FB:['defending','pace','stamina','passing','reading','control','strength','aerial','setPieces','finishing'],
 DM:['defending','reading','passing','control','strength','stamina','aerial','pace','setPieces','finishing'],
 CM:['passing','reading','control','stamina','defending','pace','strength','finishing','setPieces','aerial'],
 AM:['passing','control','finishing','reading','pace','stamina','setPieces','strength','defending','aerial'],
 W:['pace','control','finishing','passing','stamina','reading','strength','defending','setPieces','aerial'],
 GK:['keeping','reading','aerial','passing','pace','strength','control','stamina','defending','setPieces','finishing'],
 ST:['finishing','control','pace','strength','aerial','reading','stamina','passing','setPieces','defending'],
};
/** Full: no point goes past it. */
export const FULL=10;
/** Puts `points` into the skills in order, each until it is full; returns what found no room. */
function pour(s:Skills,order:readonly Skill[],points:number):number{
 for(const k of order){if(points<=0)break;const fit=Math.min(points,Math.max(0,FULL-s[k]));s[k]+=fit;points-=fit;}
 return Math.max(0,points);
}
/** The two weakest of a position's first four that can take `points` whole. One already at 9 or more, or that would pass 10, gives way
 * to the next in his order. Fewer than two only when nearly everything is full. */
export function weakestTwo(skills:Readonly<Skills>,position:Role,points:number):Skill[]{
 const order=SKILL_ORDER[position],takes=(k:Skill)=>skills[k]<9&&skills[k]+points<=FULL;
 const out=order.slice(0,4).filter(takes).sort((a,b)=>skills[a]-skills[b]).slice(0,2);
 for(const k of order.slice(4))if(out.length<2&&takes(k))out.push(k);
 return out;
}
/** One trait's points on top of `s`, in place. */
function add(s:Skills,position:Role,{id,strength}:EarnedTrait):void{
 const n=strength-1,order=SKILL_ORDER[position];
 switch(id){
  case 'e1':pour(s,['control',...order],E.e1.control[n]);break;
  case 'e3':{const over=pour(s,['reading'],E.e3.reading[n])+pour(s,['passing'],E.e3.passing[n]);pour(s,['control',...order],over);break;}
  case 'e4':pour(s,['defending','strength','aerial',...order],E.e4.defending[n]);break;
  case 'e8':{const over=pour(s,['strength'],E.e8.points[n])+pour(s,['defending'],E.e8.points[n]);pour(s,['aerial','stamina',...order],over);break;}
  case 'e7':case 'e9':{const p=E[id].points[n],two=weakestTwo(s,position,p);for(const k of two)s[k]+=p;pour(s,order,p*(2-two.length));break;}
  case 'e10':{
   let left=E.e10.points[n];
   while(left>0){
    const k=(['finishing','control','pace'] as const).reduce((a,b)=>s[b]<s[a]?b:a),fit=Math.min(1,left,FULL-s[k]);
    if(fit<=0)break;s[k]+=fit;left-=fit;
   }
   pour(s,order,left);break;
  }
 }
}
/** His skills with these traits' points, a new object: always in the traits' own order (e1 first), each on top of the ones before, so
 * the same traits give the same numbers however they are listed. A trait without points changes nothing. */
export function withPoints(skills:Readonly<Skills>,position:Role,traits:readonly EarnedTrait[]):Skills{
 const s={...skills},at=position in SKILL_ORDER?position:'CM';
 for(const t of [...traits].sort((a,b)=>EARNED.indexOf(a.id)-EARNED.indexOf(b.id)))add(s,at,t);
 return s;
}
/** The skills he plays with from kick-off: his own and the points he always has. */
export const alwaysSkills=(skills:Readonly<Skills>,position:Role,traits:readonly EarnedTrait[]):Skills=>withPoints(skills,position,traits.filter(t=>ALWAYS.has(t.id)));
/** The skills he has while one of the others holds, beside the points he always has (what a note beside a skill says). */
export const whileSkills=(skills:Readonly<Skills>,position:Role,traits:readonly EarnedTrait[],id:EarnedId):Skills=>withPoints(alwaysSkills(skills,position,traits),position,traits.filter(t=>t.id===id&&!ALWAYS.has(t.id)));

/** Two squads with the points their men always have (index.ts, before anything reads a skill). Nobody has any: the same teams. */
export function withAlways(teams:[Team,Team],input:EarnedInput):[Team,Team]{
 return teams.map((team,side)=>{
  const his=new Map(input.men.filter(m=>m.side===side&&m.traits.some(t=>ALWAYS.has(t.id))).map(m=>[m.player,m.traits]));
  return his.size?{...team,squad:team.squad.map(p=>his.has(p.id)?{...p,skills:alwaysSkills(p.skills,p.roles[0],his.get(p.id)!)}:p)}:team;
 }) as [Team,Team];
}

// ---- his legs, his hands, his breath ---------------------------------------------------------------------------------------
/** A keeper's quicker hands (practice-star.ts keeperGift). */
export interface Gift {react:number;reach:number;dive:number}
/** How many times as quick a trait makes him while it holds, top speed and push off the mark (1: it doesn't). */
export const fasterOf=(id:EarnedId,strength:Strength):number=>id==='e1'?E.e1.faster[strength-1]:id==='e2'||id==='e8'||id==='e9'?E[id].faster:1;
/** He doesn't tire while one of these holds. */
export const TIRELESS:ReadonlySet<EarnedId>=new Set<EarnedId>(['e1','e2','e6','e8','e9']);
/** What the traits holding now do beside points. Of two that quicken his legs the stronger counts. */
export function earnedBody(traits:readonly EarnedTrait[]):{top:number;acceleration:number;tireless:boolean;gift?:Gift}{
 const out:{top:number;acceleration:number;tireless:boolean;gift?:Gift}={top:1,acceleration:1,tireless:false};
 for(const {id,strength} of traits){
  const f=fasterOf(id,strength);
  out.top=Math.max(out.top,f);out.acceleration=Math.max(out.acceleration,id==='e6'?E.e6.quicker:f);
  if(TIRELESS.has(id))out.tireless=true;
  if(id==='e5')out.gift={react:E.e5.react,reach:E.e5.reach,dive:E.e5.dive};
 }
 return out;
}

// ---- the input -----------------------------------------------------------------------------------------------------------
const ID=/^[A-Za-z0-9_.:@+-]{1,64}$/;
/** Throws on an invalid value; returns a normalized deep copy. */
export function validateEarned(value:unknown,fixture:{teams:readonly Pick<Team,'squad'>[]}):EarnedInput{
 const v=value as EarnedInput;
 if(!v||typeof v!=='object'||Array.isArray(v)||!Array.isArray(v.men)||v.men.length>40)throw Error('earned must be {men: [...]}.');
 const seen=new Set<string>();
 const men=v.men.map((m):EarnedMan=>{
  if(!m||m.side!==0&&m.side!==1||typeof m.player!=='string'||!ID.test(m.player))throw Error('An earned trait needs a side and a player.');
  if(!fixture.teams[m.side].squad.some(p=>p.id===m.player))throw Error('A man with an earned trait must be in his squad.');
  const key=`${m.side}:${m.player}`;if(seen.has(key))throw Error('One list of earned traits a man.');seen.add(key);
  if(!Array.isArray(m.traits)||!m.traits.length)throw Error('A man in the list needs a trait.');
  const his=new Set<string>();
  const traits=m.traits.map((t):EarnedTrait=>{
   if(!t||!EARNED.includes(t.id))throw Error('Unknown earned trait.');
   if(t.strength!==1&&t.strength!==2&&t.strength!==3)throw Error('An earned trait has a strength of 1, 2 or 3.');
   if(his.has(t.id))throw Error('A man has an earned trait once.');his.add(t.id);
   return {id:t.id,strength:t.strength};
  }).sort((a,b)=>EARNED.indexOf(a.id)-EARNED.indexOf(b.id));
  return {side:m.side,player:m.player,traits};
 });
 if(v.scorer===undefined)return {men};
 const list=(s:unknown):string[]|null=>{
  if(s===null)return null;const l=typeof s==='string'?[s]:s;
  if(!Array.isArray(l)||l.length>10||!l.every(x=>typeof x==='string'&&ID.test(x)))throw Error('earned.scorer must name each side\'s best scorers, best first, or null.');
  return l.length?[...l]:null;
 };
 if(!Array.isArray(v.scorer)||v.scorer.length!==2)throw Error('earned.scorer must name each side\'s best scorers, or null.');
 return {men,scorer:[list(v.scorer[0]),list(v.scorer[1])]};
}

// ---- when they hold -----------------------------------------------------------------------------------------------------------
interface OnPitch {id:string;side:Side;role:Role}
/** The traits of one match that come and go, by the engine's player id. */
export class Earned {
 private readonly by=new Map<string,EarnedTrait[]>();
 private readonly started=new Set<string>();
 /** The man each one with e10 waits for: his side's best scorer besides himself. */
 private readonly waits=new Map<string,string>();
 private readonly was:[number,number]=[0,0];
 /** Two behind, and not level since. */
 private readonly deep:[boolean,boolean]=[false,false];
 /** The last goal against: when, and who kept goal. */
 private readonly against:[{at:number;keeper:string}|null,{at:number;keeper:string}|null]=[null,null];
 constructor(input:EarnedInput,teams:readonly Pick<Team,'lineup'>[],private readonly duration:number){
  for(const m of input.men){const his=m.traits.filter(t=>!ALWAYS.has(t.id));if(his.length)this.by.set(`${m.side}:${m.player}`,his);}
  teams.forEach((t,side)=>t.lineup.forEach(id=>this.started.add(`${side}:${id}`)));
  for(const m of input.men)if(m.traits.some(t=>t.id==='e10')){const s=input.scorer?.[m.side]??[],who=(typeof s==='string'?[s]:s).find(x=>x!==m.player);if(who!==undefined)this.waits.set(`${m.side}:${m.player}`,`${m.side}:${who}`);}
 }
 get any():boolean{return this.by.size>0;}
 of(id:string):readonly EarnedTrait[]|undefined{return this.by.get(id);}
 /** Once a tick, before `holds` is asked: what the score has done. */
 see(players:readonly OnPitch[],time:number,score:readonly [number,number]):void{
  for(const side of [0,1] as const){
   const other=side===0?1:0,behind=score[other]-score[side];
   if(behind>=2)this.deep[side]=true;else if(behind<=0)this.deep[side]=false;
   if(score[other]>this.was[other]){const k=players.find(p=>p.side===side&&p.role==='GK');this.against[side]=k?{at:time,keeper:k.id}:null;}
  }
  this.was[0]=score[0];this.was[1]=score[1];
 }
 /** Does it hold for this man, on the pitch now? `time`: since kick-off; `shown`: the match clock. */
 holds(p:OnPitch,{id,strength}:EarnedTrait,players:readonly OnPitch[],time:number,shown:number,score:readonly [number,number]):boolean{
  const n=strength-1;
  switch(id){
   case 'e1':return !this.started.has(p.id);
   case 'e2':return shown>=this.duration-60*E.e2.minutes[n]-1e-9;
   case 'e5':{const g=this.against[p.side];return p.role==='GK'&&g!==null&&g.keeper===p.id&&time<g.at+60*E.e5.minutes[n]-1e-9;}
   case 'e6':return this.started.has(p.id)&&shown<60*E.e6.minutes[n]-1e-9;
   case 'e8':return score[p.side]<score[p.side===0?1:0];
   case 'e9':return this.deep[p.side];
   case 'e10':{const s=this.waits.get(p.id);return s!==undefined&&!players.some(q=>q.id===s);}
   default:return false;
  }
 }
}

/** (measurement only, never in a match the app plays) other sizes for one match; returns what puts them back. */
export function setEarnedLab(o:Partial<Record<EarnedId,Record<string,number|number[]>>>):()=>void{
 const all=E as unknown as Record<string,Record<string,number|number[]>>,was=Object.entries(all).map(([k,v])=>[k,{...v}] as const);
 for(const [k,v] of Object.entries(o)){for(const f of Object.keys(v))if(!(f in all[k]))throw Error(`${k}.${f}`);Object.assign(all[k],v);}
 return ()=>{for(const [k,v] of was)Object.assign(all[k],v);};
}
