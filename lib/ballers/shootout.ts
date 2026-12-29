// The penalty shootout as the screens read it (engine: packages/football-engine/src/practice-shootout.ts; design and the stored
// shape: deliverables/ballers-penalty-shootout/DESIGN.md, CONTRACT.md). Pure. Every answer is about one moment (ms of the match's
// clock, past the whistle), so nothing is ever said before it has happened on screen.
import type {ReplayEvent,ShootoutTimeline} from './replay';

/** Kicks a side has before sudden death. */
export const KICKS=5;
/** How long the commentator's word on a kick holds the line into the next man's walk (ms). */
const SAID_MS=1200;

/** The man whose kick it is: from his first step off halfway until his kick is over. */
export interface ShootoutUp {a:number;s:0|1;/** the side that wins if it goes in; if it doesn't */win?:0|1;lose?:0|1}
export interface ShootoutNow {
 /** Each side's kicks so far, in or not, in order. */ rows:[boolean[],boolean[]];
 score:[number,number];
 /** Circles a side's row has: five, then one more for each round of sudden death as it starts. */ slots:number;
 up:ShootoutUp|null;
 /** The commentator's newest line, while it holds the line under the pitch. */ said:string|null;
 /** Who has won, from the kick that settled it. */ winner:0|1|null;
}
/** The shootout at `t` (ms), or null before it starts (or in a match without one). */
export function shootoutNow(sh:Pick<ShootoutTimeline,'from'|'events'>|null|undefined,t:number):ShootoutNow|null{
 if(!sh||t<=sh.from)return null;
 const rows:[boolean[],boolean[]]=[[],[]];let up:ShootoutUp|null=null,said:ReplayEvent|null=null,winner:0|1|null=null,upAt=0;
 for(const e of sh.events){
  if(e.t>t)break;
  if(e.k==='penaltyUp'&&e.a!==undefined&&e.s!==undefined){up={a:e.a,s:e.s,...(e.pk?.w!==undefined?{win:e.pk.w}:{}),...(e.pk?.l!==undefined?{lose:e.pk.l}:{})};upAt=e.t;}
  else if(e.k==='penaltyKick'&&e.s!==undefined){rows[e.s].push(e.pk?.r==='goal');up=null;}
  if(e.k==='shootoutEnd'&&e.s!==undefined)winner=e.s;
  if(e.x)said=e;
 }
 const n=Math.max(rows[0].length,rows[1].length,up?rows[up.s].length+1:0);
 return {rows,score:[rows[0].filter(Boolean).length,rows[1].filter(Boolean).length],slots:Math.max(KICKS,n),up,winner,
  said:said&&(!up||said.t>=upAt||t<upAt+SAID_MS)?said.x:null};
}
/** "4–2 on penalties", the home side first, as in every score. */
export const penaltiesWord=(score:readonly [number,number])=>`${score[0]}–${score[1]} on penalties`;
/** What a kick can settle, in words: "Score and Umanoeasy win"; null when it settles nothing. */
export const stakeWords=(up:ShootoutUp,names:readonly [string,string]):string|null=>up.win!==undefined?`Score and ${names[up.win]} win`:up.lose!==undefined?`Miss and ${names[up.lose]} win`:null;
/** The kicks scored, home first, once the shootout is over and all of it is held; null before, and for a match without one. */
export const pensScore=(tl:{shootout?:ShootoutTimeline}):[number,number]|null=>tl.shootout&&!tl.shootout.open?shootoutNow(tl.shootout,Infinity)?.score??null:null;
