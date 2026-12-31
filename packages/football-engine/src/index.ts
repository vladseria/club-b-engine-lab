export type {StandingInstruction,StandingNote} from './practice-standing.js';
export {teamApproaches,validateApproach,validateEntryTactics} from './team-approach.js';
export type {ApproachSettings} from './team-approach.js';
/** The same input contract is used in browser workers and background match jobs. */
import {simulatePractice, PRACTICE_VERSION} from './practice.js';
import type {PracticeResult} from './practice.js';
import type {Fixture} from './model.js';
import type {PlaybookConfig, TrainingSetup} from './practice-playbook.js';
import type {CoachingIntent} from './practice-coaching.js';
import {ENGINE_BUILD} from './build-info.js';
import {validateSubstitutionOrders} from './practice-substitutions.js';
import {validateEntryTactics} from './team-approach.js';
import type {SubstitutionOrder} from './practice-substitutions.js';
import {validateTacticsSwitches} from './practice-switch.js';
import type {TacticsSwitch} from './practice-switch.js';
import {validateInjuries} from './practice-injuries.js';
import type {InjuryInput} from './practice-injuries.js';
import {validateBookings} from './practice-bookings.js';
import type {BookingInput} from './practice-bookings.js';
import {validateStars} from './practice-star.js';
import {validateEarned,withAlways} from './practice-earned.js';
import type {EarnedInput} from './practice-earned.js';
import type {StarInput} from './practice-star.js';
import {validateShootout,shootoutAfter} from './practice-shootout.js';
import type {ShootoutInput,ShootoutResult} from './practice-shootout.js';
import {validateCards} from './practice-cards.js';
import type {CardInput} from './practice-cards.js';
import {validateHeadcount} from './practice-headcount.js';
import type {HeadcountInput} from './practice-headcount.js';
import {validateMode} from './practice-modes.js';
import {validateGlass,validateSight} from './practice-walls.js';
import type {GlassInput,SightInput} from './practice-walls.js';
import type {MatchMode} from './practice-modes.js';
export {ENGINE_BUILD};
export const ENGINE_VERSION = PRACTICE_VERSION;
export const INPUT_SCHEMA_VERSION = 1 as const;
export type {Fixture, Team, Player, Skills, Traits, Tactics} from './model.js';
export type {PracticeResult as SimulationResult} from './practice.js';
export type {CoachingIntent} from './practice-coaching.js';
export type {PlaybookConfig, PlaybookPlan, TrainingSetup, LessonSpec} from './practice-playbook.js';
export {samplePractice, practicePlayers, previewTrainingLesson} from './practice.js';
export {createTrainingSetup, createRestartSetup, validatePlans, validateTrainingSetup, playbookProgress} from './practice-playbook.js';
export {sceneBall, sceneMatches, sceneZoneOf, placeRoutine} from './practice-routine.js';
export type {LessonScene, SceneRestart, SceneSpot, SceneZone} from './practice-lesson.js';
export {defensiveApproaches,withDefensiveApproach} from './defensive-approaches.js';
export type {DefensiveApproach} from './defensive-approaches.js';
export {validateSubstitutionOrders,MAX_TRIGGERED_SUBSTITUTIONS} from './practice-substitutions.js';
export {LAST_ATTACK_MAX} from './practice-match.js';
export type {SubstitutionOrder,SubstitutionTrigger,SubstitutionNote,SubstitutionRecord} from './practice-substitutions.js';
export {validateTacticsSwitches,MAX_TACTICS_SWITCHES} from './practice-switch.js';
export type {TacticsSwitch,SwitchTrigger,SwitchNote,SwitchRecord} from './practice-switch.js';
export {validateInjuries,injuryReplacement,SEVERITY as INJURY_SEVERITY} from './practice-injuries.js';
export type {InjuryInput,InjuryRecord,InjuryCause,InjuryMark} from './practice-injuries.js';
export {validateBookings,bookingReasons,HARD_SPEED,BREAK as BOOKING_BREAK} from './practice-bookings.js';
export type {BookingInput,BookingRecord,BookingReason,BookingMark,FoulFacts} from './practice-bookings.js';
export {validateShootout,shootoutWinner,shootoutStake,SHOOTOUT_KICKS} from './practice-shootout.js';
export type {ShootoutInput,ShootoutResult,ShootoutKick,ShootoutEvent,ShootoutFrame,KickResult,Stake} from './practice-shootout.js';
export {validateStars,setTraitLab,TRAITS as STAR_TRAITS} from './practice-star.js';
export type {StarInput,StarRecord,TraitId as StarTraitId} from './practice-star.js';
export {validateEarned,setEarnedLab,EARNED} from './practice-earned.js';
export type {EarnedInput,EarnedMan,EarnedTrait,EarnedId,Strength as EarnedStrength} from './practice-earned.js';
export {BLUE_SECONDS,BLUE_FLOOR} from './practice-blue.js';
export type {BlueRecord,BlueMark} from './practice-blue.js';
export {STATE_EFFECTS,INJURED_FORM,INJURED_SKILLS,INJURED_HABITS,ALL_TEN,SHAKEN_FORM} from './practice-states.js';
export type {StateId,StateRecord,StateMark,StateEffect,Form} from './practice-states.js';
export {validateCards,POWERS,MAX_CARDS,CARD_NAMES,TROJAN_AFTER,GHOST_DOWN,SHAKEN_SECONDS} from './practice-cards.js';
export type {CardInput,CardRecord,CardMark,CardMomentKind,CardMomentMark,CardScore,CardMoment,CardMen,PowerId,Power,SplitRecord} from './practice-cards.js';
export {validateHeadcount,EXTRA_SLOTS,HEADCOUNT_MAX} from './practice-headcount.js';
export type {HeadcountInput,HeadcountRecord,HeadcountMark} from './practice-headcount.js';
export {validateMode,MATCH_MODES} from './practice-modes.js';
export type {MatchMode,ModeRecord} from './practice-modes.js';
export {validateGlass,GLASS_RANGE,validateSight,SIGHT_RANGE} from './practice-walls.js';
export type {GlassInput,SightInput} from './practice-walls.js';
export {JAR_WALLS} from './practice-walls.js';
export type {Walls} from './practice-walls.js';
export {SURVIVAL_FLOOR} from './practice-departures.js';
export type {DepartureRecord,DepartureMark,DepartureReason} from './practice-departures.js';

