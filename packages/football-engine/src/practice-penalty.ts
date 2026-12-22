import {L,GH,SPOT} from './pitch.js';
import {clamp} from './model.js';
import type {Side} from './model.js';
import {composure,daring} from './practice-perception.js';
import type {Reader} from './practice-perception.js';
import {keeperEdge} from './practice-football.js';
import type {KeeperEdge} from './practice-football.js';
import {WORLD} from './world.js';

/** The penalty kick (22 Dec 2026, evidence/2026-12-22-penalties). A duel of two choices, then a ball and a body:
 *  1. the taker picks a place (planPenalty): a side, now and then the middle, and how near the post he dares go, by how
 *     true he knows his own kick to be;
 *  2. the keeper commits (readPenalty): just before the strike he goes one way or the other on what he makes of the
 *     run-up, or stays up when he makes nothing of it;
 *  3. the strike errs by the taker's technique and nerve (practice-football strikeShot, `deviation` from here), and the
 *     keeper's body and hands go where he sent them (practice.ts, penaltyEdge). Nothing here says goal or save.
 * Before, the keeper stood set and reacted to the ball: his full edge for a set keeper (EDGE_SET, 13 Oct) with no side to
 * choose, against a kick always aimed 1.78 m from the middle. 17% of real league pairings scored.
 *
 * Pure: everything random comes from the caller's `random`, so any kick (a match penalty; a shootout's) can use it, and a
 * match without a penalty draws nothing. All lengths are metres, times seconds, skills 0-10. */
const C=WORLD.selection.penalty,E=WORLD.error.penalty,K=WORLD.keeper.penalty;
/** How long before the strike a committed keeper pushes off; after it, when he lands, his grip then, and his dive's end (s). */
export const PENALTY_LEAD=K.LEAD.v,PENALTY_DIVE_FOR=K.DIVE_FOR.v,PENALTY_LAND=K.LAND.v,PENALTY_LAND_GRIP=K.LAND_GRIP.v;

export interface PenaltyTaker extends Reader {side:Side;energy:number;skills:{finishing:number;setPieces:number;control:number;reading:number}}
export interface PenaltyKeeper extends Reader {side:Side;skills:{keeping:number;reading:number}}
/** `aim`: his spot on the goal line; `deviation`: his striking error (rad, standard deviation). */
export interface PenaltyPlan {aim:{x:number;y:number};deviation:number}
/** -1 and 1: the keeper goes to that side (the sign of y); 0: he stays up and plays the ball. */
export type PenaltyDive=-1|0|1;

const gaussian=(random:()=>number)=>Math.sqrt(-2*Math.log(Math.max(1e-9,random())))*Math.cos(2*Math.PI*random());
/** His technique from the spot, 0..1: finishing and set pieces most, control a little. */
export const penaltyTechnique=(p:PenaltyTaker):number=>clamp((p.skills.finishing*E.finishing.v+p.skills.setPieces*E.setPieces.v+p.skills.control*E.control.v)/10,0,1);
/** His striking error (rad): technique, nerve (a man who keeps his head errs less) and tired legs. */
export const penaltyDeviation=(p:PenaltyTaker):number=>Math.max(E.min.v,E.base.v+(1-penaltyTechnique(p))*E.technique.v+(WORLD.skills.traits.composureTypical.v-composure(p))*E.nerve.v+(1-p.energy/100)*E.tired.v);

/** Where he means to put it. He leaves himself a margin inside the post of MARGIN_MIN to MARGIN_MAX times his own usual
 * miss: a true striker goes for the corner, a poor one plays it safer, and either can be greedy or careful today. */
export function planPenalty(p:PenaltyTaker,random:()=>number):PenaltyPlan{
 const deviation=penaltyDeviation(p),middle=random(),side=random()<.5?-1:1,margin=random();
 const x=p.side===0?L:0;
 if(middle<C.MIDDLE.v+C.MIDDLE_DARING.v*Math.max(0,daring(p)))return {aim:{x,y:side*C.MIDDLE_WIDE.v*margin},deviation};
 const usualMiss=deviation*Math.hypot(SPOT,GH);
 return {aim:{x,y:side*Math.max(C.NEAREST.v,GH-usualMiss*(C.MARGIN_MIN.v+(C.MARGIN_MAX.v-C.MARGIN_MIN.v)*margin))},deviation};
}

/** Which way the keeper goes. The run-up tells him a little (`tell`: his reading and keeping against how well the taker
 * hides it, his set pieces and composure), mostly it is a guess; when it points nowhere he stays up. */
export function readPenalty(k:PenaltyKeeper,p:PenaltyTaker,plan:PenaltyPlan,random:()=>number):PenaltyDive{
 const eye=(k.skills.reading+k.skills.keeping)/20,hide=(p.skills.setPieces/10+composure(p))/2;
 const tell=clamp(K.TELL.v+K.TELL_EYE.v*eye-K.TELL_HIDE.v*hide,0,K.TELL_MAX.v);
 const hunch=clamp(plan.aim.y/GH,-1,1)*tell+gaussian(random);
 return Math.abs(hunch)<K.STAY.v?0:hunch<0?-1:1;
}

/** What his hands can do about this ball (practice-football keeperReach). He has gone, so he is never "set" (EDGE_SET is
 * for a man who waits): the way he went, his ordinary reach; behind him (`crossing`, where the ball crosses his line, on
 * the other side of his body, `at`), only his trailing legs. */
export function penaltyEdge(k:PenaltyKeeper,dive:PenaltyDive,at:number,crossing:number):KeeperEdge{
 if(dive&&(crossing-at)*dive<0)return {reactionCut:-1,reachAdd:K.TRAILING.v-WORLD.keeper.reach.base.v};
 const ordinary=keeperEdge(0,0,k.skills.keeping);
 return dive?{reactionCut:ordinary.reactionCut,reachAdd:K.HANDS.v+(k.skills.keeping-K.HANDS_TYPICAL.v)*K.HANDS_PER.v}:ordinary;
}
