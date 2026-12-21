/** (lane-read study, 20 Dec 2026, lab only) A read-only window on the man on the ball's priced risks and what became
 * of them: the kick as it is struck (the option, its decision-time read, the plan re-read at the strike), each decision
 * he commits to, and each tick's ball and hunters while a kick is out. Unset (every match the app plays) it is null and
 * nothing here runs. Set, the callbacks are handed live engine objects and must only read them: they draw no random
 * number and write nothing, so a match with the probe set is the same match, frame for frame (the study's parity rows). */
import type {Vec,MovingBall} from './movement.js';
import type {PracticePlayer,Option} from './practice.js';
import type {GroundPass} from './practice-passing.js';
import type {LoftPass} from './practice-loft.js';

export interface LaneKick {time:number;p:PracticePlayer;o:Option;target:PracticePlayer|null;ground?:GroundPass;loft?:LoftPass;throwing:boolean;
 restart?:string;firstTime:boolean;aerial?:string;shot:boolean;clear:boolean;players:readonly PracticePlayer[];ball:MovingBall;from:Vec;
 marks:ReadonlyMap<string,string>}
export interface LaneChoice {time:number;p:PracticePlayer;option:Option;players:readonly PracticePlayer[];restart:boolean}
export interface LaneTick {time:number;ball:MovingBall;lastTouch:string;releaseAt:number;releaseBy:string;restart:boolean;hunters:readonly string[];
 meetings:Readonly<Record<string,Vec>>;players:readonly PracticePlayer[];
 /** (follow-up: losing it right after receiving) the man on the ball's state this tick: when he next looks, the kick he is
  * setting (and when it is due), a carry or a take-on under way, a first touch still to settle, and the reception plan
  * read in flight (the receiver, the option, first time or not, the room he read). */
 nextThink:number;prepared:{kind:string;at:number;target?:string;hurried?:boolean}|null;carrying:boolean;feinting:boolean;firstTouch:boolean;
 plan:{receiver:string;release:number;kind:string;target?:string;first:boolean;room:number;since:number}|null;
 /** (the corner deadlock) what drives the man on the ball's feet this tick: the carry's aim, the first touch's aim while one
  * is still to settle, and his touch control (when his next touch may come, the foot set to play it, its intent, touches) */
 control?:{carry:Vec;firstTouchAim:Vec|null;readyAt:number;active:string|null;intent:string;contacts:number;precise:boolean}|null}
export interface LaneProbe {kick?:(k:LaneKick)=>void;choose?:(c:LaneChoice)=>void;tick?:(t:LaneTick)=>void}
export let LANE_PROBE:LaneProbe|null=null;
export function setLaneProbe(p:LaneProbe|null){LANE_PROBE=p;}