interface CommonInput {
 fixture: Fixture;
 durationSeconds?: number;
 record?: boolean;
 policy?: 'classic' | 'coordinated';
 substitutions?: 'none' | 'planned';
 coaching?: CoachingIntent;
 playbook?: PlaybookConfig;
 playbooks?: PlaybookConfig[];
 /** Opt-in prepared substitutions (max 3 per side); omitted or empty changes nothing. */
 substitutionOrders?: SubstitutionOrder[];
 /** Opt-in tactics switch (at most one per side, practice-switch.ts); omitted or empty changes nothing. */
 tacticsSwitches?: TacticsSwitch[];
 /** Opt-in injuries (practice-injuries.ts, Bebe's showcase; matches only). Omitted, or on: false, changes nothing. */
 injuries?: InjuryInput;
 /** Opt-in referee's bookings (practice-bookings.ts, practice-blue.ts, 22 Dec; plain matches only: no mode or headcount
  * windows; with `cards` since 29 Dec): yellow cards, and a blue for the second: `result.bookings`, `result.blues`. Omitted changes nothing. */
 bookings?: BookingInput;
 /** Opt-in star traits (practice-star.ts, 29 Dec; matches only): one thing a man can do that nobody else can. Omitted or empty
  * changes nothing. */
 stars?: StarInput[];
 /** Opt-in earned traits (practice-earned.ts, 31 Dec; matches only): what a man can do better, always or for a while, each at a strength
  * of 1 to 3. Beside `stars`, for the same man too. Omitted changes nothing. */
 earned?: EarnedInput;
 /** Opt-in penalty shootout (practice-shootout.ts, 23 Dec; plain recorded matches only: no mode, cards or headcount windows):
  * when the match is level at full time, `result.shootout`. The match itself is the same with or without it. */
 shootout?: ShootoutInput;
 /** Opt-in cards (practice-cards.ts; friendlies, 22 Dec: matches only, at most one per side, in any mode). Omitted or empty changes nothing. */
 cards?: CardInput[];
 /** Opt-in headcount windows (practice-headcount.ts, the 16 Dec trial; matches only): a side fields more or fewer men for a
  * window. Omitted or empty changes nothing. */
 headcount?: HeadcountInput[];
 /** Opt-in friendly mode (practice-modes.ts, 19 Dec): 'jar' (Inside the Jar) or 'survival'; matches only, one per
  * match, alone (no headcount, coaching or drawn plans; cards play in every mode). Omitted changes nothing. */
 mode?: MatchMode;
 /** Opt-in, with mode 'jar' only (20 Dec; the lab's arms and the dev demo): the glass's keep and slide
  * (practice-walls.ts GlassInput, each 0.3..1). Omitted: the Jar's own glass (keep 0.6, slide 0.85). */
 glass?: GlassInput;
 /** Opt-in, with mode 'jar' only (20 Dec; the lab's arms and the dev demo): how the men see glass angles, never at reading
  * `from`, every look at `to` (practice-walls.ts SightInput). Omitted: the Jar's own, reading 3 never to 8 always. */
 sight?: SightInput;
}
export interface MatchInput extends CommonInput {kind: 'match'}
export interface TrainingInput extends CommonInput {kind: 'training'; setup: TrainingSetup}
export type SimulationInput = MatchInput | TrainingInput;
export type NormalizedInput = SimulationInput & Required<Pick<CommonInput, 'durationSeconds' | 'record' | 'policy' | 'substitutions'>>;
export interface SimulationRequest {schemaVersion: 1; engineBuild: string; input: NormalizedInput}
export interface SimulationRun {schemaVersion: 1; engineBuild: string; engineVersion: string; input: NormalizedInput; result: PracticeResult&{/** (practice-shootout.ts) present only when the input asked for one and the match was level at full time. */shootout?: ShootoutResult}}
export type Progress = (elapsedSeconds: number) => void;

/** Snapshot roster, tactics, emphasis and seed; no clock, storage or UI state. */
export function createSimulationRequest(input: SimulationInput): SimulationRequest {
 if(!input || !['match', 'training'].includes(input.kind))throw Error('Choose match or training.');
 if(!input.fixture || !Number.isInteger(input.fixture.seed) || input.fixture.seed<0 || input.fixture.seed>0xffffffff)throw Error('A fixture with an explicit seed is required.');
 for(const team of input.fixture.teams)if(team.tactics.marking!==undefined&&!['balanced','zonal','tight'].includes(team.tactics.marking))throw Error('Unknown marking style.');
 for(const team of input.fixture.teams)if(team.tactics.transition!==undefined&&!['balanced','secure','counter'].includes(team.tactics.transition))throw Error('Unknown transition approach.');
 validateEntryTactics(input.fixture.teams);
 const durationSeconds=input.durationSeconds??(input.kind==='match'?900:20);
 if(!Number.isFinite(durationSeconds)||durationSeconds<10||durationSeconds>5400)throw Error('Duration must be between 10 and 5400 seconds.');
 if(input.record!==undefined&&typeof input.record!=='boolean')throw Error('record must be a boolean.');
 if(input.policy!==undefined&&!['classic','coordinated'].includes(input.policy))throw Error('Unknown decision policy.');
 if(input.substitutions!==undefined&&!['none','planned'].includes(input.substitutions))throw Error('Unknown substitutions setting.');
 if(input.playbook&&input.playbooks)throw Error('Choose playbook or playbooks.');
 if(input.playbooks&&(!Array.isArray(input.playbooks)||input.playbooks.length>2||new Set(input.playbooks.map(p=>p.side)).size!==input.playbooks.length))throw Error('One playbook per side.');
 if(input.coaching&&(input.playbook||input.playbooks?.length))throw Error('Choose a coaching intention or a lesson playbook.');
 if(input.kind==='training'&&!input.setup)throw Error('Training needs an explicit setup.');
 if(input.kind==='match'&&('setup' in input||'trainingSetup' in input))throw Error('A normal match starts from kickoff, not a training setup.');
 const orders=input.substitutionOrders===undefined?[]:validateSubstitutionOrders(input.substitutionOrders,input.fixture);
 if(orders.length&&input.kind!=='match')throw Error('Substitution orders belong to matches.');
 if(orders.length&&input.coaching)throw Error('Choose a coaching intention or substitution orders.');
 if(orders.length&&input.substitutions==='planned')throw Error('Choose planned or triggered substitutions, not both.');
 const switches=input.tacticsSwitches===undefined?[]:validateTacticsSwitches(input.tacticsSwitches,input.fixture);
 if(switches.length&&input.kind!=='match')throw Error('Tactics switches belong to matches.');
 if(switches.length&&input.coaching)throw Error('Choose a coaching intention or a tactics switch.');
 if(switches.length&&input.substitutions==='planned')throw Error('Choose planned substitutions or a tactics switch.');
 if(switches.some(s=>s.slots)&&(input.playbook||input.playbooks?.length))throw Error('A switch that moves men to new slots cannot run with slot-addressed plans drawn for the old places.');
 const injuries=input.injuries===undefined?undefined:validateInjuries(input.injuries,input.fixture);
 if(injuries&&input.kind!=='match')throw Error('Injuries belong to matches.');
 const bookings=input.bookings===undefined?undefined:validateBookings(input.bookings);
 if(bookings&&(input.kind!=='match'||input.mode!==undefined))throw Error('Bookings belong to plain matches.');
 const stars=input.stars===undefined?[]:validateStars(input.stars,input.fixture);
 if(stars.length&&input.kind!=='match')throw Error('Star traits belong to matches.');
 const earned=input.earned===undefined?undefined:validateEarned(input.earned,input.fixture);
 if(earned&&input.kind!=='match')throw Error('Earned traits belong to matches.');
 const cards=input.cards===undefined?[]:validateCards(input.cards);
 if(cards.length&&input.kind!=='match')throw Error('Cards belong to matches.');
 if(cards.length&&input.coaching)throw Error('Choose a coaching intention or cards.');
 const headcount=input.headcount===undefined?[]:validateHeadcount(input.headcount,input.fixture);
 if(headcount.length&&input.kind!=='match')throw Error('Headcount windows belong to matches.');
 // slot-addressed plans and coaching name the five slots; a window adds or empties slots
 if(headcount.length&&(input.coaching||input.playbook||input.playbooks?.length))throw Error('Headcount windows cannot run with coaching or drawn plans.');
 if(bookings&&headcount.length)throw Error('Bookings belong to plain matches (no headcount windows).');
 const shootout=input.shootout===undefined?undefined:validateShootout(input.shootout,input.fixture);
 if(shootout&&(input.kind!=='match'||input.mode!==undefined||cards.length||headcount.length))throw Error('A shootout belongs to plain matches (no mode, cards or headcount windows).');
 if(shootout&&input.record===false)throw Error('A shootout needs the match recorded.');
 const mode=input.mode===undefined?undefined:validateMode(input.mode),glass=input.glass===undefined?undefined:validateGlass(input.glass),sight=input.sight===undefined?undefined:validateSight(input.sight);
 if(glass&&mode!=='jar')throw Error('Glass belongs to the Jar.');
 if(sight&&mode!=='jar')throw Error('Sight belongs to the Jar.');
 if(mode&&input.kind!=='match')throw Error('Match modes belong to matches.');
 if(mode&&(headcount.length||input.coaching||input.playbook||input.playbooks?.length))throw Error('A match mode plays alone for now (no headcount windows, coaching or drawn plans; cards play in every mode).');
 const normalized: NormalizedInput={kind:input.kind,fixture:structuredClone(input.fixture),durationSeconds,record:input.record??true,policy:input.policy??'coordinated',substitutions:input.substitutions??'none',...(input.kind==='training'?{setup:structuredClone(input.setup)}:{}),...(input.coaching?{coaching:structuredClone(input.coaching)}:{}),...(input.playbook?{playbook:structuredClone(input.playbook)}:{}),...(input.playbooks?{playbooks:structuredClone(input.playbooks)}:{}),...(orders.length?{substitutionOrders:orders}:{}),...(switches.length?{tacticsSwitches:switches}:{}),...(injuries?{injuries}:{}),...(bookings?{bookings}:{}),...(stars.length?{stars}:{}),...(earned?.men.length?{earned}:{}),...(shootout?{shootout}:{}),...(cards.length?{cards}:{}),...(headcount.length?{headcount}:{}),...(mode?{mode}:{}),...(glass?{glass}:{}),...(sight?{sight}:{})} as NormalizedInput;
 return {schemaVersion:INPUT_SCHEMA_VERSION,engineBuild:ENGINE_BUILD,input:normalized};
}

/** Execute a serialized job without silently switching it to a different build. */
export function runSimulation(request: SimulationRequest, progress?: Progress): SimulationRun {
 if(!request||request.schemaVersion!==INPUT_SCHEMA_VERSION)throw Error('Unsupported simulation input schema.');
 if(request.engineBuild!==ENGINE_BUILD)throw Error('This match requires a different football engine build.');
 const snapshot=createSimulationRequest(request.input),input=snapshot.input;
 // (earned traits) the points a man always has are in his skills before anything reads one: the match, its result and a shootout
 const fixture=input.earned?{...input.fixture,teams:withAlways(input.fixture.teams,input.earned)}:input.fixture;
 // A match plays out the attack in progress at full time (practice-match.ts attackAtFullTime); training ends on the clock.
 const result=simulatePractice(fixture,input.durationSeconds,progress,input.record,{policy:input.policy,substitutions:input.substitutions,...(input.kind==='match'?{lastAttack:true}:{}),...(input.kind==='training'?{trainingSetup:input.setup}:{}),...(input.coaching?{coaching:input.coaching}:{}),...(input.playbook?{playbook:input.playbook}:{}),...(input.playbooks?{playbooks:input.playbooks}:{}),...(input.substitutionOrders?{substitutionOrders:input.substitutionOrders}:{}),...(input.tacticsSwitches?{tacticsSwitches:input.tacticsSwitches}:{}),...(input.injuries?.on?{injuries:input.injuries}:{}),...(input.bookings?{bookings:input.bookings}:{}),...(input.stars?{stars:input.stars}:{}),...(input.earned?{earned:input.earned}:{}),...(input.cards?{cards:input.cards}:{}),...(input.headcount?{headcount:input.headcount}:{}),...(input.mode?{mode:input.mode}:{}),...(input.glass?{glass:input.glass}:{}),...(input.sight?{sight:input.sight}:{})});
 // (penalty shootout) after the match, from its finished result; kept beside it, never in its score, events or statistics
 const shootout=input.shootout?shootoutAfter(input.shootout,fixture,result):undefined;
 return {...snapshot,engineVersion:ENGINE_VERSION,result:shootout?{...result,shootout}:result};
}
export function runMatch(input: Omit<MatchInput, 'kind'>, progress?: Progress): SimulationRun {
 return runSimulation(createSimulationRequest({...input,kind:'match'}),progress);
}
export function runTraining(input: Omit<TrainingInput, 'kind'>, progress?: Progress): SimulationRun {
 return runSimulation(createSimulationRequest({...input,kind:'training'}),progress);
}
